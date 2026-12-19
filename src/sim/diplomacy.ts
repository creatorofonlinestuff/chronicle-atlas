import type { DiploAction, Faction, Scenario } from '../data/types';

export const DIPLO_ACTIONS: DiploAction[] = ['treaty', 'corridor', 'neutral', 'tariff'];

export const ACTION_LABEL: Record<DiploAction, string> = {
  treaty: 'Water treaty',
  corridor: 'Open corridor',
  neutral: 'Neutral',
  tariff: 'Tariff wall',
};

const PAIR: Record<DiploAction, Record<DiploAction, [number, number]>> = {
  tariff: {
    tariff: [-1.5, -1.5],
    treaty: [1.5, -2.0],
    corridor: [1.0, -1.0],
    neutral: [1.0, -0.3],
  },
  treaty: {
    tariff: [-2.0, 1.5],
    treaty: [2.0, 2.0],
    corridor: [1.0, 1.0],
    neutral: [0.6, 0.2],
  },
  corridor: {
    tariff: [-1.0, 1.0],
    treaty: [1.0, 1.0],
    corridor: [1.5, 1.5],
    neutral: [0.4, 0.2],
  },
  neutral: {
    tariff: [-0.3, 1.0],
    treaty: [0.2, 0.6],
    corridor: [0.2, 0.4],
    neutral: [0, 0],
  },
};

export function pairPayoff(a: DiploAction, b: DiploAction): [number, number] {
  return PAIR[a][b];
}

export function utility(
  factionId: string,
  actions: Record<string, DiploAction>,
  factions: Faction[],
  fixed?: Record<string, DiploAction>,
): number {
  const faction = factions.find((f) => f.id === factionId);
  if (!faction) return 0;
  let u = faction.base ?? 0;
  for (const neighborId of faction.neighbors) {
    const other = factions.find((f) => f.id === neighborId);
    if (!other) continue;
    const a = fixed?.[factionId] ?? actions[factionId] ?? 'neutral';
    const b = fixed?.[neighborId] ?? actions[neighborId] ?? 'neutral';
    u += pairPayoff(a, b)[0];
    if (a === b && a !== 'neutral') u += 0.4;
  }
  return Math.round(u * 1000) / 1000;
}

export function utilities(
  actions: Record<string, DiploAction>,
  factions: Faction[],
  fixed?: Record<string, DiploAction>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of factions) out[f.id] = utility(f.id, actions, factions, fixed);
  return out;
}

export interface DiplomacyResult {
  actions: Record<string, DiploAction>;
  utilities: Record<string, number>;
  blocs: { action: DiploAction; members: string[] }[];
  equilibrium: boolean;
  rounds: number;
}

export function solveDiplomacy(
  factions: Faction[],
  fixed: Record<string, DiploAction> = {},
): DiplomacyResult {
  const actions: Record<string, DiploAction> = {};
  for (const f of factions) actions[f.id] = fixed[f.id] ?? 'neutral';
  const seen = new Set<string>();
  let equilibrium = false;
  let rounds = 0;
  for (let round = 0; round < 24; round++) {
    rounds = round + 1;
    const key = factions.map((f) => `${f.id}:${actions[f.id]}`).join('|');
    if (seen.has(key)) break;
    seen.add(key);
    let changed = false;
    for (const f of factions) {
      if (fixed[f.id]) continue;
      let best: DiploAction = actions[f.id];
      let bestU = -Infinity;
      for (const action of DIPLO_ACTIONS) {
        const candidate = { ...actions, [f.id]: action };
        const u = utility(f.id, candidate, factions, fixed);
        if (u > bestU + 1e-9) {
          bestU = u;
          best = action;
        }
      }
      if (best !== actions[f.id]) {
        actions[f.id] = best;
        changed = true;
      }
    }
    if (!changed) {
      equilibrium = true;
      break;
    }
  }
  const grouped = new Map<DiploAction, string[]>();
  for (const f of factions) {
    const a = actions[f.id];
    grouped.set(a, [...(grouped.get(a) ?? []), f.id]);
  }
  const blocs = [...grouped.entries()]
    .map(([action, members]) => ({ action, members }))
    .sort((a, b) => b.members.length - a.members.length);
  return { actions, utilities: utilities(actions, factions, fixed), blocs, equilibrium, rounds };
}

export function solveScenarioDiplomacy(
  scenario: Scenario,
  fixed: Record<string, DiploAction> = {},
): DiplomacyResult {
  return solveDiplomacy(scenario.factions, fixed);
}

export function isNash(
  actions: Record<string, DiploAction>,
  factions: Faction[],
  fixed: Record<string, DiploAction> = {},
): boolean {
  for (const f of factions) {
    if (fixed[f.id]) continue;
    const current = utility(f.id, actions, factions, fixed);
    for (const action of DIPLO_ACTIONS) {
      const u = utility(f.id, { ...actions, [f.id]: action }, factions, fixed);
      if (u > current + 1e-9) return false;
    }
  }
  return true;
}
