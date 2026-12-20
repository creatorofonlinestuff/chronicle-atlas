import type { Scenario } from '../data/types';
import { haversineKm } from '../lib/geo';

export type PolicyLever = 'tariff' | 'naval' | 'granary' | 'debasement' | 'alliance';

export type PolicyLevels = Record<PolicyLever, number>;

export interface PolicyDefinition {
  id: PolicyLever;
  name: string;
  short: string;
  description: string;
  effect: string;
}

export const MAX_POLICY_LEVEL = 3;

export const POLICY_LEVERS: PolicyDefinition[] = [
  {
    id: 'tariff',
    name: 'Tariff Reform',
    short: 'Tariff',
    description: 'Customs houses collect more at every frontier gate; caravans thin out between them.',
    effect: '+tariff · −trade · +elite pressure',
  },
  {
    id: 'naval',
    name: 'Naval Escort',
    short: 'Escort',
    description: 'Convoys and coast patrols suppress raiders and widen sea-lane capacity.',
    effect: '+sea capacity · −predation · −PSI',
  },
  {
    id: 'granary',
    name: 'Granary Subsidies',
    short: 'Granary',
    description: 'State granaries buffer the harvest and stabilise provision prices.',
    effect: '+water · +trade growth · −PSI',
  },
  {
    id: 'debasement',
    name: 'Currency Debasement',
    short: 'Debase',
    description: 'More coin, less silver in it. Nominal trade rises while prices and unrest follow.',
    effect: '−tariff · +trade · +PSI',
  },
  {
    id: 'alliance',
    name: 'Treaty Alliance',
    short: 'Alliance',
    description: 'A written compact binds neighbours to shared corridors and mutual defence.',
    effect: '+capacity · +capital wealth · −PSI',
  },
];

export const EMPTY_POLICIES: PolicyLevels = {
  tariff: 0,
  naval: 0,
  granary: 0,
  debasement: 0,
  alliance: 0,
};

export function enactPolicy(policies: PolicyLevels, lever: PolicyLever): PolicyLevels {
  return { ...policies, [lever]: Math.min(MAX_POLICY_LEVEL, policies[lever] + 1) };
}

export function policyCount(policies: PolicyLevels): number {
  return POLICY_LEVERS.reduce((sum, lever) => sum + policies[lever.id], 0);
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

export function applyStrategyPolicies(scenario: Scenario, policies: PolicyLevels): Scenario {
  if (policyCount(policies) === 0) return scenario;
  const { tariff, naval, granary, debasement, alliance } = policies;
  const tariffDelta = tariff * 0.02 - debasement * 0.01;
  const capacityBoost = naval * 14 + alliance * 5;
  return {
    ...scenario,
    hubs: scenario.hubs.map((hub) => {
      let wealth = hub.baseWealth;
      if (hub.kind === 'port') wealth += naval * 2 - tariff + debasement;
      if (hub.kind === 'capital') wealth += alliance * 2 - debasement;
      wealth += granary * 0.6 + alliance * 0.4;
      return { ...hub, baseWealth: clamp(Math.round(wealth), 5, 100) };
    }),
    corridors: scenario.corridors.map((corridor) => {
      const modeFactor = corridor.mode === 'sea' ? 1.4 : corridor.mode === 'rail' ? 1 : 0.5;
      return {
        ...corridor,
        capacity: Math.max(1, Math.round(corridor.capacity + capacityBoost * modeFactor)),
        tariff: Math.max(0, Number((corridor.tariff + tariffDelta).toFixed(4))),
      };
    }),
  };
}

export interface EcologyState {
  trade: number;
  predation: number;
}

export interface EcologyParams {
  preyGrowth: number;
  predationRate: number;
  predatorEfficiency: number;
  predatorDecline: number;
  carrying: number;
}

export const BASE_ECOLOGY: EcologyParams = {
  preyGrowth: 0.22,
  predationRate: 0.011,
  predatorEfficiency: 0.005,
  predatorDecline: 0.14,
  carrying: 150,
};

export function ecologyParams(policies: PolicyLevels): EcologyParams {
  return {
    preyGrowth:
      BASE_ECOLOGY.preyGrowth +
      policies.granary * 0.02 +
      policies.debasement * 0.015 -
      policies.tariff * 0.015,
    predationRate: Math.max(0.004, BASE_ECOLOGY.predationRate - policies.alliance * 0.0012),
    predatorEfficiency: BASE_ECOLOGY.predatorEfficiency + policies.debasement * 0.0004,
    predatorDecline: BASE_ECOLOGY.predatorDecline + policies.naval * 0.02,
    carrying:
      BASE_ECOLOGY.carrying +
      policies.naval * 12 +
      policies.alliance * 8 +
      policies.granary * 6 -
      policies.tariff * 10,
  };
}

export function lotkaVolterraStep(state: EcologyState, params: EcologyParams, dt = 1): EcologyState {
  const steps = 8;
  const h = dt / steps;
  let { trade, predation } = state;
  for (let i = 0; i < steps; i++) {
    const dTrade =
      params.preyGrowth * trade * (1 - trade / params.carrying) - params.predationRate * trade * predation;
    const dPredation = params.predatorEfficiency * trade * predation - params.predatorDecline * predation;
    trade = Math.max(1, trade + dTrade * h);
    predation = Math.max(0.1, predation + dPredation * h);
  }
  return { trade, predation };
}

export function psiStep(psi: number, policies: PolicyLevels, tradeChange: number): number {
  const elitePressure = 0.02 + policies.debasement * 0.018 + policies.tariff * 0.012 - policies.alliance * 0.01;
  const immiseration = -tradeChange * 0.3 + policies.debasement * 0.01;
  const relief = policies.granary * 0.022 + policies.naval * 0.008 + policies.alliance * 0.012;
  return clamp(psi + elitePressure + immiseration - relief, 0.02, 0.98);
}

export function sinkhorn(
  rowWeights: number[],
  colWeights: number[],
  cost: number[][],
  epsilon = 0.55,
  iterations = 90,
): number[][] {
  const n = rowWeights.length;
  const m = colWeights.length;
  if (n === 0 || m === 0) return [];
  const kernel = cost.map((row) => row.map((c) => Math.exp(-c / Math.max(1e-6, epsilon))));
  const u = new Array<number>(n).fill(1);
  const v = new Array<number>(m).fill(1);
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < n; i++) {
      let total = 0;
      for (let j = 0; j < m; j++) total += kernel[i][j] * v[j];
      u[i] = total > 1e-12 ? rowWeights[i] / total : 0;
    }
    for (let j = 0; j < m; j++) {
      let total = 0;
      for (let i = 0; i < n; i++) total += kernel[i][j] * u[i];
      v[j] = total > 1e-12 ? colWeights[j] / total : 0;
    }
  }
  return kernel.map((row, i) => row.map((kij, j) => u[i] * kij * v[j]));
}

function normalise(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  if (total <= 0) return values.map(() => 1 / Math.max(1, values.length));
  return values.map((value) => Math.max(0, value) / total);
}

export interface FlowShare {
  hubId: string;
  share: number;
}

export interface FlowState {
  shares: FlowShare[];
  entropy: number;
  concentration: number;
}

export function sinkhornFlow(scenario: Scenario, trade: number, psi: number): FlowState {
  const hubs = scenario.hubs;
  const n = hubs.length;
  if (n === 0) return { shares: [], entropy: 0, concentration: 0 };
  let maxDistance = 1;
  const distance: number[][] = hubs.map((a) =>
    hubs.map((b) => {
      const d = haversineKm(a, b);
      if (d > maxDistance) maxDistance = d;
      return d;
    }),
  );
  const cost = distance.map((row) => row.map((d) => (d / maxDistance) * 4));
  const supply = normalise(hubs.map((hub) => hub.basePop * (0.6 + trade / 150)));
  const demand = normalise(hubs.map((hub) => Math.max(5, hub.baseWealth * (1 - psi * 0.5) + trade * 0.3)));
  const plan = sinkhorn(supply, demand, cost);
  const rowShares = plan.map((row) => row.reduce((sum, value) => sum + value, 0));
  const shares = hubs
    .map((hub, index) => ({ hubId: hub.id, share: rowShares[index] }))
    .sort((a, b) => b.share - a.share);
  const entropy =
    n <= 1
      ? 0
      : clamp(
          -rowShares.reduce((sum, p) => (p > 1e-12 ? sum + p * Math.log(p) : sum), 0) / Math.log(n),
          0,
          1,
        );
  const concentration = shares[0]?.share ?? 0;
  return { shares, entropy, concentration };
}

export interface StrategyTurn {
  index: number;
  year: number;
  policy: PolicyLever | null;
  trade: number;
  predation: number;
  psi: number;
  prosperity: number;
  flowEntropy: number;
  concentration: number;
}

export interface StrategyState {
  scenarioId: string;
  turn: number;
  year: number;
  policies: PolicyLevels;
  ecology: EcologyState;
  psi: number;
  flow: FlowShare[];
  history: StrategyTurn[];
  done: boolean;
}

export const STRATEGY_START: EcologyState = { trade: 52, predation: 12 };
export const STRATEGY_START_PSI = 0.32;

export function initialStrategy(scenario: Scenario): StrategyState {
  const flow = sinkhornFlow(scenario, STRATEGY_START.trade, STRATEGY_START_PSI);
  return {
    scenarioId: scenario.id,
    turn: 0,
    year: scenario.startYear,
    policies: { ...EMPTY_POLICIES },
    ecology: { ...STRATEGY_START },
    psi: STRATEGY_START_PSI,
    flow: flow.shares,
    history: [],
    done: scenario.startYear >= scenario.range[1],
  };
}

export function advanceDecade(
  state: StrategyState,
  policy: PolicyLever | null,
  scenario: Scenario,
): StrategyState {
  if (state.done) return state;
  const policies = policy ? enactPolicy(state.policies, policy) : state.policies;
  const ecology = lotkaVolterraStep(state.ecology, ecologyParams(policies), 1);
  const tradeChange = (ecology.trade - state.ecology.trade) / Math.max(1, state.ecology.trade);
  const psi = psiStep(state.psi, policies, tradeChange);
  const year = Math.min(scenario.range[1], state.year + 10);
  const flow = sinkhornFlow(scenario, ecology.trade, psi);
  const prosperity = Math.round(clamp(38 + ecology.trade * 0.32 - psi * 30 + flow.concentration * 8, 5, 100));
  const turn: StrategyTurn = {
    index: state.turn,
    year,
    policy,
    trade: ecology.trade,
    predation: ecology.predation,
    psi,
    prosperity,
    flowEntropy: flow.entropy,
    concentration: flow.concentration,
  };
  return {
    ...state,
    turn: state.turn + 1,
    year,
    policies,
    ecology,
    psi,
    flow: flow.shares,
    history: [...state.history, turn],
    done: year >= scenario.range[1],
  };
}

export function runDecades(
  state: StrategyState,
  policies: (PolicyLever | null)[],
  scenario: Scenario,
): StrategyState {
  return policies.reduce((current, policy) => advanceDecade(current, policy, scenario), state);
}

export const STRATEGY_EQUATIONS = {
  lotkaVolterra: 'dx/dt = ax(1 - x/K) - bxy, dy/dt = dxy - gy',
  turchin: 'PSI(t+1) = clamp(PSI(t) + elite + immiseration - relief, 0, 1)',
  sinkhorn: 'P = diag(u) * exp(-C/eps) * diag(v)',
} as const;

export function strategyEquilibriumNote(state: StrategyState): string {
  if (state.history.length === 0) return 'Awaiting the first decade.';
  const last = state.history[state.history.length - 1];
  if (last.psi > 0.7) return 'Stress is outrunning legitimacy; expect a crisis decade.';
  if (last.trade < 35) return 'Trade ecology is under predation pressure.';
  if (state.psi < 0.25) return 'A stable decade; the compact is holding.';
  return 'Trading equilibrium with moderate elite pressure.';
}
