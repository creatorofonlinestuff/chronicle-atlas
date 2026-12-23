/* tslint:disable */
/* eslint-disable */

export function branch_divergence_wasm(a: string, b: string): number;

/**
 * Build the interval segment tree and spatial grid after the views are filled.
 */
export function build_index(): void;

/**
 * Per-grid-cell count of events decluttered by the current LOD pass.
 */
export function cluster_counts_view(): Uint32Array;

export function cluster_lanes_wasm(positions: Float64Array | number[], min_gap: number, lane_count: number): Uint32Array;

export function clustered_count(): number;

export function ends_view(): Float64Array;

export function events_in_range_wasm(events: Float64Array | number[], start: number, end: number): Uint32Array;

export function grid_shape(): Uint32Array;

export function hash_distance_wasm(a: string, b: string): number;

/**
 * Importance level (0-3) per event, used by the zoom-adaptive LOD.
 */
export function importance_view(): Uint8Array;

export function indices_len(): number;

/**
 * Pointer + length of the visible index slice in linear memory. A caller
 * that only needs to read results can avoid constructing a typed array.
 */
export function indices_ptr(): number;

export function indices_view(): Uint32Array;

export function intervals_in_range_wasm(starts: Float64Array | number[], ends: Float64Array | number[], year: number): Uint32Array;

export function lanes_len(): number;

export function lanes_ptr(): number;

export function lanes_view(): Uint32Array;

export function lats_view(): Float64Array;

/**
 * Packed dataset handoff. Equivalent to `prepare_events`: the caller fills
 * the zero-copy views over linear memory (the Wasm form of a ptr+len
 * slice) and then calls `build_index`.
 */
export function load_events_packed(count: number): void;

export function lons_view(): Float64Array;

/**
 * Resize the internal input/output buffers once, before handing out views.
 */
export function prepare_events(count: number): void;

export function query_index(start: number, end: number, min_lon: number, min_lat: number, max_lon: number, max_lat: number, lane_count: number): number;

/**
 * Single fused pass for frame-pacing stress: filter by year, cull by
 * viewport, declutter by zoom, pack lanes.
 */
export function scrub_frame(year: number, min_lon: number, min_lat: number, max_lon: number, max_lat: number, zoom: number): number;

/**
 * Zero-copy view into WebAssembly linear memory. The caller must fill it
 * before the next Wasm call that can reallocate the buffer.
 */
export function starts_view(): Float64Array;

export function timeline_hash_wasm(input: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly branch_divergence_wasm: (a: number, b: number, c: number, d: number) => number;
    readonly build_index: () => void;
    readonly cluster_counts_view: () => any;
    readonly cluster_lanes_wasm: (a: number, b: number, c: number, d: number) => [number, number];
    readonly clustered_count: () => number;
    readonly ends_view: () => any;
    readonly events_in_range_wasm: (a: number, b: number, c: number, d: number) => [number, number];
    readonly grid_shape: () => [number, number];
    readonly hash_distance_wasm: (a: number, b: number, c: number, d: number) => number;
    readonly importance_view: () => any;
    readonly indices_len: () => number;
    readonly indices_ptr: () => number;
    readonly indices_view: () => any;
    readonly intervals_in_range_wasm: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly lanes_len: () => number;
    readonly lanes_ptr: () => number;
    readonly lanes_view: () => any;
    readonly lats_view: () => any;
    readonly load_events_packed: (a: number) => void;
    readonly lons_view: () => any;
    readonly prepare_events: (a: number) => void;
    readonly query_index: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly scrub_frame: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly starts_view: () => any;
    readonly timeline_hash_wasm: (a: number, b: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
