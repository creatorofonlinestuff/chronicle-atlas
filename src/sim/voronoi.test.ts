import { describe, expect, it } from 'vitest';
import type { Hub } from '../data/types';
import { bboxForHubs, voronoiGeoJSON, weightedVoronoi, type VoronoiSite } from './voronoi';

const sites: VoronoiSite[] = [
  { id: 'delhi', lon: 77.2, lat: 28.6, weight: 1.4 },
  { id: 'mumbai', lon: 72.9, lat: 19.1, weight: 1.2 },
  { id: 'kolkata', lon: 88.4, lat: 22.6, weight: 1.0 },
];

const bbox: [number, number, number, number] = [68, 8, 97, 36];

describe('weighted Voronoi influence', () => {
  it('assigns every site a territory', () => {
    const cells = weightedVoronoi(sites, bbox, 60);
    expect(cells).toHaveLength(3);
    expect(cells.every((c) => c.rings.length > 0)).toBe(true);
    expect(cells.every((c) => c.areaKm2 > 0)).toBe(true);
  });

  it('a heavier site wins more territory', () => {
    const cells = weightedVoronoi(
      [
        { id: 'heavy', lon: 78, lat: 22, weight: 2.5 },
        { id: 'light', lon: 79, lat: 22, weight: 0.5 },
      ],
      [70, 15, 88, 30],
      70,
    );
    const heavy = cells.find((c) => c.id === 'heavy');
    const light = cells.find((c) => c.id === 'light');
    expect(heavy!.areaKm2).toBeGreaterThan(light!.areaKm2);
  });

  it('is deterministic', () => {
    expect(weightedVoronoi(sites, bbox, 40)).toEqual(weightedVoronoi(sites, bbox, 40));
  });

  it('emits valid GeoJSON', () => {
    const fc = voronoiGeoJSON(weightedVoronoi(sites, bbox, 30));
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features).toHaveLength(3);
    expect(fc.features[0].geometry.type).toBe('MultiPolygon');
  });

  it('computes a padded bounding box for hubs', () => {
    const hubs: Hub[] = [
      { id: 'a', name: 'A', lon: 70, lat: 20, basePop: 1, baseWealth: 1 },
      { id: 'b', name: 'B', lon: 80, lat: 30, basePop: 1, baseWealth: 1 },
    ];
    expect(bboxForHubs(hubs, 1)).toEqual([69, 19, 81, 31]);
  });
});
