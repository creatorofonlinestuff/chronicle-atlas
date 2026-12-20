import { describe, expect, it } from 'vitest';
import { haversineKm, pointAlongLine } from './geo';

describe('geodesic helpers', () => {
  it('measures distance symmetrically and collapses identical points', () => {
    const delhi = { lon: 77.209, lat: 28.613 };
    const lahore = { lon: 74.358, lat: 31.52 };
    expect(haversineKm(delhi, lahore)).toBeCloseTo(haversineKm(lahore, delhi), 9);
    expect(haversineKm(delhi, delhi)).toBe(0);
  });

  it('interpolates along a polyline', () => {
    const line: [number, number][] = [
      [70, 20],
      [80, 20],
      [80, 30],
    ];
    const start = pointAlongLine(line, 0);
    const end = pointAlongLine(line, 1);
    const quarter = pointAlongLine(line, 0.25);
    const half = pointAlongLine(line, 0.5);
    expect(start).toEqual([70, 20]);
    expect(end).toEqual([80, 30]);
    expect(quarter?.[1]).toBeCloseTo(20, 6);
    expect(quarter?.[0]).toBeGreaterThan(70);
    expect(quarter?.[0]).toBeLessThan(80);
    expect(half?.[0]).toBeCloseTo(80, 6);
    expect(half?.[1]).toBeGreaterThan(20);
    expect(half?.[1]).toBeLessThan(30);
  });

  it('clamps out-of-range fractions', () => {
    const line: [number, number][] = [
      [70, 20],
      [80, 20],
    ];
    expect(pointAlongLine(line, -2)).toEqual([70, 20]);
    expect(pointAlongLine(line, 5)).toEqual([80, 20]);
  });

  it('handles degenerate input', () => {
    expect(pointAlongLine([], 0.5)).toBeNull();
    expect(pointAlongLine([[77, 28]], 0.5)).toEqual([77, 28]);
    expect(pointAlongLine([[77, 28], [77, 28]], 0.5)).toEqual([77, 28]);
  });
});
