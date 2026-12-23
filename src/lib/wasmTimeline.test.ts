import { describe, expect, it, vi } from 'vitest';
import {
  clusterLanes,
  createZeroCopyTimeline,
  engineFor,
  eventsInRange,
  intervalsInRange,
  supportsZeroCopy,
  type DatedPoint,
  type WasmTimelineModule,
  type ZeroCopyWasmTimeline,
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

function fakeZeroCopy(): ZeroCopyWasmTimeline {
  let starts = new Float64Array(0);
  let ends = new Float64Array(0);
  let lons = new Float64Array(0);
  let lats = new Float64Array(0);
  let importance = new Uint8Array(0);
  let clusterCounts = new Uint32Array(0);
  let out = new Uint32Array(0);
  let lanes = new Uint32Array(0);
  let count = 0;
  let clustered = 0;
  const query = (
    start: number,
    end: number,
    minLon: number,
    minLat: number,
    maxLon: number,
    maxLat: number,
    laneCount: number,
  ) => {
    const [lo, hi] = start <= end ? [start, end] : [end, start];
    count = 0;
    clustered = 0;
    for (let i = 0; i < starts.length; i += 1) {
      const a = Math.min(starts[i], ends[i]);
      const b = Math.max(starts[i], ends[i]);
      if (b < lo || a > hi) continue;
      if (lons[i] < minLon || lons[i] > maxLon || lats[i] < minLat || lats[i] > maxLat) continue;
      out[count] = i;
      lanes[count] = count % Math.max(1, laneCount);
      count += 1;
    }
    return count;
  };
  return {
    prepare_events(size) {
      starts = new Float64Array(size);
      ends = new Float64Array(size);
      lons = new Float64Array(size);
      lats = new Float64Array(size);
      importance = new Uint8Array(size);
      clusterCounts = new Uint32Array(72);
      out = new Uint32Array(size);
      lanes = new Uint32Array(size);
    },
    starts_view: () => starts,
    ends_view: () => ends,
    lons_view: () => lons,
    lats_view: () => lats,
    importance_view: () => importance,
    build_index() {},
    query_index: query,
    scrub_frame(year, minLon, minLat, maxLon, maxLat, zoom) {
      const required = zoom < 3 ? 3 : zoom < 5 ? 2 : zoom < 7 ? 1 : 0;
      count = 0;
      clustered = 0;
      clusterCounts.fill(0);
      for (let i = 0; i < starts.length; i += 1) {
        const a = Math.min(starts[i], ends[i]);
        const b = Math.max(starts[i], ends[i]);
        if (year < a || year > b) continue;
        if (lons[i] < minLon || lons[i] > maxLon || lats[i] < minLat || lats[i] > maxLat) continue;
        if (importance[i] < required) {
          clustered += 1;
          clusterCounts[0] += 1;
          continue;
        }
        out[count] = i;
        lanes[count] = count % 3;
        count += 1;
      }
      return count;
    },
    indices_view: () => out,
    lanes_view: () => lanes,
    cluster_counts_view: () => clusterCounts,
    clustered_count: () => clustered,
  };
}

describe('zero-copy Wasm index', () => {
  const events: DatedPoint[] = [
    { start: -500, end: 500, lon: 80, lat: 25 },
    { start: 100, end: 300, lon: 20, lat: 10 },
    { start: 1200, end: 1300, lon: 80, lat: 25 },
    { start: 1400, end: 1500, lon: -60, lat: -20 },
  ];

  it('detects the zero-copy capability set', () => {
    expect(supportsZeroCopy(fakeZeroCopy())).toBe(true);
    expect(supportsZeroCopy({ timeline_hash_wasm: () => 'x' })).toBe(false);
    expect(supportsZeroCopy(null)).toBe(false);
  });

  it('writes inputs into Wasm views and queries without copying results back', () => {
    const timeline = createZeroCopyTimeline(fakeZeroCopy(), events);
    expect(timeline).not.toBeNull();
    expect(timeline?.size).toBe(4);
    const result = timeline?.query(-100, 250, [-180, -90, 180, 90], 3);
    expect(result?.count).toBe(2);
    expect([...(result?.indices ?? []).slice(0, result?.count ?? 0)]).toEqual([0, 1]);
    expect([...(result?.lanes ?? []).slice(0, result?.count ?? 0)]).toEqual([0, 1]);
    const spatial = timeline?.query(-100, 250, [70, 20, 90, 30], 2);
    expect([...(spatial?.indices ?? []).slice(0, spatial?.count ?? 0)]).toEqual([0]);
    expect(spatial?.count).toBe(1);
  });

  it('fuses year, viewport and lanes through scrub_frame', () => {
    const timeline = createZeroCopyTimeline(fakeZeroCopy(), events);
    const result = timeline?.scrub(1250, [-180, -90, 180, 90], 8);
    expect(result?.count).toBe(1);
    expect([...(result?.indices ?? []).slice(0, result?.count ?? 0)]).toEqual([2]);
    // Zoom 2 only renders importance 3; the default importance is 2.
    const decluttered = timeline?.scrub(1250, [-180, -90, 180, 90], 2);
    expect(decluttered?.count).toBe(0);
    expect(decluttered?.clustered).toBe(1);
    // Without the fused export the adapter falls back to query(year, year).
    const withoutScrub = fakeZeroCopy();
    delete withoutScrub.scrub_frame;
    const fallback = createZeroCopyTimeline(withoutScrub, events);
    const fallbackResult = fallback?.scrub(1250);
    expect([...(fallbackResult?.indices ?? [])].slice(0, fallbackResult?.count ?? 0)).toEqual([2]);
  });

  it('matches the TS interval fallback on random data', () => {
    const random = mulberry32(7);
    const generated: DatedPoint[] = Array.from({ length: 300 }, () => {
      const start = Math.round(random() * 5000 - 3000);
      return {
        start,
        end: start + Math.round(random() * 400),
        lon: random() * 340 - 170,
        lat: random() * 160 - 80,
      };
    });
    const timeline = createZeroCopyTimeline(fakeZeroCopy(), generated);
    for (let run = 0; run < 30; run += 1) {
      const lo = random() * 5000 - 3000;
      const hi = lo + random() * 500;
      const minLon = random() * 340 - 170;
      const minLat = random() * 160 - 80;
      const bbox: [number, number, number, number] = [minLon, minLat, minLon + 80, minLat + 50];
      const expected = generated
        .map((event, index) => ({ event, index }))
        .filter(({ event }) => {
          const a = Math.min(event.start, event.end);
          const b = Math.max(event.start, event.end);
          return b >= lo && a <= hi && event.lon >= bbox[0] && event.lon <= bbox[2] && event.lat >= bbox[1] && event.lat <= bbox[3];
        })
        .map(({ index }) => index);
      const query = timeline?.query(lo, hi, bbox, 3);
      const actual = [...(query?.indices ?? [])].slice(0, query?.count ?? 0);
      expect(actual).toEqual(expected);
    }
  });

  it('returns null for an empty corpus or a module without the bridge', () => {
    expect(createZeroCopyTimeline(fakeZeroCopy(), [])).toBeNull();
    expect(createZeroCopyTimeline({ timeline_hash_wasm: () => 'x' }, events)).toBeNull();
  });
});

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
