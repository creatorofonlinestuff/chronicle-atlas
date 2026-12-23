/**
 * Thin adapter over the Rust/Wasm timeline kernel.
 *
 * Every call has a TypeScript fallback with identical semantics, so the atlas
 * works when the Wasm artifact is absent, blocked or throws. The Rust source
 * (rust-timeline/src/lib.rs) is the parity reference and has its own tests.
 */
export interface WasmTimelineModule {
  default?: () => Promise<unknown>;
  timeline_hash_wasm?: (input: string) => string;
  branch_divergence_wasm?: (a: string, b: string) => number;
  hash_distance_wasm?: (a: string, b: string) => number;
  events_in_range_wasm?: (events: Float64Array, start: number, end: number) => Uint32Array;
  intervals_in_range_wasm?: (starts: Float64Array, ends: Float64Array, year: number) => Uint32Array;
  cluster_lanes_wasm?: (positions: Float64Array, minGap: number, laneCount: number) => Uint32Array;
}

export type TimelineEngine = 'wasm' | 'ts';

/**
 * Zero-copy extension of the Wasm module. Inputs are written into views over
 * WebAssembly linear memory; query results are views over preallocated output
 * buffers. A returned view is valid until the next query.
 */
export interface ZeroCopyWasmTimeline extends WasmTimelineModule {
  prepare_events?: (count: number) => void;
  /** Packed handoff alias: views over linear memory are the ptr+len slice. */
  load_events_packed?: (count: number) => void;
  starts_view?: () => Float64Array;
  ends_view?: () => Float64Array;
  lons_view?: () => Float64Array;
  lats_view?: () => Float64Array;
  importance_view?: () => Uint8Array;
  build_index?: () => void;
  query_index?: (
    start: number,
    end: number,
    minLon: number,
    minLat: number,
    maxLon: number,
    maxLat: number,
    laneCount: number,
  ) => number;
  /** Fused temporal + spatial + LOD + lane pass over the prepared index. */
  scrub_frame?: (
    year: number,
    minLon: number,
    minLat: number,
    maxLon: number,
    maxLat: number,
    zoom: number,
  ) => number;
  indices_view?: () => Uint32Array;
  lanes_view?: () => Uint32Array;
  cluster_counts_view?: () => Uint32Array;
  clustered_count?: () => number;
  indices_ptr?: () => number;
  indices_len?: () => number;
  lanes_ptr?: () => number;
  lanes_len?: () => number;
}

export interface DatedPoint {
  start: number;
  end: number;
  lon: number;
  lat: number;
  /** LOD importance 0-3; defaults to 2 (survives down to zoom 5). */
  importance?: number;
}

export interface ZeroCopyQuery {
  count: number;
  /** Events dropped by the zoom-adaptive LOD, kept as per-cell cluster counts. */
  clustered: number;
  /** Valid until the next query. */
  indices: Uint32Array;
  /** Valid until the next query. */
  lanes: Uint32Array;
}

export interface ZeroCopyTimeline {
  size: number;
  query: (start: number, end: number, bbox?: [number, number, number, number], laneCount?: number) => ZeroCopyQuery;
  /** One fused pass for frame-pacing scrubs; falls back to query(year, year). */
  scrub: (year: number, bbox?: [number, number, number, number], zoom?: number) => ZeroCopyQuery;
}

/**
 * Zoom-adaptive LOD threshold, mirrored in Rust (`lod_importance`), Python and
 * Go. Higher zoom shows more detail.
 */
export function lodImportance(zoom: number): number {
  if (!Number.isFinite(zoom)) return 0;
  if (zoom < 3) return 3;
  if (zoom < 5) return 2;
  if (zoom < 7) return 1;
  return 0;
}

export function supportsZeroCopy(wasm?: WasmTimelineModule | null): wasm is ZeroCopyWasmTimeline {
  const candidate = wasm as ZeroCopyWasmTimeline | null | undefined;
  return Boolean(
    (candidate?.prepare_events || candidate?.load_events_packed) &&
      candidate?.starts_view &&
      candidate?.ends_view &&
      candidate?.lons_view &&
      candidate?.lats_view &&
      candidate?.build_index &&
      candidate?.query_index &&
      candidate?.indices_view &&
      candidate?.lanes_view,
  );
}

/**
 * Build the Rust interval/grid index once. Returns null when the deployment is
 * using the TypeScript fallback, so callers keep a deterministic path.
 */
export function createZeroCopyTimeline(
  wasm: WasmTimelineModule | null | undefined,
  events: DatedPoint[],
): ZeroCopyTimeline | null {
  if (!supportsZeroCopy(wasm) || events.length === 0) return null;
  const module = wasm;
  (module.prepare_events ?? module.load_events_packed)?.(events.length);
  const starts = module.starts_view?.();
  const ends = module.ends_view?.();
  const lons = module.lons_view?.();
  const lats = module.lats_view?.();
  const importance = module.importance_view?.();
  if (!starts || !ends || !lons || !lats || starts.length < events.length) return null;
  for (let index = 0; index < events.length; index += 1) {
    starts[index] = events[index].start;
    ends[index] = events[index].end;
    lons[index] = events[index].lon;
    lats[index] = events[index].lat;
    if (importance && index < importance.length) {
      importance[index] = Math.max(0, Math.min(3, Math.round(events[index].importance ?? 2)));
    }
  }
  module.build_index?.();
  // Views over linear memory are stable once the index is built, so they are
  // created once instead of allocating two typed arrays per scrub.
  const indicesView = module.indices_view?.() ?? new Uint32Array(0);
  const lanesView = module.lanes_view?.() ?? new Uint32Array(0);
  const result = { count: 0, clustered: 0, indices: indicesView, lanes: lanesView };
  const read = (count: number): ZeroCopyQuery => {
    result.count = count;
    result.clustered = module.clustered_count?.() ?? 0;
    result.indices = indicesView;
    result.lanes = lanesView;
    return result;
  };
  const query = (
    start: number,
    end: number,
    bbox: [number, number, number, number] = [-180, -90, 180, 90],
    laneCount = 3,
  ): ZeroCopyQuery => {
    const count = module.query_index?.(start, end, bbox[0], bbox[1], bbox[2], bbox[3], laneCount) ?? 0;
    return read(count);
  };
  return {
    size: events.length,
    query,
    scrub: (year, bbox = [-180, -90, 180, 90], zoom = 0) => {
      if (!module.scrub_frame) return query(year, year, bbox, 3);
      return read(module.scrub_frame(year, bbox[0], bbox[1], bbox[2], bbox[3], zoom));
    },
  };
}

function normalisedRange(start: number, end: number): [number, number] {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return [Number.NaN, Number.NaN];
  return start <= end ? [start, end] : [end, start];
}

/** Indices of point events inside an inclusive, order-independent range. */
export function eventsInRange(
  events: number[],
  start: number,
  end: number,
  wasm?: WasmTimelineModule | null,
): number[] {
  const [lo, hi] = normalisedRange(start, end);
  if (Number.isNaN(lo)) return [];
  if (wasm?.events_in_range_wasm) {
    try {
      return Array.from(wasm.events_in_range_wasm(Float64Array.from(events), lo, hi));
    } catch {
      // Fall through to TypeScript.
    }
  }
  return events.flatMap((year, index) => (Number.isFinite(year) && year >= lo && year <= hi ? [index] : []));
}

/** Indices of intervals (start/end pairs) containing a year. */
export function intervalsInRange(
  starts: number[],
  ends: number[],
  year: number,
  wasm?: WasmTimelineModule | null,
): number[] {
  const count = Math.min(starts.length, ends.length);
  if (!Number.isFinite(year) || count === 0) return [];
  if (wasm?.intervals_in_range_wasm) {
    try {
      return Array.from(
        wasm.intervals_in_range_wasm(
          Float64Array.from(starts.slice(0, count)),
          Float64Array.from(ends.slice(0, count)),
          year,
        ),
      );
    } catch {
      // Fall through to TypeScript.
    }
  }
  const out: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const a = Math.min(starts[index], ends[index]);
    const b = Math.max(starts[index], ends[index]);
    if (year >= a && year <= b) out.push(index);
  }
  return out;
}

/**
 * Greedy lane assignment for timeline ticks. Positions must be in placement
 * order. Mirrors `cluster_lanes` in rust-timeline/src/lib.rs.
 */
export function clusterLanes(
  positions: number[],
  minGap = 2.4,
  laneCount = 3,
  wasm?: WasmTimelineModule | null,
): number[] {
  const lanes = Math.max(1, Math.round(laneCount));
  const gap = Number.isFinite(minGap) && minGap > 0 ? minGap : 0;
  if (wasm?.cluster_lanes_wasm) {
    try {
      return Array.from(wasm.cluster_lanes_wasm(Float64Array.from(positions), gap, lanes));
    } catch {
      // Fall through to TypeScript.
    }
  }
  const ends = Array.from({ length: lanes }, () => Number.NEGATIVE_INFINITY);
  const out: number[] = [];
  for (const position of positions) {
    if (!Number.isFinite(position)) {
      out.push(0);
      continue;
    }
    let lane = ends.findIndex((end) => position - end >= gap);
    if (lane < 0) {
      lane = ends.reduce((best, end, index) => (end < ends[best] ? index : best), 0);
    }
    ends[lane] = position;
    out.push(lane);
  }
  return out;
}

export function engineFor(wasm?: WasmTimelineModule | null): TimelineEngine {
  return wasm?.cluster_lanes_wasm && wasm?.events_in_range_wasm ? 'wasm' : 'ts';
}
