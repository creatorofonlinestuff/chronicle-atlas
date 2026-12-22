/**
 * Chronicle Atlas · Case Study schema
 *
 * Thirty world-history case studies spanning 2600 BCE to 1991 CE.
 * Everything here is deterministic and offline-first: the live knowledge
 * enrichment (Wikipedia / Wikidata / Wikimedia Commons) is an optional layer
 * that must validate against this schema before it is allowed into the UI.
 */

export const CASE_STUDY_THEMES = ['empires', 'trade', 'science', 'revolutions', 'urbanism'] as const;
export type CaseStudyTheme = (typeof CASE_STUDY_THEMES)[number];

export interface CaseStudyThemeMeta {
  label: string;
  short: string;
  glyph: string;
  color: string;
}

export const THEME_META: Record<CaseStudyTheme, CaseStudyThemeMeta> = {
  empires: { label: 'Empires & Polities', short: 'Empires', glyph: '⌘', color: '#6B1D2F' },
  trade: { label: 'Trade & Economics', short: 'Trade', glyph: '⇄', color: '#B45309' },
  science: { label: 'Science & Ideas', short: 'Science', glyph: '∿', color: '#2F5D6B' },
  revolutions: { label: 'Revolutions & Wars', short: 'Revolutions', glyph: '✦', color: '#9A3412' },
  urbanism: { label: 'Urbanism & Infrastructure', short: 'Urbanism', glyph: '▦', color: '#4A5D23' },
};

/** Signed historical span. Negative years are BCE, positive CE. There is no year zero. */
export interface HistoricalSpan {
  start: number;
  end: number;
  /** The year the timeline pin and map marker represent. */
  anchor: number;
}

export interface CaseStudyPlace {
  /** Endonym / period name. */
  historical: string;
  /** Modern administrative equivalent. */
  modern: string;
}

export type PrimaryEvidenceKind = 'quote' | 'artifact' | 'summary';

export interface CaseStudyEvidence {
  kind: PrimaryEvidenceKind;
  citation: string;
  excerpt: string;
}

export interface CaseStudyInterpretation {
  school: string;
  claim: string;
}

export interface MeanwhileNote {
  region: string;
  text: string;
  /** Optional cross-reference to another case study in this atlas. */
  caseStudyId?: string;
}

export interface CaseStudyLinks {
  /** English Wikipedia article title (resolved live, never invented URLs). */
  wikipedia?: string;
  /** Wikidata entity id, only when verified. */
  wikidata?: string;
  /** Wikimedia Commons category or file title. */
  commons?: string;
}

export interface CaseStudy {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  region: string;
  themes: CaseStudyTheme[];
  span: HistoricalSpan;
  coord: { lon: number; lat: number };
  place: CaseStudyPlace;
  polity: { id: string; name: string };
  overview: string;
  causes: {
    structural: string[];
    trigger: string;
  };
  consequences: {
    firstOrder: string[];
    secondOrder: string[];
  };
  historiography: {
    primary: CaseStudyEvidence;
    interpretations: CaseStudyInterpretation[];
  };
  meanwhile: MeanwhileNote[];
  links: CaseStudyLinks;
}

export interface CaseStudyEra {
  id: string;
  label: string;
  start: number;
  end: number;
}

export const CASE_STUDY_ERAS: CaseStudyEra[] = [
  { id: 'ancient', label: 'Ancient world', start: -2600, end: -500 },
  { id: 'classical', label: 'Classical', start: -500, end: 500 },
  { id: 'medieval', label: 'Medieval', start: 500, end: 1450 },
  { id: 'early-modern', label: 'Early modern', start: 1450, end: 1800 },
  { id: 'modern', label: 'Modern', start: 1800, end: 1991 },
];

const YEAR_PATTERN = /^(?:c\.\s*|circa\s*|ca\.\s*)?(\d{1,4})\s*(BCE|BC|CE|AD)?$/i;

/**
 * Parse a historical year token. Returns a signed year (BCE negative) or null.
 * Rejects year zero: historical notation has no year 0.
 */
export function parseHistoricalYear(input: string | number): number | null {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const year = Math.trunc(input);
    return year === 0 ? null : year;
  }
  const cleaned = input
    .trim()
    .replace(/\u2212/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '-');
  const signed = /^([+-])(\d{1,4})$/.exec(cleaned);
  if (signed) {
    const magnitude = Number(signed[2]);
    if (magnitude === 0) return null;
    return signed[1] === '-' ? -magnitude : magnitude;
  }
  const match = YEAR_PATTERN.exec(cleaned);
  if (!match) return null;
  const magnitude = Number(match[1]);
  if (!Number.isFinite(magnitude) || magnitude === 0) return null;
  const suffix = (match[2] ?? '').toUpperCase();
  if (suffix === 'BCE' || suffix === 'BC') return -magnitude;
  return magnitude;
}

/** Format a signed year as a BCE/CE label. */
export function formatHistoricalYear(year: number, suffix = true): string {
  if (!Number.isFinite(year)) return '—';
  const rounded = Math.trunc(year);
  if (rounded === 0) return '1 BCE';
  if (rounded < 0) return suffix ? `${Math.abs(rounded)} BCE` : String(Math.abs(rounded));
  return suffix ? `${rounded} CE` : String(rounded);
}

/** Format a signed span, sharing the era suffix where possible. */
export function formatHistoricalSpan(span: Pick<HistoricalSpan, 'start' | 'end'>): string {
  const { start, end } = span;
  if (start === end) return formatHistoricalYear(start);
  if (start < 0 && end < 0) return `${Math.abs(start)}–${Math.abs(end)} BCE`;
  if (start > 0 && end > 0) return `${start}–${end} CE`;
  return `${formatHistoricalYear(start)} – ${formatHistoricalYear(end)}`;
}

/** Coordinate guard used before any point reaches MapLibre or the timeline. */
export function isValidCoordinate(lon: unknown, lat: unknown): boolean {
  return (
    typeof lon === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

export function isYearInSpan(year: number, span: Pick<HistoricalSpan, 'start' | 'end'>): boolean {
  return year >= Math.min(span.start, span.end) && year <= Math.max(span.start, span.end);
}

export function eraForYear(year: number): CaseStudyEra {
  return (
    CASE_STUDY_ERAS.find((era) => year >= era.start && year < era.end) ??
    CASE_STUDY_ERAS[CASE_STUDY_ERAS.length - 1]
  );
}

const MIN_YEAR = -3200;
const MAX_YEAR = 2100;

function requiredString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function nonEmptyStrings(value: unknown, min: number): value is string[] {
  return Array.isArray(value) && value.length >= min && value.every(requiredString);
}

/** Validate one case study in isolation. Returns human-readable errors. */
export function caseStudyErrors(study: CaseStudy): string[] {
  const errors: string[] = [];
  const at = `case study ${study.id || '<missing id>'}`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(study.id)) errors.push(`${at}: id must be kebab-case`);
  if (!Number.isInteger(study.order) || study.order < 1) errors.push(`${at}: order must be a positive integer`);
  for (const key of ['title', 'subtitle', 'region', 'overview'] as const) {
    if (!requiredString(study[key])) errors.push(`${at}: ${key} is required`);
  }
  if (!Array.isArray(study.themes) || study.themes.length === 0) errors.push(`${at}: at least one theme is required`);
  if (new Set(study.themes).size !== study.themes.length) errors.push(`${at}: duplicate themes`);
  for (const theme of study.themes) {
    if (!CASE_STUDY_THEMES.includes(theme)) errors.push(`${at}: unknown theme ${String(theme)}`);
  }
  const { start, end, anchor } = study.span;
  for (const [name, year] of [
    ['start', start],
    ['end', end],
    ['anchor', anchor],
  ] as const) {
    if (!Number.isInteger(year) || year === 0) errors.push(`${at}: span.${name} must be a non-zero integer`);
    else if (year < MIN_YEAR || year > MAX_YEAR) errors.push(`${at}: span.${name} is outside ${MIN_YEAR}..${MAX_YEAR}`);
  }
  if (Number.isInteger(start) && Number.isInteger(end) && start > end) errors.push(`${at}: span.start must not exceed span.end`);
  if (anchor < start || anchor > end) errors.push(`${at}: span.anchor must lie inside the span`);
  if (!isValidCoordinate(study.coord?.lon, study.coord?.lat)) errors.push(`${at}: invalid coordinates`);
  if (!requiredString(study.place?.historical) || !requiredString(study.place?.modern)) {
    errors.push(`${at}: historical and modern place names are required`);
  }
  if (!requiredString(study.polity?.name) || !/^[a-z0-9-]+$/.test(study.polity?.id ?? '')) {
    errors.push(`${at}: polity id/name are required`);
  }
  if (!nonEmptyStrings(study.causes?.structural, 2)) errors.push(`${at}: at least two structural causes`);
  if (!requiredString(study.causes?.trigger)) errors.push(`${at}: trigger is required`);
  if (!nonEmptyStrings(study.consequences?.firstOrder, 1)) errors.push(`${at}: first-order consequences are required`);
  if (!nonEmptyStrings(study.consequences?.secondOrder, 1)) errors.push(`${at}: second-order consequences are required`);
  const primary = study.historiography?.primary;
  if (!primary || !['quote', 'artifact', 'summary'].includes(primary.kind)) {
    errors.push(`${at}: primary evidence kind must be quote, artifact or summary`);
  } else {
    if (!requiredString(primary.citation)) errors.push(`${at}: primary evidence citation is required`);
    if (!requiredString(primary.excerpt)) errors.push(`${at}: primary evidence excerpt is required`);
  }
  if (!Array.isArray(study.historiography?.interpretations) || study.historiography.interpretations.length < 2) {
    errors.push(`${at}: at least two historiographical interpretations`);
  } else if (study.historiography.interpretations.some((i) => !requiredString(i.school) || !requiredString(i.claim))) {
    errors.push(`${at}: interpretations need a school and a claim`);
  }
  if (!Array.isArray(study.meanwhile) || study.meanwhile.length < 2) {
    errors.push(`${at}: at least two "Meanwhile in..." notes`);
  } else {
    const regions = study.meanwhile.map((m) => m.region);
    if (new Set(regions).size !== regions.length) errors.push(`${at}: meanwhile regions must be distinct`);
    if (study.meanwhile.some((m) => !requiredString(m.region) || !requiredString(m.text))) {
      errors.push(`${at}: meanwhile notes need a region and text`);
    }
  }
  if (study.links?.wikidata && !/^Q\d+$/.test(study.links.wikidata)) errors.push(`${at}: wikidata id must look like Q123`);
  return errors;
}

/** Validate the whole collection, including cross-references and uniqueness. */
export function validateCaseStudies(studies: CaseStudy[], expectedCount = 30): string[] {
  const errors: string[] = [];
  if (studies.length !== expectedCount) errors.push(`expected ${expectedCount} case studies, found ${studies.length}`);
  const ids = new Set<string>();
  const orders = new Set<number>();
  for (const study of studies) {
    errors.push(...caseStudyErrors(study));
    if (ids.has(study.id)) errors.push(`duplicate case study id ${study.id}`);
    ids.add(study.id);
    if (orders.has(study.order)) errors.push(`duplicate case study order ${study.order}`);
    orders.add(study.order);
  }
  for (const study of studies) {
    for (const note of study.meanwhile) {
      if (note.caseStudyId && !ids.has(note.caseStudyId)) {
        errors.push(`case study ${study.id}: meanwhile link ${note.caseStudyId} does not exist`);
      }
      if (note.caseStudyId === study.id) errors.push(`case study ${study.id}: meanwhile link points to itself`);
    }
  }
  return errors;
}

export function studiesForTheme(studies: CaseStudy[], theme: CaseStudyTheme | 'all'): CaseStudy[] {
  return theme === 'all' ? studies : studies.filter((s) => s.themes.includes(theme));
}

export function studiesAtYear(studies: CaseStudy[], year: number): CaseStudy[] {
  return studies.filter((s) => isYearInSpan(year, s.span));
}

/** Nearest case study to a year, used for keyboard navigation on the global timeline. */
export function nearestStudy(studies: CaseStudy[], year: number): CaseStudy | null {
  let best: CaseStudy | null = null;
  let bestDistance = Infinity;
  for (const study of studies) {
    const distance = Math.min(Math.abs(study.span.anchor - year), Math.abs(study.span.start - year), Math.abs(study.span.end - year));
    if (distance < bestDistance) {
      best = study;
      bestDistance = distance;
    }
  }
  return best;
}

export const CASE_STUDY_THEME_ORDER: CaseStudyTheme[] = [...CASE_STUDY_THEMES];
