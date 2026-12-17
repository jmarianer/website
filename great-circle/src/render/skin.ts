// The world map itself: countries painted onto the six faces of a cube texture, and a
// material that looks each fragment up by its direction on the sphere, so the same texture
// works however the surface is folded.

import { geoGnomonic, geoGraticule, geoPath } from 'd3-geo';
import {
  Color,
  CubeTexture,
  DoubleSide,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix3,
  ShaderMaterial
} from 'three';
import { feature, merge, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import world from 'world-atlas/countries-50m.json';

/** CSS colours for everything drawn on the map; see the --map-* properties in style.css. */
export interface MapPalette {
  sea: string;
  land: string;
  graticule: string;
  border: string;
  /** The inside of the polyhedron, seen while it folds. */
  back: string;
  crease: string;
  route: string;
  ring: string;
}

/** ISO 3166 numeric code. */
const NEW_ZEALAND = '554';

const vertexShader = /* glsl */ `
attribute vec3 dir;
uniform mat3 rot;
varying vec3 d;
varying vec3 n;
void main() {
  d = rot * dir;
  n = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

// Mip level is picked from how fast the direction changes across the screen, since the
// texture coordinates jump at cube edges and the GPU's own choice would show seams.
const fragmentShader = /* glsl */ `
uniform samplerCube map;
uniform float size;
uniform vec3 back;
varying vec3 d;
varying vec3 n;
void main() {
  // Gentle shading, so the folds and the globe's curve show without greying the sea much.
  float light = .86 + .18 * max(0., dot(normalize(n), normalize(vec3(-.3, .45, .85))));
  vec3 e = max(abs(dFdx(d)), abs(dFdy(d)));
  float lod = max(0., log2(max(e.x, max(e.y, e.z)) * size) - .3);
  vec3 c = gl_FrontFacing ? textureLod(map, vec3(d.x, d.z, -d.y), lod).rgb : back;
  gl_FragColor = vec4(min(c * light, 1.), 1.);
}`;

export class Skin {
  readonly texture = new CubeTexture();
  readonly material: ShaderMaterial;
  private readonly uniforms = {
    map: { value: this.texture },
    size: { value: 1024 },
    /** Turns the mesh's directions into the world's, for maps centred off Greenwich. */
    rot: { value: new Matrix3() },
    back: { value: new Color() }
  };
  private job = 0;

  constructor(private readonly anisotropy: number) {
    this.material = new ShaderMaterial({
      side: DoubleSide,
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader
    });
  }

  /** Turns the texture about the pole, so longitude 0 on the mesh is `meridian` radians. */
  setMeridian(meridian: number) {
    const c = Math.cos(meridian);
    const s = Math.sin(meridian);
    this.uniforms.rot.value.set(c, -s, 0, s, c, 0, 0, 0, 1);
  }

  resetRotation() {
    this.uniforms.rot.value.identity();
  }

  /**
   * Draws the world onto the cube, a face at a time so the page stays responsive. If it's
   * called again before it finishes, the earlier call gives up and resolves false.
   */
  async paint(size: number, includeNewZealand: boolean, palette: MapPalette): Promise<boolean> {
    const me = ++this.job;
    const topo = world as unknown as Topology<{
      countries: GeometryCollection;
      land: GeometryCollection;
    }>;
    const countries = topo.objects.countries;
    const kept: GeometryCollection = {
      ...countries,
      geometries: countries.geometries.filter(
        (g) => includeNewZealand || String(g.id) !== NEW_ZEALAND
      )
    };
    const land = includeNewZealand
      ? feature(topo, topo.objects.land)
      : merge(topo, kept.geometries as Parameters<typeof merge>[1]);
    const borders = mesh(topo, kept, (a, b) => a !== b);
    const graticule = geoGraticule().step([15, 15])();
    const lineScale = size / 2048;
    this.uniforms.size.value = size / 2;

    // Rotations that put each cube face in the middle of a gnomonic projection.
    const faces = [
      [0, 0, 0],
      [180, 0, 0],
      [90, -90, 0],
      [90, 90, 0],
      [90, 0, 0],
      [-90, 0, 0]
    ] as const;
    const canvases: HTMLCanvasElement[] = [];
    for (const rotation of faces) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const g = canvas.getContext('2d')!;
      const path = geoPath(
        geoGnomonic()
          .rotate([...rotation])
          .scale(size / 2)
          .translate([size / 2, size / 2])
          .clipAngle(58)
          .precision(0.2),
        g
      );
      g.lineJoin = 'round';
      g.fillStyle = palette.sea;
      g.fillRect(0, 0, size, size);
      const stroke = (o: Parameters<typeof path>[0], colour: string, width: number) => {
        g.beginPath();
        path(o);
        g.strokeStyle = colour;
        g.lineWidth = width * lineScale;
        g.stroke();
      };
      stroke(graticule, palette.graticule, 1.6);
      g.beginPath();
      path(land);
      g.fillStyle = palette.land;
      g.fill();
      stroke(borders, palette.border, 1.3);
      canvases.push(canvas);
      await new Promise((r) => setTimeout(r));
      if (me !== this.job) return false;
    }
    this.texture.images = canvases;
    this.uniforms.back.value.setStyle(palette.back, LinearSRGBColorSpace);
    this.texture.generateMipmaps = true;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.anisotropy = this.anisotropy;
    this.texture.needsUpdate = true;
    return true;
  }
}
