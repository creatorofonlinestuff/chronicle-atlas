import { haversineKm } from '../lib/geo';
import { mulberry32 } from './hash';
import { fmtModel, type ModelContext, type ModelMeta, type ModelResult } from './models';
import {
  aStar,
  armsRaceRk4,
  cournotBertrand,
  dijkstraTimes,
  fiedlerValue,
  gomoryHu,
  huffProbabilities,
  katzCentrality,
  moransI,
  percolationThreshold,
  seasonalGraph,
  sinkhornKnopp,
} from './modelsSpatial';
import {
  estimateBranching,
  hawkesExpected,
  hawkesSimulate,
  hmmFit,
  jsDivergence,
  leontiefShock,
  lotkaVolterra,
  malthusBoserupOde,
  normalizedCompressionDistance,
  pageRank,
  sdtPsiOde,
  sirvMetapopulation,
  stommelHysteresis,
} from './modelsCliodynamics';
import { simulate } from './econ';
import { seedFor } from './timeline';

export const ADVANCED_MODELS: ModelMeta[] = [
  {
    id: 'sinkhorn',
    number: 15,
    name: 'Sinkhorn–Knopp Entropic Optimal Transport',
    short: 'Entropic transport',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'Π* = diag(u) K diag(v),  K_ij = exp(−C_ij / ε)   ·   u = a ⊘ (K v),  v = b ⊘ (Kᵀ u)',
    analysis:
      'Computes the minimum-cost grain and commodity redistribution matrix across surplus and famine-stressed cities under monsoon shock. Entropic regularisation makes the plan smooth and strictly positive, while the marginal imbalance measures how far the plan is from exact supply–demand matching.',
    variables: [
      { symbol: 'a, b', meaning: 'normalised supply and demand marginals' },
      { symbol: 'C_ij', meaning: 'transport cost between hubs' },
      { symbol: 'ε', meaning: 'entropic regularisation' },
    ],
  },
  {
    id: 'gomory-hu',
    number: 16,
    name: 'Gomory–Hu Multi-Terminal Cut Tree',
    short: 'All-pairs min-cut',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'T_GH = { mincut(s,t) ∀ s,t }   ·   mincut(s,t) = min edge cut on the tree path',
    analysis:
      'Constructs the exact all-pairs minimum-cut tree across the trade graph with n−1 max-flow runs, exposing systemic chokepoints beyond any single-pair Dinic result. The weakest tree edge is the global min-cut: the single best interdiction target.',
    variables: [
      { symbol: 'T_GH', meaning: 'cut-equivalent tree' },
      { symbol: 'mincut(s,t)', meaning: 'minimum s–t cut capacity' },
    ],
  },
  {
    id: 'fiedler',
    number: 17,
    name: 'Spectral Laplacian & Fiedler Connectivity',
    short: 'Fiedler λ₂',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'L_sym = I − D^(−1/2) W D^(−1/2)   ·   λ₂ = second smallest eigenvalue (Fiedler value)',
    analysis:
      'Quantifies imperial and trade-network fragmentation risk when hubs fall or rebel. λ₂ near zero means the network is close to splitting into disconnected communities; a rising λ₂ means resilient integration.',
    variables: [
      { symbol: 'W', meaning: 'corridor weight matrix' },
      { symbol: 'D', meaning: 'degree matrix' },
      { symbol: 'λ₂', meaning: 'algebraic connectivity' },
    ],
  },
  {
    id: 'centrality',
    number: 18,
    name: 'Katz & Eigenvector Centrality',
    short: 'Katz centrality',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'x_Katz = (I − α Aᵀ)^(−1) 1,  α < 1/λ_max   ·   A v = λ_max v',
    analysis:
      'Ranks geopolitical influence and tribute-extraction power across multi-hop trade routes. Katz counts every walk with a decaying penalty α, while eigenvector centrality measures the dominant steady-state prestige of the network.',
    variables: [
      { symbol: 'A', meaning: 'weighted corridor adjacency' },
      { symbol: 'α', meaning: 'attenuation below 1/λ_max' },
    ],
  },
  {
    id: 'richardson-rk4',
    number: 19,
    name: 'Richardson Coupled Arms-Race ODE (RK4)',
    short: 'RK4 arms race',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'ẋ = a y − m x + r   ·   ẏ = b x − n y + s   (RK4, stable iff mn > ab)',
    analysis:
      'Integrates frontier militarisation versus diplomatic détente with fourth-order Runge–Kutta. The stability product mn − ab is the eigenvalue margin: positive means the race converges to an arms equilibrium, negative means runaway escalation.',
    variables: [
      { symbol: 'a, b', meaning: 'threat reaction coefficients' },
      { symbol: 'm, n', meaning: 'economic fatigue of arming' },
      { symbol: 'r, s', meaning: 'exogenous grievance' },
    ],
  },
  {
    id: 'morans-i',
    number: 20,
    name: 'Spatial Durbin / Moran’s I Autocorrelation',
    short: 'Moran’s I',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'I = (n / S₀) · Σᵢ Σⱼ wᵢⱼ (xᵢ − x̄)(xⱼ − x̄) / Σᵢ (xᵢ − x̄)²',
    analysis:
      'Measures spatial clustering of prosperity, inflation or rebellion spillovers across neighbouring provinces. Positive I indicates like-near-like clustering, negative I a checkerboard of alternating hubs, and zero spatial randomness.',
    variables: [
      { symbol: 'wᵢⱼ', meaning: 'distance-decay spatial weight' },
      { symbol: 'S₀', meaning: 'sum of all weights' },
    ],
  },
  {
    id: 'huff',
    number: 21,
    name: 'Huff Probabilistic Trade-Area Model',
    short: 'Huff capture',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'Pᵢⱼ = Aⱼ^α Dᵢⱼ^(−β) / Σₖ Aₖ^α Dᵢₖ^(−β)',
    analysis:
      'Computes continuous market-capture probability surfaces for competing port and inland hubs. Attraction scales with hub GDP while distance friction β governs how far each hub’s trade area reaches.',
    variables: [
      { symbol: 'Aⱼ', meaning: 'attractiveness (GDP index)' },
      { symbol: 'Dᵢⱼ', meaning: 'distance from origin i to hub j' },
    ],
  },
  {
    id: 'cournot-bertrand',
    number: 22,
    name: 'Cournot–Bertrand Spatial Oligopoly',
    short: 'Oligopoly tolls',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'qᵢ* = max(0, (a − cᵢ − b qⱼ) / 2b)   ·   P = a − b(q₁ + q₂)',
    analysis:
      'Solves Nash prices and trade volumes along taxed corridors when rival polities impose transit tolls. Toll-inflated marginal costs reduce quantities, raise the market price and generate tariff revenue that feeds back into the fiscal ledger.',
    variables: [
      { symbol: 'qᵢ', meaning: 'firm/polity quantity' },
      { symbol: 'cᵢ', meaning: 'production cost + toll × distance' },
      { symbol: 'a, b', meaning: 'linear demand intercept and slope' },
    ],
  },
  {
    id: 'percolation',
    number: 23,
    name: 'Percolation Threshold & Giant-Component Resilience',
    short: 'Percolation p_c',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'p_c : giant component fraction crosses 1/2 under bond occupancy p',
    analysis:
      'Simulates progressive monsoon flooding or blockade edge-removals to find the critical failure threshold where continental trade collapses. A high p_c means the network is fragile to a small fraction of lost corridors; a low p_c means it holds together under heavy damage.',
    variables: [
      { symbol: 'p', meaning: 'fraction of surviving corridors' },
      { symbol: 'p_c', meaning: 'critical occupancy at collapse' },
    ],
  },
  {
    id: 'isochrone',
    number: 24,
    name: 'Time-Dependent A* Isochrone & Monsoon Cost Tensor',
    short: 'Isochrone',
    group: 'Go',
    engine: 'Go · /api/go/sim-engine · TS fallback',
    equation: 'τᵢⱼ = Lᵢⱼ / v_mode · κ_season   ·   h(n) = d(n, target) / v_max',
    analysis:
      'Computes anisotropic travel-time contours accounting for river-navigability seasonality, mountain passes and caravan versus maritime speeds. A* with an admissible great-circle heuristic recovers the exact shortest-time frontier while pruning the search.',
    variables: [
      { symbol: 'τᵢⱼ', meaning: 'seasonal travel time' },
      { symbol: 'κ_season', meaning: 'monsoon cost multiplier' },
      { symbol: 'h(n)', meaning: 'admissible heuristic' },
    ],
  },
  {
    id: 'sdt-psi',
    number: 25,
    name: 'Turchin Structural-Demographic PSI ODE',
    short: 'SDT stress',
    group: 'Python',
    engine: 'Python · /api/py/counterfactual · TS fallback',
    equation: 'PSI(t) = (N/W)·(E/B_offices)·F   ·   Ṅ = rN(1−N/K),  Ė = μE(1−E/(κN)),  Ẇ = tech − cN/K − eE/N',
    analysis:
      'Couples elite overproduction, state fiscal distress and popular immiseration into a non-linear instability hazard. The trajectory’s peak marks the most likely rebellion window in the simulated century.',
    variables: [
      { symbol: 'N', meaning: 'population' },
      { symbol: 'E', meaning: 'elite aspirants' },
      { symbol: 'W', meaning: 'real wage' },
      { symbol: 'F', meaning: 'fiscal distress factor' },
    ],
  },
  {
    id: 'stommel',
    number: 26,
    name: 'Stommel Two-Box Monsoon Bifurcation',
    short: 'Monsoon hysteresis',
    group: 'Python',
    engine: 'Python · /api/py/counterfactual · TS fallback',
    equation: 'ẋ = F + a x − x³   ·   F_tip = ±2(a/3)^(3/2)   ·   hysteresis width = 4(a/3)^(3/2)',
    analysis:
      'Models abrupt regime shifts between a normal monsoon and a mega-drought through a folded equilibrium with hysteresis. The width between tipping points is the forcing range over which both states exist, so a wet regime can survive after the forcing has already crossed the dry threshold.',
    variables: [
      { symbol: 'x', meaning: 'monsoon circulation state' },
      { symbol: 'F', meaning: 'freshwater forcing' },
      { symbol: 'a', meaning: 'coupling strength' },
    ],
  },
  {
    id: 'malthus-boserup',
    number: 27,
    name: 'Malthusian–Boserupian Population & Carrying Capacity',
    short: 'Malthus–Boserup',
    group: 'Python',
    engine: 'Python · /api/py/counterfactual · TS fallback',
    equation: 'Ṅ = rN(1 − N/K(P)),  Ṗ = ιN − δP,  K(P) = K₀ + τP',
    analysis:
      'Models demographic growth, agricultural intensification and famine mortality across river basins. Innovation raises the carrying capacity, but a population that outruns it triggers the mortality threshold and a famine flag.',
    variables: [
      { symbol: 'N', meaning: 'population' },
      { symbol: 'P', meaning: 'agricultural productivity' },
      { symbol: 'K(P)', meaning: 'technology-dependent carrying capacity' },
    ],
  },
  {
    id: 'sirv',
    number: 28,
    name: 'SIR-V Spatial Metapopulation Epidemic',
    short: 'SIR-V diffusion',
    group: 'Python',
    engine: 'Python · /api/py/counterfactual · TS fallback',
    equation: 'dIᵢ/dt = βSᵢIᵢ/N − γIᵢ + Σⱼ MⱼᵢIⱼ − IᵢΣⱼ Mᵢⱼ   ·   dVᵢ/dt = νSᵢ + τRᵢ',
    analysis:
      'Simulates plague or cholera spread along active trade corridors weighted by caravan flux, with vaccination and waning immunity. Mobility conserves the total population while coupling distant patches into a single epidemic wave.',
    variables: [
      { symbol: 'Mᵢⱼ', meaning: 'row-stochastic mobility matrix' },
      { symbol: 'ν', meaning: 'vaccination rate' },
      { symbol: 'τ', meaning: 'immunity waning rate' },
    ],
  },
  {
    id: 'hawkes',
    number: 29,
    name: 'Hawkes Self-Exciting Insurgency Cascades',
    short: 'Hawkes branching',
    group: 'Python',
    engine: 'Python · /api/py/diplomacy_solver · TS fallback',
    equation: 'λ(t) = μ + Σ_{tᵢ<t} α e^(−β(t−tᵢ))   ·   η = α/β',
    analysis:
      'Estimates the branching ratio η from event clusters: each riot or insurgency spawns aftershocks at rate α, decaying at β. η near one is a critical cascade regime; η well below one is a self-limiting process.',
    variables: [
      { symbol: 'μ', meaning: 'background event rate' },
      { symbol: 'α', meaning: 'offspring intensity' },
      { symbol: 'β', meaning: 'aftershock decay' },
    ],
  },
  {
    id: 'hmm',
    number: 30,
    name: 'Hidden Markov Regime Switching (Viterbi + Baum–Welch)',
    short: 'HMM regimes',
    group: 'Python',
    engine: 'Python · /api/py/diplomacy_solver · TS fallback',
    equation: 'P(Sₜ | Sₜ₋₁) = A,  P(xₜ | Sₜ) = N(μₖ, σₖ²)   ·   Viterbi: max path; Baum–Welch: EM',
    analysis:
      'Infers latent macro-regimes (Golden Age, Fiscal Squeeze, Fragmentation, Monsoon Crisis) from noisy multi-decade GDP, water-stress and trade series. Baum–Welch learns the parameters; Viterbi decodes the most likely regime path.',
    variables: [
      { symbol: 'A', meaning: 'regime transition matrix' },
      { symbol: 'μₖ, σₖ²', meaning: 'Gaussian emission parameters' },
    ],
  },
  {
    id: 'js-ncd',
    number: 31,
    name: 'Jensen–Shannon Divergence & Normalized Compression Distance',
    short: 'JS · NCD',
    group: 'Python',
    engine: 'Python · /api/py/diplomacy_solver · TS fallback',
    equation: 'D_JS(P‖Q) = H((P+Q)/2) − (H(P)+H(Q))/2   ·   NCD(x,y) = (C(xy) − min(C(x),C(y))) / max(C(x),C(y))',
    analysis:
      'Quantifies multi-dimensional Reality Divergence beyond raw bit-hamming distance. JS is a symmetric, bounded distributional measure; NCD uses compression length to compare the information content of two branch narratives without a shared alphabet.',
    variables: [
      { symbol: 'H', meaning: 'Shannon entropy' },
      { symbol: 'C(x)', meaning: 'compressed length of x' },
    ],
  },
  {
    id: 'leontief',
    number: 32,
    name: 'Leontief Input–Output Multi-Sector Multiplier',
    short: 'Leontief multiplier',
    group: 'Python',
    engine: 'Python · /api/py/counterfactual · TS fallback',
    equation: 'x = (I − A)^(−1) f   ·   total multiplier = 1ᵀ (I − A)^(−1)',
    analysis:
      'Propagates regional crop failures or silver and spice supply shocks through agrarian, artisanal and military sectors. The inverse Leontief matrix is the complete direct-plus-indirect requirement per unit of final demand.',
    variables: [
      { symbol: 'A', meaning: 'input–output technical coefficients' },
      { symbol: 'f', meaning: 'final demand / shock vector' },
      { symbol: 'x', meaning: 'gross sector output' },
    ],
  },
  {
    id: 'lotka-volterra',
    number: 33,
    name: 'Lotka–Volterra Piracy & Banditry Dynamics',
    short: 'Predator–prey',
    group: 'Python',
    engine: 'Python · /api/py/diplomacy_solver · TS fallback',
    equation: 'ẋ = αx − βxy   ·   ẏ = δxy − γy   ·   equilibrium (γ/δ, α/β)',
    analysis:
      'Models merchant caravan density against bandit and privateer predation along unguarded stretches of the Grand Trunk Road and the Arabian Sea. The conserved first integral keeps the cycle bounded; the predator peak lags the prey peak by a quarter period.',
    variables: [
      { symbol: 'x', meaning: 'merchant density (prey)' },
      { symbol: 'y', meaning: 'bandit density (predator)' },
      { symbol: 'α, β, δ, γ', meaning: 'growth, predation, conversion and mortality rates' },
    ],
  },
  {
    id: 'pagerank',
    number: 34,
    name: 'PageRank / Random Walk with Restart Knowledge Diffusion',
    short: 'PageRank diffusion',
    group: 'Python',
    engine: 'Python · /api/py/diplomacy_solver · TS fallback',
    equation: 'r = (1 − d) v + d Pᵀ r   ·   rᵢ = (1−d) vᵢ + d Σⱼ rⱼ wⱼᵢ / outⱼ',
    analysis:
      'Simulates the spread of printing, gunpowder, architectural styles and philosophical movements outward from primary intellectual hubs. The restart vector personalises the diffusion to a given seed hub while the damping factor controls how far influence travels.',
    variables: [
      { symbol: 'd', meaning: 'damping / continuation probability' },
      { symbol: 'v', meaning: 'personalised restart distribution' },
      { symbol: 'P', meaning: 'column-stochastic corridor walk' },
    ],
  },
];

export const ADVANCED_MODEL_BY_ID: Record<string, ModelMeta> = Object.fromEntries(
  ADVANCED_MODELS.map((m) => [m.id, m]),
);

function adjacency(ctx: ModelContext): number[][] {
  const hubs = ctx.scenario.hubs;
  const index = new Map(hubs.map((h, i) => [h.id, i]));
  const weights = hubs.map(() => new Array<number>(hubs.length).fill(0));
  for (const corridor of ctx.scenario.corridors) {
    const i = index.get(corridor.from);
    const j = index.get(corridor.to);
    if (i === undefined || j === undefined || i === j) continue;
    const a = hubs[i];
    const b = hubs[j];
    const w = corridor.capacity / (1 + haversineKm(a, b) / 600);
    weights[i][j] += w;
    weights[j][i] += w;
  }
  return weights;
}

export function evaluateAdvancedModels(ctx: ModelContext): ModelResult[] {
  const hubs = ctx.scenario.hubs;
  const results: ModelResult[] = [];
  const seed = seedFor(ctx.scenario, ctx.path, ctx.year);

  // 15 · Sinkhorn
  {
    const prosperity = hubs.map((h) => ctx.sim.hubs[h.id]?.prosperity ?? h.baseWealth);
    const mean = prosperity.reduce((s, x) => s + x, 0) / Math.max(1, prosperity.length);
    const supply = prosperity.map((p) => Math.max(0.1, p - mean + 10));
    const demand = prosperity.map((p) => Math.max(0.1, mean - p + 10));
    const cost = hubs.map((a) => hubs.map((b) => (Math.max(30, haversineKm(a, b)) / 100) * (1 + ctx.sim.metrics.waterStress)));
    const res = sinkhornKnopp(supply, demand, cost, 0.5, 250);
    results.push({
      id: 'sinkhorn',
      value: res.cost,
      unit: 'transport cost',
      display: fmtModel(res.cost),
      detail: `Marginal imbalance ${res.imbalance.toExponential(2)} after ${res.iterations} scaling rounds; grain is redistributed from surplus to deficit hubs under monsoon stress.`,
    });
  }

  // 16 · Gomory-Hu
  {
    const links = ctx.scenario.corridors.map((c) => ({ from: c.from, to: c.to, capacity: Math.max(0.5, c.capacity) }));
    const tree = gomoryHu(hubs.map((h) => h.id), links);
    const weakest = tree.tree.reduce((min, edge) => (edge.cut < min.cut ? edge : min), tree.tree[0]);
    results.push({
      id: 'gomory-hu',
      value: Math.min(...tree.tree.map((e) => e.cut)),
      unit: 'global min-cut',
      display: fmtModel(Math.min(...tree.tree.map((e) => e.cut))),
      detail: `Cut tree with ${tree.tree.length} edges; weakest interdiction ${weakest?.from ?? '?'} ↔ ${weakest?.to ?? '?'} at ${fmtModel(weakest?.cut ?? 0)}. This single edge separates the continental trade network.`,
    });
  }

  // 17 · Fiedler
  {
    const weights = adjacency(ctx);
    const res = fiedlerValue(weights);
    results.push({
      id: 'fiedler',
      value: res.lambda2,
      unit: 'algebraic connectivity λ₂',
      display: fmtModel(res.lambda2, 4),
      detail: `${res.lambda2 < 0.08 ? 'Fragmentation risk: the network is close to splitting.' : 'Integrated network: no cheap spectral cut.'} Eigenvalues ${res.eigenvalues.slice(0, 4).map((x) => fmtModel(x, 3)).join(', ')}…`,
    });
  }

  // 18 · Katz / eigenvector
  {
    const weights = adjacency(ctx);
    const res = katzCentrality(weights);
    const order = hubs.map((h, i) => ({ h, katz: res.katz[i] })).sort((a, b) => b.katz - a.katz);
    results.push({
      id: 'centrality',
      value: res.katz.find((_, i) => hubs[i].id === order[0].h.id) ?? 0,
      unit: 'Katz share',
      display: fmtModel(order[0]?.katz ?? 0, 3),
      detail: `Most influential: ${order.slice(0, 3).map((x) => `${x.h.name} (${(x.katz * 100).toFixed(1)}%)`).join(', ')} · λ_max = ${fmtModel(res.lambdaMax, 3)}.`,
    });
  }

  // 19 · RK4 arms race
  {
    const security = ctx.sim.modifiers.security ?? 0;
    const res = armsRaceRk4({
      a: Math.max(0.05, 0.25 - security * 0.02),
      b: Math.max(0.05, 0.22 - security * 0.015),
      m: 0.35,
      n: 0.4,
      r: Math.max(0, 0.1 + (ctx.sim.modifiers.tariff ?? 0) * 2),
      s: 0.12,
    });
    results.push({
      id: 'richardson-rk4',
      value: res.final[0] + res.final[1],
      unit: 'terminal armament',
      display: fmtModel(res.final[0] + res.final[1]),
      detail: `${res.stable ? 'Stable equilibrium' : 'Runaway escalation'} · final frontier levels x = ${fmtModel(res.final[0])}, y = ${fmtModel(res.final[1])} after 12 time units of RK4.`,
    });
  }

  // 20 · Moran's I
  {
    const values = hubs.map((h) => ctx.sim.hubs[h.id]?.prosperity ?? h.baseWealth);
    const points = hubs.map((h) => [h.lon, h.lat] as [number, number]);
    const res = moransI(values, points, 650);
    results.push({
      id: 'morans-i',
      value: res.i,
      unit: 'Moran’s I',
      display: fmtModel(res.i, 3),
      detail: `Expected under randomness ${fmtModel(res.expected, 3)}; ${res.i > res.expected ? 'prosperity clusters spatially' : 'prosperity alternates between neighbours'} (weight sum ${fmtModel(res.weightSum, 1)}).`,
    });
  }

  // 21 · Huff
  {
    const origins = hubs.map((h) => [h.lon, h.lat] as [number, number]);
    const attractions = hubs.map((h) => Math.max(1, ctx.sim.hubs[h.id]?.gdp ?? h.basePop));
    const matrix = huffProbabilities(origins, origins, attractions, 1, 1.5);
    const retention = matrix.reduce((s, row, i) => s + row[i], 0) / Math.max(1, matrix.length);
    let bestCapture = 0;
    let bestLabel = '';
    matrix.forEach((row, i) => {
      row.forEach((probability, j) => {
        if (i !== j && probability > bestCapture) {
          bestCapture = probability;
          bestLabel = `${hubs[i].name} → ${hubs[j].name}`;
        }
      });
    });
    results.push({
      id: 'huff',
      value: retention,
      unit: 'self-retention',
      display: `${(retention * 100).toFixed(1)}%`,
      detail: `Strongest cross-capture ${bestLabel || 'none'} at ${(bestCapture * 100).toFixed(1)}%; every origin’s probabilities sum to one.`,
    });
  }

  // 22 · Cournot-Bertrand
  {
    const ranked = hubs
      .map((h) => ({ h, prosperity: ctx.sim.hubs[h.id]?.prosperity ?? h.baseWealth }))
      .sort((a, b) => b.prosperity - a.prosperity);
    const a = ranked[0]?.h ?? hubs[0];
    const b = ranked[1]?.h ?? hubs[1] ?? a;
    const tariff = 0.03 + Math.max(0, ctx.sim.modifiers.tariff ?? 0);
    const res = cournotBertrand({
      intercept: 120,
      slope: 1.2,
      costs: [Math.max(5, 30 - ranked[0]?.prosperity * 0.15), Math.max(5, 30 - (ranked[1]?.prosperity ?? 40) * 0.15)],
      tolls: [tariff, tariff * 1.1],
      distances: [Math.max(40, haversineKm(a, b)) / 100, Math.max(40, haversineKm(a, b)) / 90],
    });
    results.push({
      id: 'cournot-bertrand',
      value: res.price,
      unit: 'equilibrium price',
      display: fmtModel(res.price),
      detail: `Quantities ${res.quantities.map((q) => fmtModel(q)).join(' / ')} · profits ${res.profits.map((x) => fmtModel(x)).join(' / ')} · toll revenue ${fmtModel(res.tariffRevenue)} · Bertrand reference ${fmtModel(res.bertrandPrice)}.`,
    });
  }

  // 23 · Percolation
  {
    const index = new Map(hubs.map((h, i) => [h.id, i]));
    const edges = ctx.scenario.corridors
      .map((c) => ({ a: index.get(c.from), b: index.get(c.to) }))
      .filter((e): e is { a: number; b: number } => e.a !== undefined && e.b !== undefined);
    const res = percolationThreshold(hubs.length, edges, 60, seed % 100000, 0.5);
    results.push({
      id: 'percolation',
      value: res.pc,
      unit: 'critical occupancy p_c',
      display: fmtModel(res.pc, 2),
      detail: `${res.trials} seeded bond-percolation trials; at p_c = ${fmtModel(res.pc, 2)} half the hubs still sit in one trade giant. Lower p_c means a more fragile network.`,
      series: res.curve.map((x) => x.giant),
    });
  }

  // 24 · Isochrone / A*
  {
    const graph = seasonalGraph(ctx);
    const source = hubs
      .map((h) => ({ h, prosperity: ctx.sim.hubs[h.id]?.prosperity ?? h.baseWealth }))
      .sort((a, b) => b.prosperity - a.prosperity)[0]?.h ?? hubs[0];
    const times = dijkstraTimes(graph, source.id);
    const values = Object.values(times).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    const median = values[Math.floor(values.length / 2)] ?? 0;
    const target = hubs.reduce((far, h) => ((times[h.id] ?? 0) > (times[far.id] ?? 0) ? h : far), hubs[0]);
    const hubById = new Map(hubs.map((h) => [h.id, h]));
    const heuristic = (id: string) => {
      const a = hubById.get(id);
      const b = hubById.get(target.id);
      return a && b ? haversineKm(a, b) / 80 : 0;
    };
    const route = aStar(graph, source.id, target.id, heuristic);
    const exact = times[target.id] ?? Infinity;
    const optimal = route ? Math.abs(route.cost - exact) < 1e-6 : false;
    results.push({
      id: 'isochrone',
      value: median,
      unit: 'median hours',
      display: `${fmtModel(median)} h`,
      detail: `From ${source.name} to ${hubs.length} hubs under the ${ctx.monsoon} monsoon; farthest ${target.name} at ${fmtModel(exact)} h. A* optimality ${optimal ? 'verified' : 'not verified'}.`,
      series: values,
    });
  }

  // 25 · SDT PSI ODE
  {
    const population = Object.values(ctx.sim.hubs).reduce((s, h) => s + h.population, 0);
    const elites = Object.values(ctx.sim.hubs).filter((h) => h.prosperity > 60).length + 2;
    const res = sdtPsiOde({
      population,
      elites,
      wage: 0.5 + ctx.sim.metrics.avgProsperity / 100,
      capacity: population * 1.15,
      offices: ctx.scenario.factions.length + 1,
      fiscal: 0.5 + (1 - ctx.sim.metrics.waterStress) * 0.5,
      years: Math.min(120, Math.max(30, ctx.year - ctx.scenario.startYear)),
      eliteGrowth: 0.02 + Math.max(0, ctx.sim.metrics.avgProsperity - 50) * 0.001,
      tech: 0.01 + ctx.sim.metrics.tradeVolume * 0.00005,
    });
    results.push({
      id: 'sdt-psi',
      value: res.peak * 100,
      unit: 'peak PSI',
      display: fmtModel(res.peak * 100),
      detail: `Instability peaks ${res.peakYear} year(s) into the run at ${fmtModel(res.peak * 100)} / 100; hazard curve ${res.hazard > 0.6 ? 'elevated' : res.hazard > 0.35 ? 'building' : 'routine'}.`,
      series: res.trajectory,
    });
  }

  // 26 · Stommel hysteresis
  {
    const res = stommelHysteresis({ coupling: 1 + ctx.sim.metrics.waterStress * 1.5 });
    results.push({
      id: 'stommel',
      value: res.width,
      unit: 'hysteresis width',
      display: fmtModel(res.width, 3),
      detail: `Tipping to drought at F = ${fmtModel(res.tippingUp, 3)}, recovery only at F = ${fmtModel(res.tippingDown, 3)}; measured width ${fmtModel(res.width, 3)} vs analytic ${fmtModel(res.analyticWidth, 3)}.`,
    });
  }

  // 27 · Malthus-Boserup
  {
    const population = Object.values(ctx.sim.hubs).reduce((s, h) => s + h.population, 0) * 1000;
    const res = malthusBoserupOde({
      population,
      productivity: 1 + Math.max(0, ctx.sim.modifiers.water ?? 0) * 0.02,
      growth: 0.015,
      innovation: 0.00025 + ctx.sim.metrics.tradeVolume * 0.000002,
      mortality: 0.01,
      carryingBase: population,
      tech: 500,
      years: 80,
    });
    results.push({
      id: 'malthus-boserup',
      value: res.peak,
      unit: 'peak population',
      display: fmtModel(res.peak / 1000),
      detail: `Famine threshold ${res.famine ? 'crossed' : 'not crossed'}; productivity ends at ${fmtModel(res.productivity[res.productivity.length - 1], 2)} and carrying capacity expands with it.`,
      series: res.population,
    });
  }

  // 28 · SIR-V
  {
    const patchHubs = hubs.slice(0, Math.min(4, hubs.length));
    const mobility = patchHubs.map((a) => {
      const raw = patchHubs.map((b) => (a.id === b.id ? 0 : Math.exp(-haversineKm(a, b) / 700)));
      const sum = raw.reduce((s, x) => s + x, 0) || 1;
      return raw.map((x) => x / sum);
    });
    const patches = patchHubs.map((h, i) => {
      const population = (ctx.sim.hubs[h.id]?.population ?? h.basePop) * 1000;
      return { s: population, i: i === 0 ? 25 : 0, r: 0, v: 0 };
    });
    const total = patches.reduce((s, x) => s + x.s + x.i + x.r + x.v, 0) || 1;
    const res = sirvMetapopulation({
      patches,
      mobility,
      beta: 0.55,
      gamma: 0.12,
      nu: 0.008,
      tau: 0.004,
      days: 120,
      dt: 0.5,
    });
    results.push({
      id: 'sirv',
      value: (res.peak / total) * 100,
      unit: '% infected at peak',
      display: `${fmtModel((res.peak / total) * 100, 2)}%`,
      detail: `Attack rate ${(res.attack * 100).toFixed(1)}% · conserved ${res.conserved ? 'yes' : 'no'} · vaccination reaches ${res.vaccinated.map((v) => fmtModel(v / 1000)).join(' / ')} thousand.`,
      series: res.series.map((row) => row.reduce((s, x) => s + x, 0)),
    });
  }

  // 29 · Hawkes
  {
    const base = 0.6;
    const alpha = 0.35 + Math.max(0, ctx.sim.metrics.tradeVolume) * 0.002;
    const beta = 1;
    const horizon = 120;
    const events = hawkesSimulate(base, alpha, beta, horizon, seed % 100000);
    const expected = hawkesExpected(base, alpha, beta, horizon);
    const estimate = estimateBranching(events.length, base, horizon);
    results.push({
      id: 'hawkes',
      value: estimate,
      unit: 'branching ratio η',
      display: fmtModel(estimate, 3),
      detail: `${events.length} simulated events vs ${fmtModel(expected.expected)} expected at η = ${fmtModel(expected.branching, 3)} · ${expected.stable ? 'sub-critical cascade' : 'critical/explosive'}.`,
    });
  }

  // 30 · HMM
  {
    const rnd = mulberry32(seed + 7);
    const samples = 24;
    const span = Math.max(24, ctx.year - ctx.scenario.startYear);
    const observations: number[] = [];
    for (let i = 0; i < samples; i++) {
      const y = ctx.scenario.startYear + Math.round((span * i) / Math.max(1, samples - 1));
      const s = simulate(ctx.scenario, y, ctx.path, { monsoon: ctx.monsoon, dams: ctx.dams, gauge: ctx.gauge });
      observations.push(Math.log10(1 + s.metrics.gdpIndex) + (rnd() - 0.5) * 0.06);
    }
    const res = hmmFit(observations, 4, 12);
    const counts = [0, 0, 0, 0];
    for (const state of res.path) counts[state] = (counts[state] ?? 0) + 1;
    results.push({
      id: 'hmm',
      value: res.logLikelihood,
      unit: 'log-likelihood',
      display: fmtModel(res.logLikelihood, 2),
      detail: `Regimes decoded: ${counts.join(' / ')} samples · means ${res.means.map((m) => fmtModel(m, 3)).join(', ')} · EM ${res.history.length} sweeps, ${res.history[res.history.length - 1] >= res.history[0] ? 'likelihood improved' : 'likelihood flat'}.`,
      series: res.path,
    });
  }

  // 31 · JS / NCD
  {
    const ids = hubs.map((h) => h.id);
    const p = ids.map((id) => ctx.sim.hubs[id]?.gdp ?? 0);
    const q = ids.map((id) => ctx.ghost.hubs[id]?.gdp ?? 0);
    const js = jsDivergence(p, q);
    const altText = ids
      .map((id) => `${id}:${Math.round(ctx.sim.hubs[id]?.prosperity ?? 0)}:${Math.round(ctx.sim.hubs[id]?.population ?? 0)}`)
      .join('|');
    const histText = ids
      .map((id) => `${id}:${Math.round(ctx.ghost.hubs[id]?.prosperity ?? 0)}:${Math.round(ctx.ghost.hubs[id]?.population ?? 0)}`)
      .join('|');
    const ncd = normalizedCompressionDistance(altText, histText);
    results.push({
      id: 'js-ncd',
      value: js,
      unit: 'nats (JS)',
      display: fmtModel(js, 4),
      detail: `NCD of the branch narrative ${fmtModel(ncd, 3)} · JS bounded by ln 2 = ${fmtModel(Math.log(2), 3)} · ${js > 0.02 ? 'materially different distributions' : 'near-identical distributions'}.`,
    });
  }

  // 32 · Leontief
  {
    const A = [
      [0.18, 0.08, 0.04],
      [0.1, 0.22, 0.1],
      [0.05, 0.06, 0.14],
    ];
    const demand = [
      Math.max(1, ctx.sim.metrics.tradeVolume * 0.15),
      Math.max(1, ctx.sim.metrics.avgProsperity),
      ctx.dams.length * 8 + 6,
    ];
    const res = leontiefShock(A, demand);
    results.push({
      id: 'leontief',
      value: res.total,
      unit: 'gross output',
      display: fmtModel(res.total),
      detail: `Sector output ${res.output.map((x) => fmtModel(x)).join(' / ')} · total multipliers ${res.multipliers.map((x) => fmtModel(x, 2)).join(' / ')} per unit of final demand.`,
    });
  }

  // 33 · Lotka-Volterra
  {
    const res = lotkaVolterra({
      prey: 40 + ctx.sim.metrics.tradeVolume * 0.2,
      predator: 12 + ctx.sim.metrics.maxUtilization * 10,
      alpha: 0.6,
      beta: 0.015,
      delta: 0.008,
      gamma: 0.3,
      dt: 0.01,
      steps: 800,
    });
    results.push({
      id: 'lotka-volterra',
      value: res.amplitude,
      unit: 'cycle amplitude',
      display: fmtModel(res.amplitude),
      detail: `Equilibrium prey ${fmtModel(res.equilibrium[0])}, predators ${fmtModel(res.equilibrium[1])} · first-integral drift ${res.invariantVariation.toExponential(2)}.`,
      series: res.prey,
    });
  }

  // 34 · PageRank / RWR
  {
    const weights = adjacency(ctx);
    const ranked = hubs
      .map((h, i) => ({ h, i, prosperity: ctx.sim.hubs[h.id]?.prosperity ?? h.baseWealth }))
      .sort((a, b) => b.prosperity - a.prosperity);
    const restart = new Array<number>(hubs.length).fill(0);
    if (ranked[0]) restart[ranked[0].i] = 1;
    const rank = pageRank(weights, 0.85, restart);
    const order = rank
      .map((r, i) => ({ name: hubs[i].name, r }))
      .sort((a, b) => b.r - a.r);
    results.push({
      id: 'pagerank',
      value: order[0]?.r ?? 0,
      unit: 'top rank share',
      display: `${((order[0]?.r ?? 0) * 100).toFixed(1)}%`,
      detail: `Personalised from ${ranked[0]?.h.name ?? 'the leading hub'}: ${order.slice(0, 3).map((x) => `${x.name} ${(x.r * 100).toFixed(1)}%`).join(' · ')}.`,
      series: rank,
    });
  }

  return results;
}
