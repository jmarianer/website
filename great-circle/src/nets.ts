// The polyhedra the globe unfolds into, and how points on the sphere land on their faces.
//
// nets.json has two nets. "ico" is Fuller's icosahedron, cut into 24 pieces (a few faces are
// split so the cuts avoid land), with two flat layouts: "dy" (Fuller's Dymaxion map, land
// joined) and "oc" (the same pieces around Antarctica, oceans joined). "but" is Waterman's
// polyhedron in 72 pieces with one layout, "bf" (the butterfly).

import { Box3, Matrix4, Vector3 } from 'three';
import data from './data/nets.json';
import { cross, dot, latOf, lonOf, near, normalize, sub, type Vec3 } from './vec';

export type NetKey = 'ico' | 'but';
export type LayoutKey = 'dy' | 'oc' | 'bf';
type Flat = readonly [number, number];
type Three<T> = readonly [T, T, T];

interface RawPiece {
  t: number[];
  s: number[][];
  lin?: number;
  dy?: number[][];
  oc?: number[][];
  bf?: number[][];
}

export interface Piece {
  /** The polyhedron face this piece is cut from, as indices into the net's vertices. */
  face: Three<number>;
  /** The piece's own corners on the sphere. */
  corners: Three<Vec3>;
  /** Where the face's corners go in each flat layout of this net. */
  flat: Partial<Record<LayoutKey, Three<Flat>>>;
  /** Waterman faces use plain central projection; Dymaxion faces use Fuller's. */
  gnomonic: boolean;
  /** dot(d, planes[k]) is proportional to the central-projection weight of face corner k. */
  planes: Three<Vec3>;
  /** Inward normals of the piece's three edges, for telling which piece holds a point. */
  edges: Three<Vec3>;
}

export interface Net {
  vertices: readonly Vec3[];
  pieces: readonly Piece[];
}

const three = <T>(a: readonly T[]): Three<T> => [a[0]!, a[1]!, a[2]!];
const vec = (a: readonly number[]): Vec3 => [a[0]!, a[1]!, a[2]!];
const flat = (a: readonly number[]): Flat => [a[0]!, a[1]!];

function readNet(raw: { V: number[][]; pieces: RawPiece[] }): Net {
  const vertices = raw.V.map(vec);
  const pieces = raw.pieces.map((p): Piece => {
    const face = three(p.t);
    const [a, b, c] = face.map((i) => vertices[i]!) as unknown as Three<Vec3>;
    const corners = three(p.s.map(vec));
    // Corners listed clockwise get their edge normals flipped so they all point inwards.
    const sign = dot(cross(corners[0], corners[1]), corners[2]) > 0 ? 1 : -1;
    const edges = three(
      [0, 1, 2].map((k) => {
        const e = cross(corners[k]!, corners[(k + 1) % 3]!);
        return [e[0] * sign, e[1] * sign, e[2] * sign] as Vec3;
      })
    );
    const flatOf: Piece['flat'] = {};
    for (const key of ['dy', 'oc', 'bf'] as const) {
      const f = p[key];
      if (f) flatOf[key] = three(f.map(flat));
    }
    return {
      face,
      corners,
      flat: flatOf,
      gnomonic: Boolean(p.lin),
      planes: [cross(b, c), cross(c, a), cross(a, b)],
      edges
    };
  });
  return { vertices, pieces };
}

export const NETS: Record<NetKey, Net> = {
  ico: readNet(data.ico),
  but: readNet(data.but)
};

export const LAYOUT_NET: Record<LayoutKey, NetKey> = { dy: 'ico', oc: 'ico', bf: 'but' };

// Half the angle an icosahedron edge subtends at the centre.
const HALF_EDGE = Math.atan(2) / 2;
const TAN_EDGE = 2 * Math.tan(HALF_EDGE);

/**
 * Where a point lands on a piece's flat face, as weights on the face's three corners. Waterman
 * faces use central projection; Dymaxion faces use Fuller's transformation in R. W. Gray's
 * form, which keeps shapes truer than central projection does near the face corners.
 */
export function faceWeights(d: Vec3, piece: Piece): Vec3 {
  const x = piece.planes.map((n) => dot(d, n));
  const s = x[0]! + x[1]! + x[2]!;
  if (piece.gnomonic) return [x[0]! / s, x[1]! / s, x[2]! / s];
  const a = x.map((v) => Math.atan(TAN_EDGE * (v / s - 0.5)));
  const m = a[0]! + a[1]! + a[2]!;
  const w = (v: number) => 1 / 3 + (3 * v - m) / (6 * HALF_EDGE);
  return [w(a[0]!), w(a[1]!), w(a[2]!)];
}

/** The piece that holds a point: the one it is furthest inside. */
export function pieceOf(d: Vec3, pieces: readonly Piece[]): number {
  let best = -Infinity;
  let found = 0;
  pieces.forEach((p, i) => {
    const inside = Math.min(dot(d, p.edges[0]), dot(d, p.edges[1]), dot(d, p.edges[2]));
    if (inside > best) {
      best = inside;
      found = i;
    }
  });
  return found;
}

/** A point pinned to one piece of a net. */
export interface OnPiece {
  piece: number;
  weights: Vec3;
}

export function pinTo(net: Net, d: Vec3, decider: Vec3 = d): OnPiece {
  const piece = pieceOf(decider, net.pieces);
  return { piece, weights: faceWeights(d, net.pieces[piece]!) };
}

/**
 * One flat layout of a net, and how it folds up into its polyhedron. Pieces hinge on the
 * edges they share with their parent in a tree rooted at the piece nearest the middle of
 * the map; pose(0) is the flat map and pose(1) the closed polyhedron.
 */
export class Layout {
  readonly netKey: NetKey;
  readonly net: Net;
  /** The middle of the root piece's face, in degrees: where to look when unfolding. */
  readonly site: { lon: number; lat: number };
  /** Where each piece's face corners are in the current pose. */
  readonly corners: Vector3[][];
  /** Each piece's outward normal in the current pose. */
  readonly normals: Vector3[];
  /** The middle of the flat map. */
  readonly flatMiddle: Vector3;
  /** The middle of the closed polyhedron. */
  readonly solidMiddle: Vector3;
  /** Turns a direction on the sphere into the matching direction on the closed polyhedron. */
  readonly sphereToSolid: Matrix4;
  /** How far, at worst, the closed polyhedron's corners are from where they should be. */
  readonly foldError: number;

  private readonly hinges: {
    piece: number;
    parent: number;
    angle: number;
    at: Vector3;
    axis: Vector3;
  }[];
  private readonly faceCorners: Vector3[][];
  private readonly matrices: Matrix4[];

  constructor(key: LayoutKey) {
    this.netKey = LAYOUT_NET[key];
    const net = (this.net = NETS[this.netKey]);
    const { pieces, vertices } = net;
    const faceFlat = (p: Piece) => p.flat[key]!;
    const flatAt = (i: number, w: Vec3): Flat => {
      const f = faceFlat(pieces[i]!);
      return [
        w[0] * f[0][0] + w[1] * f[1][0] + w[2] * f[2][0],
        w[0] * f[0][1] + w[1] * f[1][1] + w[2] * f[2][1]
      ];
    };
    const centroid: Vec3 = [1 / 3, 1 / 3, 1 / 3];
    // Each piece's own corners on the flat map.
    const pieceFlat = pieces.map((p, i) => p.corners.map((s) => flatAt(i, faceWeights(s, p))));
    // Each piece's face's outward normal.
    const faceNormal = pieces.map((p) => {
      const [a, b, c] = p.face.map((v) => vertices[v]!) as unknown as Three<Vec3>;
      const n = normalize(cross(sub(b, a), sub(c, a)));
      return dot(n, a) < 0 ? ([-n[0], -n[1], -n[2]] as Vec3) : n;
    });
    // The two corners of piece i that it shares with piece j, both on the sphere and on the map.
    const sharedEdge = (i: number, j: number) => {
      const h = [0, 1, 2].filter((a) =>
        [0, 1, 2].some(
          (b) =>
            near(pieces[i]!.corners[a]!, pieces[j]!.corners[b]!) &&
            Math.hypot(
              pieceFlat[i]![a]![0] - pieceFlat[j]![b]![0],
              pieceFlat[i]![a]![1] - pieceFlat[j]![b]![1]
            ) < 1e-4
        )
      );
      return h.length === 2 ? (h as [number, number]) : null;
    };

    const bounds = new Box3();
    for (const c of pieceFlat.flat()) bounds.expandByPoint(new Vector3(c[0], c[1], 0));
    this.flatMiddle = bounds.getCenter(new Vector3());

    // The root is the piece nearest the middle of the map that holds its face's middle.
    let root = 0;
    let rootDistance = Infinity;
    pieces.forEach((_, i) => {
      const c = flatAt(i, centroid);
      const d = Math.hypot(c[0] - this.flatMiddle.x, c[1] - this.flatMiddle.y);
      if (pieceOf(faceNormal[i]!, pieces) === i && d < rootDistance) {
        rootDistance = d;
        root = i;
      }
    });
    this.site = { lon: lonOf(faceNormal[root]!), lat: latOf(faceNormal[root]!) };

    // Breadth first from the root, joining pieces of the same face before folding across edges.
    this.hinges = [{ piece: root, parent: -1, angle: 0, at: new Vector3(), axis: new Vector3() }];
    const seen = new Set([root]);
    for (let k = 0; k < this.hinges.length; k++) {
      const parent = this.hinges[k]!.piece;
      for (const folds of [false, true]) {
        pieces.forEach((_, j) => {
          if (seen.has(j)) return;
          const h = sharedEdge(j, parent);
          const angle = Math.acos(Math.min(1, dot(faceNormal[j]!, faceNormal[parent]!)));
          if (!h || angle > 1e-3 !== folds) return;
          seen.add(j);
          const at = new Vector3(...pieceFlat[j]![h[0]]!, 0);
          const axis = new Vector3(...pieceFlat[j]![h[1]]!, 0).sub(at).normalize();
          const inward = new Vector3(...flatAt(j, centroid), 0).sub(at);
          // Fold the piece up out of the map, towards the viewer.
          if (new Vector3().crossVectors(axis, inward).z > 0) axis.negate();
          this.hinges.push({ piece: j, parent, angle: folds ? angle : 0, at, axis });
        });
      }
    }
    if (seen.size !== pieces.length) throw new Error(`Layout ${key} leaves pieces unattached`);

    this.matrices = pieces.map(() => new Matrix4());
    this.faceCorners = pieces.map((p) => faceFlat(p).map((c) => new Vector3(c[0], c[1], 0)));
    this.corners = pieces.map(() => [new Vector3(), new Vector3(), new Vector3()]);
    this.normals = pieces.map(() => new Vector3());

    // Close it up to see where the polyhedron's corners end up, and so how to turn the sphere
    // to match.
    this.pose(1);
    const folded = new Map<number, Vector3>();
    pieces.forEach((p, i) => p.face.forEach((v, z) => folded.set(v, this.corners[i]![z]!.clone())));
    this.solidMiddle = [...folded.values()]
      .reduce((s, x) => s.add(x), new Vector3())
      .divideScalar(folded.size);
    const t = pieces[0]!.face;
    const onSphere = new Matrix4().makeBasis(
      ...(t.map((v) => new Vector3(...vertices[v]!)) as unknown as Three<Vector3>)
    );
    const onSolid = new Matrix4().makeBasis(
      ...(t.map((v) =>
        folded.get(v)!.clone().sub(this.solidMiddle).normalize()
      ) as unknown as Three<Vector3>)
    );
    this.sphereToSolid = onSolid.multiply(onSphere.invert());
    this.foldError = Math.max(
      ...pieces.flatMap((p, i) =>
        p.face.map((v, z) =>
          this.corners[i]![z]!.clone()
            .sub(this.solidMiddle)
            .normalize()
            .distanceTo(new Vector3(...vertices[v]!).applyMatrix4(this.sphereToSolid))
        )
      )
    );
  }

  /** Folds the map up: 0 is flat, 1 is closed. Updates corners and normals. */
  pose(k: number) {
    const shift = new Matrix4();
    const turn = new Matrix4();
    for (const h of this.hinges) {
      const m = this.matrices[h.piece]!;
      if (h.parent < 0) m.identity();
      else
        m.copy(this.matrices[h.parent]!)
          .multiply(shift.makeTranslation(h.at.x, h.at.y, 0))
          .multiply(turn.makeRotationAxis(h.axis, h.angle * k))
          .multiply(shift.makeTranslation(-h.at.x, -h.at.y, 0));
      for (let z = 0; z < 3; z++)
        this.corners[h.piece]![z]!.copy(this.faceCorners[h.piece]![z]!).applyMatrix4(m);
      this.normals[h.piece]!.set(0, 0, 1).transformDirection(m);
    }
  }
}
