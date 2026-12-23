import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import type { BoundaryCollection } from '../lib/historicalBoundaries';
import { confidenceEllipse } from '../sim/reconKalman';
import { diag } from '../sim/reconKalman';
import { entropyGrid } from '../sim/particleFilter';
import type { SupplyFlow } from '../sim/supplyTransport';
import {
  entropyHeatmapFeatures,
  epidemicFrontFeatures,
  eraSourceKey,
  isochroneFeatures,
  reconEllipseFeature,
  supplyFlowFeatures,
} from './overlayData';

const scenario = SCENARIOS[0];
const [hubA, hubB] = scenario.hubs;

describe('map overlay data', () => {
  it('keys era sources by snapshot year so same-era scrubs are coalesced', () => {
    const withEra = (eraYear: number) =>
      ({
        type: 'FeatureCollection',
        features: [{ properties: { eraYear } }],
      }) as unknown as BoundaryCollection;
    expect(eraSourceKey(null)).toBe('empty');
    expect(eraSourceKey({ type: 'FeatureCollection', features: [] })).toBe('empty');
    expect(eraSourceKey(withEra(1715))).toBe('era:1715');
    expect(eraSourceKey(withEra(1715))).toBe(eraSourceKey(withEra(1715)));
    expect(eraSourceKey(withEra(1783))).not.toBe(eraSourceKey(withEra(1715)));
  });

  it('turns routed supply into corridor line features', () => {
    const flows: SupplyFlow[] = [
      { corridorId: 'c1', from: hubA.id, to: hubB.id, volume: 12.5 },
      { corridorId: 'ghost', from: hubA.id, to: 'missing', volume: 3 },
    ];
    const result = supplyFlowFeatures(scenario.hubs, flows);
    expect(result.type).toBe('FeatureCollection');
    expect(result.features).toHaveLength(1);
    const [feature] = result.features;
    expect(feature.properties).toEqual({ volume: 12.5, corridorId: 'c1' });
    expect(feature.geometry).toEqual({
      type: 'LineString',
      coordinates: [
        [hubA.lon, hubA.lat],
        [hubB.lon, hubB.lat],
      ],
    });
  });

  it('builds a closed confidence ellipse polygon or null', () => {
    expect(reconEllipseFeature(null)).toBeNull();
    const ellipse = confidenceEllipse(
      {
        mean: [78, 22, 0, 0],
        covariance: diag([4, 1, 1, 1]),
      },
      0.95,
    );
    const feature = reconEllipseFeature(ellipse);
    expect(feature).not.toBeNull();
    expect(feature?.geometry.type).toBe('Polygon');
    const ring = feature?.geometry.coordinates[0] as [number, number][];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(feature?.properties.confidence).toBe(0.95);
    expect(feature?.properties.semiMajor).toBeCloseTo(ellipse.semiMajor, 9);
  });

  it('places epidemic intensities on known hubs only', () => {
    const result = epidemicFrontFeatures(scenario.hubs, [
      { hubId: hubA.id, intensity: 0.4 },
      { hubId: 'missing', intensity: 1 },
    ]);
    expect(result.features).toHaveLength(1);
    expect(result.features[0].geometry).toEqual({ type: 'Point', coordinates: [hubA.lon, hubA.lat] });
    expect(result.features[0].properties).toEqual({ hubId: hubA.id, intensity: 0.4 });
  });

  it('wraps isochrone rings as multi-polygons and skips empty bands', () => {
    const result = isochroneFeatures([
      { band: 0, threshold: 25, rings: [], cells: 0 },
      {
        band: 1,
        threshold: 50,
        rings: [
          [
            [70, 20],
            [71, 20],
            [71, 21],
          ],
        ],
        cells: 3,
      },
    ]);
    expect(result.features).toHaveLength(1);
    expect(result.features[0].properties).toEqual({ band: 1, threshold: 50 });
    expect(result.features[0].geometry.type).toBe('MultiPolygon');
    expect(result.features[0].geometry.coordinates).toEqual([
      [
        [
          [70, 20],
          [71, 20],
          [71, 21],
        ],
      ],
    ]);
  });

  it('returns empty collections rather than throwing on empty input', () => {
    expect(supplyFlowFeatures([], []).features).toEqual([]);
    expect(epidemicFrontFeatures([], []).features).toEqual([]);
    expect(isochroneFeatures([]).features).toEqual([]);
    expect(entropyHeatmapFeatures([]).features).toEqual([]);
  });

  it('turns occupied entropy cells into closed heatmap squares', () => {
    const particles = [
      { lon: 70.1, lat: 20.1, weight: 0.5 },
      { lon: 70.2, lat: 20.2, weight: 0.5 },
    ];
    const grid = entropyGrid(particles, { minLon: 70, maxLon: 71, minLat: 20, maxLat: 21 }, 2, 2);
    const features = entropyHeatmapFeatures(grid.cells);
    expect(features.features).toHaveLength(1);
    const feature = features.features[0];
    expect(feature.properties.probability).toBeCloseTo(1, 12);
    expect(feature.properties.entropy).toBeCloseTo(0, 12);
    expect(feature.geometry.type).toBe('Polygon');
    if (feature.geometry.type !== 'Polygon') throw new Error('expected a polygon');
    const ring = feature.geometry.coordinates[0];
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });
});
