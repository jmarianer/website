// The maps that unroll from the globe like a sheet: a cylinder of longitude and latitude
// that flattens out and then takes on the projection's shape.

import { DEG } from './vec';

export type SheetKey = 'ee' | 'merc';

export interface Sheet {
  /** How wide a parallel at latitude f (radians) is, relative to the equator on a sphere of radius 1. */
  width(f: number): number;
  /** How far up the map latitude f (radians) is, on a sphere of radius 1. */
  y(f: number): number;
}

/** Mercator runs off to infinity at the poles, so it stops here. */
export const MERCATOR_SOUTH = -80 * DEG;
export const MERCATOR_NORTH = 84 * DEG;

const mercatorY = (f: number) =>
  Math.log(Math.tan(Math.PI / 4 + Math.max(MERCATOR_SOUTH, Math.min(MERCATOR_NORTH, f)) / 2));

// Equal Earth (Šavrič, Patterson and Jenny, 2018), with the published polynomial coefficients.
const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;
const equalEarthParam = (f: number) => Math.asin((Math.sqrt(3) / 2) * Math.sin(f));

export const SHEETS: Record<SheetKey, Sheet> = {
  merc: { width: () => 1, y: mercatorY },
  ee: {
    width(f) {
      const t = equalEarthParam(f);
      const t2 = t * t;
      const t6 = t2 * t2 * t2;
      return (
        (2 * Math.sqrt(3) * Math.cos(t)) / (3 * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)))
      );
    },
    y(f) {
      const t = equalEarthParam(f);
      const t2 = t * t;
      const t6 = t2 * t2 * t2;
      return t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
    }
  }
};

export const isSheet = (key: string): key is SheetKey => key in SHEETS;
