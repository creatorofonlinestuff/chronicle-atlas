/**
 * Historical boundary adapters.
 *
 * Datasets are treated as untrusted remote input. We only draw features whose
 * date tags actually cover the selected year: an undated modern boundary is
 * never allowed to masquerade as an ancient one. When the network is absent we
 * return an empty collection and the UI says so, rather than falling back to
 * modern political borders.
 */
import { isValidCoordinate } from '../data/caseStudies';
import { readCache, writeCache, type FetchLike } from './historicalKnowledge';

export const OHM_OVERPASS_ENDPOINT = 'https://overpass-api.openhistoricalmap.org/api/interpreter';

export type BoundaryDataset = 'ohm' | 'cshapes' | 'pleiades' | 'awmc' | 'historical-basemaps';

export interface HistoricalBoundaryOptions {
  bbox: [west: number, south: number, east: number, north: number];
  year: number;
  fetchImpl?: FetchLike;
  now?: number;
  useCache?: boolean;
}

export interface BoundaryProperties {
  id: string;
  name?: string;
  adminLevel?: string;
  start?: number;
  end?: number;
  dataset: BoundaryDataset;
  [key: string]: string | number | undefined;
}

export interface BoundaryFeature {
  type: 'Feature';
  id: string;
  properties: BoundaryProperties;
  geometry:
    | { type: 'LineString'; coordinates: [number, number][] }
    | { type: 'MultiLineString'; coordinates: [number, number][][] }
    | { type: 'Polygon'; coordinates: [number, number][][] }
    | { type: 'MultiPolygon'; coordinates: [number, number][][][] };
}

export interface BoundaryCollection {
  type: 'FeatureCollection';
  features: BoundaryFeature[];
}

export interface BoundaryResult {
  dataset: BoundaryDataset;
  collection: BoundaryCollection;
  source: 'live' | 'cache' | 'empty';
  year: number;
  bbox: [number, number, number, number];
  fetchedAt: number;
  note: string;
}

export function emptyBoundaryCollection(): BoundaryCollection {
  return { type: 'FeatureCollection', features: [] };
}

/** OSM/OHM date strings: ISO years, optional months, or explicit BCE. */
export function parseOsmHistoricalDate(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const year = Math.trunc(value);
    return year === 0 ? null : year;
  }
  if (typeof value !== 'string') return null;
  const cleaned = value
    .trim()
    .replace(/^c\.\s*|^circa\s*|^ca\.\s*/i, '')
    .replace(/\u2212/g, '-');
  const bce = /^(\d{1,4})\s*(BCE|BC)$/i.exec(cleaned);
  if (bce) {
    const year = Number(bce[1]);
    return year > 0 ? -year : null;
  }
  const ce = /^(\d{1,4})\s*(CE|AD)$/i.exec(cleaned);
  if (ce) {
    const year = Number(ce[1]);
    return year > 0 ? year : null;
  }
  const iso = /^(-?\d{1,4})(?:-\d{1,2}(?:-\d{1,2})?)?$/.exec(cleaned);
  if (!iso) return null;
  const year = Number(iso[1]);
  return Number.isFinite(year) && year !== 0 ? year : null;
}

export interface OsmDateTags {
  start?: number;
  end?: number;
}

export function osmDateRange(tags: Record<string, unknown> | null | undefined): OsmDateTags {
  const t = tags ?? {};
  const start =
    parseOsmHistoricalDate(t.start_date) ??
    parseOsmHistoricalDate(t.start_event_date) ??
    parseOsmHistoricalDate(t.point_in_time) ??
    undefined;
  const end = parseOsmHistoricalDate(t.end_date) ?? parseOsmHistoricalDate(t.end_event_date) ?? undefined;
  return { start, end };
}

/**
 * Undated features are rejected by design: including them would reintroduce
 * the anachronism this atlas is trying to eliminate.
 */
export function osmElementActiveAt(tags: Record<string, unknown> | null | undefined, year: number): boolean {
  const { start, end } = osmDateRange(tags);
  if (start === undefined && end === undefined) return false;
  if (start !== undefined && year < start) return false;
  if (end !== undefined && year > end) return false;
  return true;
}

export function ohmOverpassQuery(bbox: [number, number, number, number]): string {
  const [west, south, east, north] = bbox;
  if (![west, south, east, north].every(Number.isFinite)) throw new Error('OHM query needs a finite bbox');
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) {
    throw new Error('OHM query bbox is invalid');
  }
  return [
    '[out:json][timeout:25];',
    '(',
    `  relation["boundary"="administrative"]["admin_level"~"^[1-4]$"](${south},${west},${north},${east});`,
    ');',
    'out tags geom;',
  ].join('\n');
}

function coordPair(value: unknown): [number, number] | null {
  if (Array.isArray(value)) {
    const [lon, lat] = value;
    return isValidCoordinate(lon, lat) ? [lon, lat] : null;
  }
  const point = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  const lon = Number(point?.lon);
  const lat = Number(point?.lat);
  return isValidCoordinate(lon, lat) ? [lon, lat] : null;
}

export function lineFromGeometry(value: unknown): [number, number][] {
  if (!Array.isArray(value)) return [];
  const line: [number, number][] = [];
  for (const point of value) {
    const pair = coordPair(point);
    if (pair) line.push(pair);
  }
  return line.length >= 2 ? line : [];
}

export function dedupeLine(line: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [lon, lat] of line) {
    const last = out[out.length - 1];
    if (!last || last[0] !== lon || last[1] !== lat) out.push([lon, lat]);
  }
  return out;
}

/** Parse an Overpass JSON response into dated boundary outlines. */
export function parseOhmBoundaries(raw: unknown, year: number, maxFeatures = 600): BoundaryCollection {
  const elements =
    typeof raw === 'object' && raw !== null && Array.isArray((raw as { elements?: unknown }).elements)
      ? ((raw as { elements: unknown[] }).elements as unknown[])
      : [];
  const features: BoundaryFeature[] = [];
  for (const entry of elements) {
    if (features.length >= maxFeatures) break;
    const element = typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>) : null;
    if (!element) continue;
    const tags = typeof element.tags === 'object' && element.tags !== null ? (element.tags as Record<string, unknown>) : {};
    if (!osmElementActiveAt(tags, year)) continue;
    const { start, end } = osmDateRange(tags);
    const relationId = typeof element.id === 'number' ? element.id : features.length;
    const name = typeof tags.name === 'string' ? tags.name.slice(0, 200) : undefined;
    const adminLevel = typeof tags.admin_level === 'string' ? tags.admin_level : undefined;
    const members = Array.isArray(element.members) ? element.members : [];
    members.forEach((member, index) => {
      if (features.length >= maxFeatures) return;
      const memberObj = typeof member === 'object' && member !== null ? (member as Record<string, unknown>) : null;
      if (!memberObj || memberObj.type !== 'way') return;
      const line = dedupeLine(lineFromGeometry(memberObj.geometry));
      if (line.length < 2) return;
      const id = `ohm-${relationId}-${index}`;
      features.push({
        type: 'Feature',
        id,
        properties: {
          id,
          name,
          adminLevel,
          start,
          end,
          dataset: 'ohm',
        },
        geometry: { type: 'LineString', coordinates: line },
      });
    });
  }
  return { type: 'FeatureCollection', features };
}

function bboxKey(bbox: [number, number, number, number], year: number): string {
  const rounded = bbox.map((value) => Math.round(value * 2) / 2).join(',');
  return `ohm:${rounded}:${year}`;
}

async function postOverpass(
  query: string,
  fetchImpl: FetchLike,
  timeoutMs = 15000,
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(OHM_OVERPASS_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Fetch dated OHM outlines for a bbox/year, with a localStorage fallback. */
export async function fetchHistoricalBoundaries(
  options: HistoricalBoundaryOptions,
): Promise<BoundaryResult> {
  const { bbox, year } = options;
  const now = options.now ?? Date.now();
  const useCache = options.useCache ?? true;
  const key = bboxKey(bbox, year);
  if (useCache) {
    const cached = readCache<BoundaryCollection>(key, now);
    if (cached) {
      return {
        dataset: 'ohm',
        collection: cached,
        source: 'cache',
        year,
        bbox,
        fetchedAt: now,
        note: 'OpenHistoricalMap outlines restored from the local cache.',
      };
    }
  }
  const raw = await postOverpass(ohmOverpassQuery(bbox), options.fetchImpl ?? fetch);
  if (!raw) {
    return {
      dataset: 'ohm',
      collection: emptyBoundaryCollection(),
      source: 'empty',
      year,
      bbox,
      fetchedAt: now,
      note: 'OpenHistoricalMap is unreachable. No modern borders are substituted; the historical overlay is left blank.',
    };
  }
  const collection = parseOhmBoundaries(raw, year);
  if (collection.features.length && useCache) writeCache(key, collection, now);
  return {
    dataset: 'ohm',
    collection,
    source: collection.features.length ? 'live' : 'empty',
    year,
    bbox,
    fetchedAt: now,
    note: collection.features.length
      ? `${collection.features.length} dated OpenHistoricalMap outlines loaded for ${year}.`
      : `No dated OpenHistoricalMap outlines cover ${year} in this viewport. The overlay stays empty rather than showing modern borders.`,
  };
}

export interface SnapshotDatasetConfig {
  label: string;
  startKeys: string[];
  endKeys: string[];
  allowUndated: boolean;
}

export const SNAPSHOT_DATASETS: Record<'cshapes' | 'pleiades' | 'awmc', SnapshotDatasetConfig> = {
  cshapes: { label: 'CShapes 2.0', startKeys: ['start', 'from'], endKeys: ['end', 'to'], allowUndated: false },
  pleiades: { label: 'Pleiades', startKeys: ['start', 'minDate'], endKeys: ['end', 'maxDate'], allowUndated: true },
  awmc: { label: 'Ancient World Mapping Center', startKeys: ['start', 'minDate'], endKeys: ['end', 'maxDate'], allowUndated: true },
};

function geometryPoints(geometry: unknown): [number, number][] {
  const geo = typeof geometry === 'object' && geometry !== null ? (geometry as Record<string, unknown>) : null;
  if (!geo) return [];
  const out: [number, number][] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      const pair = coordPair(value);
      if (pair) out.push(pair);
      else value.forEach(walk);
    }
  };
  walk(geo.coordinates);
  return out;
}

export function featureBounds(feature: unknown): [number, number, number, number] | null {
  const geo = typeof feature === 'object' && feature !== null ? (feature as Record<string, unknown>).geometry : null;
  const points = geometryPoints(geo);
  if (!points.length) return null;
  return points.reduce<[number, number, number, number]>(
    (acc, [lon, lat]) => [Math.min(acc[0], lon), Math.min(acc[1], lat), Math.max(acc[2], lon), Math.max(acc[3], lat)],
    [180, 90, -180, -90],
  );
}

export function bboxIntersects(
  a: [number, number, number, number],
  b: [number, number, number, number],
): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/**
 * Filter a dated GeoJSON snapshot (CShapes converted to GeoJSON, Pleiades or
 * AWMC export). Invalid geometries are dropped, never repaired silently.
 */
export function filterSnapshotGeoJSON(
  raw: unknown,
  dataset: 'cshapes' | 'pleiades' | 'awmc',
  options: { year: number; bbox?: [number, number, number, number]; maxFeatures?: number },
): BoundaryCollection {
  const config = SNAPSHOT_DATASETS[dataset];
  const root = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : null;
  const features = Array.isArray(root?.features) ? root.features : [];
  const maxFeatures = options.maxFeatures ?? 600;
  const out: BoundaryFeature[] = [];
  for (const rawFeature of features) {
    if (out.length >= maxFeatures) break;
    const feature = typeof rawFeature === 'object' && rawFeature !== null ? (rawFeature as Record<string, unknown>) : null;
    if (!feature || feature.type !== 'Feature') continue;
    const properties =
      typeof feature.properties === 'object' && feature.properties !== null
        ? (feature.properties as Record<string, unknown>)
        : {};
    const start = config.startKeys.map((key) => parseOsmHistoricalDate(properties[key])).find((v) => v !== null) ?? undefined;
    const end = config.endKeys.map((key) => parseOsmHistoricalDate(properties[key])).find((v) => v !== null) ?? undefined;
    if (!config.allowUndated && start === undefined && end === undefined) continue;
    if (start !== undefined && options.year < start) continue;
    if (end !== undefined && options.year > end) continue;
    const bounds = featureBounds(feature);
    if (!bounds) continue;
    if (options.bbox && !bboxIntersects(bounds, options.bbox)) continue;
    const geometry = feature.geometry as BoundaryFeature['geometry'] | undefined;
    if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) continue;
    const id = typeof feature.id === 'string' || typeof feature.id === 'number' ? String(feature.id) : `${dataset}-${out.length}`;
    out.push({
      type: 'Feature',
      id,
      properties: {
        id,
        name: typeof properties.name === 'string' ? properties.name.slice(0, 200) : typeof properties.country === 'string' ? properties.country : undefined,
        start: start ?? undefined,
        end: end ?? undefined,
        dataset,
      },
      geometry,
    });
  }
  return { type: 'FeatureCollection', features: out };
}

/** Load a converted CShapes/Pleiades/AWMC GeoJSON snapshot from a URL. */
export async function fetchSnapshotDataset(
  url: string,
  dataset: 'cshapes' | 'pleiades' | 'awmc',
  options: { year: number; bbox?: [number, number, number, number]; fetchImpl?: FetchLike },
): Promise<BoundaryCollection | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/geo+json, application/json' } });
    if (!response.ok) return null;
    const raw = (await response.json()) as unknown;
    return filterSnapshotGeoJSON(raw, dataset, { year: options.year, bbox: options.bbox });
  } catch {
    return null;
  }
}
