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

export type BargainMethod = 'nash' | 'kalai-smorodinsky';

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
  thresholds: Record<string, number>;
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

  return {
    outcomes,
    recommended: outcomes[0] ?? null,
    leverage,
    nash: nashBargaining(pairFrontier, pairDisagreement),
    kalaiSmorodinsky: kalaiSmorodinsky(pairFrontier, pairDisagreement),
    thresholds,
    evaluated: outcomes.length,
  };
}

export const BARGAINING_EQUATIONS = {
  nash: 'argmax_{u∈F, u≥d} (u_A − d_A)(u_B − d_B)',
  kalai: '(u_A − d_A)/(max_A − d_A) = (u_B − d_B)/(max_B − d_B)',
  threshold: 'τ = 0.6 + 0.35·max(0, pressure) + 0.4·(1 − supply) + 0.15·min(1, bottlenecks/6) − 0.25·resolve',
  stability: 'stable ⇔ ∀m ∈ C: u_m ≥ d_m + τ_m',
  asymmetry: 'pressure_i = casualtyAsymmetry · direction_i',
} as const;
