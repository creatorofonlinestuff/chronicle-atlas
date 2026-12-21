/**
 * Coalition and treaty bargaining for diplomacy.
 *
 * Two classical two-player solutions are implemented over a Pareto frontier:
 *  - Nash:            argmax (u_A - d_A)(u_B - d_B)
 *  - Kalai-Smorodinsky: the frontier point where each player's gain is the
 *    same fraction of its ideal gain:
 *      (u_A - d_A)/(max_A - d_A) = (u_B - d_B)/(max_B - d_B)
 *
 * A coalition solver enumerates signatory subsets, builds a feasible frontier
 * from treaty terms (ceasefire, supply-corridor transit, defensive alliance),
 * solves the bargain against the excluded bloc and tests each member against a
 * defection threshold. Thresholds rise with Lanchester casualty asymmetry,
 * Sinkhorn supply bottlenecks and supply shortfall, and fall with resolve.
 *
 * Python parity: api/py/diplomacy_solver.py mirrors `pareto_frontier`,
 * `nash_bargaining` and `kalai_smorodinsky` with the same segment scans,
 * tie-breaking and 1e-12 tolerances.
 */

export type BargainMethod = 'nash' | 'kalai-smorodinsky' | 'weighted-nash';

export interface PayoffPoint {
  a: number;
  b: number;
  label?: string;
}

export interface BargainResult {
  method: BargainMethod;
  point: PayoffPoint;
  disagreement: PayoffPoint;
  gains: { a: number; b: number };
  product: number;
  ratios: { a: number; b: number };
  ideal: PayoffPoint;
  pareto: PayoffPoint[];
  onFrontier: boolean;
  /** Present on weighted-Nash results. */
  weights?: { a: number; b: number };
}

export interface BargainingLeverage {
  /** Lanchester casualty asymmetry in [-1, 1]; positive favours the first faction. */
  casualtyAsymmetry: number;
  /** Sinkhorn delivered/required ratio in [0, 1]. */
  supplySatisfaction: number;
  /** Number of bottleneck sectors reported by the transport solver. */
  bottlenecks: number;
}

export type TreatyKind = 'ceasefire' | 'transit' | 'alliance';

export interface FactionStrength {
  id: string;
  name: string;
  military: number;
  supply: number;
  casualties: number;
  resolve: number;
  wealth: number;
}

export interface TreatyTerm {
  id: string;
  kind: TreatyKind;
  label: string;
  /** Utility transfer per faction (positive = concession received). */
  transfers: Record<string, number>;
  corridorIds?: string[];
}

export interface DiplomacyInput {
  factions: FactionStrength[];
  terms: TreatyTerm[];
  leverage?: Partial<BargainingLeverage>;
  method?: BargainMethod;
  maxFactions?: number;
}

export interface CoalitionOutcome {
  members: string[];
  excluded: string[];
  method: BargainMethod;
  coalitionPayoff: number;
  split: Record<string, number>;
  thresholds: Record<string, number>;
  defectors: string[];
  stable: boolean;
  welfare: number;
  termId: string | null;
  point: PayoffPoint | null;
}

export interface DiplomacySolution {
  outcomes: CoalitionOutcome[];
  recommended: CoalitionOutcome | null;
  leverage: BargainingLeverage;
  nash: BargainResult | null;
  kalaiSmorodinsky: BargainResult | null;
  weightedNash: BargainResult | null;
  thresholds: Record<string, number>;
  shapley: Record<string, number>;
  core: CoreCheck;
  nucleolus: Record<string, number> | null;
  evaluated: number;
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
const round = (value: number, digits = 6): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Keep only mutually non-dominated points as an increasing staircase. */
export function paretoFrontier(points: PayoffPoint[]): PayoffPoint[] {
  const unique = new Map<string, PayoffPoint>();
  for (const point of points) {
    if (!Number.isFinite(point.a) || !Number.isFinite(point.b)) continue;
    unique.set(`${point.a}|${point.b}`, point);
  }
  // Descending a: a point survives only if its b beats every point with more a.
  const sorted = [...unique.values()].sort((x, y) => y.a - x.a || y.b - x.b);
  const frontier: PayoffPoint[] = [];
  let maxB = Number.NEGATIVE_INFINITY;
  for (const point of sorted) {
    if (point.b > maxB) {
      frontier.push(point);
      maxB = point.b;
    }
  }
  return frontier.reverse();
}

function idealPoint(frontier: PayoffPoint[]): PayoffPoint {
  return {
    a: Math.max(...frontier.map((point) => point.a)),
    b: Math.max(...frontier.map((point) => point.b)),
  };
}

function result(
  method: BargainMethod,
  point: PayoffPoint,
  disagreement: PayoffPoint,
  ideal: PayoffPoint,
  pareto: PayoffPoint[],
): BargainResult {
  const gains = { a: point.a - disagreement.a, b: point.b - disagreement.b };
  const spanA = Math.max(1e-12, ideal.a - disagreement.a);
  const spanB = Math.max(1e-12, ideal.b - disagreement.b);
  return {
    method,
    point: { a: round(point.a), b: round(point.b), label: point.label },
    disagreement,
    gains,
    product: gains.a * gains.b,
    ratios: { a: gains.a / spanA, b: gains.b / spanB },
    ideal,
    pareto,
    onFrontier: pareto.some((entry) => Math.abs(entry.a - point.a) < 1e-9 && Math.abs(entry.b - point.b) < 1e-9),
  };
}

/** Nash bargaining solution: maximise the product of gains over the frontier. */
export function nashBargaining(frontier: PayoffPoint[], disagreement: PayoffPoint): BargainResult | null {
  const pareto = paretoFrontier(frontier);
  if (pareto.length === 0) return null;
  const holder: { best: { point: PayoffPoint; product: number } | null } = { best: null };
  const consider = (point: PayoffPoint) => {
    const ga = point.a - disagreement.a;
    const gb = point.b - disagreement.b;
    if (ga <= 0 || gb <= 0) return;
    const product = ga * gb;
    const best = holder.best;
    if (!best || product > best.product + 1e-12 || (Math.abs(product - best.product) <= 1e-12 && point.b > best.point.b)) {
      holder.best = { point: { a: point.a, b: point.b, label: point.label }, product };
    }
  };
  pareto.forEach(consider);
  for (let i = 1; i < pareto.length; i++) {
    const p = pareto[i - 1];
    const q = pareto[i];
    const da = p.a - disagreement.a;
    const db = p.b - disagreement.b;
    const ea = q.a - disagreement.a;
    const eb = q.b - disagreement.b;
    // f(t) = (da + t(ea-da))(db + t(eb-db)); solve f'(t) = 0.
    const quadratic = (ea - da) * (eb - db);
    const linear = da * (eb - db) + db * (ea - da);
    if (Math.abs(quadratic) < 1e-12) continue;
    const t = -linear / (2 * quadratic);
    if (t > 0 && t < 1) consider({ a: da + t * (ea - da) + disagreement.a, b: db + t * (eb - db) + disagreement.b });
  }
  if (!holder.best) return null;
  return result('nash', holder.best.point, disagreement, idealPoint(pareto), pareto);
}

/** Kalai-Smorodinsky: equalise the fraction of each player's ideal gain. */
export function kalaiSmorodinsky(frontier: PayoffPoint[], disagreement: PayoffPoint): BargainResult | null {
  const pareto = paretoFrontier(frontier);
  if (pareto.length === 0) return null;
  const ideal = idealPoint(pareto);
  const spanA = ideal.a - disagreement.a;
  const spanB = ideal.b - disagreement.b;
  if (spanA <= 1e-12 || spanB <= 1e-12) return null;
  for (let i = 1; i < pareto.length; i++) {
    const p = pareto[i - 1];
    const q = pareto[i];
    const deltaA = q.a - p.a;
    const deltaB = q.b - p.b;
    // spanA·s - deltaA·t = p.a - d.a ; spanB·s - deltaB·t = p.b - d.b
    const det = spanA * -deltaB - spanB * -deltaA;
    if (Math.abs(det) < 1e-12) continue;
    const rhsA = p.a - disagreement.a;
    const rhsB = p.b - disagreement.b;
    const s = (rhsA * -deltaB - rhsB * -deltaA) / det;
    const t = (spanA * rhsB - spanB * rhsA) / det;
    if (s > 0 && s <= 1 + 1e-9 && t >= -1e-9 && t <= 1 + 1e-9) {
      const point = { a: disagreement.a + s * spanA, b: disagreement.b + s * spanB };
      return result('kalai-smorodinsky', point, disagreement, ideal, pareto);
    }
  }
  return null;
}

export const DEFAULT_LEVERAGE: BargainingLeverage = {
  casualtyAsymmetry: 0,
  supplySatisfaction: 0.75,
  bottlenecks: 0,
};

export function resolveLeverage(partial?: Partial<BargainingLeverage>): BargainingLeverage {
  return {
    casualtyAsymmetry: clamp(partial?.casualtyAsymmetry ?? DEFAULT_LEVERAGE.casualtyAsymmetry, -1, 1),
    supplySatisfaction: clamp(partial?.supplySatisfaction ?? DEFAULT_LEVERAGE.supplySatisfaction, 0, 1),
    bottlenecks: Math.max(0, Math.floor(partial?.bottlenecks ?? DEFAULT_LEVERAGE.bottlenecks)),
  };
}

/** Casually asymmetry from a live Lanchester run, in [-1, 1]. */
export function leverageFromLanchester(result: {
  invariants: { attackerLosses: number; defenderLosses: number };
}): number {
  const attacker = Math.max(0, result.invariants.attackerLosses);
  const defender = Math.max(0, result.invariants.defenderLosses);
  const total = attacker + defender;
  if (total <= 1e-12) return 0;
  return clamp((defender - attacker) / total, -1, 1);
}

/** Supply satisfaction and bottleneck count from a Sinkhorn report. */
export function leverageFromSupply(report: {
  result: { colSums: number[]; totalDemand: number };
  alerts: unknown[];
}): {
  supplySatisfaction: number;
  bottlenecks: number;
} {
  const delivered = report.result.colSums.reduce((sum, value) => sum + value, 0);
  const satisfaction =
    report.result.totalDemand > 0 ? clamp(delivered / report.result.totalDemand, 0, 1) : 1;
  return { supplySatisfaction: satisfaction, bottlenecks: report.alerts.length };
}

export function bargainingLeverage(input: {
  lanchester?: { invariants: { attackerLosses: number; defenderLosses: number } };
  supply?: { result: { colSums: number[]; totalDemand: number }; alerts: unknown[] };
}): BargainingLeverage {
  const supply = input.supply ? leverageFromSupply(input.supply) : {};
  return resolveLeverage({
    casualtyAsymmetry: input.lanchester ? leverageFromLanchester(input.lanchester) : 0,
    ...supply,
  });
}

function pressureFor(leverage: BargainingLeverage, index: number, count: number): number {
  if (count < 2) return 0;
  const direction = index === 0 ? 1 : index === 1 ? -1 : 0;
  return clamp(leverage.casualtyAsymmetry, -1, 1) * direction;
}

/** Base utility of a faction's position (power + logistics - losses + wealth). */
export function factionUtility(
  faction: FactionStrength,
  leverage: BargainingLeverage,
  index: number,
  count: number,
): number {
  const resolve = clamp(faction.resolve, 0, 1);
  const supply = clamp(faction.supply, 0, 1);
  const power = Math.sqrt(Math.max(0, faction.military)) * (0.6 + 0.4 * resolve);
  const logistics = supply * 30;
  const cost = Math.max(0, faction.casualties) * 0.35;
  const wealth = Math.log1p(Math.max(0, faction.wealth)) * 2;
  const pressure = pressureFor(leverage, index, count);
  return round(power + logistics - cost + wealth + pressure * 6);
}

/** Utility of walking away: base minus the cost of continued war. */
export function disagreementUtility(
  faction: FactionStrength,
  leverage: BargainingLeverage,
  index: number,
  count: number,
): number {
  const pressure = pressureFor(leverage, index, count);
  const warCost = Math.max(0, -pressure) * 4 + (1 - clamp(leverage.supplySatisfaction, 0, 1)) * 3;
  return round(factionUtility(faction, leverage, index, count) - warCost);
}

/** Utility of a faction under a treaty term. */
export function termPayoff(
  faction: FactionStrength,
  term: TreatyTerm,
  leverage: BargainingLeverage,
  index: number,
  count: number,
): number {
  const transfer = term.transfers[faction.id] ?? 0;
  const pressure = pressureFor(leverage, index, count);
  const relief =
    term.kind === 'ceasefire' ? Math.max(0, -pressure) * 8 + Math.max(0, faction.casualties) * 0.05 : 0;
  const alliance = term.kind === 'alliance' ? clamp(leverage.supplySatisfaction, 0, 1) * 2 : 0;
  const transit = term.kind === 'transit' ? Math.min(6, (term.corridorIds?.length ?? 0) * 0.75) : 0;
  return round(factionUtility(faction, leverage, index, count) + transfer + relief + alliance + transit);
}

/** Defection threshold: participation slack a member demands before staying. */
export function defectionThreshold(
  faction: FactionStrength,
  leverage: BargainingLeverage,
  index: number,
  count: number,
): number {
  const pressure = pressureFor(leverage, index, count);
  const supplyPenalty = 1 - clamp(leverage.supplySatisfaction, 0, 1);
  const bottleneckPenalty = Math.min(1, leverage.bottlenecks / 6);
  const base =
    0.6 +
    0.35 * Math.max(0, pressure) +
    0.4 * supplyPenalty +
    0.15 * bottleneckPenalty -
    0.25 * clamp(faction.resolve, 0, 1);
  return round(Math.max(0.05, base));
}

export interface TreatyFrontierInput {
  factions: FactionStrength[];
  terms: TreatyTerm[];
  leverage: BargainingLeverage;
  /** Signatory ids; defaults to every faction. */
  members?: string[];
}

/** Build feasible payoff points from the terms plus split variants. */
export function treatyFrontier(input: TreatyFrontierInput): PayoffPoint[] {
  const { factions, terms, leverage } = input;
  const memberSet = new Set(input.members ?? factions.map((faction) => faction.id));
  const index = new Map(factions.map((faction, position) => [faction.id, position]));
  const left = factions.filter((faction) => memberSet.has(faction.id));
  const right = factions.filter((faction) => !memberSet.has(faction.id));
  const count = factions.length;
  const disagreementA = left.reduce(
    (sum, faction) => sum + disagreementUtility(faction, leverage, index.get(faction.id) as number, count),
    0,
  );
  const disagreementB = right.reduce(
    (sum, faction) => sum + disagreementUtility(faction, leverage, index.get(faction.id) as number, count),
    0,
  );
  const points: PayoffPoint[] = [{ a: disagreementA, b: disagreementB, label: 'status-quo' }];
  for (const term of terms) {
    const a = left.reduce(
      (sum, faction) => sum + termPayoff(faction, term, leverage, index.get(faction.id) as number, count),
      0,
    );
    const b = right.reduce(
      (sum, faction) => sum + termPayoff(faction, term, leverage, index.get(faction.id) as number, count),
      0,
    );
    points.push({ a, b, label: term.id });
    const surplus = Math.max(0, a - disagreementA + (b - disagreementB));
    if (surplus > 1e-9) {
      for (const share of [0.25, 0.5, 0.75]) {
        points.push({ a: disagreementA + share * surplus, b: disagreementB + (1 - share) * surplus, label: `${term.id}@${share}` });
      }
    }
  }
  return points;
}

export function defaultTreatyTerms(factions: FactionStrength[]): TreatyTerm[] {
  const ids = factions.map((faction) => faction.id);
  if (ids.length === 0) return [];
  const first = ids[0];
  const second = ids[1] ?? ids[0];
  return [
    {
      id: 'ceasefire',
      kind: 'ceasefire',
      label: 'Mutual ceasefire',
      transfers: Object.fromEntries(ids.map((id) => [id, 2])),
    },
    {
      id: 'transit',
      kind: 'transit',
      label: 'Supply-corridor transit rights',
      transfers: { [first]: -4, [second]: 6 },
      corridorIds: [],
    },
    {
      id: 'alliance',
      kind: 'alliance',
      label: 'Defensive alliance',
      transfers: Object.fromEntries(ids.map((id) => [id, 3])),
    },
  ];
}

function validateInput(input: DiplomacyInput): void {
  const max = input.maxFactions ?? 8;
  if (!Array.isArray(input.factions) || input.factions.length < 2) throw new Error('diplomacy needs at least two factions');
  if (input.factions.length > max) throw new Error(`diplomacy supports at most ${max} factions`);
  const ids = new Set<string>();
  for (const faction of input.factions) {
    if (!faction.id || ids.has(faction.id)) throw new Error(`duplicate or empty faction id ${faction.id}`);
    ids.add(faction.id);
    for (const value of [faction.military, faction.supply, faction.casualties, faction.resolve, faction.wealth]) {
      if (!Number.isFinite(value)) throw new Error(`faction ${faction.id} has a non-finite field`);
    }
  }
  if (!Array.isArray(input.terms)) throw new Error('terms must be an array');
}

/** Solve one signatory subset against its complement. */
export function solveCoalition(input: DiplomacyInput, members: string[]): CoalitionOutcome {
  const factions = input.factions;
  const leverage = resolveLeverage(input.leverage);
  const method = input.method ?? 'kalai-smorodinsky';
  const memberSet = new Set(members);
  const left = factions.filter((faction) => memberSet.has(faction.id));
  const right = factions.filter((faction) => !memberSet.has(faction.id));
  const index = new Map(factions.map((faction, position) => [faction.id, position]));
  const count = factions.length;

  const frontier = treatyFrontier({ factions, terms: input.terms, leverage, members });
  const disagreementA = left.reduce(
    (sum, faction) => sum + disagreementUtility(faction, leverage, index.get(faction.id) as number, count),
    0,
  );
  const disagreementB = right.reduce(
    (sum, faction) => sum + disagreementUtility(faction, leverage, index.get(faction.id) as number, count),
    0,
  );
  const disagreement = { a: disagreementA, b: disagreementB };
  const solved =
    (method === 'nash' ? nashBargaining(frontier, disagreement) : kalaiSmorodinsky(frontier, disagreement)) ??
    nashBargaining(frontier, disagreement);

  // Without a counterparty the frontier is one-dimensional; take the best deal.
  const point =
    solved?.point ??
    paretoFrontier(frontier)
      .filter((entry) => entry.a > disagreementA)
      .sort((x, y) => y.a - x.a || y.b - x.b)[0] ??
    null;

  const split: Record<string, number> = {};
  const weights = left.map(
    (faction) => Math.sqrt(Math.max(0, faction.military)) * (0.5 + clamp(faction.resolve, 0, 1)) + clamp(faction.supply, 0, 1) * 10,
  );
  const totalWeight = weights.reduce((sum, value) => sum + value, 0) || 1;
  const gain = Math.max(0, (point?.a ?? disagreementA) - disagreementA);
  left.forEach((faction, position) => {
    const base = disagreementUtility(faction, leverage, index.get(faction.id) as number, count);
    split[faction.id] = round(base + (gain * weights[position]) / totalWeight);
  });

  const thresholds: Record<string, number> = {};
  const defectors: string[] = [];
  for (const faction of left) {
    const position = index.get(faction.id) as number;
    const threshold = defectionThreshold(faction, leverage, position, count);
    thresholds[faction.id] = threshold;
    const outside = disagreementUtility(faction, leverage, position, count) + threshold;
    if (split[faction.id] < outside - 1e-9) defectors.push(faction.id);
  }

  return {
    members: left.map((faction) => faction.id),
    excluded: right.map((faction) => faction.id),
    method,
    coalitionPayoff: round(point?.a ?? disagreementA),
    split,
    thresholds,
    defectors,
    stable: defectors.length === 0,
    welfare: round(Object.values(split).reduce((sum, value) => sum + value, 0)),
    termId: point?.label?.split('@')[0] ?? null,
    point,
  };
}

/** Enumerate signatory subsets and rank the stable bargains. */
export function solveDiplomacyBargaining(input: DiplomacyInput): DiplomacySolution {
  validateInput(input);
  const leverage = resolveLeverage(input.leverage);
  const factions = input.factions;
  const count = factions.length;
  const outcomes: CoalitionOutcome[] = [];
  for (let mask = 1; mask < 1 << count; mask++) {
    const members = factions.filter((_, position) => mask & (1 << position)).map((faction) => faction.id);
    if (members.length < 2) continue;
    outcomes.push(solveCoalition(input, members));
  }
  outcomes.sort(
    (x, y) =>
      Number(y.stable) - Number(x.stable) ||
      y.welfare - x.welfare ||
      x.members.length - y.members.length ||
      x.members.join(',').localeCompare(y.members.join(',')),
  );

  const index = new Map(factions.map((faction, position) => [faction.id, position]));
  const pair = factions.slice(0, 2);
  const pairFrontier = treatyFrontier({ factions, terms: input.terms, leverage, members: pair.map((faction) => faction.id) });
  const pairDisagreement = {
    a: pair.reduce((sum, faction) => sum + disagreementUtility(faction, leverage, index.get(faction.id) as number, count), 0),
    b: factions
      .slice(2)
      .reduce((sum, faction) => sum + disagreementUtility(faction, leverage, index.get(faction.id) as number, count), 0),
  };
  const thresholds = Object.fromEntries(
    factions.map((faction, position) => [faction.id, defectionThreshold(faction, leverage, position, count)]),
  );
  const playerIds = factions.map((faction) => faction.id);
  const characteristic = coalitionCharacteristic(input);
  const shapley = shapleyValue(playerIds, characteristic);
  const core = coreStability(playerIds, characteristic, shapley);
  const nucleolusValue = count <= 4 ? nucleolus(playerIds, characteristic) : null;
  const weights: [number, number] = [
    Math.max(0.1, Math.sqrt(Math.max(0, pair[0].military)) * (0.5 + pair[0].resolve)),
    Math.max(0.1, Math.sqrt(Math.max(0, pair[1].military)) * (0.5 + pair[1].resolve)),
  ];

  return {
    outcomes,
    recommended: outcomes[0] ?? null,
    leverage,
    nash: nashBargaining(pairFrontier, pairDisagreement),
    kalaiSmorodinsky: kalaiSmorodinsky(pairFrontier, pairDisagreement),
    weightedNash: weightedNashBargaining(pairFrontier, pairDisagreement, weights),
    thresholds,
    shapley,
    core,
    nucleolus: nucleolusValue,
    evaluated: outcomes.length,
  };
}

/** Weighted Nash solution: maximize Π (u_i − d_i)^α_i on the frontier. */
export function weightedNashBargaining(
  frontier: PayoffPoint[],
  disagreement: PayoffPoint,
  weights: [number, number] = [1, 1],
): BargainResult | null {
  const [alpha, beta] = weights;
  if (!Number.isFinite(alpha) || !Number.isFinite(beta) || alpha <= 0 || beta <= 0) {
    throw new Error('Nash weights must be positive and finite');
  }
  const pareto = paretoFrontier(frontier);
  if (pareto.length === 0) return null;
  const holder: { best: { point: PayoffPoint; score: number } | null } = { best: null };
  const consider = (point: PayoffPoint) => {
    const ga = point.a - disagreement.a;
    const gb = point.b - disagreement.b;
    if (ga <= 0 || gb <= 0) return;
    const score = alpha * Math.log(ga) + beta * Math.log(gb);
    if (!holder.best || score > holder.best.score + 1e-12) {
      holder.best = { point: { a: point.a, b: point.b }, score };
    }
  };
  pareto.forEach(consider);
  for (let i = 1; i < pareto.length; i++) {
    const da = pareto[i - 1].a - disagreement.a;
    const db = pareto[i - 1].b - disagreement.b;
    const stepA = pareto[i].a - pareto[i - 1].a;
    const stepB = pareto[i].b - pareto[i - 1].b;
    const denominator = stepA * stepB * (alpha + beta);
    if (Math.abs(denominator) < 1e-15) continue;
    const t = -(alpha * stepA * db + beta * stepB * da) / denominator;
    if (t > 0 && t < 1) consider({ a: da + t * stepA + disagreement.a, b: db + t * stepB + disagreement.b });
  }
  if (!holder.best) return null;
  return {
    ...result('weighted-nash', holder.best.point, disagreement, idealPoint(pareto), pareto),
    weights: { a: alpha, b: beta },
  };
}

function popcount(mask: number): number {
  let count = 0;
  let value = mask;
  while (value) {
    value &= value - 1;
    count++;
  }
  return count;
}

/** Exact Shapley value φ_i = Σ_{S⊆N\{i}} |S|!(n-|S|-1)!/n! · (v(S∪i) − v(S)). */
export function shapleyValue(
  players: string[],
  characteristic: (coalition: string[]) => number,
): Record<string, number> {
  const n = players.length;
  if (n === 0) throw new Error('Shapley needs at least one player');
  if (new Set(players).size !== n) throw new Error('Shapley players must be unique');
  if (n > 10) throw new Error('Shapley is capped at ten players');
  const size = 1 << n;
  const values = new Float64Array(size);
  for (let mask = 0; mask < size; mask++) {
    const coalition = players.filter((_, index) => mask & (1 << index));
    const value = characteristic(coalition);
    if (!Number.isFinite(value)) throw new Error('characteristic function must be finite');
    values[mask] = value;
  }
  const factorial = (k: number): number => {
    let product = 1;
    for (let i = 2; i <= k; i++) product *= i;
    return product;
  };
  const denominator = factorial(n);
  const result: Record<string, number> = {};
  players.forEach((player, index) => {
    let total = 0;
    for (let mask = 0; mask < size; mask++) {
      if (mask & (1 << index)) continue;
      const weight = (factorial(popcount(mask)) * factorial(n - popcount(mask) - 1)) / denominator;
      total += weight * (values[mask | (1 << index)] - values[mask]);
    }
    result[player] = total;
  });
  return result;
}

export interface CoreCheck {
  stable: boolean;
  /** Largest excess v(C) − x(C) over proper coalitions. */
  excess: number;
  efficiencyGap: number;
  blocking: { coalition: string[]; value: number; allocated: number; excess: number }[];
}

/** Check the core: no coalition can do better by breaking away. */
export function coreStability(
  players: string[],
  characteristic: (coalition: string[]) => number,
  allocation: Record<string, number>,
): CoreCheck {
  const n = players.length;
  if (n === 0) throw new Error('core check needs at least one player');
  const full = (1 << n) - 1;
  const blocking: CoreCheck['blocking'] = [];
  let excess = Number.NEGATIVE_INFINITY;
  for (let mask = 1; mask < full; mask++) {
    const coalition = players.filter((_, index) => mask & (1 << index));
    const value = characteristic(coalition);
    const allocated = coalition.reduce((sum, player) => sum + (allocation[player] ?? 0), 0);
    const difference = value - allocated;
    excess = Math.max(excess, difference);
    if (difference > 1e-9) blocking.push({ coalition, value, allocated, excess: difference });
  }
  blocking.sort(
    (a, b) => b.excess - a.excess || a.coalition.length - b.coalition.length || a.coalition.join(',').localeCompare(b.coalition.join(',')),
  );
  const total = players.reduce((sum, player) => sum + (allocation[player] ?? 0), 0);
  return {
    stable: blocking.length === 0,
    excess: Number.isFinite(excess) ? excess : 0,
    efficiencyGap: characteristic(players) - total,
    blocking,
  };
}

function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const n = matrix.length;
  if (n === 0 || matrix.some((row) => row.length !== n) || rhs.length !== n) {
    throw new Error('linear system must be square');
  }
  const work = matrix.map((row, index) => [...row, rhs[index]]);
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) {
      if (Math.abs(work[row][column]) > Math.abs(work[pivot][column])) pivot = row;
    }
    if (Math.abs(work[pivot][column]) < 1e-12) return null;
    [work[column], work[pivot]] = [work[pivot], work[column]];
    const divisor = work[column][column];
    for (let j = column; j <= n; j++) work[column][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === column) continue;
      const factor = work[row][column];
      if (factor === 0) continue;
      for (let j = column; j <= n; j++) work[row][j] -= factor * work[column][j];
    }
  }
  return work.map((row) => row[n]);
}

function* combinations(items: number[], k: number): Generator<number[]> {
  if (k === 0) {
    yield [];
    return;
  }
  if (items.length < k) return;
  const [first, ...rest] = items;
  for (const tail of combinations(rest, k - 1)) yield [first, ...tail];
  yield* combinations(rest, k);
}

function lexicographicallyLess(a: number[], b: number[]): boolean {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    if (a[i] < b[i] - 1e-9) return true;
    if (a[i] > b[i] + 1e-9) return false;
  }
  return false;
}

/**
 * Exact nucleolus for up to four players by lexicographic vertex enumeration.
 *
 * Stage 1 solves the least core: every vertex of
 *   { x : Σx = v(N), x(C) + ε = v(C) for n tight C, x_i ≥ v({i}) }
 * is enumerated and the largest feasible ε is kept. Stage 2 fixes ε and
 * enumerates the vertices of the optimal face, choosing the allocation whose
 * sorted excess vector is lexicographically smallest - the nucleolus.
 */
export function nucleolus(
  players: string[],
  characteristic: (coalition: string[]) => number,
): Record<string, number> | null {
  const n = players.length;
  if (n < 2) throw new Error('nucleolus needs at least two players');
  if (n > 4) throw new Error('exact nucleolus is capped at four players');
  if (new Set(players).size !== n) throw new Error('nucleolus players must be unique');
  const size = 1 << n;
  const values = new Float64Array(size);
  for (let mask = 0; mask < size; mask++) {
    const coalition = players.filter((_, index) => mask & (1 << index));
    const value = characteristic(coalition);
    if (!Number.isFinite(value)) throw new Error('characteristic function must be finite');
    values[mask] = value;
  }
  const full = size - 1;
  const proper = Array.from({ length: full - 1 }, (_, index) => index + 1);
  const allocatedIn = (x: number[], mask: number): number =>
    x.reduce((sum, value, index) => ((mask & (1 << index)) ? sum + value : sum), 0);
  const efficiencyRow = (): number[] => [...new Array<number>(n).fill(1)];
  const efficiencyWithEpsilon = (): number[] => [...new Array<number>(n).fill(1), 0];

  let bestEpsilon = Number.NEGATIVE_INFINITY;
  let vertices: number[][] = [];
  for (const tight of combinations(proper, n)) {
    const matrix = [efficiencyWithEpsilon()];
    const rhs = [values[full]];
    for (const mask of tight) {
      const row = new Array<number>(n + 1).fill(0);
      for (let index = 0; index < n; index++) if (mask & (1 << index)) row[index] = 1;
      row[n] = 1;
      matrix.push(row);
      rhs.push(values[mask]);
    }
    const solution = solveLinear(matrix, rhs);
    if (!solution) continue;
    const x = solution.slice(0, n);
    const epsilon = solution[n];
    if (x.some((value, index) => value < values[1 << index] - 1e-7)) continue;
    if (proper.some((mask) => allocatedIn(x, mask) + epsilon < values[mask] - 1e-7)) continue;
    if (epsilon > bestEpsilon + 1e-9) {
      bestEpsilon = epsilon;
      vertices = [solution];
    } else if (Math.abs(epsilon - bestEpsilon) <= 1e-9) {
      vertices.push(solution);
    }
  }
  if (vertices.length === 0) return null;

  const tightMasks = new Set<number>();
  for (const vertex of vertices) {
    const x = vertex.slice(0, n);
    for (const mask of proper) {
      if (Math.abs(allocatedIn(x, mask) + bestEpsilon - values[mask]) <= 1e-6) tightMasks.add(mask);
    }
  }
  const tight = [...tightMasks].sort((a, b) => a - b);

  let best: { x: number[]; excess: number[] } | null = null;
  for (const active of combinations(tight, n - 1)) {
    const matrix = [efficiencyRow()];
    const rhs = [values[full]];
    for (const mask of active) {
      const row = new Array<number>(n).fill(0);
      for (let index = 0; index < n; index++) if (mask & (1 << index)) row[index] = 1;
      matrix.push(row);
      rhs.push(values[mask] - bestEpsilon);
    }
    const solution = solveLinear(matrix, rhs);
    if (!solution) continue;
    if (solution.some((value, index) => value < values[1 << index] - 1e-6)) continue;
    const excess = proper.map((mask) => values[mask] - allocatedIn(solution, mask)).sort((a, b) => b - a);
    if (excess[0] > bestEpsilon + 1e-6) continue;
    if (!best || lexicographicallyLess(excess, best.excess)) best = { x: solution, excess };
  }
  if (!best) return null;
  return Object.fromEntries(players.map((player, index) => [player, (best as { x: number[] }).x[index]]));
}

/** Characteristic function induced by the treaty terms. */
export function coalitionCharacteristic(input: DiplomacyInput): (coalition: string[]) => number {
  const leverage = resolveLeverage(input.leverage);
  const index = new Map(input.factions.map((faction, position) => [faction.id, position]));
  const byId = new Map(input.factions.map((faction) => [faction.id, faction]));
  const count = input.factions.length;
  return (coalition) => {
    if (coalition.length === 0) return 0;
    let best = 0;
    for (const term of input.terms) {
      let total = 0;
      for (const id of coalition) {
        const faction = byId.get(id);
        if (!faction) continue;
        total += termPayoff(faction, term, leverage, index.get(id) as number, count);
      }
      best = Math.max(best, total);
    }
    return best;
  };
}

export const BARGAINING_EQUATIONS = {
  nash: 'argmax_{u∈F, u≥d} (u_A − d_A)(u_B − d_B)',
  weightedNash: 'argmax_{u∈F, u≥d} Π_i (u_i − d_i)^{α_i}',
  kalai: '(u_A − d_A)/(max_A − d_A) = (u_B − d_B)/(max_B − d_B)',
  threshold: 'τ = 0.6 + 0.35·max(0, pressure) + 0.4·(1 − supply) + 0.15·min(1, bottlenecks/6) − 0.25·resolve',
  stability: 'stable ⇔ ∀m ∈ C: u_m ≥ d_m + τ_m',
  asymmetry: 'pressure_i = casualtyAsymmetry · direction_i',
  shapley: 'φ_i = Σ_{S⊆N\\{i}} |S|!(n−|S|−1)!/n! · (v(S∪i) − v(S))',
  core: 'x(C) ≥ v(C) for every C ⊆ N',
  nucleolus: 'lex min (v(C) − x(C))_{C⊆N}',
} as const;
