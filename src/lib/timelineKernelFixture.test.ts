import { describe, expect, it } from 'vitest';
import fixture from '../../tests/fixtures/timeline_kernel.json';
import { clusterLanes, eventsInRange, intervalsInRange } from './wasmTimeline';

function pointInRing(point: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

describe('shared cross-language timeline fixture (TypeScript)', () => {
  it('matches event interval queries', () => {
    expect(eventsInRange(fixture.events, fixture.range[0], fixture.range[1])).toEqual(
      fixture.expected_event_indices,
    );
  });

  it('matches case-span interval queries', () => {
    expect(
      intervalsInRange(
        fixture.intervals.starts,
        fixture.intervals.ends,
        fixture.intervals.year,
      ),
    ).toEqual(fixture.intervals.expected);
  });

  it('matches lane packing', () => {
    expect(
      clusterLanes(fixture.lanes.positions, fixture.lanes.min_gap, fixture.lanes.lane_count),
    ).toEqual(fixture.lanes.expected);
  });

  it('matches the π and point-in-polygon numeric fixtures', () => {
    expect(fixture.pi.circumference / fixture.pi.diameter).toBeCloseTo(fixture.pi.expected_ratio, 12);
    const ring = fixture.point_in_polygon.ring as [number, number][];
    expect(pointInRing(fixture.point_in_polygon.point as [number, number], ring)).toBe(
      fixture.point_in_polygon.expected_inside,
    );
    expect(pointInRing(fixture.point_in_polygon.outside as [number, number], ring)).toBe(
      fixture.point_in_polygon.expected_outside,
    );
  });
});
