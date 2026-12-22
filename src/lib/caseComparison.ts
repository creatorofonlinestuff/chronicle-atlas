/**
 * Deterministic cross-case synthesis. It only recombines fields that already
 * exist in the two dossiers; shared vocabulary is labelled as vocabulary, not
 * as proof of a shared cause.
 */
import type { CaseStudy, CaseStudyTheme } from '../data/caseStudies';
import { formatHistoricalSpan } from '../data/caseStudies';
import { haversineKm } from './geo';

/**
 * Elapsed historical years between two signed years, with no year zero.
 * 1 BCE (-1) to 1 CE (1) is one year, not two.
 */
export function elapsedYears(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  if (a === b) return 0;
  if ((a < 0 && b > 0) || (a > 0 && b < 0)) return Math.abs(a - b) - 1;
  return Math.abs(a - b);
}

/** Inclusive overlap of two spans in historical years. */
export function overlapYears(a: CaseStudy, b: CaseStudy): number {
  const start = Math.max(Math.min(a.span.start, a.span.end), Math.min(b.span.start, b.span.end));
  const end = Math.min(Math.max(a.span.start, a.span.end), Math.max(b.span.start, b.span.end));
  if (start >= end) return start === end ? 1 : 0;
  return elapsedYears(start, end) + 1;
}

export function polityContinuity(a: CaseStudy, b: CaseStudy): 'same' | 'regional' | 'distinct' {
  if (a.polity.id === b.polity.id) return 'same';
  const region = (study: CaseStudy) => study.region.split('·')[0].trim().toLowerCase();
  return region(a) === region(b) ? 'regional' : 'distinct';
}

/** Heuristic 0-100, explicitly not a measure of causation. */
export function structuralParallelism(a: CaseStudy, b: CaseStudy, sharedTerms: number, sharedThemes: number): number {
  const themeScore = Math.min(1, sharedThemes / 5) * 40;
  const vocabularyScore = Math.min(1, sharedTerms / 12) * 30;
  const continuity = polityContinuity(a, b);
  const polityScore = continuity === 'same' ? 15 : continuity === 'regional' ? 8 : 0;
  const proximity = Math.max(0, 1 - elapsedYears(a.span.anchor, b.span.anchor) / 2000) * 15;
  return Math.round(Math.min(100, themeScore + vocabularyScore + polityScore + proximity));
}

const STOPWORDS = new Set([
  'about', 'after', 'again', 'against', 'among', 'around', 'because', 'became', 'before', 'being',
  'between', 'both', 'could', 'during', 'each', 'early', 'from', 'into', 'later', 'made', 'many',
  'more', 'most', 'much', 'other', 'over', 'same', 'such', 'than', 'that', 'their', 'them', 'then',
  'there', 'these', 'they', 'this', 'those', 'through', 'under', 'until', 'very', 'were', 'what',
  'when', 'where', 'which', 'while', 'with', 'within', 'without', 'would', 'years', 'century',
  'centuries', 'state', 'states', 'power', 'political', 'empire', 'history', 'historians',
]);

export function significantTerms(text: string): string[] {
  return [
    ...new Set(
      (text.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter(
        (term) => !STOPWORDS.has(term),
      ),
    ),
  ];
}

function dossierText(study: CaseStudy): string {
  return [
    study.overview,
    ...study.causes.structural,
    study.causes.trigger,
    ...study.consequences.firstOrder,
    ...study.consequences.secondOrder,
    ...study.historiography.interpretations.map((entry) => entry.claim),
  ].join(' ');
}

export interface CaseComparison {
  aId: string;
  bId: string;
  distanceYears: number;
  temporal: { overlapYears: number; later: 'a' | 'b' | 'same' };
  geodesicKm: number;
  polityContinuity: 'same' | 'regional' | 'distinct';
  parallelism: number;
  sharedThemes: CaseStudyTheme[];
  sharedTerms: string[];
  summary: string;
  sharedPatterns: string[];
  contrasts: string[];
  tradeNetworkNote: string;
  historiographyNote: string;
}

export function compareCaseStudies(a: CaseStudy, b: CaseStudy): CaseComparison {
  const termsA = new Set(significantTerms(dossierText(a)));
  const termsB = new Set(significantTerms(dossierText(b)));
  const sharedTerms = [...termsA].filter((term) => termsB.has(term)).sort();
  const sharedThemes = a.themes.filter((theme) => b.themes.includes(theme));
  const distanceYears = elapsedYears(a.span.anchor, b.span.anchor);
  const temporal = {
    overlapYears: overlapYears(a, b),
    later: (a.span.anchor === b.span.anchor ? 'same' : a.span.anchor < b.span.anchor ? 'b' : 'a') as 'a' | 'b' | 'same',
  };
  const geodesicKm = Math.round(haversineKm(a.coord, b.coord));
  const continuity = polityContinuity(a, b);
  const parallelism = structuralParallelism(a, b, sharedTerms.length, sharedThemes.length);
  const tradeA = a.themes.includes('trade');
  const tradeB = b.themes.includes('trade');
  const schoolsA = a.historiography.interpretations.map((entry) => entry.school);
  const schoolsB = b.historiography.interpretations.map((entry) => entry.school);
  const tradeNetworkNote =
    tradeA && tradeB
      ? 'Both dossiers foreground exchange networks: compare who controlled the chokepoint, who supplied bullion, and which intermediaries disappeared.'
      : tradeA
        ? `${a.title} foregrounds exchange networks; ${b.title} does not. Ask whether trade is a cause in A or only a transmission channel.`
        : tradeB
          ? `${b.title} foregrounds exchange networks; ${a.title} does not. The asymmetry is itself a finding.`
          : 'Neither dossier is indexed under trade; both are primarily political or intellectual histories.';

  return {
    aId: a.id,
    bId: b.id,
    distanceYears,
    temporal,
    geodesicKm,
    polityContinuity: continuity,
    parallelism,
    sharedThemes,
    sharedTerms: sharedTerms.slice(0, 12),
    summary: [
      `${a.title} (${formatHistoricalSpan(a.span)}) and ${b.title} (${formatHistoricalSpan(b.span)}) are ${distanceYears} historical years apart at their anchors (no year zero).`,
      temporal.overlapYears > 0
        ? `Their spans overlap for ${temporal.overlapYears} year${temporal.overlapYears === 1 ? '' : 's'}.`
        : 'Their spans do not overlap.',
      `They are ${geodesicKm.toLocaleString('en-IN')} km apart by great-circle distance and their polity contexts are ${continuity}.`,
      `Structural parallelism is ${parallelism}/100, a heuristic over shared themes and vocabulary, not proof of a shared cause.`,
      sharedThemes.length
        ? `They share the theme${sharedThemes.length > 1 ? 's' : ''} ${sharedThemes.join(', ')}.`
        : 'They share no theme, so the comparison tests whether a similar mechanism crosses categories.',
      `A begins from ${a.causes.trigger.replace(/\s+/g, ' ').trim()}`,
      `B begins from ${b.causes.trigger.replace(/\s+/g, ' ').trim()}`,
    ].join(' '),
    sharedPatterns: [
      sharedTerms.length
        ? `Shared vocabulary across the dossiers: ${sharedTerms.slice(0, 8).join(', ')}. This is lexical overlap, not proof of a shared cause.`
        : 'The dossiers share little vocabulary; any parallel is thematic rather than textual.',
      sharedThemes.length
        ? `Both are indexed under ${sharedThemes.join(' and ')}, which is the atlas\u2019s basis for placing them in the same comparative set.`
        : 'The comparison is deliberately cross-theme: it asks what a maritime trade case and a legal-imperial case can learn from each other.',
    ],
    contrasts: [
      `${a.title}: first-order outcome \u2014 ${a.consequences.firstOrder[0]}`,
      `${b.title}: first-order outcome \u2014 ${b.consequences.firstOrder[0]}`,
      `${a.title}: longest ripple \u2014 ${a.consequences.secondOrder[0]}`,
      `${b.title}: longest ripple \u2014 ${b.consequences.secondOrder[0]}`,
    ],
    tradeNetworkNote,
    historiographyNote: `A stages ${schoolsA.join('; ')}. B stages ${schoolsB.join('; ')}. Compare where the schools disagree for different reasons \u2014 evidence gaps versus interpretive commitments.`,
  };
}
