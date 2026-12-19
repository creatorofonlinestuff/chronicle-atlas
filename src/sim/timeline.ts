import type { Decision, DecisionChoice, Scenario } from '../data/types';
import { fnv1a, hammingHex, hashHex } from './hash';

export function sortChoices(scenario: Scenario, choices: DecisionChoice[]): DecisionChoice[] {
  const yearOf = (id: string) => scenario.decisions.find((d) => d.id === id)?.year ?? 0;
  return [...choices].sort((a, b) => yearOf(a.decisionId) - yearOf(b.decisionId));
}

export function pathKey(choices: DecisionChoice[]): string {
  if (choices.length === 0) return 'recorded';
  const canonical = [...choices]
    .map((c) => `${c.decisionId}:${c.optionId}`)
    .sort()
    .join('|');
  return hashHex(canonical);
}

export function timelineHash(scenario: Scenario, year: number, choices: DecisionChoice[]): string {
  const canonical = sortChoices(scenario, choices)
    .map((c) => `${c.decisionId}=${c.optionId}`)
    .join(';');
  return hashHex(`${scenario.id}@${year}#${canonical}`);
}

export function historicalChoices(scenario: Scenario, upToYear: number): DecisionChoice[] {
  return scenario.decisions
    .filter((d) => d.year <= upToYear)
    .map((d) => {
      const opt = d.options.find((o) => o.historical) ?? d.options[0];
      return { decisionId: d.id, optionId: opt.id };
    });
}

export function isHistoricalChoice(scenario: Scenario, choice: DecisionChoice): boolean {
  const d = scenario.decisions.find((x) => x.id === choice.decisionId);
  const o = d?.options.find((x) => x.id === choice.optionId);
  return Boolean(o?.historical);
}

export interface Divergence {
  score: number;
  differing: number;
  shared: number;
  hashA: string;
  hashB: string;
  hamming: number;
}

export function divergence(
  scenario: Scenario,
  a: DecisionChoice[],
  b: DecisionChoice[],
  uptoYear = scenario.range[1],
): Divergence {
  const mapA = new Map(a.map((c) => [c.decisionId, c.optionId]));
  const mapB = new Map(b.map((c) => [c.decisionId, c.optionId]));
  const yearOf = (id: string) => scenario.decisions.find((d) => d.id === id)?.year ?? scenario.startYear;
  const choiceYear = Math.max(scenario.startYear, ...[...a, ...b].map((c) => yearOf(c.decisionId)));
  const horizon = Math.max(uptoYear, choiceYear);
  const considered = scenario.decisions.filter((d) => d.year <= horizon);
  let differing = 0;
  for (const d of considered) {
    const recorded = d.options.find((o) => o.historical)?.id ?? d.options[0]?.id;
    const optionA = mapA.get(d.id) ?? recorded;
    const optionB = mapB.get(d.id) ?? recorded;
    if (optionA !== optionB) differing++;
  }
  const withRecordedDefaults = (map: Map<string, string>) =>
    considered.map((d) => ({
      decisionId: d.id,
      optionId: map.get(d.id) ?? d.options.find((o) => o.historical)?.id ?? d.options[0]?.id ?? '',
    }));
  const hashA = timelineHash(scenario, horizon, withRecordedDefaults(mapA));
  const hashB = timelineHash(scenario, horizon, withRecordedDefaults(mapB));
  const hamming = hammingHex(hashA, hashB);
  const score = Math.min(1, differing / Math.max(1, considered.length));
  return { score, differing, shared: considered.length, hashA, hashB, hamming };
}

export function divergenceFromHistory(
  scenario: Scenario,
  choices: DecisionChoice[],
  uptoYear = scenario.range[1],
): Divergence {
  return divergence(scenario, [], choices, uptoYear);
}

export function applyChoice(
  scenario: Scenario,
  current: DecisionChoice[],
  decision: Decision,
  optionId: string,
): DecisionChoice[] {
  const sorted = sortChoices(scenario, current);
  const idx = sorted.findIndex((c) => c.decisionId === decision.id);
  const kept = idx >= 0 ? sorted.slice(0, idx) : sorted.filter((c) => {
    const d = scenario.decisions.find((x) => x.id === c.decisionId);
    return (d?.year ?? 0) < decision.year;
  });
  return [...kept, { decisionId: decision.id, optionId }];
}

export interface BranchNode {
  key: string;
  path: DecisionChoice[];
  decisionId?: string;
  optionId?: string;
  year?: number;
  children: BranchNode[];
}

export function branchTree(scenario: Scenario, paths: DecisionChoice[][]): BranchNode {
  const rootKey = pathKey([]);
  const root: BranchNode = { key: rootKey, path: [], children: [] };
  const index = new Map<string, BranchNode>([[rootKey, root]]);
  for (const path of paths) {
    const sorted = sortChoices(scenario, path);
    let prefix: DecisionChoice[] = [];
    for (const choice of sorted) {
      prefix = [...prefix, choice];
      const key = pathKey(prefix);
      if (!index.has(key)) {
        const decision = scenario.decisions.find((d) => d.id === choice.decisionId);
        const node: BranchNode = {
          key,
          path: prefix,
          decisionId: choice.decisionId,
          optionId: choice.optionId,
          year: decision?.year,
          children: [],
        };
        index.set(key, node);
        const parentKey = prefix.length === 1 ? rootKey : pathKey(prefix.slice(0, -1));
        index.get(parentKey)?.children.push(node);
      }
    }
  }
  const sortNodes = (n: BranchNode) => {
    n.children.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
    n.children.forEach(sortNodes);
  };
  sortNodes(root);
  return root;
}

export function optionLabel(scenario: Scenario, decisionId: string, optionId: string): string {
  const d = scenario.decisions.find((x) => x.id === decisionId);
  return d?.options.find((o) => o.id === optionId)?.label ?? optionId;
}

export function decisionAtYear(scenario: Scenario, year: number): Decision | undefined {
  return scenario.decisions.find((d) => d.year === year);
}

export function nextDecision(scenario: Scenario, year: number, choices: DecisionChoice[]): Decision | undefined {
  const chosen = new Set(choices.map((c) => c.decisionId));
  return scenario.decisions
    .filter((d) => !chosen.has(d.id) && d.year >= year)
    .sort((a, b) => a.year - b.year)[0];
}

export function seedFor(scenario: Scenario, choices: DecisionChoice[], year: number): number {
  return fnv1a(`${scenario.id}:${pathKey(choices)}:${year}`);
}
