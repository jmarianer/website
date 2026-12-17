import { Geodesic } from 'geographiclib-geodesic';
import { findPlace, type Place } from './airports';
import { add, clamp, dirOf, latOf, length, lonOf, normalize, type Vec3 } from './vec';

export const UNITS = { km: 1000, mi: 1609.344, nm: 1852 } as const;
export type Unit = keyof typeof UNITS;
export const isUnit = (s: unknown): s is Unit => typeof s === 'string' && s in UNITS;

/** A range ring: everywhere `radius` metres from `centre`. */
export interface Ring {
  centre: Place;
  radius: number;
}

export interface Route {
  /** Each path is a chain of places joined by hyphens. */
  paths: Place[][];
  rings: Ring[];
  /** Pieces of the text that aren't a place or a ring. */
  bad: string[];
}

const RING = /^\s*(\d+(?:\.\d+)?)\s*(km|mi|nm)?\s*@(.*)$/i;

/**
 * Reads text such as "VIE-NRT-TLV, 5000nm@VIE". Commas, semicolons and new lines separate
 * paths and rings; hyphens and dashes separate the stops of a path. A ring with no unit
 * uses `unit`.
 */
export function parseRoute(text: string, unit: Unit): Route {
  const route: Route = { paths: [], rings: [], bad: [] };
  for (const part of text.split(/[,;\n]/)) {
    if (!part.trim()) continue;
    const ring = RING.exec(part);
    if (ring) {
      const [, distance = '', ringUnit = unit, where = ''] = ring;
      const radius = Number(distance) * UNITS[ringUnit.toLowerCase() as Unit];
      const centre = findPlace(where);
      if (!centre) route.bad.push(where.trim());
      else if (radius > 0 && radius < 2e7) route.rings.push({ centre, radius });
      else route.bad.push(part.trim());
      continue;
    }
    const stops: Place[] = [];
    for (const piece of part.split(/[-–—]/)) {
      if (!piece.trim()) continue;
      const place = findPlace(piece);
      if (place) stops.push(place);
      else route.bad.push(piece.trim());
    }
    if (stops.length) route.paths.push(stops);
  }
  return route;
}

/** A point along a drawn line, in degrees. */
export interface LonLat {
  lon: number;
  lat: number;
}

export interface Leg {
  from: Place;
  to: Place;
  /** Metres along the WGS84 ellipsoid. */
  distance: number;
  /** Initial true heading in degrees, 0 to 359. */
  heading: number;
  /** The shortest path, close enough together to draw as straight segments. */
  points: LonLat[];
}

/** How far apart to put the points drawn along a leg, in metres. */
const STEP = 45e3;

const WGS84 = Geodesic.WGS84;

/** The shortest path between two places, or null if they are (nearly) the same place. */
export function legBetween(from: Place, to: Place): Leg | null {
  const line = WGS84.InverseLine(from.lat, from.lon, to.lat, to.lon);
  const distance = line.s13;
  if (!(distance > 1)) return null;
  const n = Math.max(2, Math.ceil(distance / STEP));
  const points: LonLat[] = [];
  for (let i = 0; i <= n; i++) {
    const p = line.Position((distance * i) / n);
    points.push({ lon: p.lon2 ?? NaN, lat: p.lat2 ?? NaN });
  }
  return { from, to, distance, heading: Math.round((line.azi1 + 360) % 360) % 360, points };
}

/** The circle of points `ring.radius` from its centre, one per degree of heading. */
export function ringPoints(ring: Ring): LonLat[] {
  const points: LonLat[] = [];
  for (let azimuth = 0; azimuth <= 360; azimuth++) {
    const p = WGS84.Direct(ring.centre.lat, ring.centre.lon, azimuth, ring.radius);
    points.push({ lon: p.lon2 ?? NaN, lat: p.lat2 ?? NaN });
  }
  return points;
}

/** Everything that gets drawn and listed for a route. */
export interface Plot {
  route: Route;
  /** Legs, path by path; a path of one place has none. */
  legs: Leg[][];
  rings: { ring: Ring; points: LonLat[] }[];
  /** Every place to label, once each. */
  places: Place[];
  /** Where to turn the globe to show the whole route, if it has a clear middle. */
  centre: LonLat | null;
}

export function plotRoute(route: Route): Plot {
  const places = new Map<string, Place>();
  const mark = (p: Place) => {
    const key = p.code + p.lat;
    if (!places.has(key)) places.set(key, p);
  };
  // The centre is the average direction of every stop and every leg's midpoint.
  let sum: Vec3 = [0, 0, 0];
  const legs = route.paths.map((stops) => {
    const out: Leg[] = [];
    for (const p of stops) {
      mark(p);
      sum = add(sum, dirOf(p.lon, p.lat));
    }
    for (let i = 1; i < stops.length; i++) {
      const leg = legBetween(stops[i - 1]!, stops[i]!);
      if (!leg) continue;
      const mid = leg.points[leg.points.length >> 1]!;
      sum = add(sum, dirOf(mid.lon, mid.lat));
      out.push(leg);
    }
    return out;
  });
  const rings = route.rings.map((ring) => {
    mark(ring.centre);
    sum = add(sum, dirOf(ring.centre.lon, ring.centre.lat));
    return { ring, points: ringPoints(ring) };
  });
  let centre: LonLat | null = null;
  if (length(sum) > 0.05) {
    const v = normalize(sum);
    centre = { lon: lonOf(v), lat: clamp(latOf(v), -50, 50) };
  }
  return { route, legs, rings, places: [...places.values()], centre };
}
