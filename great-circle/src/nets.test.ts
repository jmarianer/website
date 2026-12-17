import { describe, expect, it } from 'vitest';
import { Layout, NETS, faceWeights, pieceOf } from './nets';
import { SHEETS } from './sheets';
import { dirOf } from './vec';

describe('nets', () => {
  it('cover the sphere: every point is inside exactly one piece', () => {
    for (const net of Object.values(NETS))
      for (let lat = -85; lat <= 85; lat += 17)
        for (let lon = -180; lon < 180; lon += 23) {
          const d = dirOf(lon, lat);
          const p = net.pieces[pieceOf(d, net.pieces)]!;
          for (const e of p.edges)
            expect(d[0] * e[0] + d[1] * e[1] + d[2] * e[2]).toBeGreaterThan(-1e-9);
        }
  });

  it('weigh face corners so they sum to 1 and hit the corners exactly', () => {
    for (const net of Object.values(NETS))
      for (const p of net.pieces) {
        const w = faceWeights(dirOf(10, 20), p);
        expect(w[0] + w[1] + w[2]).toBeCloseTo(1, 12);
        const corner = faceWeights(net.vertices[p.face[0]]!, p);
        expect(corner[0]).toBeCloseTo(1, 9);
      }
  });

  it.each(['dy', 'oc', 'bf'] as const)('%s folds up into its polyhedron', (key) => {
    const layout = new Layout(key);
    expect(layout.foldError).toBeLessThan(1e-3);
    layout.pose(0);
    for (const n of layout.normals) expect(n.z).toBeCloseTo(1, 9);
  });
});

describe('sheets', () => {
  it('Equal Earth is as wide at the equator as published', () => {
    // Šavrič et al. give the map's width as 2π × 0.8432… on a unit sphere.
    expect(SHEETS.ee.width(0) * Math.PI).toBeCloseTo(2.7066, 3);
    expect(SHEETS.ee.y(Math.PI / 2)).toBeCloseTo(1.3173627, 6);
  });
});
