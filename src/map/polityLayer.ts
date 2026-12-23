/**
 * Runtime historical polity lineage and temporal toponym resolution.
 *
 * The lineage manifest is derived GPL-3.0 data fetched from
 * public/data/polities/manifest.json; it is never bundled. Era polygons are
 * already validated by eraBoundaries, so this module only adds lineage,
 * precision confidence and contemporaneous place names.
 */
import type { BoundaryCollection } from '../lib/historicalBoundaries';
import { politiesAtPoint } from '../lib/eraBoundaries';
import { haversineKm } from '../lib/geo';
import type { HistoricalPlace } from '../lib/historicalPlaces';
import { readCache, writeCache, type FetchLike } from '../lib/historicalKnowledge';

export const POLITY_DATA_BASE = 'data/polities/';

export interface PolityEntry {
  name: string;
  firstYear: number;
  lastYear: number;
  suzerains: string[];
  partsOf: string[];
  precision: { 1: number; 2: number; 3: number };
  featureCount: number;
}

export interface PolityLineageEdge {
  child: string;
  parent: string;
  firstYear: number;
  lastYear: number;
}

export interface PolityManifest {
  version: number;
  source: string;
  sourceCommit?: string;
  license: string;
  licenseUrl: string;
  note: string;
  entries: PolityEntry[];
  lineage: PolityLineageEdge[];
  byName: Map<string, PolityEntry>;
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function names(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 24)
    : [];
}

/** Validate the generated manifest field by field; malformed entries are dropped. */
export function parsePolityManifest(raw: unknown): PolityManifest | null {
  const data = object(raw);
  if (!data || data.version !== 1 || !Array.isArray(data.polities)) return null;
  const entries: PolityEntry[] = [];
  for (const item of data.polities.slice(0, 6000)) {
    const entry = object(item);
    if (!entry || typeof entry.name !== 'string' || !entry.name.trim()) continue;
    const firstYear = finite(entry.firstYear);
    const lastYear = finite(entry.lastYear);
    if (firstYear === undefined || lastYear === undefined) continue;
    const precision = object(entry.precision) ?? {};
    entries.push({
      name: entry.name.slice(0, 160),
      firstYear,
      lastYear,
      suzerains: names(entry.suzerains),
      partsOf: names(entry.partsOf),
      precision: {
        1: finite(precision['1']) ?? 0,
        2: finite(precision['2']) ?? 0,
        3: finite(precision['3']) ?? 0,
      },
      featureCount: finite(entry.featureCount) ?? 0,
    });
  }
  if (!entries.length) return null;
  const known = new Set(entries.map((entry) => entry.name));
  const lineage: PolityLineageEdge[] = [];
  if (Array.isArray(data.lineage)) {
    for (const item of data.lineage.slice(0, 20000)) {
      const edge = object(item);
      if (!edge || typeof edge.child !== 'string' || typeof edge.parent !== 'string') continue;
      if (!known.has(edge.child) || !known.has(edge.parent)) continue;
      const firstYear = finite(edge.firstYear);
      const lastYear = finite(edge.lastYear);
      if (firstYear === undefined || lastYear === undefined) continue;
      lineage.push({ child: edge.child, parent: edge.parent, firstYear, lastYear });
    }
  }
  return {
    version: 1,
    source: typeof data.source === 'string' ? data.source : 'historical-basemaps',
    sourceCommit: typeof data.sourceCommit === 'string' ? data.sourceCommit : undefined,
    license: typeof data.license === 'string' ? data.license : 'GPL-3.0',
    licenseUrl: typeof data.licenseUrl === 'string' ? data.licenseUrl : 'https://www.gnu.org/licenses/gpl-3.0.html',
    note: typeof data.note === 'string' ? data.note : '',
    entries,
    lineage,
    byName: new Map(entries.map((entry) => [entry.name, entry])),
  };
}

let manifestPromise: Promise<PolityManifest | null> | null = null;

/** Fetch, validate and cache the lineage manifest once per page load. */
export async function loadPolityManifest(
  fetchImpl: FetchLike = fetch,
  baseUrl = '/',
  now = Date.now(),
): Promise<PolityManifest | null> {
  const cached = readCache<PolityManifest>('polity:manifest:v1', now);
  if (cached && Array.isArray(cached.entries) && cached.entries.length) {
    return { ...cached, byName: new Map(cached.entries.map((entry) => [entry.name, entry])) };
  }
  if (manifestPromise) return manifestPromise;
  manifestPromise = (async () => {
    try {
      const response = await fetchImpl(`${baseUrl}${POLITY_DATA_BASE}manifest.json`, {
        headers: { accept: 'application/json' },
      });
      if (!response.ok) return null;
      const parsed = parsePolityManifest(await response.json());
      if (parsed) {
        // Persist without the derived Map.
        writeCache('polity:manifest:v1', { ...parsed, byName: undefined }, now);
      }
      return parsed;
    } catch {
      return null;
    } finally {
      manifestPromise = null;
    }
  })();
  return manifestPromise;
}

export interface LineageStep {
  name: string;
  relation: 'self' | 'suzerain' | 'partOf';
  firstYear: number;
  lastYear: number;
}

/** Walk PARTOF/suzerain links upward, cycle-guarded and breadth-first. */
export function lineageFor(manifest: PolityManifest, name: string, maxDepth = 4): LineageStep[] {
  const seen = new Set<string>([name]);
  const out: LineageStep[] = [];
  let frontier: { name: string; relation: LineageStep['relation'] }[] = [{ name, relation: 'self' }];
  for (let depth = 0; depth < maxDepth && frontier.length; depth += 1) {
    const next: { name: string; relation: LineageStep['relation'] }[] = [];
    for (const item of frontier) {
      const entry = manifest.byName.get(item.name);
      out.push({
        name: item.name,
        relation: item.relation,
        firstYear: entry?.firstYear ?? 0,
        lastYear: entry?.lastYear ?? 0,
      });
      if (!entry) continue;
      for (const parent of entry.partsOf) {
        if (seen.has(parent)) continue;
        seen.add(parent);
        next.push({ name: parent, relation: 'partOf' });
      }
      for (const parent of entry.suzerains) {
        if (seen.has(parent)) continue;
        seen.add(parent);
        next.push({ name: parent, relation: 'suzerain' });
      }
    }
    frontier = next;
  }
  return out;
}

export type BorderPrecision = 1 | 2 | 3;

export const BORDER_PRECISION_LABEL: Record<BorderPrecision, string> = {
  1: 'frontier',
  2: 'moderate',
  3: 'treaty',
};

/** Dominant upstream border precision across the matched polities. */
export function precisionFor(manifest: PolityManifest, polities: string[]): BorderPrecision | null {
  const totals = { 1: 0, 2: 0, 3: 0 };
  for (const name of polities) {
    const entry = manifest.byName.get(name);
    if (!entry) continue;
    totals[1] += entry.precision[1];
    totals[2] += entry.precision[2];
    totals[3] += entry.precision[3];
  }
  if (totals[1] + totals[2] + totals[3] === 0) return null;
  const best = ([1, 2, 3] as BorderPrecision[]).reduce((a, b) => (totals[b] > totals[a] ? b : a), 1);
  return best;
}

/** Nearest dated place to a coordinate, within `maxKm`. */
export function nearestPlace(
  places: HistoricalPlace[],
  lon: number,
  lat: number,
  maxKm = 600,
): HistoricalPlace | null {
  let best: HistoricalPlace | null = null;
  let bestKm = maxKm;
  for (const place of places) {
    if (!Number.isFinite(place.lon) || !Number.isFinite(place.lat)) continue;
    const km = haversineKm({ lon, lat }, { lon: place.lon, lat: place.lat });
    if (km <= bestKm) {
      best = place;
      bestKm = km;
    }
  }
  return best;
}

export interface PolityInspection {
  year: number | null;
  polities: string[];
  lineage: LineageStep[];
  precision: BorderPrecision | null;
  place: HistoricalPlace | null;
}

/** Resolve the contemporaneous polity, sovereign lineage and toponym at a point. */
export function inspectPolity(options: {
  collection: BoundaryCollection;
  manifest: PolityManifest;
  places?: HistoricalPlace[];
  lon: number;
  lat: number;
}): PolityInspection {
  const { collection, manifest, lon, lat } = options;
  const eraYear = collection.features
    .map((feature) => feature.properties.eraYear)
    .find((year): year is number => typeof year === 'number' && Number.isFinite(year));
  const polities = politiesAtPoint(collection, lon, lat);
  const lineage = polities.flatMap((name) => lineageFor(manifest, name));
  return {
    year: eraYear ?? null,
    polities,
    lineage,
    precision: precisionFor(manifest, polities),
    place: nearestPlace(options.places ?? [], lon, lat),
  };
}
