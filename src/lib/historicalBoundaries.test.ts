import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bboxIntersects,
  emptyBoundaryCollection,
  fetchHistoricalBoundaries,
  fetchSnapshotDataset,
  filterSnapshotGeoJSON,
  ohmOverpassQuery,
  osmElementActiveAt,
  parseOhmBoundaries,
  parseOsmHistoricalDate,
  type BoundaryCollection,
} from './historicalBoundaries';
import type { FetchLike } from './historicalKnowledge';

function jsonResponse(data: unknown, ok = true): Response {
  return { ok, json: async () => data } as unknown as Response;
}

const ohmSample = {
  elements: [
    {
      type: 'relation',
      id: 100,
      tags: { name: 'Test Polity', admin_level: '2', start_date: '-0500', end_date: '500' },
      members: [
        {
          type: 'way',
          role: 'outer',
          geometry: [
            { lon: 80, lat: 25 },
            { lon: 81, lat: 25 },
            { lon: 81, lat: 26 },
          ],
        },
      ],
    },
    {
      type: 'relation',
      id: 101,
      tags: { name: 'Undated modern boundary', admin_level: '2' },
      members: [{ type: 'way', geometry: [{ lon: 0, lat: 0 }, { lon: 1, lat: 1 }] }],
    },
    {
      type: 'relation',
      id: 102,
      tags: { name: 'Future polity', admin_level: '2', start_date: '1900', end_date: '1950' },
      members: [{ type: 'way', geometry: [{ lon: 10, lat: 10 }, { lon: 11, lat: 11 }] }],
    },
    {
      type: 'relation',
      id: 103,
      tags: { name: 'Partially invalid', admin_level: '3', start_date: '-100', end_date: '300' },
      members: [
        { type: 'way', geometry: [{ lon: 70, lat: 20 }, { lon: 999, lat: 20 }, { lon: 71, lat: 21 }] },
        { type: 'way', geometry: [{ lon: 70, lat: 20 }] },
      ],
    },
  ],
};

describe('OSM/OHM date handling', () => {
  it('parses ISO years, explicit eras and rejects zero/garbage', () => {
    expect(parseOsmHistoricalDate('1900')).toBe(1900);
    expect(parseOsmHistoricalDate('1900-01-01')).toBe(1900);
    expect(parseOsmHistoricalDate('500 BCE')).toBe(-500);
    expect(parseOsmHistoricalDate('-0500')).toBe(-500);
    expect(parseOsmHistoricalDate('c. 1200')).toBe(1200);
    expect(parseOsmHistoricalDate('1947 CE')).toBe(1947);
    expect(parseOsmHistoricalDate('0')).toBeNull();
    expect(parseOsmHistoricalDate('garbage')).toBeNull();
    expect(parseOsmHistoricalDate(undefined)).toBeNull();
  });

  it('never treats an undated boundary as historical', () => {
    expect(osmElementActiveAt({ start_date: '-0500', end_date: '500' }, 0)).toBe(true);
    expect(osmElementActiveAt({ start_date: '-0500', end_date: '500' }, 600)).toBe(false);
    expect(osmElementActiveAt({ start_date: '-0500', end_date: '500' }, -600)).toBe(false);
    expect(osmElementActiveAt({}, 0)).toBe(false);
    expect(osmElementActiveAt({ start_date: '1900' }, 1800)).toBe(false);
  });
});

describe('OHM Overpass adapter', () => {
  it('builds a bounded query and rejects invalid bboxes', () => {
    const query = ohmOverpassQuery([68, 24, 90, 30]);
    expect(query).toContain('relation["boundary"="administrative"]');
    expect(query).toContain('(24,68,30,90)');
    expect(query).toContain('out tags geom;');
    expect(() => ohmOverpassQuery([90, 30, 68, 24])).toThrow();
    expect(() => ohmOverpassQuery([-181, 0, 10, 10])).toThrow();
  });

  it('keeps only dated, valid geometry and drops undated relations', () => {
    const collection = parseOhmBoundaries(ohmSample, 0);
    expect(collection.features).toHaveLength(2);
    expect(collection.features.map((feature) => feature.properties.id)).toEqual(['ohm-100-0', 'ohm-103-0']);
    const first = collection.features[0];
    expect(first.geometry.type).toBe('LineString');
    if (first.geometry.type === 'LineString') {
      expect(first.geometry.coordinates).toEqual([
        [80, 25],
        [81, 25],
        [81, 26],
      ]);
    }
    const partial = collection.features[1];
    if (partial.geometry.type === 'LineString') {
      expect(partial.geometry.coordinates).toEqual([
        [70, 20],
        [71, 21],
      ]);
    }
  });

  it('returns an empty collection for malformed input', () => {
    expect(parseOhmBoundaries(null, 0)).toEqual(emptyBoundaryCollection());
    expect(parseOhmBoundaries({ elements: 'nope' }, 0)).toEqual(emptyBoundaryCollection());
  });
});

describe('snapshot datasets (CShapes / Pleiades / AWMC)', () => {
  const snapshot = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 'c1',
        properties: { name: 'Dated state', start: '1947', end: '1991' },
        geometry: { type: 'Polygon', coordinates: [[[70, 20], [80, 20], [80, 30], [70, 30], [70, 20]]] },
      },
      {
        type: 'Feature',
        id: 'c2',
        properties: { name: 'Undated state' },
        geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
      },
      {
        type: 'Feature',
        id: 'c3',
        properties: { name: 'Bad geometry', start: '1900', end: '1950' },
        geometry: { type: 'Polygon', coordinates: [[[999, 0], [1, 0], [1, 1], [999, 0]]] },
      },
      {
        type: 'Feature',
        id: 'c4',
        properties: { name: 'Elsewhere', start: '1900', end: '1950' },
        geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
      },
    ],
  };

  it('filters by year and bbox, and rejects undated CShapes features', () => {
    const result = filterSnapshotGeoJSON(snapshot, 'cshapes', { year: 1960, bbox: [60, 10, 90, 40] });
    expect(result.features.map((feature) => feature.id)).toEqual(['c1']);
    expect(result.features[0].properties.dataset).toBe('cshapes');
  });

  it('allows undated Pleiades places but still drops invalid coordinates', () => {
    const result = filterSnapshotGeoJSON(snapshot, 'pleiades', { year: 0 });
    expect(result.features.map((feature) => feature.id)).toEqual(['c2']);
  });

  it('loads a snapshot URL and tolerates a missing file', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(snapshot)) as unknown as FetchLike;
    const loaded = await fetchSnapshotDataset('/data/cshapes.geojson', 'cshapes', {
      year: 1960,
      bbox: [60, 10, 90, 40],
      fetchImpl,
    });
    expect(loaded?.features).toHaveLength(1);
    const missing = vi.fn(async () => jsonResponse({}, false)) as unknown as FetchLike;
    await expect(fetchSnapshotDataset('/data/cshapes.geojson', 'cshapes', { year: 1960, fetchImpl: missing })).resolves.toBeNull();
  });

  it('checks bbox intersection', () => {
    expect(bboxIntersects([0, 0, 10, 10], [5, 5, 15, 15])).toBe(true);
    expect(bboxIntersects([0, 0, 10, 10], [20, 20, 30, 30])).toBe(false);
  });
});

describe('fetchHistoricalBoundaries', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  const bbox: [number, number, number, number] = [68, 24, 90, 30];

  it('does not substitute modern borders when OHM is unreachable', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const result = await fetchHistoricalBoundaries({ bbox, year: 0, fetchImpl, now: 1000 });
    expect(result.source).toBe('empty');
    expect(result.collection.features).toEqual([]);
    expect(result.note).toContain('No modern borders are substituted');
  });

  it('caches live OHM outlines and restores them later', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(ohmSample)) as unknown as FetchLike;
    const live = await fetchHistoricalBoundaries({ bbox, year: 0, fetchImpl, now: 2000 });
    expect(live.source).toBe('live');
    expect(live.collection.features).toHaveLength(2);
    const failing = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const cached = await fetchHistoricalBoundaries({ bbox, year: 0, fetchImpl: failing, now: 2001 });
    expect(cached.source).toBe('cache');
    const expected: BoundaryCollection = live.collection;
    expect(cached.collection).toEqual(expected);
  });

  it('reports an empty dated result rather than drawing undated features', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ elements: [] })) as unknown as FetchLike;
    const result = await fetchHistoricalBoundaries({ bbox, year: 1453, fetchImpl, now: 3000, useCache: false });
    expect(result.source).toBe('empty');
    expect(result.collection.features).toEqual([]);
    expect(result.note).toContain('rather than showing modern borders');
  });
});
