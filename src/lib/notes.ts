import type { Metrics, Scenario } from '../data/types';
import type { DiplomacyResult } from '../sim/diplomacy';
import { pageRank } from '../sim/modelsCliodynamics';
import { ResilientStore } from './resilientStorage';

export interface ChronicleNote {
  id: string;
  text: string;
  year: number;
  scenarioId: string;
  branchKey: string;
  hubId?: string;
  createdAt: string;
}

export interface ConceptNode {
  term: string;
  centrality: number;
}

export interface ClaimCheck {
  sentence: string;
  status: 'consistent' | 'contradicted' | 'unverified';
  evidence: string;
}

export interface NoteAnalysis {
  wordCount: number;
  uniqueTerms: number;
  entropy: number;
  informationDensity: number;
  concepts: ConceptNode[];
  claims: ClaimCheck[];
}

const NOTE_KEY = 'chronicle-atlas:notes';
const STOP = new Set(
  'the and for with from that this into upon their there where which while shall would could should been have has had his her its our your they them we you it of to in on at by as is are was were be or an not no but if then than so such may might must can will about after before over under between across'.split(
    /\s+/,
  ),
);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseNotes(value: unknown): ChronicleNote[] | null {
  if (!Array.isArray(value)) return null;
  const out: ChronicleNote[] = [];
  for (const item of value.slice(0, 500)) {
    if (!isObject(item)) continue;
    if (typeof item.id !== 'string' || typeof item.text !== 'string') continue;
    if (typeof item.year !== 'number' || !Number.isFinite(item.year)) continue;
    if (typeof item.scenarioId !== 'string' || typeof item.branchKey !== 'string') continue;
    out.push({
      id: item.id.slice(0, 80),
      text: item.text.slice(0, 4000),
      year: Math.round(item.year),
      scenarioId: item.scenarioId,
      branchKey: item.branchKey,
      hubId: typeof item.hubId === 'string' ? item.hubId : undefined,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    });
  }
  return out;
}

export const noteStore = new ResilientStore<ChronicleNote[]>(NOTE_KEY, parseNotes, 1);

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z'’-]{1,}/g) ?? []).filter((w) => !STOP.has(w));
}

function shannon(counts: number[]): number {
  const total = counts.reduce((s, x) => s + x, 0);
  if (total <= 0) return 0;
  let h = 0;
  for (const count of counts) {
    if (count <= 0) continue;
    const p = count / total;
    h -= p * Math.log(p);
  }
  return h;
}

export function conceptCentrality(tokens: string[], window = 6): ConceptNode[] {
  const unique = [...new Set(tokens)];
  if (unique.length === 0) return [];
  const index = new Map(unique.map((t, i) => [t, i]));
  const weights = unique.map(() => new Array<number>(unique.length).fill(0));
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i + 1; j < Math.min(tokens.length, i + window); j++) {
      const a = index.get(tokens[i]);
      const b = index.get(tokens[j]);
      if (a === undefined || b === undefined || a === b) continue;
      weights[a][b] += 1;
      weights[b][a] += 1;
    }
  }
  const rank = pageRank(weights.map((row) => row.map((w) => w + 0.01)), 0.85);
  return unique
    .map((term, i) => ({ term, centrality: rank[i] ?? 0 }))
    .sort((a, b) => b.centrality - a.centrality || a.term.localeCompare(b.term))
    .slice(0, 6);
}

interface ClaimMetric {
  keywords: string[];
  label: string;
  value: number;
  recorded: number;
  format: (n: number) => string;
}

function metricsFor(context: { metrics: Metrics; recorded?: Metrics; diplomacy?: DiplomacyResult }): ClaimMetric[] {
  const current = context.metrics;
  const recorded = context.recorded ?? current;
  return [
    { keywords: ['famine', 'hunger', 'starvation'], label: 'famine risk', value: current.famineRisk, recorded: recorded.famineRisk, format: (n) => `${(n * 100).toFixed(0)}%` },
    { keywords: ['water', 'drought', 'monsoon', 'flood', 'canal'], label: 'water stress', value: current.waterStress, recorded: recorded.waterStress, format: (n) => `${(n * 100).toFixed(0)}%` },
    { keywords: ['trade', 'commerce', 'caravan', 'market', 'merchant'], label: 'trade volume', value: current.tradeVolume, recorded: recorded.tradeVolume, format: (n) => n.toFixed(1) },
    { keywords: ['prosperity', 'wealth', 'rich', 'boom', 'prosper'], label: 'prosperity', value: current.avgProsperity, recorded: recorded.avgProsperity, format: (n) => n.toFixed(1) },
    { keywords: ['congestion', 'bottleneck', 'corridor', 'rail', 'port'], label: 'peak corridor load', value: current.maxUtilization, recorded: recorded.maxUtilization, format: (n) => `${(n * 100).toFixed(0)}%` },
    { keywords: ['alliance', 'coalition', 'treaty', 'bloc'], label: 'coalition poles', value: context.diplomacy ? context.diplomacy.blocs.length : current.coalitionCount, recorded: recorded.coalitionCount, format: (n) => `${n}` },
  ];
}

const POSITIVE = /(rise|rises|rising|increase|increases|grow|grows|growing|boom|booms|improve|improves|strengthen|strengthens|expand|expands)/i;
const NEGATIVE = /(fall|falls|falling|decline|declines|declining|drop|drops|collapse|collapses|worsen|worsens|crisis|shrink|shrinks)/i;

export function claimChecks(
  text: string,
  context: { metrics: Metrics; recorded?: Metrics; diplomacy?: DiplomacyResult },
): ClaimCheck[] {
  const metrics = metricsFor(context);
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 24);
  const out: ClaimCheck[] = [];
  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    const metric = metrics.find((m) => m.keywords.some((k) => new RegExp(`\\b${k}\\b`).test(lower)));
    if (!metric) continue;
    const positive = POSITIVE.test(sentence);
    const negative = NEGATIVE.test(sentence);
    const delta = metric.value - metric.recorded;
    let status: ClaimCheck['status'] = 'unverified';
    if (positive && !negative) status = delta >= -1e-9 ? 'consistent' : 'contradicted';
    else if (negative && !positive) status = delta <= 1e-9 ? 'consistent' : 'contradicted';
    out.push({
      sentence: sentence.slice(0, 240),
      status,
      evidence: `${metric.label}: alternate ${metric.format(metric.value)} vs recorded ${metric.format(metric.recorded)} (Δ ${delta >= 0 ? '+' : ''}${metric.format(delta)})`,
    });
    if (out.length >= 5) break;
  }
  return out;
}

export function analyzeNote(
  note: ChronicleNote,
  context: { metrics: Metrics; recorded?: Metrics; diplomacy?: DiplomacyResult; scenario?: Scenario },
): NoteAnalysis {
  const tokens = words(note.text);
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  const entropy = shannon([...counts.values()]);
  const unique = counts.size;
  const maxEntropy = Math.log(Math.max(2, unique));
  const informationDensity = maxEntropy > 0 ? Math.min(1, entropy / maxEntropy) : 0;
  return {
    wordCount: tokens.length,
    uniqueTerms: unique,
    entropy,
    informationDensity,
    concepts: conceptCentrality(tokens),
    claims: claimChecks(note.text, context),
  };
}

export function createNote(input: {
  text: string;
  year: number;
  scenarioId: string;
  branchKey: string;
  hubId?: string;
}): ChronicleNote {
  return {
    id: `note-${Date.now()}-${input.text.length}`,
    text: input.text.slice(0, 4000),
    year: input.year,
    scenarioId: input.scenarioId,
    branchKey: input.branchKey,
    hubId: input.hubId,
    createdAt: new Date().toISOString(),
  };
}
