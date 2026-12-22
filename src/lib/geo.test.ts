import { describe, expect, it } from 'vitest';
import { greatCircleArc, haversineKm } from './geo';

describe('great-circle arcs', () => {
  it('returns exact endpoints and a valid path', () => {
    const arc = greatCircleArc({ lon: 88.25, lat: 23.8 }, { lon: 28.98, lat: 41.01 }, 32);
    expect(arc).toHaveLength(33);
    expect(arc[0]).toEqual([88.25, 23.8]);
    expect(arc[arc.length - 1]).toEqual([28.98, 41.01]);
    expect(arc.every(([lon, lat]) => lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90)).toBe(true);
  });

  it('passes through the expected midpoint on a meridian', () => {
    const arc = greatCircleArc({ lon: 0, lat: 0 }, { lon: 0, lat: 60 }, 2);
    expect(arc[1][0]).toBeCloseTo(0, 6);
    expect(arc[1][1]).toBeCloseTo(30, 4);
  });

  it('degenerates safely for identical points and handles wraparound', () => {
    const same = greatCircleArc({ lon: 10, lat: 10 }, { lon: 10, lat: 10 }, 4);
    expect(same).toHaveLength(5);
    expect(same.every(([lon, lat]) => lon === 10 && lat === 10)).toBe(true);
    const wrap = greatCircleArc({ lon: 170, lat: 0 }, { lon: -170, lat: 0 }, 8);
    expect(wrap.every(([lon]) => lon >= -180 && lon <= 180)).toBe(true);
    const total = wrap.slice(1).reduce((sum, point, index) => sum + haversineKm({ lon: wrap[index][0], lat: wrap[index][1] }, { lon: point[0], lat: point[1] }), 0);
    expect(total).toBeGreaterThan(2000);
  });
});
