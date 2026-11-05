import { fmtDate, fmtTime, nthSunday, utc, zoneInfo } from './time';
import { ORDER, ZONES, Zone, andList, zonePath } from './zones';

const params = new URLSearchParams(location.search);
const zoneKey = ORDER.find((k) => k === document.documentElement.dataset.zone) ?? 'pacific';

function url(changes: Record<string, string | null>, path = location.pathname): string {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) p.delete(k);
    else p.set(k, v);
  }
  const s = p.toString();
  return path + (s ? '?' + s : '');
}

function renderTestBar(current: string, zone: Zone) {
  const bar = document.createElement('nav');
  bar.className = 'testbar';
  bar.setAttribute('aria-label', 'Test modes');
  const modes = [
    ['dst', url({ test: 'dst', at: null }), zone.dst + ' (July 15)'],
    ['std', url({ test: 'std', at: null }), zone.std + ' (December 10)'],
    ['fallback', url({ test: 'fallback', at: null }), 'Script fails'],
    ['live', url({ test: null, at: null }), 'Live']
  ] as const;
  const zones = ORDER.map(
    (k) => [k, url({ test: current || null }, zonePath(k)), ZONES[k].name] as const
  );
  const links = (items: readonly (readonly [string, string, string])[], active: string) =>
    items
      .map(
        ([key, href, label]) =>
          `<a href="${href}"${key === active ? ' aria-current="page"' : ''}>${label}</a>`
      )
      .join('');
  bar.innerHTML =
    '<span>Test mode:</span>' +
    links(modes, current) +
    '<span>Zone:</span>' +
    links(zones, zoneKey);
  document.body.insertBefore(bar, document.body.firstChild);
}

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing element: ' + id);
  return el;
}

function relation(a: number, b: number, aName: string, bName: string): string {
  if (a === b) return aName + ' and ' + bName + ' show the same time';
  return aName + ' is an hour ' + (a > b ? 'ahead of ' : 'behind ') + bName;
}

function render(now: Date, zone: Zone) {
  const z = zoneInfo(now, zone);
  const dstStart = nthSunday(z.dst || z.month < 11 ? z.year : z.year + 1, 2, 2);
  const dstEnd = nthSunday(dstStart.getUTCFullYear(), 10, 1);
  const dstOff = zone.stdOff + 1;
  const end = z.dst ? dstEnd : dstStart;
  const current = z.dst ? zone.dst : zone.std;

  $('headline').textContent = z.dst
    ? 'It isn’t ' + zone.std + ' right now.'
    : zone.std + ' is only right until ' + fmtDate(dstStart, false) + '.';

  $('lede').textContent = z.dst
    ? `From ${fmtDate(dstStart, false)} to ${fmtDate(dstEnd, true)}, ${andList(zone.where)} are on ${zone.name} Daylight Time, ${utc(dstOff)}. ${zone.std} means ${utc(zone.stdOff)}, so “3 pm ${zone.std}” is actually 4 pm there.`
    : `${andList(zone.where)} are on ${zone.name} Standard Time for now, but from ${fmtDate(dstStart, false)} to ${fmtDate(dstEnd, false)} they’re on ${zone.name} Daylight Time, ${utc(dstOff)}. “3 pm ${zone.std}” in that stretch is actually 4 pm there.`;

  $('mainTime').textContent = fmtTime(now, zone.tz);
  $('mainZone').textContent = current + ' (' + utc(z.off) + ')';
  $('excTime').textContent = fmtTime(new Date(now.getTime() + zone.exc.off * 3600e3), 'UTC');

  const nextOff = z.dst ? zone.stdOff : dstOff;
  $('next').textContent =
    (z.dst
      ? 'Clocks fall back to ' + zone.std + ' at 2 am on Sunday, ' + fmtDate(end, true) + '. '
      : 'Clocks spring forward to ' + zone.dst + ' at 2 am on Sunday, ' + fmtDate(end, true) + '. ') +
    'After that, ' +
    relation(zone.exc.off, nextOff, zone.exc.short, zone.city) +
    '.';

  $('offsetExample').textContent = '3 pm ' + utc(z.off);
  $('clockSection').hidden = false;
}

function main() {
  const zone = ZONES[zoneKey]
  // Test modes: ?test=pdt (or dst), ?test=pst (or std), ?test=fallback, or ?at=<ISO date/time>
  let test = (params.get('test') ?? '').toLowerCase();
  const at = params.get('at');
  let fixedNow: Date = new Date()
  if (test === 'pdt' || test === 'dst' || test === zone.dst.toLowerCase()) {
    test = 'dst';
    fixedNow = new Date('2026-07-15T19:00:00Z');
  } else if (test === 'pst' || test === 'std' || test === zone.std.toLowerCase()) {
    test = 'std';
    fixedNow = new Date('2026-12-10T20:00:00Z');
  } else if (at && !isNaN(new Date(at).getTime())) {
    fixedNow = new Date(at);
  }

  if (test || at) renderTestBar(test, zone);

  // test=fallback simulates the script failing: leave the page's static copy exactly as served.
  if (test !== 'fallback') {
    try {
      render(fixedNow, zone);
      if (!fixedNow) setInterval(render, 15000);
    } catch {
      // Static copy in index.html still reads correctly.
    }
  }
}

main()