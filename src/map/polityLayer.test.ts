import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoundaryCollection } from '../lib/historicalBoundaries';
import type { FetchLike } from '../lib/historicalKnowledge';
import {
  BORDER_PRECISION_LABEL,
  comparePolityEras,
  inspectPolity,
  lineageFor,
  loadPolityManifest,
  nearestPlace,
  parsePolityManifest,
  precisionFor,
  successionChain,
} from './polityLayer';

const raw = {
  version: 1,
  source: 'historical-basemaps',
  sourceCommit: '2bc211ee968eef5706857a171e68c199ae47c80f',
  license: 'GPL-3.0',
  polities: [
    {
      name: 'Mughal Empire',
      firstYear: 1500,
      lastYear: 1800,
      suzerains: [],
      partsOf: [],
      precision: { 1: 1, 2: 2, 3: 4 },
      featureCount: 7,
    },
    {
      name: 'Mughal Subah',
      firstYear: 1550,
      lastYear: 1750,
      suzerains: ['Mughal Empire'],
      partsOf: ['Mughal Empire'],
      precision: { 1: 0, 2: 1, 3: 2 },
      featureCount: 3,
    },
    {
      name: 'Bengal Subah',
      firstYear: 1600,
      lastYear: 1750,
      suzerains: ['Mughal Empire'],
      partsOf: ['Mughal Subah'],
      precision: { 1: 2, 2: 0, 3: 0 },
      featureCount: 2,
    },
  ],
  lineage: [
    { child: 'Mughal Subah', parent: 'Mughal Empire', firstYear: 1550, lastYear: 1750 },
    { child: 'Bengal Subah', parent: 'Mughal Subah', firstYear: 1600, lastYear: 1750 },
  ],
};

const manifest = parsePolityManifest(raw)!;

function boundary(): BoundaryCollection {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 'era-1700-0',
        properties: {
          id: 'era-1700-0',
          name: 'Mughal Empire',
          polity: 'Mughal Empire',
          suzerain: 'Mughal Empire',
          tint: 0,
          borderPrecision: 3,
          dataset: 'historical-basemaps',
          eraYear: 1700,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [80, 10],
              [95, 10],
              [95, 30],
              [80, 30],
              [80, 10],
            ],
          ],
        },
      },
    ],
  } as BoundaryCollection;
}

function eraCollection(
  year: number,
  territories: { name: string; bbox: [number, number, number, number] }[],
): BoundaryCollection {
  return {
    type: 'FeatureCollection',
    features: territories.map((entry, index) => {
      const [minLon, minLat, maxLon, maxLat] = entry.bbox;
      return {
        type: 'Feature',
        id: `era-${year}-${index}`,
        properties: {
          id: `era-${year}-${index}`,
          name: entry.name,
          polity: entry.name,
          suzerain: entry.name,
          tint: 0,
          borderPrecision: 1,
          dataset: 'historical-basemaps',
          eraYear: year,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [minLon, minLat],
              [maxLon, minLat],
              [maxLon, maxLat],
              [minLon, maxLat],
              [minLon, minLat],
            ],
          ],
        },
      };
    }),
  } as BoundaryCollection;
}

describe('polity lineage manifest', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('validates the generated manifest and indexes names', () => {
    expect(manifest.version).toBe(1);
    expect(manifest.entries).toHaveLength(3);
    expect(manifest.byName.get('Bengal Subah')?.firstYear).toBe(1600);
    expect(manifest.sourceCommit).toBe('2bc211ee968eef5706857a171e68c199ae47c80f');
  });

  it('rejects malformed manifests and drops invalid lineage', () => {
    expect(parsePolityManifest(null)).toBeNull();
    expect(parsePolityManifest({ version: 2, polities: raw.polities })).toBeNull();
    expect(parsePolityManifest({ version: 1, polities: [] })).toBeNull();
    const parsed = parsePolityManifest({
      version: 1,
      polities: [
        { name: 'A', firstYear: 0, lastYear: 10, precision: {} },
        { name: 'B', firstYear: 0, lastYear: 10, precision: {} },
      ],
      lineage: [
        { child: 'A', parent: 'B', firstYear: 0, lastYear: 10 },
        { child: 'A', parent: 'missing', firstYear: 0, lastYear: 10 },
      ],
    });
    expect(parsed?.lineage).toEqual([{ child: 'A', parent: 'B', firstYear: 0, lastYear: 10 }]);
  });

  it('walks lineage breadth-first with cycle guards', () => {
    const steps = lineageFor(manifest, 'Bengal Subah');
    expect(steps.map((step) => step.name)).toEqual(['Bengal Subah', 'Mughal Subah', 'Mughal Empire']);
    expect(steps.map((step) => step.relation)).toEqual(['self', 'partOf', 'suzerain']);
    const cyclic = parsePolityManifest({
      version: 1,
      polities: [
        { name: 'A', firstYear: 0, lastYear: 1, partsOf: ['B'], precision: {} },
        { name: 'B', firstYear: 0, lastYear: 1, partsOf: ['A'], precision: {} },
      ],
    })!;
    expect(lineageFor(cyclic, 'A').map((step) => step.name)).toEqual(['A', 'B']);
  });

  it('summarises border precision and nearest places', () => {
    expect(precisionFor(manifest, ['Mughal Empire'])).toBe(3);
    expect(precisionFor(manifest, ['Bengal Subah'])).toBe(1);
    expect(precisionFor(manifest, ['unknown'])).toBeNull();
    expect(BORDER_PRECISION_LABEL[3]).toBe('treaty');
    const places = [
      { name: 'Muziris', lon: 76.2, lat: 10.1 } as never,
      { name: 'Calcutta', lon: 88.36, lat: 22.57 } as never,
    ];
    expect(nearestPlace(places, 88.4, 22.6)?.name).toBe('Calcutta');
    expect(nearestPlace(places, 0, 0)).toBeNull();
  });

  it('inspects a coordinate against the era snapshot', () => {
    const result = inspectPolity({
      collection: boundary(),
      manifest,
      places: [{ name: 'Calcutta', lon: 88.36, lat: 22.57 } as never],
      lon: 88,
      lat: 22,
    });
    expect(result.year).toBe(1700);
    expect(result.polities).toEqual(['Mughal Empire']);
    expect(result.lineage[0].relation).toBe('self');
    expect(result.precision).toBe(3);
    expect(result.place?.name).toBe('Calcutta');
  });

  it('builds a chronological succession chain from lineage and suzerain links', () => {
    const bengal = successionChain(manifest, 'Bengal Subah');
    expect(bengal.map((step) => step.name)).toEqual([
      'Mughal Empire',
      'Mughal Subah',
      'Bengal Subah',
    ]);
    expect(bengal.map((step) => step.relation)).toEqual(['predecessor', 'predecessor', 'current']);
    const mughal = successionChain(manifest, 'Mughal Subah');
    expect(mughal.find((step) => step.relation === 'current')?.name).toBe('Mughal Subah');
    expect(mughal.filter((step) => step.relation === 'successor').map((step) => step.name)).toEqual([
      'Bengal Subah',
    ]);
    expect(successionChain(manifest, 'Unknown Polity').map((step) => step.relation)).toEqual(['current']);
  });

  it('diffs two era snapshots into emerged, dissolved and frontier changes', () => {
    const era1700 = eraCollection(1700, [
      { name: 'Mughal Empire', bbox: [60, 0, 70, 10] },
      { name: 'Maratha Confederacy', bbox: [72, 12, 80, 25] },
    ]);
    const era1800 = eraCollection(1800, [
      { name: 'Mughal Empire', bbox: [60, 0, 70, 10] },
      { name: 'Sikh Empire', bbox: [74, 14, 82, 28] },
    ]);
    const diff = comparePolityEras(era1700, era1800);
    expect(diff.yearA).toBe(1700);
    expect(diff.yearB).toBe(1800);
    expect(diff.emerged).toEqual(['Sikh Empire']);
    expect(diff.dissolved).toEqual(['Maratha Confederacy']);
    expect(diff.retained).toEqual(['Mughal Empire']);
    expect(diff.frontier[0]).toEqual({
      before: 'Maratha Confederacy',
      after: 'Sikh Empire',
      areaDeg2: 6 * 11,
    });
  });

  it('ranks repeated sovereignty handovers across a longer history', () => {
    const eras = [
      eraCollection(1700, [
        { name: 'Mughal Empire', bbox: [60, 0, 70, 10] },
        { name: 'Maratha Confederacy', bbox: [72, 12, 80, 25] },
      ]),
      eraCollection(1800, [
        { name: 'Mughal Empire', bbox: [60, 0, 70, 10] },
        { name: 'Sikh Empire', bbox: [74, 14, 82, 28] },
      ]),
      eraCollection(1850, [{ name: 'British India', bbox: [62, 2, 72, 12] }]),
      eraCollection(1900, [{ name: 'British Raj', bbox: [62, 2, 72, 12] }]),
    ];
    const diff = comparePolityEras(eras[0], eras[1], eras);
    expect(diff.volatile[0]).toEqual({ name: 'British India', changes: 2 });
    expect(diff.volatile.some((entry) => entry.name === 'Mughal Empire')).toBe(true);
    // Empty and malformed snapshots degrade to an empty diff, never a throw.
    const empty = { type: 'FeatureCollection', features: [] } as BoundaryCollection;
    expect(comparePolityEras(empty, empty)).toMatchObject({ emerged: [], dissolved: [], frontier: [] });
  });

  it('fetches once and falls back to the persistent cache', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => raw })) as unknown as FetchLike;
    const first = await loadPolityManifest(fetchImpl, '/', 1000);
    expect(first?.entries).toHaveLength(3);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const offline = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const cached = await loadPolityManifest(offline, '/', 1001);
    expect(cached?.entries).toHaveLength(3);
    expect(offline).not.toHaveBeenCalled();
    const failing = vi.fn(async () => ({ ok: false, json: async () => ({}) })) as unknown as FetchLike;
    window.localStorage.clear();
    await expect(loadPolityManifest(failing, '/', 1002)).resolves.toBeNull();
  });
});
