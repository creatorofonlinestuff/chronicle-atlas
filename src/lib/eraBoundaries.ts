/**
 * Bundled era polity snapshots.
 *
 * The generated files in public/data/eras/ come from historical-basemaps
 * (GPL-3.0; see public/data/eras/manifest.json). They are approximate,
 * world-scale polygons and are always labelled with their exact era year.
 * Loading is lazy, validated and cached; a missing file is never fatal.
 */
import type { BoundaryCollection, BoundaryFeature, BoundaryResult } from './historicalBoundaries';
import { bboxIntersects, featureBounds } from './historicalBoundaries';
import { readCache, writeCache, type FetchLike } from './historicalKnowledge';

export const ERA_DATA_BASE = 'data/eras/';
export const ERA_LICENSE = 'GPL-3.0';
export const ERA_SOURCE_URL = 'https://github.com/aourednik/historical-basemaps';

export interface EraManifestEntry {
  id: string;
  year: number;
  label: string;
  file: string;
  featureCount: number;
  bytes: number;
  politySample: string[];
}

export interface EraManifest {
  version: number;
  generatedAt: string;
  source: string;
  sourceUrl: string;
  /** Pinned upstream commit for the GPL-3.0 derived data, when recorded. */
  sourceCommit?: string;
  sourceCommitUrl?: string;
  license: string;
  licenseUrl: string;
  note: string;
  eras: EraManifestEntry[];
}

export type EraRelation = 'exact' | 'earlier' | 'later';

export interface EraPick {
  era: EraManifestEntry;
  relation: EraRelation;
  deltaYears: number;
}

export interface EraBoundaryResult extends BoundaryResult {
  dataset: 'historical-basemaps';
  era: EraManifestEntry;
  relation: EraRelation;
  deltaYears: number;
  license: string;
}

let manifestPromise: Promise<EraManifest | null> | null = null;

/**
 * Bounded LRU of parsed era collections. Scrubbing back and forth across a
 * century reuses the same parsed GeoJSON objects, so MapLibre receives an
 * identical reference and no worker transfer or JSON parse is needed.
 */
export const ERA_MEMORY_CACHE_LIMIT = 6;
const eraMemory = new Map<string, BoundaryCollection>();

function eraMemoryGet(key: string): BoundaryCollection | undefined {
  const hit = eraMemory.get(key);
  if (!hit) return undefined;
  // Refresh recency.
  eraMemory.delete(key);
  eraMemory.set(key, hit);
  return hit;
}

function eraMemorySet(key: string, value: BoundaryCollection): void {
  eraMemory.delete(key);
  eraMemory.set(key, value);
  while (eraMemory.size > ERA_MEMORY_CACHE_LIMIT) {
    const oldest = eraMemory.keys().next().value;
    if (oldest === undefined) break;
    eraMemory.delete(oldest);
  }
}

export function clearEraMemoryCache(): void {
  eraMemory.clear();
}

export function eraMemoryCacheSize(): number {
  return eraMemory.size;
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function isFiniteInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/** Validate the generated manifest field by field. */
export function parseEraManifest(raw: unknown): EraManifest | null {
  const data = object(raw);
  if (!data || data.version !== 1 || !Array.isArray(data.eras)) return null;
  const eras: EraManifestEntry[] = [];
  for (const entry of data.eras) {
    const item = object(entry);
    if (!item) continue;
    if (!isFiniteInt(item.year) || item.year === 0) continue;
    if (typeof item.id !== 'string' || typeof item.label !== 'string') continue;
    if (typeof item.file !== 'string' || !item.file.startsWith(ERA_DATA_BASE) || !item.file.endsWith('.geojson')) continue;
    if (!isFiniteInt(item.featureCount) || item.featureCount <= 0) continue;
    eras.push({
      id: item.id,
      year: item.year,
      label: item.label,
      file: item.file,
      featureCount: item.featureCount,
      bytes: isFiniteInt(item.bytes) ? item.bytes : 0,
      politySample: Array.isArray(item.politySample)
        ? item.politySample.filter((name): name is string => typeof name === 'string').slice(0, 12)
        : [],
    });
  }
  if (!eras.length) return null;
  eras.sort((a, b) => a.year - b.year);
  return {
    version: 1,
    generatedAt: typeof data.generatedAt === 'string' ? data.generatedAt : '',
    source: typeof data.source === 'string' ? data.source : 'historical-basemaps',
    sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : ERA_SOURCE_URL,
    sourceCommit: typeof data.sourceCommit === 'string' ? data.sourceCommit : undefined,
    sourceCommitUrl: typeof data.sourceCommitUrl === 'string' ? data.sourceCommitUrl : undefined,
    license: typeof data.license === 'string' ? data.license : ERA_LICENSE,
    licenseUrl: typeof data.licenseUrl === 'string' ? data.licenseUrl : 'https://www.gnu.org/licenses/gpl-3.0.html',
    note: typeof data.note === 'string' ? data.note : '',
    eras,
  };
}

/** Fetch and cache the era manifest once per page load. */
export async function loadEraManifest(
  fetchImpl: FetchLike = fetch,
  baseUrl = '/',
): Promise<EraManifest | null> {
  const cached = readCache<EraManifest>('era:manifest:v2');
  if (cached && Array.isArray(cached.eras) && cached.eras.length) return cached;
  if (manifestPromise) return manifestPromise;
  manifestPromise = (async () => {
    try {
      const response = await fetchImpl(`${baseUrl}${ERA_DATA_BASE}manifest.json`, {
        headers: { accept: 'application/json' },
      });
      if (!response.ok) return null;
      const parsed = parseEraManifest(await response.json());
      if (parsed) writeCache('era:manifest:v2', parsed);
      return parsed;
    } catch {
      return null;
    } finally {
      manifestPromise = null;
    }
  })();
  return manifestPromise;
}

/**
 * Pick the era that best represents a year. We prefer the latest compiled era
 * at or before the year (so a 1757 view does not show post-Plassey Bengal),
 * but accept a slightly later era when the earlier one is more than 35 years
 * away and the later one is within 25 years (e.g. Meiji 1868 -> 1878).
 */
export function pickEra(manifest: EraManifest, year: number): EraPick {
  const eras = [...manifest.eras].sort((a, b) => a.year - b.year);
  const floor = [...eras].reverse().find((era) => era.year <= year);
  let nearest = eras[0];
  for (const era of eras) {
    if (Math.abs(era.year - year) < Math.abs(nearest.year - year)) nearest = era;
  }
  let chosen = floor ?? nearest;
  if (floor && year - floor.year > 35 && Math.abs(nearest.year - year) < 25) chosen = nearest;
  const deltaYears = chosen.year - year;
  const relation: EraRelation =
    deltaYears === 0 ? 'exact' : deltaYears < 0 ? 'earlier' : 'later';
  return { era: chosen, relation, deltaYears: Math.abs(deltaYears) };
}

function validPosition(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    value[0] >= -180 &&
    value[0] <= 180 &&
    value[1] >= -90 &&
    value[1] <= 90
  );
}

function validRing(value: unknown): value is [number, number][] {
  return Array.isArray(value) && value.length >= 4 && value.every(validPosition);
}

function validPolygon(value: unknown): value is [number, number][][] {
  return Array.isArray(value) && value.length >= 1 && value.every(validRing);
}

function validGeometry(value: unknown): value is BoundaryFeature['geometry'] {
  const geometry = object(value);
  if (!geometry) return false;
  if (geometry.type === 'Polygon') return validPolygon(geometry.coordinates);
  if (geometry.type === 'MultiPolygon') {
    return Array.isArray(geometry.coordinates) && geometry.coordinates.length > 0 && geometry.coordinates.every(validPolygon);
  }
  return false;
}

/** Validate a bundled era file and drop anything malformed. */
export function parseEraCollection(raw: unknown, eraYear: number, bbox?: [number, number, number, number]): BoundaryCollection {
  const data = object(raw);
  if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    return { type: 'FeatureCollection', features: [] };
  }
  const features: BoundaryFeature[] = [];
  for (const rawFeature of data.features.slice(0, 900)) {
    const feature = object(rawFeature);
    if (!feature || feature.type !== 'Feature' || !validGeometry(feature.geometry)) continue;
    const properties = object(feature.properties) ?? {};
    const label = typeof properties.label === 'string' ? properties.label.slice(0, 160) : undefined;
    const polity = typeof properties.polity === 'string' ? properties.polity.slice(0, 160) : label;
    if (!label && !polity) continue;
    const bounds = featureBounds(feature);
    if (!bounds || (bbox && !bboxIntersects(bounds, bbox))) continue;
    const tint = Number(properties.tint);
    const borderPrecision = Number(properties.borderPrecision);
    features.push({
      type: 'Feature',
      id: `era-${eraYear}-${features.length}`,
      properties: {
        id: `era-${eraYear}-${features.length}`,
        name: label,
        polity,
        suzerain:
          typeof properties.suzerain === 'string' ? properties.suzerain.slice(0, 160) : polity,
        partOf: typeof properties.partOf === 'string' ? properties.partOf.slice(0, 160) : undefined,
        tint: Number.isFinite(tint) ? Math.abs(Math.round(tint)) % 6 : 0,
        borderPrecision: Number.isFinite(borderPrecision) ? Math.min(3, Math.max(1, Math.round(borderPrecision))) : 1,
        dataset: 'historical-basemaps',
        eraYear,
      },
      geometry: feature.geometry,
    });
  }
  return { type: 'FeatureCollection', features };
}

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

function pointInPolygon(point: [number, number], polygon: [number, number][][]): boolean {
  if (!polygon.length || !pointInRing(point, polygon[0])) return false;
  return !polygon.slice(1).some((hole) => pointInRing(point, hole));
}

/** Polity names containing a coordinate (handles Polygon holes). */
export function politiesAtPoint(collection: BoundaryCollection, lon: number, lat: number): string[] {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return [];
  const point: [number, number] = [lon, lat];
  const names: string[] = [];
  for (const feature of collection.features) {
    const geometry = feature.geometry;
    const hit =
      geometry.type === 'Polygon'
        ? pointInPolygon(point, geometry.coordinates)
        : geometry.type === 'MultiPolygon'
          ? geometry.coordinates.some((polygon) => pointInPolygon(point, polygon))
          : false;
    if (hit) {
      const name = String(feature.properties.polity ?? feature.properties.name ?? 'Unnamed polity');
      if (!names.includes(name)) names.push(name);
    }
  }
  return names.slice(0, 8);
}

export interface EraBoundaryOptions {
  year: number;
  bbox?: [number, number, number, number];
  fetchImpl?: FetchLike;
  baseUrl?: string;
  now?: number;
  useCache?: boolean;
}

/** Load the best bundled era for a year, validate it and cache the result. */
export async function loadEraBoundaries(options: EraBoundaryOptions): Promise<EraBoundaryResult | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? '/';
  const now = options.now ?? Date.now();
  const manifest = await loadEraManifest(fetchImpl, baseUrl);
  if (!manifest) return null;
  const pick = pickEra(manifest, options.year);
  // Versioned: the bundled schema gained `suzerain`, and the memory LRU now
  // stores full collections, so old cached subsets must not be served.
  const cacheKey = `era:v4:${pick.era.id}`;
  const inMemory = eraMemoryGet(cacheKey);
  if (inMemory) {
    return {
      dataset: 'historical-basemaps',
      collection: options.bbox ? parseEraCollection(inMemory, pick.era.year, options.bbox) : inMemory,
      source: 'cache',
      year: options.year,
      bbox: options.bbox ?? [-180, -90, 180, 90],
      fetchedAt: now,
      note: `${pick.era.label} polity snapshot restored from memory (${pick.relation} by ${pick.deltaYears} years).`,
      era: pick.era,
      relation: pick.relation,
      deltaYears: pick.deltaYears,
      license: manifest.license,
    };
  }
  if (options.useCache !== false) {
    const cached = readCache<BoundaryCollection>(cacheKey, now);
    if (cached) {
      eraMemorySet(cacheKey, cached);
      return {
        dataset: 'historical-basemaps',
        collection: cached,
        source: 'cache',
        year: options.year,
        bbox: options.bbox ?? [-180, -90, 180, 90],
        fetchedAt: now,
        note: `${pick.era.label} polity snapshot restored from cache (${pick.relation} by ${pick.deltaYears} years).`,
        era: pick.era,
        relation: pick.relation,
        deltaYears: pick.deltaYears,
        license: manifest.license,
      };
    }
  }
  try {
    const response = await fetchImpl(`${baseUrl}${pick.era.file}`, { headers: { accept: 'application/geo+json, application/json' } });
    if (!response.ok) return null;
    const parsed = parseEraCollection(await response.json(), pick.era.year);
    if (!parsed.features.length) return null;
    eraMemorySet(cacheKey, parsed);
    if (options.useCache !== false) writeCache(cacheKey, parsed, now);
    const collection = options.bbox ? parseEraCollection(parsed, pick.era.year, options.bbox) : parsed;
    if (!collection.features.length) return null;
    const eraNote =
      pick.relation === 'exact'
        ? `Bundled ${pick.era.label} polity snapshot.`
        : `Bundled ${pick.era.label} polity snapshot (${pick.relation} than the requested year by ${pick.deltaYears} years).`;
    return {
      dataset: 'historical-basemaps',
      collection,
      source: 'live',
      year: options.year,
      bbox: options.bbox ?? [-180, -90, 180, 90],
      fetchedAt: now,
      note: `${eraNote} Approximate world-scale borders, not survey boundaries.`,
      era: pick.era,
      relation: pick.relation,
      deltaYears: pick.deltaYears,
      license: manifest.license,
    };
  } catch {
    return null;
  }
}
