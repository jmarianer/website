import { describe, expect, it } from 'vitest';
import { findPlace, searchAirports } from './airports';
import { legBetween, parseRoute, plotRoute } from './route';

describe('findPlace', () => {
  it('finds airports by IATA or ICAO code, in any case', () => {
    expect(findPlace('vie')?.city).toBe('Vienna');
    expect(findPlace('LOWW')?.code).toBe('VIE');
  });

  it('reads coordinates', () => {
    expect(findPlace('48.1N 16.6E')).toMatchObject({ lat: 48.1, lon: 16.6, code: '48.1N 16.6E' });
    expect(findPlace('33.9s 151.2w')).toMatchObject({ lat: -33.9, lon: -151.2 });
    expect(findPlace('91N 0E')).toBeNull();
  });
});

describe('searchAirports', () => {
  it('puts an exact code first, then big airports by city', () => {
    expect(searchAirports('lhr')[0]?.code).toBe('LHR');
    expect(searchAirports('london').map((a) => a.code)).toContain('LHR');
  });

  it('ignores accents', () => {
    expect(searchAirports('zurich')[0]?.code).toBe('ZRH');
  });

  it('needs two letters', () => {
    expect(searchAirports('l')).toEqual([]);
  });
});

describe('parseRoute', () => {
  it('splits paths, stops and rings', () => {
    const r = parseRoute('VIE-NRT-TLV, 5000nm@VIE; SIN', 'km');
    expect(r.paths.map((p) => p.map((a) => a.code))).toEqual([['VIE', 'NRT', 'TLV'], ['SIN']]);
    expect(r.rings).toHaveLength(1);
    expect(r.rings[0]!.radius).toBe(5000 * 1852);
    expect(r.bad).toEqual([]);
  });

  it('uses the default unit for rings without one', () => {
    expect(parseRoute('100@VIE', 'mi').rings[0]!.radius).toBeCloseTo(160934.4);
  });

  it('reports what it cannot read', () => {
    expect(parseRoute('VIE-XQXQ, 0km@VIE', 'km').bad).toEqual(['XQXQ', '0km@VIE']);
  });
});

describe('legs', () => {
  it('measures on the ellipsoid', () => {
    const leg = legBetween(findPlace('JFK')!, findPlace('LHR')!)!;
    expect(leg.distance / 1000).toBeCloseTo(5555, -1);
    expect(leg.heading).toBe(51);
    expect(leg.points.at(-1)!.lat).toBeCloseTo(findPlace('LHR')!.lat, 6);
  });

  it('skips a leg from a place to itself', () => {
    const plot = plotRoute(parseRoute('VIE-VIE-NRT', 'km'));
    expect(plot.legs[0]).toHaveLength(1);
    expect(plot.places.map((p) => p.code)).toEqual(['VIE', 'NRT']);
  });

  it('centres on the route', () => {
    const c = plotRoute(parseRoute('LHR-CDG', 'km')).centre!;
    expect(c.lon).toBeGreaterThan(-1);
    expect(c.lon).toBeLessThan(3);
    expect(c.lat).toBeCloseTo(50, 0);
  });
});
