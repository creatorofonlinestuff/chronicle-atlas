import type { Hub, Scenario } from '../data/types';
import type { Monsoon } from '../sim/econ';
import { entropy, jsDivergence } from '../sim/modelsCliodynamics';

const STOPWORDS = new Set(
  'the and for with from that this into upon their there where which while shall would could should been have has had his her its our your they them we you it of to in on at by as is are was were be or an not no but if then than so such may might must can will'.split(
    /\s+/,
  ),
);

export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z][a-z'’-]{2,}/g) ?? [];
  return matches.filter((t) => !STOPWORDS.has(t.replace(/['’-]+/g, '')));
}

export interface SalientTerm {
  term: string;
  tfidf: number;
  bm25: number;
  count: number;
}

export function salientTerms(tokens: string[], corpus: string[]): SalientTerm[] {
  const docs = corpus.map(tokenize).filter((d) => d.length > 0);
  const total = docs.length + 1;
  const docFreq = new Map<string, number>();
  for (const doc of docs) {
    for (const term of new Set(doc)) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  }
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  const docLength = tokens.length || 1;
  const averageLength = docs.length
    ? docs.reduce((s, d) => s + d.length, 0) / docs.length
    : docLength;
  const k1 = 1.5;
  const b = 0.75;
  return [...counts.entries()]
    .map(([term, count]) => {
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
      const bm25 =
        idf * ((count * (k1 + 1)) / (count + k1 * (1 - b + (b * docLength) / Math.max(1, averageLength))));
      return { term, tfidf: (1 + Math.log(count)) * idf, bm25, count };
    })
    .sort((x, y) => y.bm25 - x.bm25 || x.term.localeCompare(y.term));
}

export function eraCorpus(scenario: Scenario): string[] {
  return [
    scenario.summary,
    ...scenario.events.map((e) => `${e.title}. ${e.summary} ${e.detail ?? ''}`),
    ...scenario.decisions.map(
      (d) => `${d.title}. ${d.context} ${d.options.map((o) => `${o.label}. ${o.detail}`).join(' ')}`,
    ),
    ...scenario.hubs.map((h) => `${h.name}. ${h.region ?? ''} ${h.blurb ?? ''}`),
    ...scenario.basins.map((b) => `${b.name} river basin. ${b.provinces.join(' ')}`),
  ];
}

export function extractYears(text: string): { year: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const match of text.matchAll(/\b(1[0-9]{3}|20[0-9]{2})\b/g)) {
    const year = Number(match[1]);
    if (year >= 1000 && year <= 2100) counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => b.count - a.count || a.year - b.year);
}

export interface PlaceHit {
  name: string;
  count: number;
  lon?: number;
  lat?: number;
  hubId?: string;
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let index = 0;
  while ((index = haystack.indexOf(needle, index)) >= 0) {
    count++;
    index += needle.length;
  }
  return count;
}

export function extractPlaces(
  text: string,
  scenario: Scenario,
  extra: { name: string; lon: number; lat: number }[] = [],
): PlaceHit[] {
  const lower = text.toLowerCase();
  const hits: PlaceHit[] = [];
  for (const hub of scenario.hubs) {
    const needle = hub.name.replace(/\s*\(.*\)$/, '').toLowerCase();
    const count = countOccurrences(lower, needle);
    if (count > 0) hits.push({ name: hub.name, count, lon: hub.lon, lat: hub.lat, hubId: hub.id });
  }
  for (const place of extra) {
    const count = countOccurrences(lower, place.name.toLowerCase());
    if (count > 0) hits.push({ name: place.name, count, lon: place.lon, lat: place.lat });
  }
  const merged = new Map<string, PlaceHit>();
  for (const hit of hits) {
    const key = hit.name.toLowerCase();
    const prev = merged.get(key);
    if (prev) prev.count += hit.count;
    else merged.set(key, { ...hit });
  }
  return [...merged.values()].sort((a, b) => b.count - a.count).slice(0, 12);
}

export function csvPlaces(text: string): { name: string; lon: number; lat: number }[] {
  const out: { name: string; lon: number; lat: number }[] = [];
  for (const line of text.split(/\r?\n/).slice(0, 500)) {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) continue;
    const lon = Number(cols[cols.length - 2]);
    const lat = Number(cols[cols.length - 1]);
    const name = cols[0];
    if (name && Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
      out.push({ name: name.slice(0, 80), lon, lat });
    }
  }
  return out.slice(0, 40);
}

function firstCoordinate(value: unknown): [number, number] | null {
  if (Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    return [value[0], value[1]];
  }
  if (Array.isArray(value)) {
    for (const child of value) {
      const found = firstCoordinate(child);
      if (found) return found;
    }
  }
  return null;
}

export function geojsonPlaces(value: unknown): { name: string; lon: number; lat: number }[] {
  const out: { name: string; lon: number; lat: number }[] = [];
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const record = node as Record<string, unknown>;
    const geometry = (record.geometry ?? record) as Record<string, unknown> | undefined;
    if (geometry && typeof geometry.type === 'string' && geometry.coordinates) {
      const coordinate = firstCoordinate(geometry.coordinates);
      const properties = (record.properties ?? {}) as Record<string, unknown>;
      const name = properties.name ?? properties.NAME ?? properties.title ?? properties.id ?? record.name;
      if (coordinate && (typeof name === 'string' || typeof name === 'number')) {
        out.push({ name: String(name).slice(0, 80), lon: coordinate[0], lat: coordinate[1] });
      }
    }
    if (record.features) visit(record.features);
  };
  visit(value);
  return out.slice(0, 40);
}

function unescapePdfString(value: string): string {
  const map: Record<string, string> = {
    n: '\n',
    r: '\r',
    t: '\t',
    b: '\b',
    f: '\f',
    '(': '(',
    ')': ')',
    '\\': '\\',
  };
  return value.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, group: string) => {
    if (/^[0-7]+$/.test(group)) return String.fromCharCode(parseInt(group, 8));
    return map[group] ?? group;
  });
}

export function pdfTextStrings(content: string): string {
  const out: string[] = [];
  for (const match of content.matchAll(/\((?:\\.|[^\\()])*\)/g)) {
    out.push(unescapePdfString(match[0].slice(1, -1)));
  }
  return out.join(' ');
}

export async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const latin = new TextDecoder('latin1').decode(bytes);
  const chunks: string[] = [];
  const streamRe = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(latin))) {
    const start = match.index + match[0].length;
    const end = latin.indexOf('endstream', start);
    if (end < 0) break;
    const chunk = latin.slice(start, end).replace(/\r?\n$/, '');
    let content = chunk;
    if (typeof DecompressionStream !== 'undefined') {
      try {
        const data = new Uint8Array(chunk.length);
        for (let i = 0; i < chunk.length; i++) data[i] = chunk.charCodeAt(i) & 255;
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
        const inflated = new Uint8Array(await new Response(stream).arrayBuffer());
        content = new TextDecoder('latin1').decode(inflated);
      } catch {
        content = chunk;
      }
    }
    chunks.push(pdfTextStrings(content));
  }
  chunks.push(pdfTextStrings(latin));
  return chunks.join('\n').replace(/[ \t]+/g, ' ').trim();
}

export interface ScenarioSeed {
  title: string;
  startYear: number;
  endYear: number;
  hubIds: string[];
  corridorPairs: [string, string][];
  tariff: number;
  monsoon: Monsoon;
}

export function seedFromAnalysis(
  input: {
    title: string;
    tokens: string[];
    years: { year: number; count: number }[];
    places: PlaceHit[];
  },
  scenario: Scenario,
): ScenarioSeed {
  const detected = input.years.map((y) => y.year);
  let startYear = detected.length
    ? Math.max(scenario.range[0], Math.min(...detected) - 10)
    : scenario.startYear;
  let endYear = detected.length
    ? Math.min(scenario.range[1] + 100, Math.max(...detected) + 25)
    : scenario.range[1];
  if (endYear - startYear < 20) endYear = startYear + 40;
  const matched = input.places
    .filter((p) => p.hubId)
    .map((p) => p.hubId as string);
  const hubIds = [...new Set(matched)].slice(0, 5);
  for (const hub of scenario.hubs) {
    if (hubIds.length >= 3) break;
    if (!hubIds.includes(hub.id)) hubIds.push(hub.id);
  }
  const corridorPairs: [string, string][] = [];
  for (let i = 1; i < hubIds.length; i++) corridorPairs.push([hubIds[i - 1], hubIds[i]]);
  const tokenCount = (words: string[]) => input.tokens.filter((t) => words.includes(t)).length;
  const tariff = 0.02 + Math.min(0.08, tokenCount(['tariff', 'tax', 'duty', 'customs', 'toll']) * 0.008);
  const monsoon: Monsoon =
    tokenCount(['drought', 'famine', 'failed']) > 0
      ? 'failure'
      : tokenCount(['flood', 'inundation', 'rain']) > 0
        ? 'flood'
        : 'normal';
  return {
    title: `${input.title || 'Uploaded Chronicle'} · Counterfactual Seed`,
    startYear,
    endYear,
    hubIds,
    corridorPairs,
    tariff,
    monsoon,
  };
}

export interface AnalyzedDocument {
  name: string;
  kind: 'txt' | 'md' | 'csv' | 'geojson' | 'pdf';
  characters: number;
  tokenCount: number;
  topTerms: SalientTerm[];
  years: { year: number; count: number }[];
  places: PlaceHit[];
  drift: number;
  entropy: number;
  seed: ScenarioSeed;
  notes: string[];
  extraHubs: Hub[];
}

function distribution(tokens: string[], vocabulary: string[]): number[] {
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return vocabulary.map((term) => counts.get(term) ?? 0);
}

export async function analyzeFile(file: File, scenario: Scenario): Promise<AnalyzedDocument> {
  const lower = file.name.toLowerCase();
  let kind: AnalyzedDocument['kind'] = 'txt';
  let text = '';
  let extraPlaces: { name: string; lon: number; lat: number }[] = [];
  if (lower.endsWith('.pdf')) {
    kind = 'pdf';
    text = await extractPdfText(await file.arrayBuffer());
  } else if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
    kind = 'geojson';
    text = await file.text();
    try {
      extraPlaces = geojsonPlaces(JSON.parse(text));
    } catch {
      extraPlaces = [];
    }
  } else if (lower.endsWith('.csv')) {
    kind = 'csv';
    text = await file.text();
    extraPlaces = csvPlaces(text);
  } else if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    kind = 'md';
    text = await file.text();
  } else {
    text = await file.text();
  }

  const tokens = tokenize(text);
  const corpus = eraCorpus(scenario);
  const topTerms = salientTerms(tokens, corpus).slice(0, 8);
  const years = extractYears(text);
  const places = extractPlaces(text, scenario, extraPlaces);
  const baseline = tokenize(corpus.join(' '));
  const vocabulary = [...new Set([...tokens, ...baseline])];
  const drift = jsDivergence(distribution(tokens, vocabulary), distribution(baseline, vocabulary));
  const notes: string[] = [];
  if (tokens.length < 20) notes.push('Very little machine-readable prose: the file may be scanned or binary-heavy.');
  if (years.length === 0) notes.push('No explicit years were found; the seed falls back to the scenario era.');
  if (places.length === 0) notes.push('No known hub names were found; the seed uses the scenario’s leading hubs.');
  if (kind === 'pdf') notes.push('PDF text is extracted from uncompressed or FlateDecode content streams with the browser’s native decompressor.');
  const seed = seedFromAnalysis({ title: file.name.replace(/\.[^.]+$/, ''), tokens, years, places }, scenario);
  const extraHubs: Hub[] = extraPlaces.slice(0, 8).map((place, index) => ({
    id: `upload-hub-${index + 1}`,
    name: place.name,
    lon: place.lon,
    lat: place.lat,
    basePop: 400,
    baseWealth: 52,
    kind: 'city',
    region: 'Uploaded',
    blurb: 'Imported from an uploaded dataset during document analysis.',
  }));
  return {
    name: file.name,
    kind,
    characters: text.length,
    tokenCount: tokens.length,
    topTerms,
    years,
    places,
    drift,
    entropy: entropy(distribution(tokens, vocabulary)),
    seed,
    notes,
    extraHubs,
  };
}
