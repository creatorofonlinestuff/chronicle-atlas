import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadHistoricalPlaces,
  mergeGazetteer,
  parsePlacesGeoJSON,
  placesAtYear,
} from './historicalPlaces';
import type { FetchLike } from './historicalKnowledge';

function jsonResponse(data: unknown, ok = true): Response {
  return { ok, json: async () => data } as unknown as Response;
}

const fixture = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: 'Constantinople', since: 324, until: null, modern: 'Istanbul' },
      geometry: { type: 'Point', coordinates: [28.98, 41.02] },
    },
    {
      type: 'Feature',
      properties: { name: 'Sarkel', since: 833, until: 1300 },
      geometry: { type: 'Point', coordinates: [44.18, 48.67] },
    },
    {
      type: 'Feature',
      properties: { name: 'Undated place' },
      geometry: { type: 'Point', coordinates: [10, 10] },
    },
    {
      type: 'Feature',
      properties: { name: 'Bad coordinate', since: 100 },
      geometry: { type: 'Point', coordinates: [999, 10] },
    },
    {
      type: 'Feature',
      properties: { name: 'Reversed dates', since: 500, until: 100 },
      geometry: { type: 'Point', coordinates: [10, 10] },
    },
  ],
};

describe('places GeoJSON validation', () => {
  it('keeps dated, valid points and drops undated, invalid or reversed ones', () => {
    const places = parsePlacesGeoJSON(fixture);
    expect(places.map((place) => place.name)).toEqual(['Constantinople', 'Sarkel']);
    expect(places[0].since).toBe(324);
    expect(places[0].until).toBeNull();
    expect(parsePlacesGeoJSON(null)).toEqual([]);
    expect(parsePlacesGeoJSON({ type: 'FeatureCollection', features: [] })).toEqual([]);
  });

  it('filters strictly by year with open-ended bounds and bbox', () => {
    const places = parsePlacesGeoJSON(fixture);
    expect(placesAtYear(places, 300).map((place) => place.name)).toEqual([]);
    expect(placesAtYear(places, 324).map((place) => place.name)).toEqual(['Constantinople']);
    expect(placesAtYear(places, 1000).map((place) => place.name)).toEqual(['Constantinople', 'Sarkel']);
    expect(placesAtYear(places, 1001, [40, 40, 50, 55]).map((place) => place.name)).toEqual(['Sarkel']);
    expect(placesAtYear(places, 1301).map((place) => place.name)).toEqual(['Constantinople']);
    expect(placesAtYear(places, Number.NaN)).toEqual([]);
  });

  it('merges the curated toponym gazetteer with the upstream dated places', () => {
    const merged = mergeGazetteer(parsePlacesGeoJSON(fixture));
    expect(placesAtYear(merged, 0).some((place) => place.name === 'Pāṭaliputra')).toBe(true);
    expect(placesAtYear(merged, 500).some((place) => place.name === 'Constantinople')).toBe(true);
    expect(placesAtYear(merged, 1950).some((place) => place.name === 'Istanbul')).toBe(true);
    expect(placesAtYear(merged, 1000).some((place) => place.name === 'Patna')).toBe(true);
    expect(placesAtYear(merged, 0).some((place) => place.name === 'Istanbul')).toBe(false);
    const varanasi = placesAtYear(merged, 1715).find((place) => place.modern?.includes('Varanasi'));
    expect(varanasi?.name).toBe('Banaras');
    const istanbul = placesAtYear(merged, 1950).find((place) => place.name === 'Istanbul');
    expect(istanbul?.formerNames).toContain('Constantinople');
  });
});

describe('loading the historical places layer', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('loads live, caches, then serves the cache when offline', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(fixture)) as unknown as FetchLike;
    const live = await loadHistoricalPlaces({ year: 1000, fetchImpl, now: 1000 });
    expect(live.source).toBe('live');
    expect(live.places.some((place) => place.name === 'Sarkel')).toBe(true);
    expect(live.places.some((place) => place.name === 'Constantinople')).toBe(true);
    const failing = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const cached = await loadHistoricalPlaces({ year: 1000, fetchImpl: failing, now: 1001 });
    expect(cached.source).toBe('cache');
    expect(cached.places.some((place) => place.name === 'Sarkel')).toBe(true);
  });

  it('falls back to the gazetteer when the bundled file is missing', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, false)) as unknown as FetchLike;
    const result = await loadHistoricalPlaces({ year: 1453, fetchImpl, now: 2000 });
    expect(result.source).toBe('empty');
    expect(result.places.some((place) => place.name === 'Constantinople')).toBe(true);
    expect(result.note).toMatch(/dated settlement/);
  });
});
