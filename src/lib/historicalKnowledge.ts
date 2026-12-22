/**
 * Optional open-knowledge enrichment for the case studies.
 *
 * Live APIs are never trusted: every response is type-checked, coordinate-
 * checked and length-capped before it reaches the UI. If any call fails, the
 * curated offline dossier remains authoritative.
 */
import type { CaseStudy } from '../data/caseStudies';
import { formatHistoricalYear, isValidCoordinate } from '../data/caseStudies';

export const WIKIPEDIA_SUMMARY_ENDPOINT = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
export const WIKIDATA_API_ENDPOINT = 'https://www.wikidata.org/w/api.php';
export const WIKIDATA_SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';
export const COMMONS_API_ENDPOINT = 'https://commons.wikimedia.org/w/api.php';

const CACHE_PREFIX = 'chronicle:knowledge:v2:';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 7000;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface WikipediaSummary {
  title: string;
  extract: string;
  description?: string;
  url: string;
  thumbnail?: { url: string; width: number; height: number };
  coordinates?: { lon: number; lat: number };
  pageId?: number;
}

export interface WikidataEntity {
  id: string;
  label?: string;
  description?: string;
  coordinate?: { lon: number; lat: number };
  inception?: string;
  dissolution?: string;
  instanceOf?: string[];
}

export interface CommonsImage {
  file: string;
  url: string;
  width: number;
  height: number;
  artist?: string;
  license?: string;
  descriptionUrl?: string;
}

export interface KnowledgeDossier {
  studyId: string;
  wikipedia?: WikipediaSummary;
  wikidata?: WikidataEntity;
  commons?: CommonsImage;
  fetchedAt: number;
  source: 'live' | 'cache' | 'offline';
  notes: string[];
}

interface CacheEnvelope<T> {
  expiresAt: number;
  value: T;
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readCache<T>(key: string, now = Date.now()): T | null {
  try {
    const raw = storage()?.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt < now) return null;
    return parsed.value;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, value: T, now = Date.now()): void {
  try {
    const envelope: CacheEnvelope<T> = { expiresAt: now + CACHE_TTL_MS, value };
    storage()?.setItem(CACHE_PREFIX + key, JSON.stringify(envelope));
  } catch {
    // Quota or private mode: the in-memory/offline dossier still works.
  }
}

export function clearKnowledgeCache(): void {
  try {
    const store = storage();
    if (!store) return;
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key?.startsWith(CACHE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => store.removeItem(key));
  } catch {
    // Ignore storage failures.
  }
}

async function fetchJson(
  url: string,
  init: RequestInit,
  fetchImpl: FetchLike,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function text(value: unknown, max = 4000): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

export function stripHtml(value: unknown): string | undefined {
  const raw = text(value, 2000);
  if (!raw) return undefined;
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function httpsUrl(value: unknown): string | undefined {
  const raw = text(value, 1200);
  if (!raw) return undefined;
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function wikipediaSummaryUrl(title: string): string {
  return `${WIKIPEDIA_SUMMARY_ENDPOINT}${encodeURIComponent(title.trim().replace(/ /g, '_'))}`;
}

/** Validate and normalise a Wikipedia REST summary. */
export function parseWikipediaSummary(raw: unknown): WikipediaSummary | null {
  const data = object(raw);
  if (!data) return null;
  if (data.type === 'disambiguation') return null;
  const extract = text(data.extract);
  const title = text(data.title, 200);
  if (!extract || !title) return null;
  const thumbnailRaw = object(data.thumbnail);
  const width = Number(thumbnailRaw?.width);
  const height = Number(thumbnailRaw?.height);
  const thumbnailUrl = httpsUrl(thumbnailRaw?.source);
  const coordinatesRaw = object(data.coordinates);
  const lon = Number(coordinatesRaw?.lon);
  const lat = Number(coordinatesRaw?.lat);
  return {
    title,
    extract: extract.slice(0, 1800),
    description: text(data.description, 300),
    url:
      httpsUrl(object(data.content_urls)?.desktop) ??
      `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    thumbnail:
      thumbnailUrl && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
        ? { url: thumbnailUrl, width, height }
        : undefined,
    coordinates:
      isValidCoordinate(lon, lat) ? { lon, lat } : undefined,
    pageId: typeof data.pageid === 'number' ? data.pageid : undefined,
  };
}

export async function fetchWikipediaSummary(
  title: string,
  fetchImpl: FetchLike = fetch,
): Promise<WikipediaSummary | null> {
  const data = await fetchJson(
    wikipediaSummaryUrl(title),
    { headers: { accept: 'application/json' } },
    fetchImpl,
  );
  return parseWikipediaSummary(data);
}

function wikidataTitleUrl(title: string): string {
  const params = new URLSearchParams({
    action: 'wbgetentities',
    sites: 'enwiki',
    titles: title,
    props: 'labels|descriptions|claims',
    languages: 'en',
    format: 'json',
    origin: '*',
  });
  return `${WIKIDATA_API_ENDPOINT}?${params.toString()}`;
}

function claimValues(claims: Record<string, unknown> | null, property: string): unknown[] {
  const claim = claims?.[property];
  if (!Array.isArray(claim)) return [];
  return claim
    .map((entry) => object(entry)?.mainsnak)
    .map((snak) => object(object(snak)?.datavalue)?.value)
    .filter((value) => value !== undefined);
}

export function parseWikidataEntity(raw: unknown): WikidataEntity | null {
  const data = object(raw);
  const entities = object(data?.entities);
  if (!entities) return null;
  const first = Object.values(entities)
    .map((entity) => object(entity))
    .find((entity) => entity && typeof entity.id === 'string' && !('missing' in entity));
  if (!first) return null;
  const claims = object(first.claims);
  const labels = object(first.labels);
  const descriptions = object(first.descriptions);
  const coordinateValue = object(claimValues(claims, 'P625')[0]);
  const lon = Number(coordinateValue?.longitude);
  const lat = Number(coordinateValue?.latitude);
  const time = (property: string): string | undefined => {
    const value = object(claimValues(claims, property)[0]);
    return text(value?.time, 40);
  };
  const instanceOf = claimValues(claims, 'P31')
    .map((value) => object(value)?.['numeric-id'])
    .filter((value): value is number => typeof value === 'number')
    .map((value) => `Q${value}`);
  return {
    id: String(first.id),
    label: text(object(labels?.en)?.value, 200),
    description: text(object(descriptions?.en)?.value, 400),
    coordinate: isValidCoordinate(lon, lat) ? { lon, lat } : undefined,
    inception: time('P571'),
    dissolution: time('P576'),
    instanceOf: instanceOf.length ? instanceOf : undefined,
  };
}

export async function fetchWikidataByTitle(
  title: string,
  fetchImpl: FetchLike = fetch,
): Promise<WikidataEntity | null> {
  const data = await fetchJson(
    wikidataTitleUrl(title),
    { headers: { accept: 'application/json' } },
    fetchImpl,
  );
  return parseWikidataEntity(data);
}

export function wikidataSparqlUrl(query: string): string {
  return `${WIKIDATA_SPARQL_ENDPOINT}?query=${encodeURIComponent(query)}&format=json`;
}

/** A real SPARQL query for a polity's inception, dissolution and capital. */
export function polityLineageQuery(qid: string): string {
  if (!/^Q\d+$/.test(qid)) throw new Error('polityLineageQuery requires a Q-id');
  return [
    'SELECT ?inception ?dissolution ?capitalLabel WHERE {',
    `  wd:${qid} wdt:P571 ?inception .`,
    `  OPTIONAL { wd:${qid} wdt:P576 ?dissolution . }`,
    `  OPTIONAL { wd:${qid} wdt:P36 ?capital . }`,
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }',
    '} LIMIT 1',
  ].join('\n');
}

export interface SparqlBinding {
  [variable: string]: string | undefined;
}

export function parseSparqlResults(raw: unknown): SparqlBinding[] {
  const data = object(raw);
  const results = object(data?.results);
  const bindings = results?.bindings;
  if (!Array.isArray(bindings)) return [];
  return bindings.slice(0, 50).map((row) => {
    const entry = object(row) ?? {};
    const out: SparqlBinding = {};
    for (const [key, value] of Object.entries(entry)) {
      const cell = object(value);
      out[key] = text(cell?.value, 500);
    }
    return out;
  });
}

export async function fetchPolityLineage(
  qid: string,
  fetchImpl: FetchLike = fetch,
): Promise<SparqlBinding[]> {
  const data = await fetchJson(
    wikidataSparqlUrl(polityLineageQuery(qid)),
    { headers: { accept: 'application/sparql-results+json' } },
    fetchImpl,
  );
  return parseSparqlResults(data);
}

/**
 * Recover a Commons file title from a Wikimedia thumbnail URL. We only accept
 * upload.wikimedia.org paths; anything else is ignored rather than guessed.
 */
export function commonsFileFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'upload.wikimedia.org') return null;
    const parts = parsed.pathname.split('/').filter(Boolean);
    const thumbIndex = parts.indexOf('thumb');
    const commonsIndex = parts.indexOf('commons');
    const fileIndex = thumbIndex >= 0 ? thumbIndex + 3 : commonsIndex >= 0 ? commonsIndex + 3 : -1;
    const candidate = fileIndex >= 0 ? parts[fileIndex] : undefined;
    if (!candidate) return null;
    const decoded = decodeURIComponent(candidate).replace(/_/g, ' ');
    return /\.[a-z0-9]{2,5}$/i.test(decoded) ? `File:${decoded}` : null;
  } catch {
    return null;
  }
}

function commonsImageInfoUrl(file: string): string {
  const params = new URLSearchParams({
    action: 'query',
    titles: file.startsWith('File:') ? file : `File:${file}`,
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
    iiurlwidth: '640',
    format: 'json',
    origin: '*',
  });
  return `${COMMONS_API_ENDPOINT}?${params.toString()}`;
}

export function parseCommonsImage(raw: unknown): CommonsImage | null {
  const data = object(raw);
  const pages = object(object(data?.query)?.pages);
  if (!pages) return null;
  const page = Object.values(pages).map((entry) => object(entry))[0];
  const info = Array.isArray(page?.imageinfo) ? object(page?.imageinfo[0]) : null;
  if (!info) return null;
  const url = httpsUrl(info.thumburl) ?? httpsUrl(info.url);
  const width = Number(info.thumbwidth ?? info.width);
  const height = Number(info.thumbheight ?? info.height);
  if (!url || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const metadata = object(info.extmetadata);
  const file = typeof page?.title === 'string' ? page.title : 'File:Unknown';
  return {
    file,
    url,
    width,
    height,
    artist: stripHtml(object(metadata?.Artist)?.value),
    license: stripHtml(object(metadata?.LicenseShortName)?.value),
    descriptionUrl: httpsUrl(info.descriptionurl),
  };
}

export async function fetchCommonsImage(
  file: string,
  fetchImpl: FetchLike = fetch,
): Promise<CommonsImage | null> {
  const data = await fetchJson(
    commonsImageInfoUrl(file),
    { headers: { accept: 'application/json' } },
    fetchImpl,
  );
  return parseCommonsImage(data);
}

/** Wikidata time strings are ISO-like; this keeps the raw year and era. */
export function parseWikidataTime(value: string | undefined): number | null {
  if (!value) return null;
  const match = /^([+-])(\d{4,})-\d{2}-\d{2}/.exec(value);
  if (!match) return null;
  const magnitude = Number(match[2]);
  if (!Number.isFinite(magnitude) || magnitude === 0) return null;
  return match[1] === '-' ? -magnitude : magnitude;
}

export function coordinateAgreement(
  a: { lon: number; lat: number },
  b: { lon: number; lat: number },
  toleranceDeg = 2,
): 'agree' | 'disagree' {
  return Math.abs(a.lon - b.lon) <= toleranceDeg && Math.abs(a.lat - b.lat) <= toleranceDeg
    ? 'agree'
    : 'disagree';
}

/**
 * Fetch the optional dossier for one study. Never throws; a total network
 * failure returns an offline dossier with the curated data untouched.
 */
export async function enrichCaseStudy(
  study: CaseStudy,
  options: { fetchImpl?: FetchLike; force?: boolean; now?: number } = {},
): Promise<KnowledgeDossier> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now();
  if (!options.force) {
    const cached = readCache<KnowledgeDossier>(`dossier:${study.id}`, now);
    if (cached) return { ...cached, source: 'cache' };
  }
  const notes: string[] = [];
  const [wikiResult, wikidataResult] = await Promise.allSettled([
    study.links.wikipedia ? fetchWikipediaSummary(study.links.wikipedia, fetchImpl) : Promise.resolve(null),
    study.links.wikipedia ? fetchWikidataByTitle(study.links.wikipedia, fetchImpl) : Promise.resolve(null),
  ]);
  const wikipediaValue = wikiResult.status === 'fulfilled' ? wikiResult.value ?? undefined : undefined;
  const commonsTarget =
    study.links.commons?.startsWith('File:')
      ? study.links.commons
      : commonsFileFromUrl(wikipediaValue?.thumbnail?.url);
  const commonsResult = commonsTarget
    ? await Promise.allSettled([fetchCommonsImage(commonsTarget, fetchImpl)]).then(([result]) => result)
    : ({ status: 'fulfilled', value: null } as PromiseSettledResult<CommonsImage | null>);
  const wikipedia = wikiResult.status === 'fulfilled' ? wikiResult.value ?? undefined : undefined;
  const wikidata = wikidataResult.status === 'fulfilled' ? wikidataResult.value ?? undefined : undefined;
  const commons = commonsResult.status === 'fulfilled' ? commonsResult.value ?? undefined : undefined;
  if (wikipedia?.coordinates) {
    const agreement = coordinateAgreement(wikipedia.coordinates, study.coord);
    if (agreement === 'disagree') {
      notes.push('The live Wikipedia coordinate differs from the curated point; the curated coordinate remains authoritative on the map.');
    }
  }
  if (!wikipedia) notes.push('Wikipedia summary unavailable; the curated dossier is shown.');
  if (!wikidata) notes.push('Wikidata entity unavailable; no live lineage was merged.');
  if (!commons) notes.push('No Commons image resolved; the editorial fallback card is used.');
  const dossier: KnowledgeDossier = {
    studyId: study.id,
    wikipedia,
    wikidata,
    commons,
    fetchedAt: now,
    source: wikipedia || wikidata || commons ? 'live' : 'offline',
    notes,
  };
  if (dossier.source === 'live') writeCache(`dossier:${study.id}`, dossier, now);
  return dossier;
}

/** A compact, model-safe context block: only verified structured fields. */
export function historianContext(study: CaseStudy): string {
  const lines = [
    `CASE ${study.id} · ${study.title}`,
    `SPAN ${formatHistoricalYear(study.span.start)} – ${formatHistoricalYear(study.span.end)} (anchor ${formatHistoricalYear(study.span.anchor)})`,
    `PLACE ${study.place.historical} / modern ${study.place.modern} at ${study.coord.lon}, ${study.coord.lat}`,
    `POLITY ${study.polity.name}`,
    `OVERVIEW ${study.overview}`,
    `STRUCTURAL CAUSES ${study.causes.structural.join(' | ')}`,
    `TRIGGER ${study.causes.trigger}`,
    `FIRST-ORDER ${study.consequences.firstOrder.join(' | ')}`,
    `SECOND-ORDER ${study.consequences.secondOrder.join(' | ')}`,
    `PRIMARY (${study.historiography.primary.kind}) ${study.historiography.primary.citation}: ${study.historiography.primary.excerpt}`,
    `INTERPRETATIONS ${study.historiography.interpretations.map((i) => `${i.school}: ${i.claim}`).join(' | ')}`,
    `MEANWHILE ${study.meanwhile.map((m) => `${m.region}: ${m.text}`).join(' | ')}`,
  ];
  return lines.join('\n');
}
