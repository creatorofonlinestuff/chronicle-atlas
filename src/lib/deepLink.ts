/**
 * Shareable deep links for the case-study workspace.
 *
 * Query parameters are canonicalised and sanitised: unknown case ids, missing
 * comparison partners, non-numeric years and out-of-range camera values are
 * dropped or clamped rather than trusted. Unknown parameters (for example the
 * `?stress=` benchmark flag) are preserved when the URL is rewritten.
 */
import { CAUSAL_EDGE_TYPES, type CausalEdgeType } from './causalGraph';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../i18n';

export interface DeepLinkBounds {
  caseIds: ReadonlySet<string>;
  minYear: number;
  maxYear: number;
}

export interface DeepLinkCamera {
  lon: number;
  lat: number;
  zoom: number;
}

export interface DeepLinkState {
  /** Case-study timeline year. */
  year?: number;
  /** Selected case-study id. */
  a?: string;
  /** Comparison partner; only kept when `a` is valid and different. */
  b?: string;
  /** Active causal edge filters; absent means every type. */
  edges?: CausalEdgeType[];
  /** Severed causal edge keys (`TYPE:from->to`). */
  severed?: string[];
  /** Shockwave seed case id. */
  shock?: string;
  /** Optional second shockwave origin, superposed with the first. */
  shock2?: string;
  /** UI locale; absent means English. */
  lang?: Locale;
  camera?: DeepLinkCamera;
}

const EDGE_TYPES = new Set<string>(CAUSAL_EDGE_TYPES);
const LOCALE_IDS = new Set<string>(LOCALES);
const SEVERED_KEY = /^[A-Z_]+:[a-z0-9-]+->[a-z0-9-]+$/;
const KNOWN_KEYS = ['year', 'a', 'b', 'edges', 'severed', 'shock', 'shock2', 'lang', 'lon', 'lat', 'zoom'] as const;

function finite(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function clampInt(value: string | null, min: number, max: number): number | undefined {
  const parsed = finite(value);
  return parsed === undefined ? undefined : Math.min(max, Math.max(min, Math.round(parsed)));
}

function clampFloat(value: string | null, min: number, max: number): number | undefined {
  const parsed = finite(value);
  return parsed === undefined ? undefined : Math.min(max, Math.max(min, parsed));
}

/** Round-trip stable, schema-validated parse of `?a=&b=&year=&edges=&lon=&lat=&zoom=`. */
export function parseDeepLink(search: string, bounds: DeepLinkBounds): DeepLinkState {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const state: DeepLinkState = {};
  const year = clampInt(params.get('year'), bounds.minYear, bounds.maxYear);
  if (year !== undefined) state.year = year;
  const a = params.get('a');
  if (a && bounds.caseIds.has(a)) state.a = a;
  const b = params.get('b');
  if (state.a && b && b !== state.a && bounds.caseIds.has(b)) state.b = b;
  const rawEdges = params.get('edges');
  if (rawEdges) {
    const types = rawEdges
      .split(',')
      .map((token) => token.trim().toUpperCase())
      .filter((token): token is CausalEdgeType => EDGE_TYPES.has(token));
    const unique = [...new Set(types)];
    // A full set is the default; keep the URL canonical by omitting it.
    if (unique.length && unique.length < CAUSAL_EDGE_TYPES.length) state.edges = unique;
  }
  const lang = params.get('lang');
  if (lang && LOCALE_IDS.has(lang)) state.lang = lang as Locale;
  const rawSevered = params.get('severed');
  if (rawSevered) {
    const keys = rawSevered
      .split(',')
      .map((key) => key.trim())
      .filter((key) => SEVERED_KEY.test(key));
    const unique = [...new Set(keys)].slice(0, 24);
    if (unique.length) state.severed = unique;
  }
  const shock = params.get('shock');
  if (shock && bounds.caseIds.has(shock)) state.shock = shock;
  const shock2 = params.get('shock2');
  if (state.shock && shock2 && shock2 !== state.shock && bounds.caseIds.has(shock2)) state.shock2 = shock2;
  const lon = clampFloat(params.get('lon'), -180, 180);
  const lat = clampFloat(params.get('lat'), -90, 90);
  const zoom = clampFloat(params.get('zoom'), 0, 18);
  if (lon !== undefined && lat !== undefined) state.camera = { lon, lat, zoom: zoom ?? 2 };
  return state;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Canonical query string (without `?`) for the known parameters. */
export function encodeDeepLink(state: DeepLinkState): string {
  const params = new URLSearchParams();
  if (state.year !== undefined && Number.isFinite(state.year)) params.set('year', String(Math.round(state.year)));
  if (state.a) params.set('a', state.a);
  if (state.a && state.b && state.b !== state.a) params.set('b', state.b);
  if (state.edges && state.edges.length && state.edges.length < CAUSAL_EDGE_TYPES.length) {
    params.set('edges', [...new Set(state.edges)].join(','));
  }
  if (state.lang && state.lang !== DEFAULT_LOCALE) params.set('lang', state.lang);
  if (state.severed?.length) params.set('severed', [...new Set(state.severed)].join(','));
  if (state.shock) params.set('shock', state.shock);
  if (state.shock && state.shock2 && state.shock2 !== state.shock) params.set('shock2', state.shock2);
  if (state.camera) {
    params.set('lon', String(round(state.camera.lon, 3)));
    params.set('lat', String(round(state.camera.lat, 3)));
    params.set('zoom', String(round(state.camera.zoom, 2)));
  }
  return params.toString();
}

/** Rewrite the known deep-link parameters while preserving unknown ones. */
export function mergeDeepLink(search: string, state: DeepLinkState): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  for (const key of KNOWN_KEYS) params.delete(key);
  new URLSearchParams(encodeDeepLink(state)).forEach((value, key) => params.set(key, value));
  return params.toString();
}
