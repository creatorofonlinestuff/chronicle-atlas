import type { DecisionChoice, DiploAction, Gauge, Scenario, SimState } from '../data/types';
import { haversineKm } from '../lib/geo';
import { pairPayoff, solveDiplomacy } from './diplomacy';
import { MONSOON_FACTOR, simulate, type Monsoon } from './econ';
import { mulberry32 } from './hash';
import { buildHydroNetwork, solveHydro } from './hydro';
import { seedFor } from './timeline';
import { bboxForHubs, weightedVoronoi, type VoronoiCell } from './voronoi';

export type ModelGroup = 'Go' | 'Python' | 'TypeScript';

export interface ModelMeta {
  id: string;
  number: number;
  name: string;
  short: string;
  group: ModelGroup;
  engine: string;
  equation: string;
  analysis: string;
  variables: { symbol: string; meaning: string }[];
}

export interface ModelContext {
  scenario: Scenario;
  year: number;
  sim: SimState;
  ghost: SimState;
  path: DecisionChoice[];
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
}

export interface ModelBand {
  p10: number;
  median: number;
  p90: number;
}

export interface ModelResult {
  id: string;
  value: number;
  unit: string;
  display: string;
  detail: string;
  bands?: ModelBand;
  series?: number[];
}

export const MODEL_REGISTRY: ModelMeta[] = [
  {
    id: 'tinbergen',
    number: 1,
    name: 'Tinbergen Gravity Model of Bilateral Trade',
    short: 'Gravity trade',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine',
    equation: 'F_ij = G · (M_i^α · M_j^β) / d_ij^γ · exp(−τ_ij − κ · border_ij)',
    analysis:
      'Models trade flow F_ij between hubs i and j of economic mass M_i, M_j separated by effective transport impedance d_ij and tariff barrier τ_ij. Building a railway or expressway reduces d_ij and triggers nonlinear trade surges (γ ≈ 1.3–1.8).',
    variables: [
      { symbol: 'M_i', meaning: 'economic mass of hub i (GDP index)' },
      { symbol: 'd_ij', meaning: 'great-circle distance in km' },
      { symbol: 'τ_ij', meaning: 'tariff + freight friction' },
      { symbol: 'γ', meaning: 'distance elasticity (1.5 here)' },
    ],
  },
  {
    id: 'maxflow',
    number: 2,
    name: 'Dinic Max-Flow / Min-Cut Supply-Chain Solver',
    short: 'Max flow · min cut',
    group: 'Go',
    engine: 'Go · /api/go/hydro-rail-flow',
    equation:
      'max Σ f(s,v)  s.t.  0 ≤ f(u,v) ≤ c(u,v),  Σ_u f(u,v) = Σ_w f(v,w)   ·   MinCut(S,T) = min Σ_{u∈S, v∈T} c(u,v)',
    analysis:
      'Identifies exact saturation chokepoints (f/c > 0.90) along the Grand Trunk Road, Partition rail corridors and DMIC freight lines, highlighting critical cut-edges where a single-corridor disruption collapses regional supply.',
    variables: [
      { symbol: 'f(u,v)', meaning: 'flow on edge u→v' },
      { symbol: 'c(u,v)', meaning: 'capacity of edge u→v' },
      { symbol: '(S,T)', meaning: 'a cut separating source from sink' },
    ],
  },
  {
    id: 'krugman',
    number: 3,
    name: 'Krugman Core–Periphery Agglomeration ODE',
    short: 'Core–periphery',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine',
    equation: 'ṡ_i = η · s_i (1 − s_i)(ω_i − ω̄)   ·   ω_i = [ Σ_j Y_j (T_ij P_j)^(σ−1) ]^(1/σ)',
    analysis:
      'Models industrial concentration vs. dispersion as transport costs T_ij fall, explaining why mega-hubs (Delhi NCR, Mumbai, Kolkata, Lahore) experience self-reinforcing urbanization booms once corridor impedance crosses the Tomahawk bifurcation threshold.',
    variables: [
      { symbol: 's_i', meaning: 'hub share of total GDP' },
      { symbol: 'ω_i', meaning: 'market-access real wage' },
      { symbol: 'T_ij', meaning: 'iceberg transport cost' },
      { symbol: 'σ', meaning: 'elasticity of substitution (4)' },
    ],
  },
  {
    id: 'muskingum',
    number: 4,
    name: 'Horton–Strahler Basin & Muskingum Monsoon Routing',
    short: 'Basin hydrology',
    group: 'Go',
    engine: 'Go · /api/go/hydro-rail-flow',
    equation: 'S = K[X I + (1−X) Q]   ·   Q_{t+1} = C₀ I_{t+1} + C₁ I_t + C₂ Q_t   ·   C₀ + C₁ + C₂ = 1',
    analysis:
      'Routes seasonal monsoon precipitation across the Indus, Ganga–Yamuna and Brahmaputra basins, quantifying downstream agricultural surplus, flood risk and dam/canal storage buffering.',
    variables: [
      { symbol: 'I_t', meaning: 'inflow at time t' },
      { symbol: 'Q_t', meaning: 'routed outflow' },
      { symbol: 'K', meaning: 'travel time (days)' },
      { symbol: 'X', meaning: 'wedge attenuation factor' },
    ],
  },
  {
    id: 'qre',
    number: 5,
    name: 'Quantal Response Equilibrium & Nash Treaty Solver',
    short: 'QRE diplomacy',
    group: 'Python',
    engine: 'Python · /api/py/diplomacy_solver',
    equation: 'P_i(a_ik) = exp(λ · E U_i(a_ik, P_−i)) / Σ_m exp(λ · E U_i(a_im, P_−i))',
    analysis:
      'Computes bounded-rational diplomatic responses (rationality λ) when a player imposes tariffs, signs water-sharing treaties or opens border crossings, predicting alliance shifts vs. retaliatory trade wars.',
    variables: [
      { symbol: 'λ', meaning: 'rationality parameter' },
      { symbol: 'P_i(a)', meaning: 'probability faction i plays action a' },
      { symbol: 'E U_i', meaning: 'expected utility against rivals’ mixed strategies' },
    ],
  },
  {
    id: 'turchin',
    number: 6,
    name: 'Turchin Cliometric Political Stress Index',
    short: 'Political stress',
    group: 'Python',
    engine: 'Python · /api/py/counterfactual',
    equation:
      'PSI(t) = MMP(t) × EMP(t) × SFD(t)   ·   MMP = N_pop/(W_real · Y_pc)   ·   EMP = E_elites/B_offices   ·   SFD = Debt/Revenue',
    analysis:
      'Combines Mass Mobilization Potential, Elite Overproduction and State Fiscal Distress to forecast historical instability spikes and reform windows across decades.',
    variables: [
      { symbol: 'MMP', meaning: 'mass mobilization potential' },
      { symbol: 'EMP', meaning: 'elite overproduction' },
      { symbol: 'SFD', meaning: 'state fiscal distress' },
    ],
  },
  {
    id: 'richardson',
    number: 7,
    name: 'Richardson Arms-Race & Border-Tension System',
    short: 'Arms race',
    group: 'Python',
    engine: 'Python · /api/py/diplomacy_solver',
    equation: 'dx/dt = k y − α x + g   ·   dy/dt = l x − β y + h',
    analysis:
      'Evaluates eigenvalue stability (αβ > kl stable détente vs. αβ < kl runaway escalation) when neighbouring states fortify borders or sign demilitarized trade treaties.',
    variables: [
      { symbol: 'x, y', meaning: 'armament levels of two blocs' },
      { symbol: 'α, β', meaning: 'economic fatigue of arming' },
      { symbol: 'k, l', meaning: 'threat reaction coefficients' },
      { symbol: 'g, h', meaning: 'exogenous grievance' },
    ],
  },
  {
    id: 'fisher-kpp',
    number: 8,
    name: 'Schelling Tipping-Point & Fisher–KPP Diffusion',
    short: 'Cultural diffusion',
    group: 'Python',
    engine: 'Python · /api/py/counterfactual',
    equation: '∂u/∂t = D ∇²u + r u (1 − u) − δ_border u   ·   c* = 2√(rD)',
    analysis:
      'Simulates the spatial spread of languages, railway technology and commercial institutions outward from trade hubs at wave speed c* = 2√(rD), with border friction δ suppressing the front.',
    variables: [
      { symbol: 'u(x,t)', meaning: 'adoption fraction' },
      { symbol: 'D', meaning: 'spatial diffusion coefficient' },
      { symbol: 'r', meaning: 'imitation rate' },
      { symbol: 'δ_border', meaning: 'border friction' },
    ],
  },
  {
    id: 'solow',
    number: 9,
    name: 'Solow–Swan Infrastructure Growth & TFP',
    short: 'Solow growth',
    group: 'TypeScript',
    engine: 'TypeScript · src/sim/models',
    equation:
      'Y(t) = A_infra(t) K(t)^α L(t)^(1−α)   ·   k̇ = s A_infra k^α − (n + δ)k   ·   k* = [s A_infra / (n + δ)]^(1/(1−α))',
    analysis:
      'Links rail, port and expressway capital investment directly to steady-state per-capita output k* = (s A_infra / (n + δ))^(1/(1−α)).',
    variables: [
      { symbol: 's', meaning: 'saving rate' },
      { symbol: 'A_infra', meaning: 'infrastructure-backed TFP' },
      { symbol: 'n', meaning: 'population growth' },
      { symbol: 'δ', meaning: 'depreciation' },
    ],
  },
  {
    id: 'seir',
    number: 10,
    name: 'SEIR Famine & Epidemic Shock Propagation',
    short: 'SEIR epidemic',
    group: 'TypeScript',
    engine: 'TypeScript · src/sim/models',
    equation: 'dS/dt = −β S I/N   ·   dE/dt = β S I/N − σ E   ·   dI/dt = σ E − γ I   ·   dR/dt = γ I',
    analysis:
      'Models how monsoon failure or quarantine policy travels along high-volume rail/road links, and how grain-storage buffers suppress mortality spikes.',
    variables: [
      { symbol: 'β', meaning: 'transmission rate' },
      { symbol: 'σ', meaning: 'incubation rate (1/5 days)' },
      { symbol: 'γ', meaning: 'recovery rate (1/10 days)' },
      { symbol: 'N', meaning: 'population' },
    ],
  },
  {
    id: 'voronoi',
    number: 11,
    name: 'Power-Weighted Voronoi Sphere of Influence',
    short: 'Voronoi influence',
    group: 'TypeScript',
    engine: 'TypeScript · src/sim/voronoi',
    equation:
      'V_i = { x ∈ ℝ² : ||x − p_i|| / w_i ≤ ||x − p_j|| / w_j  ∀ j ≠ i }   ·   w_i = √(GDP_i · Connectivity_i)',
    analysis:
      'Morphs dynamic regional spheres of influence smoothly around major cities (Delhi, Lahore, Mumbai, Kolkata, Varanasi, Samarkand) as their economic power rises or falls.',
    variables: [
      { symbol: 'p_i', meaning: 'hub coordinate' },
      { symbol: 'w_i', meaning: 'power weight' },
      { symbol: 'V_i', meaning: 'territory assigned to hub i' },
    ],
  },
  {
    id: 'great-circle',
    number: 12,
    name: 'Great-Circle Geodesic & Bézier Flow-Arc Geometry',
    short: 'Geodesic arcs',
    group: 'TypeScript',
    engine: 'TypeScript · src/lib/geo',
    equation:
      'Δσ = 2 arcsin √( sin²(Δφ/2) + cos φ₁ cos φ₂ sin²(Δλ/2) )   ·   d = R⊕ Δσ',
    analysis:
      'Computes true spherical distances and animated cartographic trade arcs across South and Central Asia, with a sinusoidal elevation profile for Bézier-style flow rendering.',
    variables: [
      { symbol: 'φ, λ', meaning: 'latitude, longitude' },
      { symbol: 'Δσ', meaning: 'central angle' },
      { symbol: 'R⊕', meaning: 'Earth radius (6371 km)' },
    ],
  },
  {
    id: 'kl-divergence',
    number: 13,
    name: 'Shannon Timeline Divergence & Causal Attribution',
    short: 'KL divergence',
    group: 'TypeScript',
    engine: 'TypeScript · src/sim/models',
    equation: 'D_KL(P_alt || P_hist) = Σ_k P_alt(k) ln( P_alt(k) / P_hist(k) )',
    analysis:
      'Quantifies how profoundly the user’s alternate branch has diverged from real history across economic, demographic and territorial dimensions.',
    variables: [
      { symbol: 'P_alt', meaning: 'normalised distribution on the alternate branch' },
      { symbol: 'P_hist', meaning: 'normalised distribution on recorded history' },
      { symbol: 'k', meaning: 'hub / territory bin' },
    ],
  },
  {
    id: 'monte-carlo',
    number: 14,
    name: 'Monte Carlo Historical Shock Sensitivity Bands',
    short: 'Monte Carlo bands',
    group: 'TypeScript',
    engine: 'TypeScript · src/sim/models',
    equation: 'Band = [Q₁₀, Q₅₀, Q₉₀] over 100 seeded perturbations of monsoon, tariff and corridor capacity',
    analysis:
      'Runs fast stochastic monsoon/price perturbations around any branched timeline to render confidence fan bands on the chart (10th–90th percentile outcomes).',
    variables: [
      { symbol: 'Q_p', meaning: 'p-th percentile of simulated GDP outcomes' },
      { symbol: 'N', meaning: '100 seeded perturbation runs' },
    ],
  },
];

export const MODEL_BY_ID: Record<string, ModelMeta> = Object.fromEntries(
  MODEL_REGISTRY.map((m) => [m.id, m]),
);

export function fmtModel(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1000) {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n);
  }
  return n.toFixed(digits);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function totalPopulation(sim: SimState): number {
  return Object.values(sim.hubs).reduce((s, h) => s + h.population, 0);
}

function hubMass(sim: SimState, id: string, fallback: number): number {
  return Math.max(1, sim.hubs[id]?.gdp ?? fallback);
}

function basinOf(scenario: Scenario, hubId: string): string {
  return scenario.basins.find((b) => b.provinces.includes(hubId))?.id ?? 'none';
}

// 1 · Tinbergen gravity
export function gravityFlow(
  massI: number,
  massJ: number,
  distanceKm: number,
  tau: number,
  border = 0,
  gamma = 1.5,
): number {
  const distance = Math.max(40, distanceKm);
  return (1000 * massI * massJ * Math.exp(-tau - 0.8 * border)) / Math.pow(distance, gamma);
}

export function gravityModel(ctx: ModelContext): ModelResult {
  const tariff = 0.05 + Math.max(0, ctx.sim.modifiers.tariff ?? 0) * 4;
  let total = 0;
  let best = { pair: '', flow: 0 };
  const hubs = ctx.scenario.hubs;
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) {
      const a = hubs[i];
      const b = hubs[j];
      const mi = hubMass(ctx.sim, a.id, a.basePop);
      const mj = hubMass(ctx.sim, b.id, b.basePop);
      const distance = Math.max(40, haversineKm(a, b));
      const border = basinOf(ctx.scenario, a.id) === basinOf(ctx.scenario, b.id) ? 0 : 0.15;
      const tau = tariff + distance / 20000;
      const flow = gravityFlow(mi, mj, distance, tau, border);
      total += flow;
      if (flow > best.flow) best = { pair: `${a.name} ↔ ${b.name}`, flow };
    }
  }
  return {
    id: 'tinbergen',
    value: total,
    unit: 'trade units',
    display: fmtModel(total),
    detail: `Strongest dyad ${best.pair} at F = ${fmtModel(best.flow)}; mean tariff friction τ̄ = ${tariff.toFixed(3)}.`,
  };
}

// 2 · Dinic max flow / min cut
export function maxflowModel(ctx: ModelContext): ModelResult {
  const network = buildHydroNetwork(ctx.scenario, {
    monsoon: ctx.monsoon,
    dams: ctx.dams,
    gauge: ctx.gauge,
  });
  const res = solveHydro(network);
  const unmet = Math.max(0, res.totalDemand - res.maxFlow);
  const saturated = res.saturated.length;
  return {
    id: 'maxflow',
    value: res.maxFlow,
    unit: 'flow units',
    display: fmtModel(res.maxFlow),
    detail: `Min-cut capacity equals max flow (${fmtModel(res.maxFlow)}); ${saturated} link(s) saturated; unmet demand ${fmtModel(unmet)}. Conservation ${res.conserved ? 'holds' : 'violated'}.`,
  };
}

// 3 · Krugman core-periphery
export function krugmanModel(ctx: ModelContext): ModelResult {
  const sigma = 4;
  const hubs = ctx.scenario.hubs;
  const masses = hubs.map((h) => hubMass(ctx.sim, h.id, h.basePop));
  const total = masses.reduce((s, m) => s + m, 0);
  const shares = masses.map((m) => m / total);
  const tariff = Math.max(0, ctx.sim.modifiers.tariff ?? 0);
  const T: number[][] = hubs.map((a) =>
    hubs.map((b) => 1 + (Math.max(30, haversineKm(a, b)) / 1000) * (1 + tariff * 2) * 0.35),
  );
  const priceIndex = hubs.map((_, j) => {
    const sum = hubs.reduce((s, _h, k) => s + shares[k] * Math.pow(T[k][j], 1 - sigma), 0);
    return Math.pow(sum, 1 / (1 - sigma));
  });
  const omega = hubs.map((_, i) => {
    const sum = hubs.reduce(
      (s, _h, j) => s + shares[j] * Math.pow(T[i][j] * priceIndex[j], sigma - 1),
      0,
    );
    return Math.pow(sum, 1 / sigma);
  });
  const omegaBar = shares.reduce((s, share, i) => s + share * omega[i], 0);
  const eta = 0.15;
  const ds = shares.map((s, i) => eta * s * (1 - s) * (omega[i] - omegaBar));
  let top = 0;
  for (let i = 1; i < ds.length; i++) if (ds[i] > ds[top]) top = i;
  const peak = ds[top];
  const meanT = T.flat().reduce((s, t) => s + t, 0) / (T.length * T.length);
  return {
    id: 'krugman',
    value: peak * 100,
    unit: '% share drift',
    display: `${(peak * 100).toFixed(3)}%`,
    detail: `${hubs[top]?.name ?? 'Hub'} has the strongest agglomeration pull (ω = ${omega[top]?.toFixed(3)}, mean ω̄ = ${omegaBar.toFixed(3)}, mean T = ${meanT.toFixed(2)}). ${peak > 0.0005 ? 'Core–periphery regime: self-reinforcing concentration.' : 'Dispersion regime: transport costs still dominate.'}`,
    series: ds.map((d) => d * 100),
  };
}

// 4 · Muskingum routing + Horton-Strahler order
export function muskingumRoute(
  inflow: number[],
  K = 6,
  X = 0.2,
  dt = 1,
): { outflow: number[]; c0: number; c1: number; c2: number; peakIn: number; peakOut: number } {
  const denom = K - K * X + 0.5 * dt;
  const c0 = (-K * X + 0.5 * dt) / denom;
  const c1 = (K * X + 0.5 * dt) / denom;
  const c2 = (K - K * X - 0.5 * dt) / denom;
  const outflow: number[] = [];
  let previous = inflow[0] ?? 0;
  outflow.push(previous);
  for (let t = 1; t < inflow.length; t++) {
    const q = c0 * inflow[t] + c1 * inflow[t - 1] + c2 * previous;
    outflow.push(q);
    previous = q;
  }
  return {
    outflow,
    c0,
    c1,
    c2,
    peakIn: Math.max(...inflow),
    peakOut: Math.max(...outflow),
  };
}

export function strahlerOrder(
  edges: [string, string][],
  root?: string,
): { order: number; orders: Record<string, number> } {
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  };
  for (const [a, b] of edges) add(a, b);
  const start = root ?? edges[0]?.[0];
  const orders: Record<string, number> = {};
  if (!start) return { order: 0, orders };
  const parent = new Map<string, string | null>([[start, null]]);
  const children = new Map<string, string[]>();
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const node = queue[qi];
    for (const next of adj.get(node) ?? []) {
      if (parent.has(next)) continue;
      parent.set(next, node);
      children.set(node, [...(children.get(node) ?? []), next]);
      queue.push(next);
    }
  }
  const visit = (node: string): number => {
    const kidOrders = (children.get(node) ?? []).map(visit);
    let max = 0;
    let count = 0;
    for (const o of kidOrders) {
      if (o > max) {
        max = o;
        count = 1;
      } else if (o === max) count++;
    }
    const order = kidOrders.length === 0 ? 1 : count >= 2 ? max + 1 : max;
    orders[node] = order;
    return order;
  };
  const order = visit(start);
  return { order, orders };
}

export function muskingumModel(ctx: ModelContext): ModelResult {
  const basin = ctx.scenario.basins[0];
  if (!basin) {
    return { id: 'muskingum', value: 0, unit: 'flow', display: '0', detail: 'No basin is defined for this scenario.' };
  }
  const dammed = ctx.dams.includes(basin.id);
  const base =
    basin.supply *
    basin.rainfall *
    MONSOON_FACTOR[ctx.monsoon] *
    (1 + Math.max(0, ctx.sim.modifiers.water ?? 0) * 0.01 + (dammed ? 0.3 : 0));
  const inflow = Array.from({ length: 24 }, (_, t) => base * (1 + 0.75 * Math.sin((Math.PI * t) / 24)));
  const routed = muskingumRoute(inflow, 6, 0.2, 1);
  const network = buildHydroNetwork(ctx.scenario, { monsoon: ctx.monsoon, dams: ctx.dams, gauge: ctx.gauge });
  const treeEdges: [string, string][] = network.edges
    .filter((e) => e.kind !== 'river')
    .map((e) => [e.from, e.to]);
  const strahler = strahlerOrder(treeEdges, `basin:${basin.id}`);
  const attenuation = routed.peakIn > 0 ? 1 - routed.peakOut / routed.peakIn : 0;
  return {
    id: 'muskingum',
    value: routed.peakOut,
    unit: 'peak routed flow',
    display: fmtModel(routed.peakOut),
    detail: `${basin.name} basin · Strahler order ${strahler.order} · peak inflow ${fmtModel(routed.peakIn)} → peak outflow ${fmtModel(routed.peakOut)} (${(attenuation * 100).toFixed(1)}% attenuation) · C₀+C₁+C₂ = ${(routed.c0 + routed.c1 + routed.c2).toFixed(6)}.`,
    series: routed.outflow,
  };
}

// 5 · QRE + Nash
export function solveQre(
  actions: DiploAction[],
  payoff: (a: DiploAction, b: DiploAction) => [number, number],
  lambda = 2,
  rounds = 300,
): { a: Record<string, number>; b: Record<string, number>; iterations: number } {
  let pa: Record<string, number> = Object.fromEntries(actions.map((x) => [x, 1 / actions.length]));
  let pb: Record<string, number> = Object.fromEntries(actions.map((x) => [x, 1 / actions.length]));
  let iterations = 0;
  for (let r = 0; r < rounds; r++) {
    iterations = r + 1;
    const euA = actions.map((a) => actions.reduce((s, b) => s + pb[b] * payoff(a, b)[0], 0));
    const euB = actions.map((b) => actions.reduce((s, a) => s + pa[a] * payoff(a, b)[1], 0));
    const softmax = (utils: number[]) => {
      const max = Math.max(...utils);
      const exps = utils.map((u) => Math.exp(lambda * (u - max)));
      const sum = exps.reduce((s, x) => s + x, 0) || 1;
      return Object.fromEntries(actions.map((a, i) => [a, exps[i] / sum]));
    };
    const nextA = softmax(euA);
    const nextB = softmax(euB);
    const delta = Math.max(
      ...actions.map((a) => Math.abs(nextA[a] - pa[a])),
      ...actions.map((b) => Math.abs(nextB[b] - pb[b])),
    );
    pa = nextA;
    pb = nextB;
    if (delta < 1e-10) break;
  }
  return { a: pa, b: pb, iterations };
}

export function qreModel(ctx: ModelContext): ModelResult {
  const actions: DiploAction[] = ['treaty', 'corridor', 'neutral', 'tariff'];
  const qre = solveQre(actions, (a, b) => pairPayoff(a, b), 2);
  const nash = solveDiplomacy(ctx.scenario.factions);
  const treaty = (qre.a.treaty + qre.b.treaty) / 2;
  const tariff = (qre.a.tariff + qre.b.tariff) / 2;
  const sum = actions.reduce((s, a) => s + qre.a[a], 0);
  return {
    id: 'qre',
    value: treaty,
    unit: 'P(treaty)',
    display: `${(treaty * 100).toFixed(1)}%`,
    detail: `λ = 2 · P(treaty) = ${(treaty * 100).toFixed(1)}% vs P(tariff) = ${(tariff * 100).toFixed(1)}%; probabilities sum to ${sum.toFixed(6)}. Nash ${nash.equilibrium ? 'equilibrium found' : 'cycles'} in ${nash.rounds} rounds.`,
  };
}

// 6 · Turchin PSI
export function turchinPsi(input: {
  population: number;
  realWage: number;
  incomePerCapita: number;
  elites: number;
  offices: number;
  debt: number;
  revenue: number;
}): { psi: number; mmp: number; emp: number; sfd: number; normalized: number } {
  const mmp = input.population / Math.max(1e-6, input.realWage * input.incomePerCapita);
  const emp = input.elites / Math.max(1, input.offices);
  const sfd = input.debt / Math.max(1e-6, input.revenue);
  const psi = mmp * emp * sfd;
  const normalized = Math.tanh(Math.log1p(Math.max(0, psi)) / 5);
  return { psi, mmp, emp, sfd, normalized };
}

export function turchinInputs(
  scenario: Scenario,
  sim: SimState,
  year: number,
): {
  population: number;
  realWage: number;
  incomePerCapita: number;
  elites: number;
  offices: number;
  debt: number;
  revenue: number;
} {
  const population = totalPopulation(sim) * 1000;
  const gdp = Object.values(sim.hubs).reduce((s, h) => s + h.gdp, 0);
  return {
    population,
    realWage: 0.5 + sim.metrics.avgProsperity / 100,
    incomePerCapita: gdp / Math.max(1, population / 1000),
    elites: Object.values(sim.hubs).filter((h) => h.prosperity > 65).length,
    offices: scenario.factions.length * 2 + 1,
    debt:
      0.6 +
      Math.max(0, year - scenario.startYear) * 0.003 +
      Math.max(0, -sim.metrics.tradeVolume / 150),
    revenue: Math.max(1, sim.metrics.tradeVolume * 0.12),
  };
}

export function turchinModel(ctx: ModelContext): ModelResult {
  const res = turchinPsi(turchinInputs(ctx.scenario, ctx.sim, ctx.year));
  return {
    id: 'turchin',
    value: res.normalized * 100,
    unit: 'PSI index',
    display: `${(res.normalized * 100).toFixed(1)}`,
    detail: `MMP ${fmtModel(res.mmp, 3)} × EMP ${fmtModel(res.emp, 2)} × SFD ${fmtModel(res.sfd, 2)} = raw ${fmtModel(res.psi, 3)}; normalised 0–100. ${res.normalized > 0.6 ? 'Elevated instability window.' : res.normalized > 0.35 ? 'Reform pressure building.' : 'Stress within the routine band.'}`,
  };
}

// 7 · Richardson arms race
export function richardsonSystem(p: {
  alpha: number;
  beta: number;
  k: number;
  l: number;
  g: number;
  h: number;
}): {
  stable: boolean;
  margin: number;
  equilibrium: [number, number];
  eigenvalues: [number, number];
} {
  const det = p.alpha * p.beta - p.k * p.l;
  const trace = -(p.alpha + p.beta);
  const disc = Math.max(0, trace * trace - 4 * det);
  const root = Math.sqrt(disc);
  const eigenvalues: [number, number] = [(trace + root) / 2, (trace - root) / 2];
  const stable = det > 1e-9 && trace < 0;
  const equilibrium: [number, number] =
    Math.abs(det) < 1e-9
      ? [Infinity, Infinity]
      : [(p.k * p.h + p.beta * p.g) / det, (p.alpha * p.h + p.l * p.g) / det];
  return { stable, margin: det, equilibrium, eigenvalues };
}

export function richardsonModel(ctx: ModelContext): ModelResult {
  const security = ctx.sim.modifiers.security ?? 0;
  const params = {
    alpha: 0.35,
    beta: 0.4,
    k: clamp(0.25 - security * 0.02, 0.05, 0.5),
    l: clamp(0.22 - security * 0.015, 0.05, 0.5),
    g: clamp(0.1 + Math.max(0, ctx.sim.modifiers.tariff ?? 0) * 2, 0.05, 0.6),
    h: clamp(0.12 + Math.max(0, ctx.sim.modifiers.tariff ?? 0) * 1.5, 0.05, 0.6),
  };
  const res = richardsonSystem(params);
  return {
    id: 'richardson',
    value: res.margin,
    unit: 'stability margin αβ − kl',
    display: fmtModel(res.margin, 3),
    detail: `${res.stable ? 'Stable détente' : 'Runaway escalation'} · eigenvalues ${res.eigenvalues[0].toFixed(3)}, ${res.eigenvalues[1].toFixed(3)} · equilibrium armament x* = ${fmtModel(res.equilibrium[0])}, y* = ${fmtModel(res.equilibrium[1])}.`,
  };
}

// 8 · Fisher-KPP
export function fisherKppSpeed(D: number, r: number, borderPenalty = 0): number {
  return Math.max(0, 2 * Math.sqrt(Math.max(0, r) * Math.max(0, D)) - Math.max(0, borderPenalty));
}

export function fisherKppStep(
  u: number[],
  dx: number,
  dt: number,
  D: number,
  r: number,
  deltaBorder = 0,
): number[] {
  const out = u.map((value, i) => {
    const left = u[i - 1] ?? value;
    const right = u[i + 1] ?? value;
    const laplacian = (left - 2 * value + right) / (dx * dx);
    return clamp(value + dt * (D * laplacian + r * value * (1 - value) - deltaBorder * value), 0, 1);
  });
  return out;
}

export function fisherModel(ctx: ModelContext): ModelResult {
  const D = 1.5 + Math.max(0, ctx.sim.modifiers.rail ?? 0) * 0.05;
  const r = 0.06 + Math.max(0, ctx.sim.modifiers.trade ?? 0) * 0.002;
  const border = Math.max(0, 2 - (ctx.sim.modifiers.security ?? 0)) * 0.004;
  const speed = fisherKppSpeed(D, r, border);
  const span = 1500;
  return {
    id: 'fisher-kpp',
    value: speed,
    unit: 'km / year',
    display: `${speed.toFixed(2)} km/yr`,
    detail: `Wave speed c* = 2√(rD) with D = ${D.toFixed(2)} km²/yr, r = ${r.toFixed(4)}/yr, border friction δ = ${border.toFixed(3)}. A new institution crosses 1,500 km in ≈ ${speed > 0 ? (span / speed).toFixed(0) : '∞'} years.`,
  };
}

// 9 · Solow-Swan
export function solowSteadyState(p: {
  saving: number;
  tfp: number;
  depreciation: number;
  populationGrowth: number;
  alpha: number;
}): { capital: number; output: number } {
  const capital = Math.pow(
    (p.saving * p.tfp) / Math.max(1e-6, p.populationGrowth + p.depreciation),
    1 / (1 - p.alpha),
  );
  const output = p.tfp * Math.pow(capital, p.alpha);
  return { capital, output };
}

export function solowPath(
  k0: number,
  p: { saving: number; tfp: number; depreciation: number; populationGrowth: number; alpha: number },
  years = 40,
): number[] {
  let k = Math.max(0.1, k0);
  const path = [k];
  for (let t = 0; t < years; t++) {
    const dk = p.saving * p.tfp * Math.pow(k, p.alpha) - (p.populationGrowth + p.depreciation) * k;
    k = Math.max(0.01, k + dk);
    path.push(k);
  }
  return path;
}

export function solowModel(ctx: ModelContext): ModelResult {
  const p = {
    saving: clamp(0.18 + Math.max(0, ctx.sim.modifiers.rail ?? 0) * 0.001 + Math.max(0, ctx.sim.modifiers.urban ?? 0) * 0.002, 0.05, 0.45),
    tfp: 1 + ctx.sim.metrics.tradeVolume / 500 + Math.max(0, ctx.sim.modifiers.trade ?? 0) * 0.01,
    depreciation: 0.05,
    populationGrowth: ctx.scenario.startYear >= 1900 ? 0.018 : 0.004,
    alpha: 0.35,
  };
  const steady = solowSteadyState(p);
  const path = solowPath(0.35, p, 40);
  return {
    id: 'solow',
    value: steady.output,
    unit: 'steady-state output / worker',
    display: fmtModel(steady.output),
    detail: `k* = ${fmtModel(steady.capital)}, y* = ${fmtModel(steady.output)} with s = ${p.saving.toFixed(3)}, A = ${p.tfp.toFixed(3)}, n = ${p.populationGrowth}, δ = ${p.depreciation}. Convergence path rises ${((path[path.length - 1] / path[0] - 1) * 100).toFixed(0)}% over 40 periods.`,
    series: path,
  };
}

// 10 · SEIR
export function seir(p: {
  population: number;
  beta: number;
  sigma: number;
  gamma: number;
  days: number;
  initialInfected: number;
  buffer: number;
}): { series: { s: number; e: number; i: number; r: number }[]; peakInfected: number; attackRate: number } {
  const n = Math.max(1000, p.population);
  let s = n - p.initialInfected;
  let e = 0;
  let i = p.initialInfected;
  let r = 0;
  const dt = 0.5;
  const beta = Math.max(0, p.beta) * (1 - Math.min(0.9, Math.max(0, p.buffer)) * 0.4);
  const series: { s: number; e: number; i: number; r: number }[] = [];
  let peak = i;
  for (let t = 0; t < p.days / dt; t++) {
    const newExposed = (beta * s * i) / n;
    const newInfectious = p.sigma * e;
    const newRecovered = p.gamma * i;
    s = Math.max(0, s - newExposed * dt);
    e = Math.max(0, e + (newExposed - newInfectious) * dt);
    i = Math.max(0, i + (newInfectious - newRecovered) * dt);
    r = Math.min(n, r + newRecovered * dt);
    peak = Math.max(peak, i);
    if (Math.round(t) % 4 === 0) series.push({ s, e, i, r });
  }
  return { series, peakInfected: peak, attackRate: (n - s) / n };
}

export function seirModel(ctx: ModelContext): ModelResult {
  const utilization = Math.max(0, ...ctx.sim.corridors.map((c) => c.utilization));
  const buffer = clamp(0.2 + ctx.dams.length * 0.15 + Math.max(0, ctx.sim.modifiers.water ?? 0) * 0.01, 0, 0.9);
  const res = seir({
    population: totalPopulation(ctx.sim) * 1000,
    beta: 0.42 * (1 + Math.min(0.8, utilization) * 0.2),
    sigma: 1 / 5,
    gamma: 1 / 10,
    days: 180,
    initialInfected: 10,
    buffer,
  });
  const peakPer100k = (res.peakInfected / Math.max(1, totalPopulation(ctx.sim) * 1000)) * 100000;
  return {
    id: 'seir',
    value: peakPer100k,
    unit: 'peak infections / 100k',
    display: fmtModel(peakPer100k),
    detail: `Attack rate ${(res.attackRate * 100).toFixed(1)}% · grain buffer ${(buffer * 100).toFixed(0)}% · corridor load ${(utilization * 100).toFixed(0)}% seeds transmission.`,
    series: res.series.map((x) => x.i),
  };
}

// 11 · Weighted Voronoi
export function voronoiModel(ctx: ModelContext): ModelResult {
  const sites = ctx.scenario.hubs.map((h) => ({
    id: h.id,
    lon: h.lon,
    lat: h.lat,
    weight: Math.sqrt(
      hubMass(ctx.sim, h.id, h.basePop) * Math.max(1, (ctx.sim.hubs[h.id]?.throughput ?? 0) + 1),
    ),
  }));
  const cells = weightedVoronoi(sites, bboxForHubs(ctx.scenario.hubs), 54);
  const total = cells.reduce((s, c) => s + c.areaKm2, 0) || 1;
  const shares = cells.map((c) => c.areaKm2 / total);
  const hhi = shares.reduce((s, x) => s + x * x, 0);
  const top = cells.reduce((best: VoronoiCell | null, c) => (!best || c.areaKm2 > best.areaKm2 ? c : best), null);
  const topHub = ctx.scenario.hubs.find((h) => h.id === top?.id);
  return {
    id: 'voronoi',
    value: hhi,
    unit: 'HHI concentration',
    display: fmtModel(hhi, 3),
    detail: `${topHub?.name ?? 'Hub'} commands ${(((top?.areaKm2 ?? 0) / total) * 100).toFixed(1)}% of the influence surface across ${cells.length} tessellated hubs.`,
  };
}

// 12 · Great-circle geodesic and elevated arc
export function greatCircleArc(
  a: { lon: number; lat: number },
  b: { lon: number; lat: number },
  steps = 32,
): { coordinates: [number, number][]; distanceKm: number; elevation: number[] } {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const v1 = [Math.cos(toRad(a.lat)) * Math.cos(toRad(a.lon)), Math.cos(toRad(a.lat)) * Math.sin(toRad(a.lon)), Math.sin(toRad(a.lat))];
  const v2 = [Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lon)), Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lon)), Math.sin(toRad(b.lat))];
  const dot = Math.min(1, Math.max(-1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const angle = Math.acos(dot);
  const coordinates: [number, number][] = [];
  const elevation: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let x: number;
    let y: number;
    let z: number;
    if (angle < 1e-9) {
      x = v1[0];
      y = v1[1];
      z = v1[2];
    } else {
      const wa = Math.sin((1 - t) * angle) / Math.sin(angle);
      const wb = Math.sin(t * angle) / Math.sin(angle);
      x = v1[0] * wa + v2[0] * wb;
      y = v1[1] * wa + v2[1] * wb;
      z = v1[2] * wa + v2[2] * wb;
    }
    coordinates.push([toDeg(Math.atan2(y, x)), toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)))]);
    elevation.push(Math.sin(Math.PI * t));
  }
  return { coordinates, distanceKm: haversineKm(a, b), elevation };
}

export function greatCircleModel(ctx: ModelContext): ModelResult {
  let best = { from: ctx.scenario.hubs[0], to: ctx.scenario.hubs[1], distance: 0 };
  for (let i = 0; i < ctx.scenario.hubs.length; i++) {
    for (let j = i + 1; j < ctx.scenario.hubs.length; j++) {
      const a = ctx.scenario.hubs[i];
      const b = ctx.scenario.hubs[j];
      const d = haversineKm(a, b);
      if (d > best.distance) best = { from: a, to: b, distance: d };
    }
  }
  const arc = greatCircleArc(best.from, best.to, 24);
  return {
    id: 'great-circle',
    value: best.distance,
    unit: 'km',
    display: `${fmtModel(best.distance)} km`,
    detail: `Longest pair ${best.from.name} → ${best.to.name}: central angle ${((best.distance / 6371) * (180 / Math.PI)).toFixed(2)}°; ${arc.coordinates.length}-point Bézier arc with ${arc.elevation.filter((e) => e > 0).length} raised vertices.`,
    series: arc.elevation,
  };
}

// 13 · KL divergence
export function normalize(values: number[]): number[] {
  const cleaned = values.map((v) => Math.max(0, Number.isFinite(v) ? v : 0));
  const total = cleaned.reduce((s, v) => s + v, 0);
  return total > 0 ? cleaned.map((v) => v / total) : cleaned.map(() => 0);
}

export function klDivergence(p: number[], q: number[], epsilon = 1e-9): number {
  const pn = normalize(p);
  const qn = normalize(q);
  const n = Math.min(pn.length, qn.length);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const pi = pn[i] + epsilon;
    const qi = qn[i] + epsilon;
    sum += pi * Math.log(pi / qi);
  }
  return Math.max(0, sum);
}

export function klModel(ctx: ModelContext): ModelResult {
  const ids = ctx.scenario.hubs.map((h) => h.id);
  const economic = klDivergence(
    ids.map((id) => ctx.sim.hubs[id]?.gdp ?? 0),
    ids.map((id) => ctx.ghost.hubs[id]?.gdp ?? 0),
  );
  const demographic = klDivergence(
    ids.map((id) => ctx.sim.hubs[id]?.population ?? 0),
    ids.map((id) => ctx.ghost.hubs[id]?.population ?? 0),
  );
  const territorial = klDivergence(
    ids.map((id) => ctx.sim.hubs[id]?.prosperity ?? 0),
    ids.map((id) => ctx.ghost.hubs[id]?.prosperity ?? 0),
  );
  const total = (economic + demographic + territorial) / 3;
  return {
    id: 'kl-divergence',
    value: total,
    unit: 'nats',
    display: fmtModel(total, 4),
    detail: `Economic ${fmtModel(economic, 4)} + demographic ${fmtModel(demographic, 4)} + territorial ${fmtModel(territorial, 4)} nats; alt branch vs recorded history at ${ctx.year}.`,
  };
}

// 14 · Monte Carlo bands
export function monteCarloBands(
  ctx: ModelContext,
  runs = 100,
  seed = seedFor(ctx.scenario, ctx.path, ctx.year),
): ModelBand & { samples: number[] } {
  const rnd = mulberry32(seed);
  const samples: number[] = [];
  for (let run = 0; run < runs; run++) {
    const variant: Scenario = {
      ...ctx.scenario,
      hubs: ctx.scenario.hubs.map((h) => ({
        ...h,
        baseWealth: clamp(h.baseWealth + (rnd() - 0.5) * 8, 1, 100),
      })),
      corridors: ctx.scenario.corridors.map((c) => ({
        ...c,
        capacity: Math.max(1, c.capacity * (0.85 + rnd() * 0.3)),
      })),
    };
    const draw = rnd();
    const monsoon: Monsoon = draw < 0.7 ? 'normal' : draw < 0.85 ? 'failure' : 'flood';
    const sim = simulate(variant, ctx.year, ctx.path, {
      monsoon,
      dams: ctx.dams,
      gauge: ctx.gauge,
    });
    samples.push(sim.metrics.gdpIndex);
  }
  samples.sort((a, b) => a - b);
  const quantile = (q: number) => samples[Math.min(samples.length - 1, Math.floor(q * samples.length))];
  return { p10: quantile(0.1), median: quantile(0.5), p90: quantile(0.9), samples };
}

export function monteCarloModel(ctx: ModelContext): ModelResult {
  const bands = monteCarloBands(ctx, 100);
  const spread = bands.p90 - bands.p10;
  return {
    id: 'monte-carlo',
    value: bands.median,
    unit: 'GDP index median',
    display: fmtModel(bands.median),
    detail: `90% envelope ${fmtModel(bands.p10)} – ${fmtModel(bands.p90)} (spread ${fmtModel(spread)}) over 100 seeded monsoon, tariff and capacity perturbations.`,
    bands: { p10: bands.p10, median: bands.median, p90: bands.p90 },
    series: bands.samples,
  };
}

export function evaluateModels(ctx: ModelContext): ModelResult[] {
  return [
    gravityModel(ctx),
    maxflowModel(ctx),
    krugmanModel(ctx),
    muskingumModel(ctx),
    qreModel(ctx),
    turchinModel(ctx),
    richardsonModel(ctx),
    fisherModel(ctx),
    solowModel(ctx),
    seirModel(ctx),
    voronoiModel(ctx),
    greatCircleModel(ctx),
    klModel(ctx),
    monteCarloModel(ctx),
  ];
}
