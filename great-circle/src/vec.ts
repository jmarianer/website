// Small vector helpers for the sphere maths. Points on the sphere are unit vectors with
// x towards (0°, 0°), y towards (0°, 90°E) and z towards the North Pole.

export type Vec3 = readonly [number, number, number];

export const DEG = Math.PI / 180;

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);

export const normalize = (a: Vec3): Vec3 => scale(a, 1 / length(a));

/** Whether two points are the same, allowing for rounding in the net data. */
export const near = (a: Vec3, b: Vec3) => length(sub(a, b)) < 1e-4;

export function dirOf(lonDeg: number, latDeg: number): Vec3 {
  const c = Math.cos(latDeg * DEG);
  return [c * Math.cos(lonDeg * DEG), c * Math.sin(lonDeg * DEG), Math.sin(latDeg * DEG)];
}

export const lonOf = (d: Vec3) => Math.atan2(d[1], d[0]) / DEG;
export const latOf = (d: Vec3) => Math.asin(d[2]) / DEG;

/** An angle in radians, brought into [-π, π]. */
export const wrapAngle = (x: number) => x - 2 * Math.PI * Math.round(x / (2 * Math.PI));

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Hermite ease from 0 to 1 as t goes from 0 to 1; flat outside that range. */
export function smoothstep(t: number) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}
