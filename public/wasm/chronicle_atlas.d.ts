/* tslint:disable */
/* eslint-disable */

export function branch_divergence_wasm(a: string, b: string): number;

export function cluster_lanes_wasm(positions: Float64Array | number[], min_gap: number, lane_count: number): Uint32Array;

export function events_in_range_wasm(events: Float64Array | number[], start: number, end: number): Uint32Array;

export function hash_distance_wasm(a: string, b: string): number;

export function intervals_in_range_wasm(starts: Float64Array | number[], ends: Float64Array | number[], year: number): Uint32Array;

export function timeline_hash_wasm(input: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly branch_divergence_wasm: (a: number, b: number, c: number, d: number) => number;
    readonly cluster_lanes_wasm: (a: number, b: number, c: number, d: number) => [number, number];
    readonly events_in_range_wasm: (a: number, b: number, c: number, d: number) => [number, number];
    readonly hash_distance_wasm: (a: number, b: number, c: number, d: number) => number;
    readonly intervals_in_range_wasm: (a: number, b: number, c: number, d: number, e: number) => [number, number];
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
