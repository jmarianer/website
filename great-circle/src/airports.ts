import raw from './data/airports.txt?raw';

/** Anything a route can pass through: an airport, or a bare coordinate. */
export interface Place {
  /** What the user typed or would type: IATA code, else ICAO code, else the coordinates. */
  code: string;
  name: string;
  city: string;
  /** ISO 3166 country code; empty for coordinates. */
  country: string;
  lat: number;
  lon: number;
}

export interface Airport extends Place {
  iata: string;
  icao: string;
  /** 0 for the biggest airports, up to 5 for small fields. */
  rank: number;
  /** Lower-case "city name" with accents removed, for searching. */
  searchText: string;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// One line per airport, from OurAirports (public domain): IATA|ICAO|name|city|country|lat|lon|rank
export const AIRPORTS: readonly Airport[] = raw
  .trim()
  .split('\n')
  .map((line) => {
    const [iata = '', icao = '', name = '', city = '', country = '', lat, lon, rank] =
      line.split('|');
    return {
      code: iata || icao,
      name,
      city,
      country,
      lat: Number(lat),
      lon: Number(lon),
      rank: Number(rank),
      searchText: fold(city + ' ' + name),
      iata,
      icao
    };
  });

// IATA codes win over ICAO codes when the same string is both.
const byCode = new Map<string, Airport>();
for (const a of AIRPORTS) if (a.icao && !byCode.has(a.icao)) byCode.set(a.icao, a);
for (const a of AIRPORTS) if (a.iata) byCode.set(a.iata, a);

const COORDS = /^(\d+(?:\.\d+)?)\s*°?\s*([NS])[\s/]*(\d+(?:\.\d+)?)\s*°?\s*([EW])$/i;

/** An airport code, or coordinates such as "48.1N 16.6E". */
export function findPlace(text: string): Place | null {
  const s = text.trim();
  const airport = byCode.get(s.toUpperCase());
  if (airport) return airport;
  const m = COORDS.exec(s);
  if (!m) return null;
  const [, lat = '', ns = '', lon = '', ew = ''] = m;
  if (Number(lat) > 90 || Number(lon) > 180) return null;
  return {
    code: s.toUpperCase(),
    name: '',
    city: '',
    country: '',
    lat: ns.toUpperCase() === 'S' ? -lat : Number(lat),
    lon: ew.toUpperCase() === 'W' ? -lon : Number(lon)
  };
}

/**
 * Airports for a partial code or name, best first: an exact code, then cities and names
 * that start with the text, then codes of big airports that start with it, then names
 * with a word that starts with it. Bigger airports come first within each group.
 */
export function searchAirports(text: string, limit = 5): Airport[] {
  const s = fold(text).trim();
  if (s.length < 2) return [];
  const hits: [number, Airport][] = [];
  for (const a of AIRPORTS) {
    const code = a.code.toLowerCase();
    const group =
      code === s
        ? 0
        : code.startsWith(s) && a.rank < 2
          ? 2
          : a.searchText.startsWith(s)
            ? 1
            : a.searchText.includes(' ' + s)
              ? 3
              : -1;
    if (group >= 0) hits.push([group ? group + a.rank * 1.5 : -1, a]);
  }
  return hits
    .sort((x, y) => x[0] - y[0])
    .slice(0, limit)
    .map((h) => h[1]);
}

let regionNames: Intl.DisplayNames | undefined;
try {
  regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  // Older browsers: fall back to the bare code.
}

export function countryName(code: string): string {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}
