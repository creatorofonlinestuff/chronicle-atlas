import type {
  CorridorMode,
  CorridorState,
  DecisionChoice,
  Gauge,
  Hub,
  Metrics,
  RouteFlow,
  Scenario,
  SimState,
} from '../data/types';
import { mulberry32 } from './hash';
import { pathKey, sortChoices, timelineHash } from './timeline';

export interface Modifiers {
  tariff: number;
  rail: number;
  water: number;
  security: number;
  trade: number;
  urban: number;
  rainfall: number;
  hubWealth: Record<string, number>;
  corridorCapacity: Record<string, number>;
  bloc?: string;
  appliedOptions: string[];
}

export type Monsoon = 'normal' | 'failure' | 'flood';

export interface SimOptions {
  monsoon?: Monsoon;
  dams?: string[];
  gauge?: Gauge | 'auto';
}

export interface EffectiveCorridor {
  id: string;
  from: string;
  to: string;
  mode: CorridorMode;
  lengthKm: number;
  capacity: number;
  tariff: number;
}

export function effectiveCorridors(
  scenario: Scenario,
  mods: Modifiers,
  opts: SimOptions = {},
): EffectiveCorridor[] {
  const monsoon = opts.monsoon ?? 'normal';
  const rainfallFactor = MONSOON_FACTOR[monsoon];
  const dams = opts.dams ?? [];
  const gauge = opts.gauge ?? 'auto';
  return scenario.corridors.map((c) => {
    let capacity = c.capacity + (mods.corridorCapacity[c.id] ?? 0);
    if (c.mode === 'rail') {
      capacity *= mods.rail > 0 ? 1 + mods.rail * 0.008 : 1;
      const g = gauge === 'auto' ? (c.gauge ? GAUGE_FACTOR[c.gauge] : 1) : GAUGE_FACTOR[gauge];
      capacity *= g;
    }
    if (c.mode === 'river' || c.mode === 'canal') {
      capacity *= rainfallFactor * (1 + mods.water * 0.01 + dams.length * 0.08);
    }
    if (c.mode === 'road') capacity *= 1 + mods.urban * 0.006;
    return {
      id: c.id,
      from: c.from,
      to: c.to,
      mode: c.mode,
      lengthKm: c.lengthKm,
      capacity: Math.max(1, capacity),
      tariff: Math.max(0, c.tariff + mods.tariff),
    };
  });
}

export interface EngineGraphPayload {
  hubs: { id: string; basePop: number; wealth: number; lon: number; lat: number }[];
  corridors: EffectiveCorridor[];
  tradeMod: number;
}

export function enginePayload(
  scenario: Scenario,
  year: number,
  choices: DecisionChoice[],
  opts: SimOptions = {},
): EngineGraphPayload {
  const effective = effectiveChoices(choices, year, scenario);
  const mods = aggregateModifiers(scenario, effective);
  const corridors = effectiveCorridors(scenario, mods, opts);
  return {
    hubs: scenario.hubs.map((h) => ({
      id: h.id,
      basePop: h.basePop,
      wealth: Math.min(100, Math.max(5, h.baseWealth + (mods.hubWealth[h.id] ?? 0))),
      lon: h.lon,
      lat: h.lat,
    })),
    corridors,
    tradeMod: mods.trade,
  };
}

export const MONSOON_FACTOR: Record<Monsoon, number> = {
  normal: 1,
  failure: 0.55,
  flood: 1.35,
};

export const GAUGE_FACTOR: Record<Gauge, number> = {
  broad: 1.15,
  standard: 1.3,
  metre: 0.8,
};

export const MONSOON_LABEL: Record<Monsoon, string> = {
  normal: 'Normal monsoon',
  failure: 'Monsoon failure',
  flood: 'Flood year',
};

export function aggregateModifiers(scenario: Scenario, choices: DecisionChoice[]): Modifiers {
  const mods: Modifiers = {
    tariff: 0,
    rail: 0,
    water: 0,
    security: 0,
    trade: 0,
    urban: 0,
    rainfall: 0,
    hubWealth: {},
    corridorCapacity: {},
    appliedOptions: [],
  };
  for (const choice of sortChoices(scenario, choices)) {
    const decision = scenario.decisions.find((d) => d.id === choice.decisionId);
    const option = decision?.options.find((o) => o.id === choice.optionId);
    if (!option) continue;
    const e = option.effects;
    mods.tariff += e.tariff ?? 0;
    mods.rail += e.rail ?? 0;
    mods.water += e.water ?? 0;
    mods.security += e.security ?? 0;
    mods.trade += e.trade ?? 0;
    mods.urban += e.urban ?? 0;
    mods.rainfall += e.rainfall ?? 0;
    if (e.bloc) mods.bloc = e.bloc;
    if (e.hubWealth) {
      for (const [hubId, delta] of Object.entries(e.hubWealth)) {
        mods.hubWealth[hubId] = (mods.hubWealth[hubId] ?? 0) + delta;
      }
    }
    if (e.corridorCapacity) {
      for (const [corridorId, delta] of Object.entries(e.corridorCapacity)) {
        mods.corridorCapacity[corridorId] = (mods.corridorCapacity[corridorId] ?? 0) + delta;
      }
    }
    mods.appliedOptions.push(option.id);
  }
  return mods;
}

export function effectiveChoices(choices: DecisionChoice[], year: number, scenario: Scenario): DecisionChoice[] {
  return choices.filter((c) => {
    const d = scenario.decisions.find((x) => x.id === c.decisionId);
    return d ? d.year <= year : true;
  });
}

export interface WeightedEdge {
  id: string;
  from: string;
  to: string;
  weight: number;
  capacity: number;
  mode: CorridorMode;
  tariff: number;
}

function buildGraph(corridors: EffectiveCorridor[]): Record<string, WeightedEdge[]> {
  const graph: Record<string, WeightedEdge[]> = {};
  for (const c of corridors) {
    const capacity = Math.max(1, c.capacity);
    const tariff = Math.max(0, c.tariff);
    const weight = (c.lengthKm * (1 + tariff * 4)) / Math.max(8, capacity);
    const e: WeightedEdge = {
      id: c.id,
      from: c.from,
      to: c.to,
      weight,
      capacity,
      mode: c.mode,
      tariff,
    };
    (graph[c.from] ??= []).push(e);
    (graph[c.to] ??= []).push({ ...e, from: c.to, to: c.from });
  }
  return graph;
}

export interface RouteResult {
  path: string[];
  edges: string[];
  cost: number;
}

export function dijkstra(
  graph: Record<string, WeightedEdge[]>,
  source: string,
  target: string,
): RouteResult | null {
  if (source === target) return { path: [source], edges: [], cost: 0 };
  if (!graph[source] || !graph[target]) return null;
  const dist: Record<string, number> = { [source]: 0 };
  const prev: Record<string, { node: string; edge: string }> = {};
  const visited = new Set<string>();
  const queue = new Set<string>(Object.keys(graph));
  queue.add(source);
  while (queue.size > 0) {
    let current: string | null = null;
    let best = Infinity;
    for (const node of queue) {
      const d = dist[node] ?? Infinity;
      if (d < best) {
        best = d;
        current = node;
      }
    }
    if (current === null) break;
    queue.delete(current);
    if (current === target) break;
    visited.add(current);
    for (const edge of graph[current] ?? []) {
      if (visited.has(edge.to)) continue;
      const next = best + edge.weight;
      if (next < (dist[edge.to] ?? Infinity)) {
        dist[edge.to] = next;
        prev[edge.to] = { node: current, edge: edge.id };
        queue.add(edge.to);
      }
    }
  }
  if (!(target in dist)) return null;
  const path: string[] = [target];
  const edges: string[] = [];
  let node = target;
  while (node !== source) {
    const p = prev[node];
    if (!p) return null;
    path.unshift(p.node);
    edges.unshift(p.edge);
    node = p.node;
  }
  return { path, edges, cost: dist[target] };
}

interface DemandPair {
  a: Hub;
  b: Hub;
  demand: number;
}

function demandPairs(hubs: Hub[], wealth: Record<string, number>, tradeMod: number): DemandPair[] {
  const pairs: DemandPair[] = [];
  const scale = tradeMod >= 0 ? 1 + tradeMod * 0.01 : Math.max(0.4, 1 + tradeMod * 0.02);
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) {
      const a = hubs[i];
      const b = hubs[j];
      const wa = wealth[a.id] ?? a.baseWealth;
      const wb = wealth[b.id] ?? b.baseWealth;
      const raw = Math.sqrt(a.basePop * b.basePop) / 90;
      const affinity = 0.6 + (wa + wb) / 200;
      pairs.push({ a, b, demand: raw * affinity * scale });
    }
  }
  return pairs;
}

function commodityFor(scenario: Scenario, a: string, b: string): string {
  const keys = Object.keys(scenario.commodityBase);
  const seed = (a.length * 31 + b.length * 17 + a.charCodeAt(0) + b.charCodeAt(0)) % keys.length;
  return keys[seed] ?? 'grain';
}

function hubGrowth(scenario: Scenario, year: number): number {
  const rate = scenario.startYear >= 1900 ? 0.018 : 0.0018;
  return Math.exp(rate * Math.max(0, year - scenario.startYear));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function simulate(
  scenario: Scenario,
  year: number,
  choices: DecisionChoice[],
  opts: SimOptions = {},
): SimState {
  const monsoon = opts.monsoon ?? 'normal';
  const rainfallFactor = MONSOON_FACTOR[monsoon];
  const dams = opts.dams ?? [];
  const effective = effectiveChoices(choices, year, scenario);
  const mods = aggregateModifiers(scenario, effective);
  const effCorridors = effectiveCorridors(scenario, mods, opts);
  const effById = new Map(effCorridors.map((c) => [c.id, c]));

  const graph = buildGraph(effCorridors);
  const growth = hubGrowth(scenario, year);

  const wealth: Record<string, number> = {};
  for (const h of scenario.hubs) {
    wealth[h.id] = clamp(h.baseWealth + (mods.hubWealth[h.id] ?? 0), 5, 100);
  }

  const edgeFlow: Record<string, number> = {};
  const runPass = (pairWeights: Record<string, number>) => {
    for (const k of Object.keys(edgeFlow)) edgeFlow[k] = 0;
    const pairs = demandPairs(scenario.hubs, pairWeights, mods.trade);
    for (const pair of pairs) {
      const route = dijkstra(graph, pair.a.id, pair.b.id);
      if (!route) continue;
      for (const edgeId of route.edges) {
        edgeFlow[edgeId] = (edgeFlow[edgeId] ?? 0) + pair.demand;
      }
    }
  };

  runPass(wealth);

  const throughput: Record<string, number> = {};
  const utilisation: Record<string, number> = {};
  for (const c of effCorridors) {
    const flow = edgeFlow[c.id] ?? 0;
    utilisation[c.id] = flow / c.capacity;
    throughput[c.from] = (throughput[c.from] ?? 0) + flow;
    throughput[c.to] = (throughput[c.to] ?? 0) + flow;
  }

  const maxUtil = Math.max(0, ...Object.values(utilisation));
  const hubStates: Record<string, { hubId: string; population: number; prosperity: number; gdp: number; throughput: number }> = {};
  for (const h of scenario.hubs) {
    const t = throughput[h.id] ?? 0;
    const pressure = scenario.corridors
      .filter((c) => c.from === h.id || c.to === h.id)
      .reduce((m, c) => Math.max(m, utilisation[c.id] ?? 0), 0);
    const prosperity = clamp(
      h.baseWealth +
        (mods.hubWealth[h.id] ?? 0) +
        16 * Math.log10(1 + t) +
        mods.trade * 0.55 +
        mods.security * 0.5 +
        mods.water * 0.35 -
        Math.max(0, pressure - 0.75) * 22 -
        mods.tariff * 30,
      5,
      100,
    );
    const population = h.basePop * growth * (0.55 + (prosperity / 100) * 0.9);
    hubStates[h.id] = {
      hubId: h.id,
      population,
      prosperity,
      gdp: population * prosperity * 0.01,
      throughput: t,
    };
    wealth[h.id] = prosperity;
  }

  runPass(wealth);

  const corridors: CorridorState[] = scenario.corridors.map((c) => {
    const flow = edgeFlow[c.id] ?? 0;
    const capacity = effById.get(c.id)?.capacity ?? c.capacity;
    return { corridorId: c.id, flow, capacity, utilization: flow / capacity };
  });

  const hubById = new Map(scenario.hubs.map((h) => [h.id, h]));

  const routes: RouteFlow[] = [];
  const pairs = demandPairs(scenario.hubs, wealth, mods.trade).sort((a, b) => b.demand - a.demand);
  for (const pair of pairs.slice(0, 18)) {
    const route = dijkstra(graph, pair.a.id, pair.b.id);
    if (!route) continue;
    const coordinates = route.path
      .map((id) => hubById.get(id))
      .filter((h): h is Hub => Boolean(h))
      .map((h) => [h.lon, h.lat] as [number, number]);
    if (coordinates.length < 2) continue;
    const firstEdge = effById.get(route.edges[0]);
    routes.push({
      id: `${pair.a.id}~${pair.b.id}`,
      commodity: commodityFor(scenario, pair.a.id, pair.b.id),
      volume: pair.demand,
      path: route.path,
      mode: firstEdge?.mode ?? 'road',
      coordinates,
    });
  }

  const gdpIndex = Object.values(hubStates).reduce((s, h) => s + h.gdp, 0);
  const tradeVolume = routes.reduce((s, r) => s + r.volume, 0);
  const avgProsperity =
    Object.values(hubStates).reduce((s, h) => s + h.prosperity, 0) / Math.max(1, scenario.hubs.length);
  const famineRisk = clamp(
    0.45 - mods.water * 0.02 - mods.rainfall * 0.5 - (rainfallFactor - 1) * 0.4 + maxUtil * 0.12 - mods.trade * 0.004,
    0.02,
    0.98,
  );
  const waterStress = clamp(
    0.5 - mods.water * 0.025 - dams.length * 0.05 + (1 - rainfallFactor) * 0.5 - mods.rainfall * 0.4,
    0.02,
    0.98,
  );
  const coalitionCount = clamp(2 + Math.round(mods.security / 4) + (mods.bloc ? 1 : 0), 2, 6);

  const metrics: Metrics = {
    year,
    gdpIndex,
    tradeVolume,
    avgProsperity,
    famineRisk,
    waterStress,
    coalitionCount,
    maxUtilization: maxUtil,
  };

  return {
    year,
    hubs: hubStates,
    corridors,
    routes,
    metrics,
    modifiers: mods,
    appliedOptions: mods.appliedOptions,
    hash: timelineHash(scenario, year, effective),
  };
}

export interface SparkPoint {
  year: number;
  gdpIndex: number;
  tradeVolume: number;
  avgProsperity: number;
  famineRisk: number;
  waterStress: number;
}

export function sparkline(
  scenario: Scenario,
  choices: DecisionChoice[],
  opts: SimOptions = {},
  step = 5,
): SparkPoint[] {
  const points: SparkPoint[] = [];
  for (let y = scenario.startYear; y <= scenario.range[1]; y += step) {
    const s = simulate(scenario, y, choices, opts);
    points.push({
      year: y,
      gdpIndex: s.metrics.gdpIndex,
      tradeVolume: s.metrics.tradeVolume,
      avgProsperity: s.metrics.avgProsperity,
      famineRisk: s.metrics.famineRisk,
      waterStress: s.metrics.waterStress,
    });
  }
  return points;
}

export function commodityPrices(
  scenario: Scenario,
  hubId: string,
  year: number,
): { name: string; price: number; delta: number }[] {
  const rand = mulberry32((hubId.length * 7919 + year * 104729) >>> 0);
  return Object.entries(scenario.commodityBase).map(([name, base]) => {
    const era = 1 + (year - scenario.startYear) * 0.004;
    const jitter = 0.85 + rand() * 0.3;
    const price = base * era * jitter;
    return { name, price, delta: (rand() - 0.5) * 0.16 };
  });
}

export function pathSignature(scenario: Scenario, choices: DecisionChoice[]): string {
  return pathKey(sortChoices(scenario, choices));
}
