import { utc } from './time';

export interface Zone {
  name: string;
  std: string;
  dst: string;
  stdOff: number;
  tz: string;
  where: string;
  city: string;
  exc: { where: string; short: string; off: number; note: string; label?: string };
  generic: string;
  genericBody: string[];
}

export const ORDER = ['pacific', 'mountain', 'central', 'eastern'] as const;
export type ZoneKey = (typeof ORDER)[number];

// US and Canadian zones. Each has one well-known place that skips the clock change.
export const ZONES: Record<ZoneKey, Zone> = {
  pacific: {
    name: 'Pacific',
    std: 'PST',
    dst: 'PDT',
    stdOff: -8,
    tz: 'America/Los_Angeles',
    where: 'Los Angeles, Seattle, Portland',
    city: 'Los Angeles',
    exc: {
      where: 'Vancouver, Victoria',
      short: 'Vancouver',
      off: -7,
      note: 'UTC−7 all year since November 2026'
    },
    generic: 'PT',
    genericBody: [
      'That used to be the advice. “Pacific Time” meant whatever the West Coast clocks said, PST or PDT, so you couldn’t get it wrong.',
      'Then British Columbia stopped changing its clocks. Since November 1, 2026, BC stays on UTC−7 all year and calls it Pacific Time. From November to March, Vancouver and Seattle are an hour apart, and both say they’re on “PT.” Naming the city is now the only way to be sure.'
    ]
  },
  mountain: {
    name: 'Mountain',
    std: 'MST',
    dst: 'MDT',
    stdOff: -7,
    tz: 'America/Denver',
    where: 'Denver, Salt Lake City, Calgary',
    city: 'Denver',
    exc: {
      where: 'Phoenix, Tucson',
      short: 'Phoenix',
      off: -7,
      note: 'Arizona stays on MST all year (the Navajo Nation doesn’t)',
      label: 'MST'
    },
    generic: 'MT',
    genericBody: [
      '“Mountain Time” sounds safe, because it means whatever the clocks say. But Arizona never changes its clocks, and it’s in the Mountain zone too.',
      'From March to November, Denver is on UTC−6 and Phoenix is on UTC−7, and both are on “Mountain Time.” (In Arizona, writing MST in July is actually correct.) Name the city.'
    ]
  },
  central: {
    name: 'Central',
    std: 'CST',
    dst: 'CDT',
    stdOff: -6,
    tz: 'America/Chicago',
    where: 'Chicago, Dallas, Winnipeg',
    city: 'Chicago',
    exc: {
      where: 'Regina, Saskatoon',
      short: 'Regina',
      off: -6,
      note: 'Saskatchewan stays on CST all year',
      label: 'CST'
    },
    generic: 'CT',
    genericBody: [
      '“Central Time” sounds safe, because it means whatever the clocks say. But most of Saskatchewan never changes its clocks, and it’s in the Central zone too.',
      'From March to November, Chicago is on UTC−5 and Regina is on UTC−6, and both are on “Central Time.” Saskatchewan isn’t budging, so name the city.'
    ]
  },
  eastern: {
    name: 'Eastern',
    std: 'EST',
    dst: 'EDT',
    stdOff: -5,
    tz: 'America/New_York',
    where: 'New York, Toronto, Atlanta',
    city: 'New York',
    exc: {
      where: 'Cancún, Quintana Roo',
      short: 'Cancún',
      off: -5,
      note: 'Quintana Roo has stayed on EST all year since 2015',
      label: 'EST'
    },
    generic: 'ET',
    genericBody: [
      '“Eastern Time” sounds safe, because it means whatever the clocks say. But the Mexican state of Quintana Roo, home of Cancún, stays on Eastern Standard Time all year.',
      'From March to November, New York is on UTC−4 and Cancún is on UTC−5, and both are on “Eastern Time.” Unless the meeting is on the beach, say “New York.”'
    ]
  }
};

export function zonePath(key: ZoneKey): string {
  return key === 'pacific' ? '/' : `/${key}/`;
}

export function andList(s: string): string {
  return s.replace(/, ([^,]+)$/, ' and $1');
}

// Everything index.html needs from a zone. Values land in the page as HTML.
export function pageCopy(key: ZoneKey): Record<string, string> {
  const { stdOff, exc, genericBody, ...text } = ZONES[key];
  const stdUtc = utc(stdOff);
  const excUtc = utc(exc.off);
  const others = ORDER.filter((k) => k !== key).map(
    (k) => `<a href="${zonePath(k)}">${ZONES[k].std}</a>`
  );
  return {
    ...text,
    key,
    stdUtc,
    dstUtc: utc(stdOff + 1),
    whereList: andList(text.where),
    excWhere: exc.where,
    excNote: exc.note,
    excZone: exc.label ? `${exc.label} (${excUtc})` : excUtc,
    description: `${text.std} only means ${stdUtc}, and “${text.generic}” no longer means one thing. Here’s what to write instead.`,
    pageUrl: 'https://wrongtime.org' + zonePath(key),
    genericBody: genericBody.map((t) => `<p>${t}</p>`).join(''),
    sameGoes: `The same goes for ${others[0]}, ${others[1]} and ${others[2]}.`
  };
}
