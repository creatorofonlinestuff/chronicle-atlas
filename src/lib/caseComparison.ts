/**
 * Deterministic cross-case synthesis. It only recombines fields that already
 * exist in the two dossiers; shared vocabulary is labelled as vocabulary, not
 * as proof of a shared cause.
 */
import type { CaseStudy, CaseStudyTheme } from '../data/caseStudies';
import { formatHistoricalSpan } from '../data/caseStudies';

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
  const distanceYears = Math.abs(a.span.anchor - b.span.anchor);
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
    sharedThemes,
    sharedTerms: sharedTerms.slice(0, 12),
    summary: [
      `${a.title} (${formatHistoricalSpan(a.span)}) and ${b.title} (${formatHistoricalSpan(b.span)}) are ${distanceYears} years apart at their anchors.`,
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
