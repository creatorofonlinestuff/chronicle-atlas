import { describe, expect, it, vi } from 'vitest';
import {
  clusterLanes,
  engineFor,
  eventsInRange,
  intervalsInRange,
  type WasmTimelineModule,
} from './wasmTimeline';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const referenceWasm: WasmTimelineModule = {
  events_in_range_wasm: (events, start, end) => {
    const [lo, hi] = start <= end ? [start, end] : [end, start];
    const out: number[] = [];
    events.forEach((year, index) => {
      if (Number.isFinite(year) && year >= lo && year <= hi) out.push(index);
    });
    return Uint32Array.from(out);
  },
  intervals_in_range_wasm: (starts, ends, year) => {
    const out: number[] = [];
    for (let i = 0; i < Math.min(starts.length, ends.length); i += 1) {
      const a = Math.min(starts[i], ends[i]);
      const b = Math.max(starts[i], ends[i]);
      if (year >= a && year <= b) out.push(i);
    }
    return Uint32Array.from(out);
  },
  cluster_lanes_wasm: (positions, minGap, laneCount) => {
    const lanes = Math.max(1, laneCount);
    const ends = Array.from({ length: lanes }, () => Number.NEGATIVE_INFINITY);
    const out: number[] = [];
    for (const position of positions) {
      if (!Number.isFinite(position)) {
        out.push(0);
        continue;
      }
      let lane = ends.findIndex((end) => position - end >= minGap);
      if (lane < 0) lane = ends.reduce((best, end, index) => (end < ends[best] ? index : best), 0);
      ends[lane] = position;
      out.push(lane);
    }
    return Uint32Array.from(out);
  },
};

describe('Wasm timeline adapter', () => {
  it('uses inclusive, order-independent ranges in the TS fallback', () => {
    const events = [-2600, -480, 77, 1757, 1991];
    expect(eventsInRange(events, -500, 100)).toEqual([1, 2]);
    expect(eventsInRange(events, 100, -500)).toEqual([1, 2]);
    expect(eventsInRange(events, 1757, 1757)).toEqual([3]);
    expect(eventsInRange(events, Number.NaN, 5)).toEqual([]);
  });

  it('finds intervals containing a year and truncates mismatched arrays', () => {
    const starts = [1791, -2600, 1347];
    const ends = [1804, -1900, 1353, 9999];
    expect(intervalsInRange(starts, ends, 1800)).toEqual([0]);
    expect(intervalsInRange(starts, ends, -2000)).toEqual([1]);
    expect(intervalsInRange(starts, ends, 0)).toEqual([]);
    expect(intervalsInRange([], [], 0)).toEqual([]);
  });

  it('assigns bounded greedy lanes and handles invalid positions', () => {
    expect(clusterLanes([0, 1, 2, 3, 4, 5], 2.4, 3)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(clusterLanes([0, 0.1, 0.2, 0.3], 2.4, 3)).toEqual([0, 1, 2, 0]);
    expect(clusterLanes([Number.NaN, 4], 2.4, 2)).toEqual([0, 0]);
    expect(clusterLanes([1, 2], 0, 0)).toEqual([0, 0]);
  });

  it('matches the Rust reference semantics on random inputs', () => {
    const random = mulberry32(42);
    for (let run = 0; run < 20; run += 1) {
      const events = Array.from({ length: 200 }, () => Math.round((random() * 5000 - 3000) * 10) / 10);
      const start = random() * 4000 - 2500;
      const end = start + random() * 800;
      expect(eventsInRange(events, start, end, referenceWasm)).toEqual(eventsInRange(events, start, end));
      const lanes = Array.from({ length: 200 }, () => random() * 100);
      expect(clusterLanes(lanes, 2.4, 3, referenceWasm)).toEqual(clusterLanes(lanes, 2.4, 3));
    }
  });

  it('falls back when the Wasm function throws or is absent', () => {
    const throwing: WasmTimelineModule = {
      events_in_range_wasm: () => {
        throw new Error('wasm trap');
      },
      cluster_lanes_wasm: () => {
        throw new Error('wasm trap');
      },
    };
    expect(eventsInRange([1, 2, 3], 1, 2, throwing)).toEqual([0, 1]);
    expect(clusterLanes([0, 1, 2], 2.4, 2, throwing)).toEqual([0, 1, 0]);
    // Capability is reported by presence; an individual trapping call still
    // falls back to TypeScript without changing the engine label.
    expect(engineFor(throwing)).toBe('wasm');
    expect(engineFor(referenceWasm)).toBe('wasm');
    expect(engineFor(null)).toBe('ts');
  });

  it('prefers the Wasm implementation when it succeeds', () => {
    const spy = vi.fn(() => Uint32Array.from([7]));
    expect(eventsInRange([1, 2, 3], 1, 3, { events_in_range_wasm: spy })).toEqual([7]);
    expect(spy).toHaveBeenCalledOnce();
  });
});
