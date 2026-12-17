// The globe and the maps it unfolds into. One set of meshes is morphed between the globe and
// each flat map: polyhedral maps fold up their pieces and then inflate to a sphere; sheet maps
// curl up into a cylinder and then into a sphere.

import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
  Box3,
  ColorManagement
} from 'three';
import { Layout, NETS, pinTo, type LayoutKey, type NetKey, type OnPiece } from '../nets';
import type { LonLat, Plot } from '../route';
import { MERCATOR_NORTH, MERCATOR_SOUTH, SHEETS, isSheet, type SheetKey } from '../sheets';
import { sheetGrid, tessellate, type SheetPoint, type SolidSurface } from '../surfaces';
import {
  DEG,
  add,
  clamp,
  dirOf,
  dot,
  mix,
  normalize,
  smoothstep,
  wrapAngle,
  type Vec3
} from '../vec';
import { RibbonSet, ribbonUniforms, type Segments } from './ribbons';
import { Skin, type MapPalette } from './skin';

export type Shape = LayoutKey | SheetKey;
export type Mode = 'globe' | Shape;

/** The globe spins about the pole; sheet maps scroll sideways, which looks the same. */
export const canSpin = (m: Mode) => m === 'globe' || isSheet(m);

/** A point on the sphere with everything needed to place it on any of the maps. */
interface MapPoint {
  d: Vec3;
  /** Radians. */
  lon: number;
  lat: number;
  pins: Record<NetKey, OnPiece>;
}

/** Segments are pinned to the piece their middle is in, so each one is straight on the map. */
function mapPoint(lonDeg: number, latDeg: number, decider?: Vec3): MapPoint {
  const d = dirOf(lonDeg, latDeg);
  return {
    d,
    lon: lonDeg * DEG,
    lat: latDeg * DEG,
    pins: { ico: pinTo(NETS.ico, d, decider), but: pinTo(NETS.but, d, decider) }
  };
}

interface Segment {
  a: MapPoint;
  b: MapPoint;
  /** Metres along the route at b, or -1 for no moving highlight. */
  s: number;
}

function segmentsAlong(points: LonLat[], distance?: number): Segment[] {
  const out: Segment[] = [];
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1]!;
    const q = points[i]!;
    const middle = normalize(add(dirOf(p.lon, p.lat), dirOf(q.lon, q.lat)));
    out.push({
      a: mapPoint(p.lon, p.lat, middle),
      b: mapPoint(q.lon, q.lat, middle),
      s: distance === undefined ? -1 : (distance * i) / (points.length - 1)
    });
  }
  return out;
}

/** Something drawn at a point: it gets a position and outward normal every pose. */
interface Anchor {
  point: MapPoint;
  pos: Vector3;
  normal: Vector3;
}

interface Label extends Anchor {
  el: HTMLElement;
  width?: number;
  /** Which of the candidate positions it took last time, to keep it from flickering. */
  slot?: number;
}

/** The globe's radius, chosen so the icosahedron's faces come out about 1 unit across. */
const R = 1 / Math.atan(2);
/** Half the camera's vertical field of view. */
const HALF_FOV = 14 * DEG;
const TAN_HALF_FOV = Math.tan(HALF_FOV);
/** Polyhedra fold up for this much of the morph, then inflate into a sphere. */
const FOLDED = 0.65;
/** How far lines sit above the surface, so they aren't hidden in it. */
const LIFT_LINE = 0.004;
const MAX_ZOOM = 14;
/** Degrees a second. */
const SPIN_SPEED = 6;
/**
 * Average degrees a second when the globe turns between maps, to match the slow folding.
 * A half turn takes 3 seconds.
 */
const SWING_SPEED = 60;

export interface MapViewOptions {
  mode: Mode;
  palette: MapPalette;
  includeNewZealand: boolean;
  reducedMotion: boolean;
}

export class MapView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera((2 * HALF_FOV) / DEG, 1, 0.02, 60);
  private readonly world = new Group();
  private readonly skin: Skin;
  private readonly layouts: Record<LayoutKey, Layout>;
  private readonly solids: Record<NetKey, SolidSurface & { mesh: Mesh }>;
  private readonly sheet: { mesh: Mesh; points: SheetPoint[]; sample: number[] };
  private readonly routeLines: RibbonSet;
  private readonly ringLines: RibbonSet;
  private readonly creases: Record<NetKey, { lines: RibbonSet; segments: Segments }>;

  // What the user asked for, and the flat shape being morphed to or from.
  private mode: Mode;
  private shape: Shape;
  /** 1 is the globe, 0 is the flat map of `shape`. */
  private morph: number;
  /** The middle of the globe's view, in degrees. */
  private lon = 60;
  private lat = 32;
  /** The central meridian of a sheet map, in radians. */
  private meridian = 0;
  /** Where to turn the view to, a little at a time, following the route as it's typed. */
  private target: LonLat | null = null;
  /** A slow, eased turn of the closed globe between one map and the next. */
  private swing: { from: LonLat; to: LonLat; elapsed: number; duration: number } | null = null;
  private zoom = 1;
  /** Camera offset on flat maps, in world units. */
  private pan: [number, number] = [0, 0];
  /** Seconds before the globe starts spinning again. */
  private spinPause = 0;
  private spinning = true;
  private includeNewZealand: boolean;
  private palette: MapPalette;
  private routeCentre: LonLat | null = null;
  /** Camera distance that fits the whole map at zoom 1. */
  private fitDistance = 5;
  private readonly offset = new Vector3();
  /** CSS pixels covered on the left by the legs card; the map fits in the rest. */
  private inset = 0;
  private insetGoal = 0;
  /** How far right the view's centre is, in normalized device coordinates. */
  private viewShift = 0;
  private readonly turn = new Quaternion();

  private routeSegments: Segment[] = [];
  private ringSegments: Segment[] = [];
  private routeBuffer: Segments;
  private ringBuffer: Segments;
  private labels: Label[] = [];

  /** The surface needs re-placing for a new morph, shape or meridian. */
  private posed = false;
  /** The camera or labels need updating. */
  private dirty = true;

  // The current pose, as set by setPose().
  private layout: Layout | null = null;
  private fold = 1;
  private inflate = 1;
  private readonly solidOrigin = new Vector3();
  private sheetShape = SHEETS.merc;
  /** How far towards the projection's own shape, 0 being a cylinder's. */
  private sheetProjected = 0;
  /** How far unrolled, 0 being round. */
  private sheetUnrolled = 0;

  private readonly pointers = new Map<number, [number, number]>();
  private dragged = 0;
  private pinch = 0;
  private lastFrame = 0;

  constructor(
    private readonly stage: HTMLElement,
    private readonly options: MapViewOptions
  ) {
    // A flat map chosen last time starts flat, rather than unfolding from the globe.
    this.mode = options.mode;
    this.shape = options.mode === 'globe' ? 'dy' : options.mode;
    this.morph = options.mode === 'globe' ? 1 : 0;

    // Colours are written as they should appear on screen, as in CSS.
    ColorManagement.enabled = false;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    stage.prepend(this.renderer.domElement);
    this.scene.add(this.world);
    this.skin = new Skin(this.renderer.capabilities.getMaxAnisotropy());

    this.layouts = { dy: new Layout('dy'), oc: new Layout('oc'), bf: new Layout('bf') };
    const solid = (key: NetKey, n: number) => {
      const s = tessellate(key, n);
      const mesh = this.surfaceMesh(s.points.map((p) => p.d));
      mesh.geometry.setIndex(s.triangles);
      return { ...s, mesh };
    };
    this.solids = { ico: solid('ico', 18), but: solid('but', 9) };
    const grid = sheetGrid(120, 72);
    const sheetMesh = this.surfaceMesh(grid.points.map((p) => p.d));
    sheetMesh.geometry.setIndex(grid.triangles);
    // Every fifth point is plenty for finding the sheet's bounds.
    const sample = grid.points.map((_, i) => i).filter((i) => i % 5 === 0);
    this.sheet = { mesh: sheetMesh, points: grid.points, sample };

    // Each line has a halo in the sea colour, so it stays clear over land.
    this.routeLines = new RibbonSet(this.world, [
      { width: 6, order: 2 },
      { width: 3, order: 3, flow: !options.reducedMotion }
    ]);
    this.ringLines = new RibbonSet(this.world, [
      { width: 5, order: 2 },
      { width: 2.5, order: 3 }
    ]);
    this.routeBuffer = this.routeLines.allocate(0);
    this.ringBuffer = this.ringLines.allocate(0);
    const creases = (key: NetKey) => {
      const lines = new RibbonSet(this.world, [{ width: 1, order: 1 }]);
      return { lines, segments: lines.allocate(this.solids[key].creases.length) };
    };
    this.creases = { ico: creases('ico'), but: creases('but') };
    this.palette = options.palette;
    this.includeNewZealand = options.includeNewZealand;
    this.applyLineColours();

    this.listen();
  }

  private surfaceMesh(directions: Vec3[]) {
    const g = new BufferGeometry();
    const n = directions.length;
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('dir', new BufferAttribute(new Float32Array(directions.flat()), 3));
    const mesh = new Mesh(g, this.skin.material);
    mesh.frustumCulled = false;
    this.world.add(mesh);
    return mesh;
  }

  // ---------- public controls

  /** Draws the world and starts animating. */
  async start() {
    await new Promise((r) => setTimeout(r, 30));
    await this.repaint();
    new ResizeObserver(() => {
      const w = this.stage.clientWidth;
      const h = this.stage.clientHeight;
      this.renderer.setSize(w, h);
      ribbonUniforms.res.value.set(w, h);
      this.dirty = true;
    }).observe(this.stage);
    requestAnimationFrame((t) => this.tick(t));
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.dirty = true;
  }

  setSpin(on: boolean) {
    this.spinning = on;
    this.spinPause = 0;
    this.dirty = true;
  }

  async setIncludeNewZealand(on: boolean) {
    this.includeNewZealand = on;
    await this.repaint();
  }

  /** Recolours everything, as when the page switches between light and dark. */
  async setPalette(palette: MapPalette) {
    this.palette = palette;
    this.applyLineColours();
    await this.repaint();
  }

  private applyLineColours() {
    const p = this.palette;
    this.routeLines.setColours([p.sea, p.route]);
    this.ringLines.setColours([p.sea, p.ring]);
    for (const c of Object.values(this.creases)) c.lines.setColours([p.crease]);
    this.dirty = true;
  }

  private async repaint() {
    const size = Math.min(
      innerWidth < 700 ? 1024 : 2048,
      this.renderer.capabilities.maxCubemapSize || 2048
    );
    if (await this.skin.paint(size, this.includeNewZealand, this.palette)) this.dirty = true;
  }

  /** Zooms by a factor, keeping the point at (x, y) in normalized device coordinates still. */
  zoomBy(factor: number, x = this.viewShift, y = 0) {
    x -= this.viewShift;
    const z = clamp(this.zoom * factor, 1, MAX_ZOOM);
    if (this.flat) {
      const w = TAN_HALF_FOV * this.fitDistance * (1 / this.zoom - 1 / z);
      if (isSheet(this.shape)) {
        this.meridian += (x * this.camera.aspect * w) / R / SHEETS[this.shape].width(0);
        this.posed = false;
      } else this.pan[0] += x * this.camera.aspect * w;
      this.pan[1] += y * w;
    }
    this.zoom = z;
    this.clampPan();
    this.spinPause = 3;
    this.dirty = true;
  }

  /** Keeps the map clear of `px` CSS pixels on the left, easing over to the new space. */
  setInset(px: number) {
    this.insetGoal = px;
    // No easing before the first frame, or with reduced motion.
    if (this.options.reducedMotion || this.lastFrame === 0) this.inset = px;
    this.dirty = true;
  }

  /** Shows a route. With `recentre`, turns to face it. */
  show(plot: Plot, recentre: boolean) {
    this.routeSegments = [];
    for (const path of plot.legs) {
      let run = 0;
      for (const leg of path) {
        for (const s of segmentsAlong(leg.points, leg.distance))
          this.routeSegments.push({ ...s, s: s.s + run });
        run += leg.distance;
      }
    }
    this.ringSegments = plot.rings.flatMap((r) => segmentsAlong(r.points));

    for (const l of this.labels) l.el.remove();
    this.labels = plot.places.map((p) => {
      const el = document.createElement('div');
      el.className = 'tag';
      el.textContent = p.code;
      this.stage.append(el);
      return { point: mapPoint(p.lon, p.lat), pos: new Vector3(), normal: new Vector3(), el };
    });

    this.routeBuffer = this.routeLines.allocate(this.routeSegments.length);
    this.routeSegments.forEach((g, i) => (this.routeBuffer.s[i] = g.s));
    this.ringBuffer = this.ringLines.allocate(this.ringSegments.length);
    this.ringBuffer.s.fill(-1);

    if (recentre && plot.centre) {
      this.routeCentre = plot.centre;
      // A swing to the old route's middle gives way; a swing towards the next map doesn't.
      if (this.swing && this.mode === 'globe') this.swing = null;
      if (!this.swing && (isSheet(this.shape) || this.morph >= 1)) this.target = { ...plot.centre };
    }
    this.posed = false;
  }

  /** Jumps straight to the route's middle, without turning there. */
  faceRoute() {
    if (!this.routeCentre) return;
    this.lon = this.routeCentre.lon;
    this.lat = this.routeCentre.lat;
    this.meridian = this.lon * DEG;
    this.target = null;
    this.spinPause = 2;
  }

  // ---------- placing things for the current pose

  private get flat() {
    return this.morph <= 0;
  }

  /** Where a point on a polyhedral map goes, and its normal. */
  private placeOnSolid(d: Vec3, pin: OnPiece, pos: Vector3, normal: Vector3) {
    const layout = this.layout!;
    const c = layout.corners[pin.piece]!;
    const f = layout.normals[pin.piece]!;
    const w = pin.weights;
    const e = layout.sphereToSolid.elements;
    const s = this.inflate;
    const x = e[0]! * d[0] + e[4]! * d[1] + e[8]! * d[2];
    const y = e[1]! * d[0] + e[5]! * d[1] + e[9]! * d[2];
    const z = e[2]! * d[0] + e[6]! * d[1] + e[10]! * d[2];
    normal.set(mix(f.x, x, s), mix(f.y, y, s), mix(f.z, z, s)).normalize();
    const o = this.solidOrigin;
    pos.set(
      mix(w[0] * c[0]!.x + w[1] * c[1]!.x + w[2] * c[2]!.x - o.x, x * R, s),
      mix(w[0] * c[0]!.y + w[1] * c[1]!.y + w[2] * c[2]!.y - o.y, y * R, s),
      mix(w[0] * c[0]!.z + w[1] * c[1]!.z + w[2] * c[2]!.z - o.z, z * R, s)
    );
  }

  /** Where a point on a sheet map goes; lon is radians east of the central meridian. */
  private placeOnSheet(lon: number, lat: number, pos: Vector3, normal: Vector3) {
    const a = this.sheetProjected;
    const b = this.sheetUnrolled;
    const k = 1 - b; // the cylinder's curvature
    const cosLat = Math.cos(lat);
    const r = mix(cosLat, this.sheetShape.width(lat), a);
    const lk = lon * k;
    const sin = Math.sin(lk);
    const cos = Math.cos(lk);
    pos
      .set(
        k < 1e-4 ? r * lon : (r * sin) / k,
        mix(Math.sin(lat), this.sheetShape.y(lat), a),
        (k < 1e-4 ? 0 : (r * (cos - 1)) / k) + r * (1 - b)
      )
      .multiplyScalar(R);
    const h = mix(cosLat, 1, a);
    normal.set(sin * h, Math.sin(lat) * (1 - a), cos * h).normalize();
  }

  private place(p: MapPoint, pos: Vector3, normal: Vector3) {
    if (this.layout) this.placeOnSolid(p.d, p.pins[this.layout.netKey], pos, normal);
    else this.placeOnSheet(wrapAngle(p.lon - this.meridian), p.lat, pos, normal);
  }

  private setPose() {
    const layout = isSheet(this.shape) ? null : this.layouts[this.shape];
    this.layout = layout;
    const pos = new Vector3();
    const normal = new Vector3();
    let surface: Mesh;
    if (layout) {
      this.fold = smoothstep(this.morph / FOLDED);
      this.inflate = smoothstep((this.morph - FOLDED) / (1 - FOLDED));
      layout.pose(this.fold);
      this.solidOrigin.copy(layout.flatMiddle).lerp(layout.solidMiddle, this.fold);
      const solid = this.solids[layout.netKey];
      surface = solid.mesh;
      const array = surface.geometry.attributes.position!.array as Float32Array;
      const normals = surface.geometry.attributes.normal!.array as Float32Array;
      solid.points.forEach((p, i) => {
        this.placeOnSolid(p.d, p.pin, pos, normal);
        pos.toArray(array, i * 3);
        normal.toArray(normals, i * 3);
      });
      this.skin.resetRotation();
    } else {
      this.sheetShape = SHEETS[this.shape as SheetKey];
      const t = 1 - this.morph;
      this.sheetProjected = smoothstep(t * 1.5);
      this.sheetUnrolled = smoothstep((t - 0.2) / 0.8);
      surface = this.sheet.mesh;
      const array = surface.geometry.attributes.position!.array as Float32Array;
      const normals = surface.geometry.attributes.normal!.array as Float32Array;
      this.sheet.points.forEach((p, i) => {
        this.placeOnSheet(p.lon, p.lat, pos, normal);
        pos.toArray(array, i * 3);
        normal.toArray(normals, i * 3);
      });
      this.skin.setMeridian(this.meridian);
    }
    for (const key of ['ico', 'but'] as const)
      this.solids[key].mesh.visible = layout?.netKey === key;
    this.sheet.mesh.visible = !layout;
    surface.geometry.attributes.position!.needsUpdate = true;
    surface.geometry.attributes.normal!.needsUpdate = true;

    this.placeSegments(this.routeSegments, this.routeBuffer);
    this.placeSegments(this.ringSegments, this.ringBuffer);
    for (const key of ['ico', 'but'] as const) {
      const show = layout?.netKey === key && this.morph < 1;
      this.creases[key].lines.visible = show;
      if (show) {
        const buffer = this.creases[key].segments;
        this.solids[key].creases.forEach(([a, b], i) => {
          this.placeOnSolid(a.d, a.pin, pos, normal);
          pos.addScaledVector(normal, LIFT_LINE).toArray(buffer.a, i * 3);
          this.placeOnSolid(b.d, b.pin, pos, normal);
          pos.addScaledVector(normal, LIFT_LINE).toArray(buffer.b, i * 3);
        });
        buffer.update();
        this.creases[key].lines.alpha = 1 - this.inflate;
      }
    }

    for (const l of this.labels) this.place(l.point, l.pos, l.normal);
  }

  private placeSegments(segments: Segment[], buffer: Segments) {
    const pos = new Vector3();
    const normal = new Vector3();
    const sheet = !this.layout;
    segments.forEach((g, i) => {
      // On a sheet, hide segments that cross the map's edge, and Mercator's off the top or bottom.
      const hide =
        sheet &&
        (Math.abs(wrapAngle(g.a.lon - this.meridian) - wrapAngle(g.b.lon - this.meridian)) >
          Math.PI ||
          (this.shape === 'merc' &&
            this.morph < 0.5 &&
            ((g.a.lat > MERCATOR_NORTH && g.b.lat > MERCATOR_NORTH) ||
              (g.a.lat < MERCATOR_SOUTH && g.b.lat < MERCATOR_SOUTH))));
      if (hide) {
        buffer.a.fill(NaN, i * 3, i * 3 + 3);
        buffer.b.fill(NaN, i * 3, i * 3 + 3);
        return;
      }
      this.place(g.a, pos, normal);
      pos.addScaledVector(normal, LIFT_LINE).toArray(buffer.a, i * 3);
      this.place(g.b, pos, normal);
      pos.addScaledVector(normal, LIFT_LINE).toArray(buffer.b, i * 3);
    });
    buffer.update();
  }

  // ---------- camera

  /** Turns sphere directions into the current map's own coordinates. */
  private frame(): Matrix4 {
    if (this.layout) return this.layout.sphereToSolid;
    return MapView.facing(this.meridian).transpose();
  }

  /** A basis of east, north and up at a longitude on the equator. */
  private static facing(lon: number) {
    return new Matrix4().makeBasis(
      new Vector3(-Math.sin(lon), Math.cos(lon), 0),
      new Vector3(0, 0, 1),
      new Vector3(Math.cos(lon), Math.sin(lon), 0)
    );
  }

  private updateCamera() {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    const aspect = w / h;
    // Fit into the space beside the legs card, unless that would leave too little.
    const inset = this.inset <= w / 2 ? this.inset : 0;
    const fitAspect = (w - inset) / h;
    const fold = this.layout ? this.fold : smoothstep(this.morph);
    const inflate = this.layout ? this.inflate : smoothstep(this.morph);

    // On the globe, turn (lon, lat) to face the camera; flat, show the map square on.
    const toView = MapView.facing(this.lon * DEG)
      .transpose()
      .multiply(this.frame().clone().transpose());
    const globeTurn = new Quaternion()
      .setFromAxisAngle(new Vector3(1, 0, 0), this.lat * DEG)
      .multiply(new Quaternion().setFromRotationMatrix(toView));
    this.turn.identity().slerp(globeTurn, fold);
    this.world.quaternion.copy(this.turn);

    // Back far enough to fit the globe, or the whole map while it's not yet a globe.
    let distance = (R / Math.sin(HALF_FOV) / Math.min(1, fitAspect)) * 1.1 * fold;
    if (inflate < 1) {
      const mesh = this.layout ? this.solids[this.layout.netKey].mesh : this.sheet.mesh;
      const array = mesh.geometry.attributes.position!.array as Float32Array;
      const indices = this.layout ? this.solids[this.layout.netKey].corners : this.sheet.sample;
      const p = new Vector3();
      const bounds = new Box3();
      for (const i of indices)
        bounds.expandByPoint(p.fromArray(array, i * 3).applyQuaternion(this.turn));
      bounds.getCenter(this.offset).multiplyScalar(-(1 - inflate));
      this.offset.z = 0;
      for (const i of indices) {
        p.fromArray(array, i * 3)
          .applyQuaternion(this.turn)
          .add(this.offset);
        distance = Math.max(
          distance,
          p.z + (1.06 * Math.max(Math.abs(p.x) / fitAspect, Math.abs(p.y))) / TAN_HALF_FOV
        );
      }
    } else this.offset.set(0, 0, 0);
    this.world.position.copy(this.offset);
    this.fitDistance = distance;

    // Zoom in towards the globe's surface, or towards the flat map.
    const surface = fold * R;
    const cam = this.camera;
    cam.near = (0.25 * (distance - surface)) / this.zoom;
    cam.aspect = aspect;
    cam.position.set(
      this.pan[0] * (1 - fold),
      this.pan[1] * (1 - fold),
      surface + (distance - surface) / this.zoom
    );
    // Moves the middle of the picture right without moving the scene.
    this.viewShift = inset / w;
    if (inset > 0) cam.setViewOffset(w, h, -inset / 2, 0, w, h);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.world.updateMatrixWorld();
  }

  private clampPan() {
    const y = TAN_HALF_FOV * this.fitDistance * (1 - 1 / this.zoom);
    const x = y * this.camera.aspect;
    this.pan = [clamp(this.pan[0], -x, x), clamp(this.pan[1], -y, y)];
  }

  /** Where an anchor is on screen in CSS pixels, and whether it faces the camera. */
  private onScreen(a: Anchor, w: number, h: number) {
    const p = a.pos.clone().applyMatrix4(this.world.matrixWorld);
    const n = a.normal.clone().applyQuaternion(this.turn);
    const visible = n.dot(this.camera.position.clone().sub(p)) > 0;
    p.project(this.camera);
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h, visible };
  }

  /** Puts each label beside its place, where it covers the fewest other places and labels. */
  private placeLabels() {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    const LABEL_HEIGHT = 21;
    type Box = [number, number, number, number];
    const taken: Box[] = [];
    const spots = this.labels.map((l) => ({ l, ...this.onScreen(l, w, h) }));
    for (const s of spots) if (s.visible) taken.push([s.x - 5, s.y - 5, s.x + 5, s.y + 5]);
    for (const { l, x, y, visible } of spots) {
      const lw = (l.width ??= l.el.offsetWidth);
      const lh = LABEL_HEIGHT;
      if (!visible || x < 0 || x > w || y < 0 || y > h) {
        l.el.style.visibility = 'hidden';
        continue;
      }
      const candidates: [number, number][] = [
        [9, -lh / 2],
        [-9 - lw, -lh / 2],
        [-lw / 2, -lh - 9],
        [-lw / 2, 9],
        [7, -lh - 5],
        [7, 5]
      ];
      let best: Box = [0, 0, 0, 0];
      let bestCost = Infinity;
      let bestSlot = 0;
      candidates.forEach(([dx, dy], i) => {
        const box: Box = [x + dx, y + dy, x + dx + lw, y + dy + lh];
        let cost = i * 0.5 + (l.slot === i ? -2 : 0);
        for (const o of taken) {
          const overlap =
            Math.max(0, Math.min(box[2], o[2]) - Math.max(box[0], o[0])) *
            Math.max(0, Math.min(box[3], o[3]) - Math.max(box[1], o[1]));
          cost += (200 * overlap) / (lw * lh);
        }
        if (box[0] < 2 || box[2] > w - 2 || box[1] < 2 || box[3] > h - 2) cost += 60;
        if (cost < bestCost) {
          bestCost = cost;
          best = box;
          bestSlot = i;
        }
      });
      l.slot = bestSlot;
      taken.push(best);
      l.el.style.visibility = 'visible';
      l.el.style.transform = `translate(${best[0].toFixed(1)}px,${best[1].toFixed(1)}px)`;
    }
  }

  // ---------- pointer

  /** World units per screen pixel at the surface. */
  private unitsPerPixel() {
    return (
      (2 * TAN_HALF_FOV * (this.fitDistance - (this.flat ? 0 : R))) /
      this.zoom /
      this.stage.clientHeight
    );
  }

  private listen() {
    const stage = this.stage;
    /** Whether an event is on something floating over the map, which handles its own input. */
    const overMap = (e: Event) => (e.target as Element).closest('#card, #zoom, #mapopts') !== null;
    stage.addEventListener(
      'wheel',
      (e) => {
        if (overMap(e)) return; // let the legs card scroll
        e.preventDefault();
        const b = stage.getBoundingClientRect();
        this.zoomBy(
          Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)),
          ((e.clientX - b.left) / b.width) * 2 - 1,
          1 - ((e.clientY - b.top) / b.height) * 2
        );
      },
      { passive: false }
    );
    stage.addEventListener('pointerdown', (e) => {
      if (overMap(e)) return;
      // Only the main button drags; a right-click's release can be lost to the context menu.
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('grab');
      if (this.pointers.size === 1) this.dragged = 0;
      this.target = null;
      this.swing = null;
    });
    stage.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0];
      const dy = e.clientY - p[1];
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      this.dragged += Math.abs(dx) + Math.abs(dy);
      this.spinPause = 3;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()] as [[number, number], [number, number]];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (this.pinch) this.zoomBy(d / this.pinch);
        this.pinch = d;
        return;
      }
      if (this.dragged < 5) return;
      const k = this.unitsPerPixel();
      if (this.flat) {
        if (isSheet(this.shape)) {
          this.meridian = wrapAngle(this.meridian - (dx * k) / R / SHEETS[this.shape].width(0));
          this.posed = false;
        } else this.pan[0] -= dx * k;
        this.pan[1] += dy * k;
        this.clampPan();
      } else if (this.morph >= 1) {
        this.lon -= (dx * k) / R / DEG / Math.max(0.35, Math.cos(this.lat * DEG));
        this.lat = clamp(this.lat + (dy * k) / R / DEG, -89, 89);
      }
      this.dirty = true;
    });
    const lift = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinch = 0;
      if (!this.pointers.size) stage.classList.remove('grab');
    };
    stage.addEventListener('pointerup', lift);
    stage.addEventListener('pointercancel', lift);
    // Losing capture means no release is coming, as when Ctrl-click opens a context menu.
    stage.addEventListener('lostpointercapture', lift);
    stage.addEventListener('contextmenu', () => {
      this.pointers.clear();
      this.pinch = 0;
      stage.classList.remove('grab');
    });
  }

  // ---------- frame loop

  /** Whether the view has finished changing into this mode's shape. */
  private settledIn(mode: Mode) {
    return mode === 'globe' ? this.morph >= 1 : this.shape === mode && this.flat && !this.swing;
  }

  /** Starts turning the globe towards a point, taking longer the further it has to go. */
  private swingTo(to: LonLat) {
    this.target = null;
    const from = { lon: this.lon, lat: this.lat };
    const cos = dot(dirOf(from.lon, from.lat), dirOf(to.lon, to.lat));
    const angle = Math.acos(clamp(cos, -1, 1)) / DEG;
    const duration =
      this.options.reducedMotion || angle < 1 ? 0 : clamp(angle / SWING_SPEED, 0.6, 3);
    this.swing = { from, to: { ...to }, elapsed: 0, duration };
  }

  private tick(time: number) {
    const dt = Math.min(0.05, (time - this.lastFrame) / 1000 || 0);
    this.lastFrame = time;
    ribbonUniforms.clock.value += dt;
    const calm = this.options.reducedMotion;
    const sheet = isSheet(this.shape);

    // To change from one flat map to another, close up into the globe and turn first.
    const goal = this.mode === 'globe' ? 1 : this.shape === this.mode && !this.swing ? 0 : 1;
    if (this.morph !== goal) {
      if (this.morph === 0) {
        // Leaving a flat map: start the globe facing where the map was.
        if (sheet) this.lon = this.meridian / DEG;
        else ({ lon: this.lon, lat: this.lat } = this.layouts[this.shape as LayoutKey].site);
        this.target = null;
        this.swing = null;
      }
      const speed = calm ? 99 : sheet ? 0.45 : 0.3;
      const was = this.morph;
      this.morph =
        goal > this.morph
          ? Math.min(1, this.morph + dt * speed)
          : Math.max(0, this.morph - dt * speed);
      this.posed = false;
      // Ease out of any zoom while morphing.
      const keep = calm ? 0 : Math.exp(-dt * 5);
      if ((was > 0 && was < 1) || goal === 1) {
        this.zoom = 1 + (this.zoom - 1) * keep;
        this.pan = [this.pan[0] * keep, this.pan[1] * keep];
      }
      if (this.morph === 1 && this.mode === 'globe' && this.routeCentre)
        this.swingTo(this.routeCentre);
      if (this.morph === goal) {
        if (this.morph) this.pan = [0, 0];
        this.spinPause = 1;
      }
    }

    // Closed up, heading for a different flat map: turn to face where it will unfold from.
    if (this.morph === 1 && this.mode !== 'globe' && this.shape !== this.mode) {
      this.shape = this.mode;
      if (isSheet(this.shape)) {
        this.zoom = 1;
        this.meridian = wrapAngle((this.target ? this.target.lon : this.lon) * DEG);
        const all = [...this.routeSegments, ...this.ringSegments];
        if (all.length) {
          // Centre the map on the route, so it doesn't run off the edge.
          const x = all.reduce((s, g) => s + g.a.d[0], 0);
          const y = all.reduce((s, g) => s + g.a.d[1], 0);
          this.meridian = Math.atan2(y, x);
        }
        this.swingTo({ lon: this.meridian / DEG, lat: clamp(this.lat, -40, 40) });
      } else this.swingTo(this.layouts[this.shape].site);
      this.posed = false;
    }

    if (this.swing) {
      const s = this.swing;
      s.elapsed += dt;
      const t = s.duration ? smoothstep(s.elapsed / s.duration) : 1;
      this.lon = s.from.lon + (wrapAngle((s.to.lon - s.from.lon) * DEG) / DEG) * t;
      this.lat = mix(s.from.lat, s.to.lat, t);
      this.dirty = true;
      if (t >= 1) {
        this.swing = null;
        this.spinPause = 2.5;
      }
    } else if (this.target && !(this.flat && !isSheet(this.shape))) {
      // Turning, a little each frame. Flat polyhedral maps don't turn.
      const t = this.target;
      const step = calm ? 1 : 1 - Math.exp(-dt * 3.2);
      if (this.flat) {
        const d = wrapAngle(t.lon * DEG - this.meridian);
        this.meridian = wrapAngle(this.meridian + d * step);
        this.posed = false;
        if (Math.abs(d) < 0.002) this.target = null;
      } else {
        const d = wrapAngle((t.lon - this.lon) * DEG) / DEG;
        this.lon += d * step;
        this.lat += (t.lat - this.lat) * step;
        this.dirty = true;
        if (Math.abs(d) + Math.abs(t.lat - this.lat) < 0.1) {
          this.target = null;
          this.spinPause = 2.5;
        }
      }
    } else if (
      this.spinning &&
      !this.pointers.size &&
      canSpin(this.mode) &&
      this.settledIn(this.mode)
    ) {
      if (this.spinPause > 0) this.spinPause -= dt;
      else if (this.mode === 'globe') {
        this.lon += (dt * SPIN_SPEED) / this.zoom;
        this.dirty = true;
      } else {
        this.meridian = wrapAngle(this.meridian + (dt * SPIN_SPEED * DEG) / this.zoom);
        this.posed = false;
      }
    }

    if (this.inset !== this.insetGoal) {
      this.inset += (this.insetGoal - this.inset) * (1 - Math.exp(-dt * 8));
      if (Math.abs(this.insetGoal - this.inset) < 0.5) this.inset = this.insetGoal;
      this.dirty = true;
    }

    if (!this.posed) {
      this.setPose();
      this.posed = true;
      this.dirty = true;
    }
    // Routes animate, so keep drawing while there is one.
    if (this.dirty || (this.routeSegments.length && !calm)) {
      if (this.dirty) {
        this.updateCamera();
        this.placeLabels();
      }
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
    }
    requestAnimationFrame((t) => this.tick(t));
  }
}
