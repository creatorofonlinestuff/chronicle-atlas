/**
 * Runtime historical polity lineage and temporal toponym resolution.
 *
 * The lineage manifest is derived GPL-3.0 data fetched from
 * public/data/polities/manifest.json; it is never bundled. Era polygons are
 * already validated by eraBoundaries, so this module only adds lineage,
 * precision confidence and contemporaneous place names.
 */
import type { BoundaryCollection, BoundaryFeature } from '../lib/historicalBoundaries';
import { bboxIntersects, featureBounds } from '../lib/historicalBoundaries';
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

export type SuccessionRelation = 'predecessor' | 'current' | 'successor';

export interface SuccessionStep {
  name: string;
  relation: SuccessionRelation;
  firstYear: number;
  lastYear: number;
}

/**
 * Chronological succession chain around one polity: predecessors (oldest
 * first), the polity itself, then successor polities (earliest first).
 * Lineage edges are authoritative; suzerain/partOf links fill the gaps.
 */
export function successionChain(
  manifest: PolityManifest,
  name: string,
  limitPerSide = 3,
): SuccessionStep[] {
  const entry = manifest.byName.get(name);
  const step = (name: string, relation: SuccessionRelation): SuccessionStep => {
    const known = manifest.byName.get(name);
    return {
      name,
      relation,
      firstYear: known?.firstYear ?? 0,
      lastYear: known?.lastYear ?? 0,
    };
  };
  const predecessors = new Map<string, SuccessionStep>();
  const successors = new Map<string, SuccessionStep>();
  for (const edge of manifest.lineage) {
    if (edge.child === name) predecessors.set(edge.parent, step(edge.parent, 'predecessor'));
    if (edge.parent === name) successors.set(edge.child, step(edge.child, 'successor'));
  }
  for (const parent of [...(entry?.partsOf ?? []), ...(entry?.suzerains ?? [])]) {
    if (parent !== name && !predecessors.has(parent)) predecessors.set(parent, step(parent, 'predecessor'));
  }
  // A polity that lists this one as its parent/suzerain is a successor.
  for (const candidate of manifest.entries) {
    if (candidate.name === name || successors.has(candidate.name)) continue;
    if (candidate.partsOf.includes(name) || candidate.suzerains.includes(name)) {
      successors.set(candidate.name, step(candidate.name, 'successor'));
    }
  }
  const before = [...predecessors.values()]
    .sort((a, b) => a.firstYear - b.firstYear || a.name.localeCompare(b.name))
    .slice(-limitPerSide);
  const after = [...successors.values()]
    .sort((a, b) => a.firstYear - b.firstYear || a.name.localeCompare(b.name))
    .slice(0, limitPerSide);
  return [...before, step(name, 'current'), ...after];
}

export interface PolityEraChange {
  before: string;
  after: string;
  /** Approximate overlap in square degrees from bounding boxes, not cadastral area. */
  areaDeg2: number;
}

export interface PolityEraDiff {
  yearA: number | null;
  yearB: number | null;
  /** Polities present only in the later snapshot. */
  emerged: string[];
  /** Polities present only in the earlier snapshot. */
  dissolved: string[];
  /** Polities present in both snapshots. */
  retained: string[];
  /** Overlapping territory whose sovereign name changed, largest overlap first. */
  frontier: PolityEraChange[];
  /** Polities involved in the most sovereignty handovers across the supplied eras. */
  volatile: { name: string; changes: number }[];
}

type Bounds = [number, number, number, number];
const boundsCache = new WeakMap<object, Bounds | null>();

function featureBoundsCached(feature: BoundaryFeature): Bounds | null {
  const cached = boundsCache.get(feature);
  if (cached !== undefined) return cached;
  const bounds = featureBounds(feature);
  boundsCache.set(feature, bounds);
  return bounds;
}

function polityName(feature: BoundaryFeature): string {
  return String(feature.properties.polity ?? feature.properties.name ?? '').trim();
}

function eraYearOf(collection: BoundaryCollection): number | null {
  for (const feature of collection.features) {
    const year = feature.properties.eraYear;
    if (typeof year === 'number' && Number.isFinite(year)) return year;
  }
  return null;
}

interface EraShape {
  name: string;
  bounds: Bounds;
}

/** Cap the work done on click; era snapshots have at most 900 features. */
const ERA_DIFF_FEATURE_CAP = 450;

function eraShapes(collection: BoundaryCollection): EraShape[] {
  const out: EraShape[] = [];
  for (const feature of collection.features.slice(0, ERA_DIFF_FEATURE_CAP)) {
    const name = polityName(feature);
    const bounds = featureBoundsCached(feature);
    if (!name || !bounds) continue;
    out.push({ name, bounds });
  }
  return out;
}

function overlapArea(a: Bounds, b: Bounds): number {
  const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return width > 0 && height > 0 ? width * height : 0;
}

/** Distinct sovereignty handovers between two snapshots, with overlap weights. */
function eraChanges(before: EraShape[], after: EraShape[]): PolityEraChange[] {
  const byPair = new Map<string, PolityEraChange>();
  for (const from of before) {
    for (const to of after) {
      if (from.name === to.name || !bboxIntersects(from.bounds, to.bounds)) continue;
      const area = overlapArea(from.bounds, to.bounds);
      if (area <= 0) continue;
      const key = `${from.name}\u0000${to.name}`;
      const existing = byPair.get(key);
      if (existing) existing.areaDeg2 += area;
      else byPair.set(key, { before: from.name, after: to.name, areaDeg2: area });
    }
  }
  return [...byPair.values()].sort(
    (a, b) => b.areaDeg2 - a.areaDeg2 || a.before.localeCompare(b.before) || a.after.localeCompare(b.after),
  );
}

/**
 * Compare two era snapshots: which polities appeared or vanished, which
 * territories changed sovereign, and which names changed hands most often
 * across the supplied history. Bounding-box overlap is a deliberate cheap
 * approximation of polygon intersection; it is labelled as such in the UI.
 */
export function comparePolityEras(
  before: BoundaryCollection,
  after: BoundaryCollection,
  history: BoundaryCollection[] = [before, after],
): PolityEraDiff {
  const beforeNames = new Set(before.features.map(polityName).filter(Boolean));
  const afterNames = new Set(after.features.map(polityName).filter(Boolean));
  const emerged = [...afterNames].filter((name) => !beforeNames.has(name)).sort();
  const dissolved = [...beforeNames].filter((name) => !afterNames.has(name)).sort();
  const retained = [...afterNames].filter((name) => beforeNames.has(name)).sort();
  const frontier = eraChanges(eraShapes(before), eraShapes(after)).slice(0, 12);
  const changes = new Map<string, number>();
  const shapes = history.map(eraShapes);
  for (let index = 1; index < shapes.length; index += 1) {
    for (const change of eraChanges(shapes[index - 1], shapes[index])) {
      changes.set(change.before, (changes.get(change.before) ?? 0) + 1);
      changes.set(change.after, (changes.get(change.after) ?? 0) + 1);
    }
  }
  const volatile = [...changes.entries()]
    .map(([name, count]) => ({ name, changes: count }))
    .sort((a, b) => b.changes - a.changes || a.name.localeCompare(b.name))
    .slice(0, 8);
  return {
    yearA: eraYearOf(before),
    yearB: eraYearOf(after),
    emerged,
    dissolved,
    retained,
    frontier,
    volatile,
  };
}

export interface PolityInspection {
  year: number | null;
  polities: string[];
  lineage: LineageStep[];
  succession: SuccessionStep[];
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
    succession: polities.length ? successionChain(manifest, polities[0]) : [],
    precision: precisionFor(manifest, polities),
    place: nearestPlace(options.places ?? [], lon, lat),
  };
}
