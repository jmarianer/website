import './style.css';
import { countryName, findPlace, searchAirports, type Place } from './airports';
import { MapView, canSpin, type Mode } from './render/map-view';
import type { MapPalette } from './render/skin';
import { UNITS, isUnit, parseRoute, plotRoute, type Route, type Unit } from './route';

const MODES: Record<Mode, string> = {
  globe: 'Drag to turn it, scroll or pinch to zoom.',
  dy: 'Fuller’s layout: the continents stay joined and the cuts fall in the oceans.',
  oc: 'Fuller’s triangles laid out around Antarctica instead, so the oceans stay joined.',
  ee: 'Every country keeps its true relative size. The UN General Assembly endorsed this map in September 2026.',
  bf: 'Waterman’s 14-sided solid, opened into a butterfly centred on 20° west. Antarctica is split between the wing tips.',
  merc: 'Shortest paths bow towards the poles here. Drag sideways to recentre the map.'
};
const isMode = (m: unknown): m is Mode => typeof m === 'string' && m in MODES;

const EXAMPLES = ['VIE-NRT-TLV-VIE', 'SYD-JNB-GRU-SCL-SYD', '2000nm@VIE'];
const STORAGE_KEY = 'great-circle';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = byId<HTMLInputElement>('q');
const tips = byId('tip');
const unitSelect = byId<HTMLSelectElement>('unit');
const spinBox = byId<HTMLInputElement>('spin');
const nzBox = byId<HTMLInputElement>('nz');
const legsBody = byId('legs');
const totalFoot = byId('sum');
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('#modes button')];

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const unit = (): Unit => (isUnit(unitSelect.value) ? unitSelect.value : 'km');
const formatDistance = (metres: number) =>
  Math.round(metres / UNITS[unit()]).toLocaleString('en-US') + ' ' + unit();

// ---------- settings, kept between visits

interface Settings {
  text?: string;
  mode?: Mode;
  unit?: Unit;
  spin?: boolean;
  nz?: boolean;
}

function readHash(): string {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return '';
  }
}

/** A route in the URL is only used if every part of it makes sense. */
const usable = (r: Route) => r.paths.length > 0 && r.bad.length === 0;

function loadSettings(): Settings {
  let s: Settings = {};
  try {
    s = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Settings;
  } catch {
    // Private browsing or a corrupt entry: start fresh.
  }
  const hash = readHash();
  if (hash && usable(parseRoute(hash, 'km'))) s.text = hash;
  return s;
}

let mode: Mode = 'globe';

function saveSettings() {
  const s: Settings = {
    text: input.value,
    mode,
    unit: unit(),
    spin: spinBox.checked,
    nz: nzBox.checked
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked; settings just won't persist.
  }
}

const saved = loadSettings();
if (isMode(saved.mode)) mode = saved.mode;
if (isUnit(saved.unit)) unitSelect.value = saved.unit;
spinBox.checked = saved.spin !== false && !reducedMotion;
nzBox.checked = saved.nz === true;

// ---------- the map

/** Reads the --map-* colours from style.css, resolved for the current light or dark theme. */
function readPalette(): MapPalette {
  const probe = document.createElement('span');
  probe.hidden = true;
  document.body.append(probe);
  const read = (name: string) => {
    probe.style.color = `var(--map-${name})`;
    return getComputedStyle(probe).color;
  };
  const palette: MapPalette = {
    sea: read('sea'),
    land: read('land'),
    graticule: read('graticule'),
    border: read('border'),
    back: read('back'),
    crease: read('crease'),
    route: read('route'),
    ring: read('ring')
  };
  probe.remove();
  return palette;
}

const NO_WEBGL = 'The map could not be drawn in this browser. It needs WebGL 2.';

/** Null if this browser can't draw it; the table of legs still works. */
let map: MapView | null = null;
try {
  map = new MapView(byId('stage'), {
    mode,
    reducedMotion,
    palette: readPalette(),
    includeNewZealand: nzBox.checked
  });
} catch (e) {
  console.error(e);
  byId('wait').textContent = NO_WEBGL;
}

// ---------- reading the input

let route: Route = { paths: [], rings: [], bad: [] };

const placeName = (p: Place) => p.city || p.name || '';

function plot(recentre = true) {
  route = parseRoute(input.value, unit());
  const plotted = plotRoute(route);
  const rows: string[] = [];
  let total = 0;
  let legCount = 0;
  route.paths.forEach((stops, i) => {
    for (const leg of plotted.legs[i]!) {
      const from = placeName(leg.from);
      const to = placeName(leg.to);
      rows.push(
        `<tr><td><b>${escape(leg.from.code)} – ${escape(leg.to.code)}</b>` +
          `<small>${escape(from)}${from && to ? ' to ' : ''}${escape(to)}</small></td>` +
          `<td>${String(leg.heading).padStart(3, '0')}°</td>` +
          `<td><b>${formatDistance(leg.distance)}</b></td></tr>`
      );
      total += leg.distance;
      legCount++;
    }
    const only = stops[0]!;
    if (stops.length === 1) {
      const about = [only.name, only.city, only.country && countryName(only.country)];
      rows.push(
        `<tr><td colspan="3"><b>${escape(only.code)}</b>` +
          `<small>${escape(about.filter(Boolean).join(', '))}</small></td></tr>`
      );
    }
  });
  for (const { ring } of plotted.rings) {
    rows.push(
      `<tr><td><b>Range from ${escape(ring.centre.code)}</b>` +
        `<small>${escape(placeName(ring.centre))}</small></td><td></td>` +
        `<td><b>${formatDistance(ring.radius)}</b></td></tr>`
    );
  }
  legsBody.innerHTML =
    rows.join('') || '<tr><td colspan="3">Type two airport codes to plot a route.</td></tr>';
  totalFoot.innerHTML =
    legCount > 1 ? `<tr><td colspan="2">Total</td><td>${formatDistance(total)}</td></tr>` : '';
  // What the card's summary line says, for when it's folded up.
  const ringCount = plotted.rings.length;
  byId('hint').textContent = [
    legCount && `${legCount} ${legCount === 1 ? 'leg' : 'legs'}`,
    legCount && formatDistance(total),
    ringCount && `${ringCount} ${ringCount === 1 ? 'ring' : 'rings'}`
  ]
    .filter(Boolean)
    .join(' · ');
  map?.show(plotted, recentre);

  // A plain route such as VIE-NRT-TLV goes in the URL, so it can be shared.
  const text = input.value.trim();
  if (
    route.paths.length === 1 &&
    !route.rings.length &&
    !route.bad.length &&
    /^[A-Za-z0-9]+(-[A-Za-z0-9]+)+$/.test(text) &&
    readHash() !== text
  ) {
    history.replaceState(null, '', '#' + text);
  }
  saveSettings();
}

/** Where the last place in the text starts. */
const lastPlaceStart = (s: string) =>
  Math.max(...[',', ';', '-', '–', '@'].map((c) => s.lastIndexOf(c))) + 1;

/** Suggests airports for what's being typed, or example routes when there's nothing to fix. */
function showTips() {
  const v = input.value;
  const last = v.slice(lastPlaceStart(v)).trim();
  let word = '';
  if (last && !findPlace(last) && !/^\d/.test(last)) word = last;
  else if (route.bad.length) word = route.bad[0]!;

  if (word) {
    const hits = searchAirports(word);
    tips.innerHTML = hits.length
      ? hits
          .map((a) => {
            const shortName = a.name.replace(/ (International )?Airport$/, '');
            const extra = a.city && !a.name.startsWith(a.city) ? ', ' + escape(shortName) : '';
            return `<button type="button" data-code="${escape(a.code)}"><b>${escape(a.code)}</b> ${escape(a.city || a.name)}${extra}</button>`;
          })
          .join('')
      : `<span>No airport found for “${escape(word)}”.</span>`;
    for (const b of tips.querySelectorAll<HTMLButtonElement>('button'))
      b.onclick = () => {
        const t = input.value;
        const k = t.lastIndexOf(word);
        input.value = t.slice(0, k) + b.dataset.code + t.slice(k + word.length);
        plot();
        showTips();
        input.focus();
      };
    return;
  }

  tips.innerHTML =
    '<span>Try</span>' +
    EXAMPLES.filter((x) => x !== v)
      .map((x) => `<button type="button" data-example="${x}">${x}</button>`)
      .join('');
  for (const b of tips.querySelectorAll<HTMLButtonElement>('button'))
    b.onclick = () => {
      input.value = b.dataset.example!;
      plot();
      showTips();
    };
}

function setMode(m: Mode) {
  mode = m;
  for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.m === m));
  byId('say').textContent = MODES[m];
  byId('rotate').hidden = !canSpin(m);
  map?.setMode(m);
  saveSettings();
}

// ---------- wiring

input.addEventListener('input', () => {
  plot();
  showTips();
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') tips.querySelector<HTMLButtonElement>('[data-code]')?.click();
});
unitSelect.addEventListener('change', () => plot(false));
nzBox.addEventListener('change', () => {
  saveSettings();
  void map?.setIncludeNewZealand(nzBox.checked);
});
spinBox.addEventListener('change', () => {
  map?.setSpin(spinBox.checked);
  saveSettings();
});
for (const b of modeButtons)
  b.addEventListener('click', () => {
    if (isMode(b.dataset.m)) setMode(b.dataset.m);
  });
byId('zi').addEventListener('click', () => map?.zoomBy(1.5));
byId('zo').addEventListener('click', () => map?.zoomBy(1 / 1.5));
addEventListener('hashchange', () => {
  const h = readHash();
  if (h && h !== input.value && usable(parseRoute(h, unit()))) {
    input.value = h;
    plot();
    showTips();
  }
});

map?.setSpin(spinBox.checked);
input.value = saved.text ?? EXAMPLES[0]!;
plot();
showTips();
map?.faceRoute();
setMode(mode);
// The legs start open where there's room for them beside the map, which keeps clear of them.
const card = byId<HTMLDetailsElement>('card');
card.open = innerWidth >= 700;
const fitBesideCard = () => map?.setInset(card.open ? card.offsetLeft + card.offsetWidth : 0);
card.addEventListener('toggle', fitBesideCard);
new ResizeObserver(fitBesideCard).observe(card);
fitBesideCard();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  void map?.setPalette(readPalette());
});
map
  ?.start()
  .then(() => byId('wait').remove())
  .catch((e: unknown) => {
    console.error(e);
    byId('wait').textContent = NO_WEBGL;
  });
