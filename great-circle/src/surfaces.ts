// The meshes the map is drawn on, as points on the sphere. The renderer moves these points
// every frame as the globe unfolds; each point keeps its direction, so its texture stays put.

import { NETS, faceWeights, type NetKey, type OnPiece } from './nets';
import { cross, dot, mix, near, normalize, type Vec3 } from './vec';

export interface SolidPoint {
  d: Vec3;
  pin: OnPiece;
}

export interface SolidSurface {
  points: SolidPoint[];
  triangles: number[];
  /** The pieces' corners: enough to find the map's bounds. */
  corners: number[];
  /** Short segments along the polyhedron's edges, drawn as fold lines. */
  creases: [SolidPoint, SolidPoint][];
}

/** Each piece of the net, cut into n × n little triangles. */
export function tessellate(netKey: NetKey, n: number): SolidSurface {
  const pieces = NETS[netKey].pieces;
  const perPiece = ((n + 1) * (n + 2)) / 2;
  const points: SolidPoint[] = [];
  const triangles: number[] = [];
  const corners: number[] = [];
  pieces.forEach((p, i) => {
    const [s0, s1, s2] = p.corners;
    const at = (a: number, b: number) => i * perPiece + a * (n + 1) - (a * (a - 1)) / 2 + b;
    const facingOut = dot(cross(s0, s1), s2) > 0;
    const triangle = (a: number, b: number, c: number) =>
      facingOut ? triangles.push(a, b, c) : triangles.push(a, c, b);
    for (let a = 0; a <= n; a++)
      for (let b = 0; b <= n - a; b++) {
        const c = n - a - b;
        const d = normalize([
          a * s0[0] + b * s1[0] + c * s2[0],
          a * s0[1] + b * s1[1] + c * s2[1],
          a * s0[2] + b * s1[2] + c * s2[2]
        ]);
        if (a === n || b === n || c === n) corners.push(points.length);
        points.push({ d, pin: { piece: i, weights: faceWeights(d, p) } });
        if (a < n && b < n - a) {
          triangle(at(a + 1, b), at(a, b + 1), at(a, b));
          if (b < n - a - 1) triangle(at(a + 1, b), at(a + 1, b + 1), at(a, b + 1));
        }
      }
  });

  // Fold lines go along every edge except those between pieces cut from the same face.
  const creases: [SolidPoint, SolidPoint][] = [];
  pieces.forEach((p, i) => {
    for (let k = 0; k < 3; k++) {
      const a = p.corners[k]!;
      const b = p.corners[(k + 1) % 3]!;
      const inside = pieces.some(
        (q, j) =>
          j !== i &&
          q.face.every((v) => p.face.includes(v)) &&
          q.corners.some((s) => near(s, a)) &&
          q.corners.some((s) => near(s, b))
      );
      if (inside) continue;
      const at = (f: number): SolidPoint => {
        const d = normalize([mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)]);
        return { d, pin: { piece: i, weights: faceWeights(d, p) } };
      };
      for (let m = 0; m < 10; m++) creases.push([at(m / 10), at((m + 1) / 10)]);
    }
  });
  return { points, triangles, corners, creases };
}

export interface SheetPoint {
  /** Radians east of the map's central meridian. */
  lon: number;
  /** Radians. */
  lat: number;
  d: Vec3;
}

/** A grid of longitude and latitude covering the whole world, centred on longitude 0. */
export function sheetGrid(nx: number, ny: number) {
  const points: SheetPoint[] = [];
  const triangles: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const lon = (i / nx - 0.5) * 2 * Math.PI;
      const lat = (j / ny - 0.5) * Math.PI;
      points.push({
        lon,
        lat,
        d: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
      });
      if (i < nx && j < ny) {
        const a = j * (nx + 1) + i;
        const c = a + nx + 1;
        triangles.push(a, a + 1, c + 1, a, c + 1, c);
      }
    }
  return { points, triangles };
}
