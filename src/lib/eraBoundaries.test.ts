import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ERA_MEMORY_CACHE_LIMIT,
  clearEraMemoryCache,
  eraMemoryCacheSize,
  loadEraBoundaries,
  loadEraManifest,
  parseEraCollection,
  parseEraManifest,
  pickEra,
  politiesAtPoint,
  type EraManifest,
} from './eraBoundaries';
import type { FetchLike } from './historicalKnowledge';

function jsonResponse(data: unknown, ok = true): Response {
  return { ok, json: async () => data } as unknown as Response;
}

const manifestRaw = {
  version: 1,
  generatedAt: '2026-12-22',
  source: 'historical-basemaps',
  sourceUrl: 'https://github.com/aourednik/historical-basemaps',
  license: 'GPL-3.0',
  licenseUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
  note: 'Approximate world-scale polygons.',
  eras: [
    { id: 'bc3000', year: -3000, label: '3000 BCE', file: 'data/eras/era_bc3000.geojson', featureCount: 1, bytes: 10 },
    { id: '1715', year: 1715, label: '1715 CE', file: 'data/eras/era_1715.geojson', featureCount: 1, bytes: 10 },
    { id: '1783', year: 1783, label: '1783 CE', file: 'data/eras/era_1783.geojson', featureCount: 1, bytes: 10 },
    { id: '1815', year: 1815, label: '1815 CE', file: 'data/eras/era_1815.geojson', featureCount: 1, bytes: 10 },
    { id: '1878', year: 1878, label: '1878 CE', file: 'data/eras/era_1878.geojson', featureCount: 1, bytes: 10 },
    { id: '1945', year: 1945, label: '1945 CE', file: 'data/eras/era_1945.geojson', featureCount: 1, bytes: 10 },
    { id: '1960', year: 1960, label: '1960 CE', file: 'data/eras/era_1960.geojson', featureCount: 1, bytes: 10 },
    { id: '1994', year: 1994, label: '1994 CE', file: 'data/eras/era_1994.geojson', featureCount: 1, bytes: 10 },
  ],
};

const manifest = parseEraManifest(manifestRaw) as EraManifest;

function polygon(lon: number, lat: number, size = 2): [number, number][][] {
  return [
    [
      [lon - size, lat - size],
      [lon + size, lat - size],
      [lon + size, lat + size],
      [lon - size, lat + size],
      [lon - size, lat - size],
    ],
  ];
}

const collectionRaw = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { label: 'Mughal Empire', polity: 'Mughal Empire', tint: 0, borderPrecision: 3 },
      geometry: { type: 'Polygon', coordinates: polygon(88, 24) },
    },
    {
      type: 'Feature',
      properties: { label: 'Maratha Confederacy', polity: 'Maratha Confederacy', tint: 2, borderPrecision: 2 },
      geometry: { type: 'Polygon', coordinates: polygon(80, 20) },
    },
    {
      type: 'Feature',
      properties: { label: 'Invalid', polity: 'Invalid' },
      geometry: { type: 'Polygon', coordinates: [[[999, 0], [1, 0], [1, 1], [999, 0]]] },
    },
  ],
};

describe('era manifest validation', () => {
  it('accepts the generated shape and sorts eras by year', () => {
    expect(manifest.eras[0].year).toBe(-3000);
    expect(manifest.eras.at(-1)?.year).toBe(1994);
    expect(manifest.license).toBe('GPL-3.0');
  });

  it('rejects malformed manifests and unsafe file paths', () => {
    expect(parseEraManifest(null)).toBeNull();
    expect(parseEraManifest({ version: 2, eras: manifestRaw.eras })).toBeNull();
    expect(
      parseEraManifest({
        version: 1,
        eras: [{ id: 'x', year: 0, label: 'zero', file: 'data/eras/x.geojson', featureCount: 1 }],
      }),
    ).toBeNull();
    expect(
      parseEraManifest({
        version: 1,
        eras: [{ id: 'x', year: 1000, label: 'x', file: '../../secret.geojson', featureCount: 1 }],
      }),
    ).toBeNull();
    expect(parseEraManifest({ version: 1, eras: [] })).toBeNull();
  });
});

describe('era selection', () => {
  it('prefers the latest era at or before the year for pre-modern views', () => {
    const pick = pickEra(manifest, 1757);
    expect(pick.era.year).toBe(1715);
    expect(pick.relation).toBe('earlier');
    expect(pick.deltaYears).toBe(42);
  });

  it('accepts a later era when the earlier one is distant and the later one close', () => {
    const pick = pickEra(manifest, 1868);
    expect(pick.era.year).toBe(1878);
    expect(pick.relation).toBe('later');
    expect(pick.deltaYears).toBe(10);
  });

  it('keeps the floor for the Cold War even though 1994 is nearer', () => {
    expect(pickEra(manifest, 1989).era.year).toBe(1960);
    expect(pickEra(manifest, 1947).era.year).toBe(1945);
  });

  it('handles exact matches and years before the earliest era', () => {
    expect(pickEra(manifest, 1715).relation).toBe('exact');
    const early = pickEra(manifest, -2600);
    expect(early.era.year).toBe(-3000);
    expect(early.relation).toBe('earlier');
    expect(early.deltaYears).toBe(400);
  });
});

describe('era collection validation', () => {
  it('drops invalid geometry and filters by bbox', () => {
    const all = parseEraCollection(collectionRaw, 1715);
    expect(all.features).toHaveLength(2);
    expect(all.features[0].properties.polity).toBe('Mughal Empire');
    expect(all.features[0].properties.tint).toBe(0);
    const bengal = parseEraCollection(collectionRaw, 1715, [85, 21, 92, 27]);
    expect(bengal.features.map((feature) => feature.properties.polity)).toEqual(['Mughal Empire']);
    expect(parseEraCollection({ type: 'FeatureCollection', features: [] }, 1715).features).toEqual([]);
  });

  it('resolves overlapping polities and respects polygon holes', () => {
    const collection = parseEraCollection(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { label: 'Outer', polity: 'Outer' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
                [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]],
              ],
            },
          },
          {
            type: 'Feature',
            properties: { label: 'Overlap', polity: 'Overlap' },
            geometry: { type: 'Polygon', coordinates: [[[5, 5], [8, 5], [8, 8], [5, 8], [5, 5]]] },
          },
        ],
      },
      1700,
    );
    expect(politiesAtPoint(collection, 2, 2)).toEqual(['Outer']);
    expect(politiesAtPoint(collection, 5, 5)).toEqual(['Overlap']);
    expect(politiesAtPoint(collection, 20, 20)).toEqual([]);
    expect(politiesAtPoint(collection, Number.NaN, 2)).toEqual([]);
  });
});

describe('loading bundled eras', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearEraMemoryCache();
  });

  it('fetches manifest + era, validates, caches and falls back to cache', async () => {
    const fetchImpl = vi.fn(async (input: string) => {
      if (input.includes('manifest.json')) return jsonResponse(manifestRaw);
      if (input.includes('era_1715.geojson')) return jsonResponse(collectionRaw);
      return jsonResponse({}, false);
    }) as unknown as FetchLike;
    const first = await loadEraBoundaries({ year: 1757, fetchImpl, now: 1000 });
    expect(first?.dataset).toBe('historical-basemaps');
    expect(first?.source).toBe('live');
    expect(first?.era.year).toBe(1715);
    expect(first?.collection.features).toHaveLength(2);
    expect(first?.note).toContain('1715 CE');
    expect(first?.note).toContain('Approximate');

    const failing = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const cached = await loadEraBoundaries({ year: 1757, fetchImpl: failing, now: 1001 });
    expect(cached?.source).toBe('cache');
    expect(cached?.collection.features).toHaveLength(2);
  });

  it('returns null when the manifest is unavailable', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, false)) as unknown as FetchLike;
    await expect(loadEraManifest(fetchImpl, '/')).resolves.toBeNull();
    await expect(loadEraBoundaries({ year: 1757, fetchImpl })).resolves.toBeNull();
  });
});

describe('parsed era LRU', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearEraMemoryCache();
  });

  it('reuses the parsed collection for repeat era loads', async () => {
    let eraFetches = 0;
    const fetchImpl = vi.fn(async (input: string) => {
      if (input.includes('manifest.json')) return jsonResponse(manifestRaw);
      if (input.includes('.geojson')) {
        eraFetches += 1;
        return jsonResponse(collectionRaw);
      }
      return jsonResponse({}, false);
    }) as unknown as FetchLike;
    const first = await loadEraBoundaries({ year: 1757, fetchImpl, useCache: false });
    const second = await loadEraBoundaries({ year: 1758, fetchImpl, useCache: false });
    expect(eraFetches).toBe(1);
    expect(second?.source).toBe('cache');
    expect(second?.collection).toBe(first?.collection);
  });

  it('derives bbox views from the full cached collection', async () => {
    const fetchImpl = vi.fn(async (input: string) => {
      if (input.includes('manifest.json')) return jsonResponse(manifestRaw);
      return jsonResponse(collectionRaw);
    }) as unknown as FetchLike;
    const full = await loadEraBoundaries({ year: 1757, fetchImpl, useCache: false });
    const bengal = await loadEraBoundaries({ year: 1757, fetchImpl, useCache: false, bbox: [85, 21, 92, 27] });
    expect(full?.collection.features).toHaveLength(2);
    expect(bengal?.collection.features.map((feature) => feature.properties.polity)).toEqual(['Mughal Empire']);
  });

  it('evicts the least recently used era beyond the cap', async () => {
    const fetches: string[] = [];
    const fetchImpl = vi.fn(async (input: string) => {
      if (input.includes('manifest.json')) return jsonResponse(manifestRaw);
      fetches.push(input);
      return jsonResponse(collectionRaw);
    }) as unknown as FetchLike;
    for (const year of [-3000, 1715, 1783, 1815, 1878, 1945, 1960]) {
      await loadEraBoundaries({ year, fetchImpl, useCache: false });
    }
    expect(eraMemoryCacheSize()).toBe(ERA_MEMORY_CACHE_LIMIT);
    const before = fetches.length;
    // 1960 is the most recent, so it is still cached...
    await loadEraBoundaries({ year: 1960, fetchImpl, useCache: false });
    expect(fetches.length).toBe(before);
    // ...while -3000 was evicted and must be fetched again.
    await loadEraBoundaries({ year: -3000, fetchImpl, useCache: false });
    expect(fetches.length).toBe(before + 1);
  });
});
