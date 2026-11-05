import type { Zone } from './zones';

export function utc(off: number): string {
  return 'UTC' + (off < 0 ? '−' : '+') + Math.abs(off);
}

export function nthSunday(year: number, month: number, n: number): Date {
  const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const day = 1 + ((7 - firstDow) % 7) + 7 * (n - 1);
  return new Date(Date.UTC(year, month, day, 12));
}

export function fmtDate(d: Date, withYear: boolean): string {
  const o: Intl.DateTimeFormatOptions = { timeZone: 'UTC', month: 'long', day: 'numeric' };
  if (withYear) o.year = 'numeric';
  return d.toLocaleDateString('en-US', o);
}

export function fmtTime(d: Date, tz: string): string {
  return d
    .toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })
    .replace('AM', 'am')
    .replace('PM', 'pm');
}

export function zoneInfo(now: Date, zone: Zone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone.tz,
    year: 'numeric',
    month: 'numeric',
    timeZoneName: 'shortOffset'
  }).formatToParts(now);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((x) => x.type === t)?.value ?? '';
  const m = /GMT([+-]\d+)/.exec(get('timeZoneName'));
  const off = Number(m?.[1] ?? zone.stdOff);
  return { year: Number(get('year')), month: Number(get('month')), off, dst: off !== zone.stdOff };
}
