/**
 * The AI Historian with a deterministic, citation-grounded fallback.
 *
 * An oracle answer is only accepted if every year-like claim and every
 * [CS:id] citation can be traced to the supplied context. Otherwise the
 * deterministic archive answer is returned instead.
 */
import type { CaseStudy } from '../data/caseStudies';
import { formatHistoricalSpan, formatHistoricalYear } from '../data/caseStudies';
import { callJsonWithMeta } from './api';
import { buildCausalGraph } from './causalGraph';
import { historianContext } from './historicalKnowledge';
import { propagateShockwave } from './shockwave';
import { tradeBottleneck } from './graph/tradeFlow';

export type HistorianIntent =
  | 'counterfactual'
  | 'compare'
  | 'cause'
  | 'consequence'
  | 'meanwhile'
  | 'source'
  | 'overview';

export interface OracleProvenance {
  source: 'oracle' | 'archive';
  providers: string;
  openBreakers: string;
  citationsPruned: number;
}

export interface HistorianAnswer {
  answer: string;
  citations: string[];
  mode: 'offline' | 'oracle';
  grounded: boolean;
  intent: HistorianIntent;
  rejected?: string;
  /** Deterministic bridge/shockwave summary returned with an archive fallback. */
  enrichment?: string;
  /** Response headers from the optional oracle call, for the provenance badge. */
  provenance?: OracleProvenance;
}

export interface GroundingCheck {
  ok: boolean;
  ungroundedYears: string[];
  invalidCitations: string[];
  hasCitation: boolean;
}

const CITATION_PATTERN = /\[CS:([a-z0-9-]+)\]/g;
// Match a whole number token (including comma-grouped thousands) so that
// "150,000" is never mistaken for the years 150 and 0. Grouped tokens are
// discarded by extractYearClaims; plain 3–4 digit tokens count as years.
const YEAR_PATTERN = /(?<![\d,])(\d{1,3}(?:,\d{3})+|\d{3,4})(?!\d)\s*(BCE|CE|BC|AD)?/g;

export function classifyQuestion(question: string): HistorianIntent {
  const q = question.toLowerCase();
  if (/(what if|hadn.t|without|counterfactual|alternate|instead)/.test(q)) return 'counterfactual';
  if (/(compare|versus|vs\.?|differ|similar)/.test(q)) return 'compare';
  if (/(why|cause|reason|led to|trigger)/.test(q)) return 'cause';
  if (/(consequence|result|impact|effect|after|legacy)/.test(q)) return 'consequence';
  if (/(meanwhile|same time|elsewhere|world|contempor)/.test(q)) return 'meanwhile';
  if (/(source|evidence|historiograph|interpret|quote|primary)/.test(q)) return 'source';
  return 'overview';
}

export function extractYearClaims(answer: string): { raw: string; magnitude: number; era?: string }[] {
  const claims: { raw: string; magnitude: number; era?: string }[] = [];
  for (const match of answer.matchAll(YEAR_PATTERN)) {
    if (match[1].includes(',')) continue;
    claims.push({ raw: match[0].trim(), magnitude: Number(match[1]), era: match[2]?.toUpperCase() });
  }
  return claims;
}

export function citationsIn(answer: string): string[] {
  return [...answer.matchAll(CITATION_PATTERN)].map((match) => match[1]);
}

function yearsInText(text: string): Set<number> {
  return new Set(extractYearClaims(text).map((claim) => claim.magnitude));
}

/**
 * Validate an oracle answer against the exact context the model was given.
 * Years are compared by magnitude (the context always prints the era suffix),
 * citations must point at a known case study.
 */
export function validateGroundedAnswer(
  answer: string,
  contextText: string,
  allowedIds: Set<string>,
): GroundingCheck {
  const allowedYears = yearsInText(contextText);
  const ungroundedYears = extractYearClaims(answer)
    .filter((claim) => !allowedYears.has(claim.magnitude))
    .map((claim) => claim.raw);
  const invalidCitations = citationsIn(answer).filter((id) => !allowedIds.has(id));
  const hasCitation = citationsIn(answer).length > 0;
  return {
    ok: ungroundedYears.length === 0 && invalidCitations.length === 0 && hasCitation,
    ungroundedYears,
    invalidCitations,
    hasCitation,
  };
}

export function relevantStudies(study: CaseStudy, question: string, all: CaseStudy[]): CaseStudy[] {
  const out = new Map<string, CaseStudy>([[study.id, study]]);
  for (const note of study.meanwhile) {
    if (!note.caseStudyId) continue;
    const linked = all.find((entry) => entry.id === note.caseStudyId);
    if (linked) out.set(linked.id, linked);
  }
  const lower = question.toLowerCase();
  for (const entry of all) {
    const head = entry.title.split(/[:(&]/)[0].trim().toLowerCase();
    if (head.length >= 5 && lower.includes(head)) out.set(entry.id, entry);
  }
  return [...out.values()];
}

function sentenceList(items: string[], limit = 2): string {
  return items.slice(0, limit).join(' ');
}

function firstClause(text: string, max = 180): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}\u2026` : clean;
}

function compareAnswer(study: CaseStudy, question: string, all: CaseStudy[]): { text: string; ids: string[] } {
  const lower = question.toLowerCase();
  const other =
    all.find((entry) => entry.id !== study.id && lower.includes(entry.title.toLowerCase().split(/[:(]/)[0].trim().slice(0, 14))) ??
    all.find((entry) => entry.id !== study.id && entry.themes.some((theme) => study.themes.includes(theme)));
  if (!other) return { text: overviewAnswer(study), ids: [study.id] };
  const shared = study.themes.filter((theme) => other.themes.includes(theme));
  return {
    text: [
      `${study.title} (${formatHistoricalSpan(study.span)}) and ${other.title} (${formatHistoricalSpan(other.span)}) are compared here, not conflated.`,
      shared.length
        ? `They share the theme${shared.length > 1 ? 's' : ''} ${shared.join(', ')}, but their mechanisms differ: ${firstClause(study.causes.trigger)}`
        : `They do not share a theme, which is itself useful: ${firstClause(study.causes.trigger)}`,
      `For ${other.title}, ${firstClause(other.causes.trigger)}`,
      `Their second-order legacies diverge too: ${firstClause(study.consequences.secondOrder[0], 150)} Against that, ${firstClause(other.consequences.secondOrder[0], 150)}`,
      `[CS:${study.id}] [CS:${other.id}]`,
    ].join(' '),
    ids: [study.id, other.id],
  };
}

function overviewAnswer(study: CaseStudy): string {
  return `${study.title}: ${study.overview} [CS:${study.id}]`;
}

function causeAnswer(study: CaseStudy): string {
  return [
    `Structural pressures behind ${study.title} (${formatHistoricalSpan(study.span)}): ${sentenceList(study.causes.structural, 3)}`,
    `The acute trigger was different in kind: ${study.causes.trigger}`,
    `That distinction matters: the trigger dates the event, while the structural pressures explain why it was possible. [CS:${study.id}]`,
  ].join(' ');
}

function consequenceAnswer(study: CaseStudy): string {
  return [
    `Immediate outcomes of ${study.title}: ${sentenceList(study.consequences.firstOrder, 2)}`,
    `Longer-run ripples: ${sentenceList(study.consequences.secondOrder, 2)}`,
    `These are causal interpretations, not a single settled ledger. [CS:${study.id}]`,
  ].join(' ');
}

function meanwhileAnswer(study: CaseStudy): string {
  return [
    `Around ${formatHistoricalYear(study.span.anchor)}, elsewhere: ${study.meanwhile
      .map((note) => `${note.region} \u2014 ${firstClause(note.text, 170)}`)
      .join(' ')}`,
    `Global synchrony is a frame, not a claim that these societies were connected. [CS:${study.id}]`,
  ].join(' ');
}

function sourceAnswer(study: CaseStudy): string {
  return [
    `Primary evidence (${study.historiography.primary.kind}): ${study.historiography.primary.citation} \u2014 ${firstClause(study.historiography.primary.excerpt, 260)}`,
    `Competing readings: ${study.historiography.interpretations
      .map((entry) => `${entry.school} argue that ${firstClause(entry.claim, 150)}`)
      .join(' ')}`,
    `The atlas deliberately keeps these disagreements visible. [CS:${study.id}]`,
  ].join(' ');
}

function counterfactualAnswer(study: CaseStudy): string {
  const first = study.consequences.firstOrder[0];
  const second = study.consequences.secondOrder[0];
  return [
    `Grounded counterfactual, kept deliberately modest: remove the trigger \u2014 ${firstClause(study.causes.trigger, 170)}`,
    `The structural causes would not vanish: ${sentenceList(study.causes.structural, 2)} So the most defensible expectation is not \u201cnothing happens\u201d but a different path with the same underlying pressures.`,
    `On the recorded evidence, the first-order outcome was ${firstClause(first, 150)} The longer ripple was ${firstClause(second, 150)}`,
    `This is an interpretation constrained by the dossier, not a prediction. [CS:${study.id}]`,
  ].join(' ');
}

/** Deterministic answer composed only from the curated dossier. */
export function deterministicAnswer(study: CaseStudy, question: string, all: CaseStudy[] = []): HistorianAnswer {
  const intent = classifyQuestion(question);
  let text: string;
  let ids: string[];
  switch (intent) {
    case 'compare': {
      const result = compareAnswer(study, question, all);
      text = result.text;
      ids = result.ids;
      break;
    }
    case 'cause':
      text = causeAnswer(study);
      ids = [study.id];
      break;
    case 'consequence':
      text = consequenceAnswer(study);
      ids = [study.id];
      break;
    case 'meanwhile':
      text = meanwhileAnswer(study);
      ids = [study.id];
      break;
    case 'source':
      text = sourceAnswer(study);
      ids = [study.id];
      break;
    case 'counterfactual':
      text = counterfactualAnswer(study);
      ids = [study.id];
      break;
    default:
      text = overviewAnswer(study);
      ids = [study.id];
  }
  return { answer: text, citations: ids, mode: 'offline', grounded: true, intent };
}

export interface OracleHistorianResponse {
  source?: 'oracle' | 'archive';
  answer?: string | null;
  note?: string;
  enrichment?: string | null;
}/**
 * Try the optional server oracle, then accept its answer only after grounding
 * validation. The offline answer is always computed first so the UI never
 * depends on the network.
 */
export async function askHistorian(
  study: CaseStudy,
  question: string,
  all: CaseStudy[] = [],
  options: { online?: boolean; locale?: string } = {},
): Promise<HistorianAnswer> {
  const offline = deterministicAnswer(study, question, all);
  if (!options.online) return offline;
  const related = relevantStudies(study, question, all);
  const context = related.map((entry) => historianContext(entry)).join('\n\n');
  const relatedIds = new Set(related.map((entry) => entry.id));
  const graph = buildCausalGraph(all.length ? all : [study]);
  const causalEdges = graph.edges
    .filter((edge) => edge.type === 'TRIGGERED' && relatedIds.has(edge.from) && relatedIds.has(edge.to))
    .map((edge) => ({ from: edge.from, to: edge.to }));
  // Local, exact metrics accompany the request: if every provider fails, the
  // archive fallback can still return the bridge, choke points and arrivals.
  const partner = related.find((entry) => entry.id !== study.id)?.id;
  const shock = propagateShockwave(graph, { seeds: [study.id], impulse: 1, attenuation: 0.05 });
  const bottleneck = partner ? tradeBottleneck(graph, study.id, partner) : null;
  const dominantPath = partner ? shock.byId.get(partner)?.path : undefined;
  const meta = await callJsonWithMeta<OracleHistorianResponse>(
    '/api/case-oracle',
    {
      caseStudyId: study.id,
      question: question.slice(0, 500),
      context: context.slice(0, 12000),
      allowedCitations: related.map((entry) => entry.id),
      causalEdges,
      locale: options.locale ?? 'en',
      bridge: partner
        ? {
            from: study.id,
            to: partner,
            paths: dominantPath ? [{ path: dominantPath, type: 'SHOCKWAVE' }] : [],
          }
        : undefined,
      bottleneck: bottleneck?.maxFlow,
      chokepoints: bottleneck?.chokepoints
        .filter((edge) => edge.impact > 0)
        .slice(0, 3)
        .map((edge) => edge.key),
      shockwave: shock.arrivals.slice(0, 5).map((arrival) => ({
        id: arrival.id,
        year: arrival.year,
        amplitude: arrival.amplitude,
      })),
    },
    55000,
  );
  const response = meta.data;
  const provenance: OracleProvenance = {
    source: response?.source === 'oracle' ? 'oracle' : 'archive',
    providers: meta.headers['x-oracle-providers'] ?? 'none',
    openBreakers: meta.headers['x-oracle-open-breakers'] ?? 'none',
    citationsPruned: Number(meta.headers['x-oracle-citations-pruned'] ?? 0) || 0,
  };
  const answer = typeof response?.answer === 'string' ? response.answer.trim().slice(0, 2200) : '';
  if (!answer) {
    const note = typeof response?.note === 'string' ? response.note.trim().slice(0, 300) : '';
    const enrichment =
      typeof response?.enrichment === 'string' ? response.enrichment.trim().slice(0, 600) : '';
    const withMeta = enrichment ? { ...offline, enrichment } : offline;
    return note ? { ...withMeta, rejected: note, provenance } : { ...withMeta, provenance };
  }
  const check = validateGroundedAnswer(answer, context, new Set(related.map((entry) => entry.id)));
  if (!check.ok) {
    return {
      ...offline,
      provenance,
      rejected: `Oracle answer rejected: ${
        !check.hasCitation
          ? 'no citation'
          : check.ungroundedYears.length
            ? `ungrounded year(s) ${check.ungroundedYears.join(', ')}`
            : `unknown citation(s) ${check.invalidCitations.join(', ')}`
      }. The grounded archive answer is shown instead.`,
    };
  }
  return {
    answer,
    citations: citationsIn(answer),
    mode: 'oracle',
    grounded: true,
    intent: offline.intent,
    provenance,
  };
}
