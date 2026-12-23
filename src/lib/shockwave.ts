/**
 * Damped temporal shockwave propagation across the causal graph.
 *
 * A shock starts at seed events with impulse I0 and travels forward in time.
 * Each hop multiplies the amplitude by the edge-type transmission weight and
 * an exponential temporal attenuation exp(-lambda * dt), where dt is the
 * no-year-zero elapsed span (at least one year). The dominant path to each node
 * is the highest-amplitude path, which is what the ripple inspector shows.
 */
import type { CausalEdgeType, CausalGraph } from './causalGraph';
import { elapsedYears } from './timelineKernel';

export const DEFAULT_TRANSMISSION: Record<CausalEdgeType, number> = {
  TRIGGERED: 1,
  SUZERAINTY_SHIFT: 0.8,
  TRADE_LINKED: 0.5,
  PRECEDED_BY: 0.6,
  PARALLEL_DEVELOPMENT: 0.25,
};

export interface ShockwaveOptions {
  seeds: readonly string[];
  impulse: number;
  attenuation: number;
  transmission?: Partial<Record<CausalEdgeType, number>>;
  /** Optional horizon: drop arrivals more than this many years after the seed. */
  maxYears?: number;
}

export interface ShockwaveArrival {
  id: string;
  year: number;
  amplitude: number;
  /** Dominant causal path from the seed, inclusive. */
  path: string[];
  edgeTypes: CausalEdgeType[];
}

export interface ShockwaveResult {
  arrivals: ShockwaveArrival[];
  byId: Map<string, ShockwaveArrival>;
  /** Seed year used for the horizon, if any seed resolved. */
  originYear: number | null;
}

const FLOOR = 1e-9;

/**
 * Time-indexed, damped propagation over directed edges. Forward-in-time only:
 * an edge to an earlier event is not traversed (a shock cannot precede itself).
 */
export function propagateShockwave(graph: CausalGraph, options: ShockwaveOptions): ShockwaveResult {
  const byNode = new Map(graph.nodes.map((node) => [node.id, node]));
  const transmission = { ...DEFAULT_TRANSMISSION, ...(options.transmission ?? {}) };
  const lambda = Number.isFinite(options.attenuation) ? Math.max(0, options.attenuation) : 0;
  const impulse = Number.isFinite(options.impulse) ? options.impulse : 1;
  const best = new Map<string, ShockwaveArrival>();
  let originYear: number | null = null;
  for (const seed of options.seeds) {
    const node = byNode.get(seed);
    if (!node) continue;
    originYear = originYear === null ? node.year : Math.min(originYear, node.year);
    const existing = best.get(seed);
    if (!existing || impulse > existing.amplitude) {
      best.set(seed, { id: seed, year: node.year, amplitude: impulse, path: [seed], edgeTypes: [] });
    }
  }
  const edges = graph.edges.filter((edge) => byNode.has(edge.from) && byNode.has(edge.to));
  // Bellman-style relaxation: bounded by the node count, deterministic edge order.
  for (let round = 0; round < byNode.size; round += 1) {
    let changed = false;
    for (const edge of edges) {
      const source = best.get(edge.from);
      if (!source) continue;
      const from = byNode.get(edge.from);
      const to = byNode.get(edge.to);
      if (!from || !to || to.year < from.year) continue;
      const span = Math.max(1, elapsedYears(from.year, to.year) ?? 1);
      if (options.maxYears !== undefined && originYear !== null && to.year - originYear > options.maxYears) {
        continue;
      }
      const weight = transmission[edge.type] ?? 1;
      const amplitude = source.amplitude * weight * Math.exp(-lambda * span);
      if (!Number.isFinite(amplitude) || amplitude <= FLOOR) continue;
      const existing = best.get(edge.to);
      if (existing && existing.amplitude >= amplitude - 1e-12) continue;
      best.set(edge.to, {
        id: edge.to,
        year: to.year,
        amplitude,
        path: [...source.path, edge.to],
        edgeTypes: [...source.edgeTypes, edge.type],
      });
      changed = true;
    }
    if (!changed) break;
  }
  const arrivals = [...best.values()].sort((a, b) => a.year - b.year || a.id.localeCompare(b.id));
  return { arrivals, byId: best, originYear };
}

/**
 * Saturating superposition of independent shock amplitudes:
 * A_net = 1 - prod(1 - A_k). Inputs are clamped to [0, 1] so the combined
 * amplitude can never exceed certainty (1.0), while two half-strength shocks
 * interfere to 0.75 rather than merely adding.
 */
export function combineAmplitudes(amplitudes: readonly number[]): number {
  let remaining = 1;
  for (const value of amplitudes) {
    const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    remaining *= 1 - clamped;
  }
  return 1 - remaining;
}

export interface ShockwaveSource {
  seeds: readonly string[];
  impulse: number;
  /** Overrides the top-level attenuation for this source. */
  attenuation?: number;
  transmission?: Partial<Record<CausalEdgeType, number>>;
  /**
   * Staggered launch: the source waits this many years, losing
   * exp(-lambda * delayYears) amplitude before it propagates.
   */
  delayYears?: number;
}

export interface MultiShockwaveOptions {
  sources: readonly ShockwaveSource[];
  attenuation: number;
  transmission?: Partial<Record<CausalEdgeType, number>>;
  maxYears?: number;
}

export interface MultiShockwaveArrival {
  id: string;
  year: number;
  /** Saturating superposition of every source's contribution. */
  amplitude: number;
  /** Per-source amplitude, in source order; 0 means the source missed it. */
  contributions: number[];
  /** Dominant causal path from the primary source, inclusive. */
  path: string[];
  /** Index of the strongest contributing source. */
  primary: number;
  /** Other contributing sources, strongest first. */
  secondary: number[];
}

export interface MultiShockwaveResult {
  arrivals: MultiShockwaveArrival[];
  byId: Map<string, MultiShockwaveArrival>;
  originYear: number | null;
}

/**
 * Correlated multi-origin shockwaves. Each source propagates independently
 * with its own attenuation / transmission / delay, then arrivals at the same
 * event interfere through the saturating superposition above. The primary
 * path is the strongest contribution; ties keep the earliest source index.
 */
export function propagateMultiShockwave(
  graph: CausalGraph,
  options: MultiShockwaveOptions,
): MultiShockwaveResult {
  const contributionsById = new Map<string, number[]>();
  const paths: (ShockwaveArrival | undefined)[][] = [];
  let originYear: number | null = null;
  options.sources.forEach((source, sourceIndex) => {
    const lambda = Number.isFinite(source.attenuation ?? options.attenuation)
      ? Math.max(0, source.attenuation ?? options.attenuation)
      : 0;
    const delay = Number.isFinite(source.delayYears) ? Math.max(0, source.delayYears ?? 0) : 0;
    const delayFactor = Math.exp(-lambda * delay);
    const result = propagateShockwave(graph, {
      seeds: source.seeds,
      impulse: source.impulse,
      attenuation: lambda,
      transmission: source.transmission ?? options.transmission,
      maxYears: options.maxYears,
    });
    if (result.originYear !== null) {
      originYear = originYear === null ? result.originYear : Math.min(originYear, result.originYear);
    }
    const bySource: (ShockwaveArrival | undefined)[] = [];
    for (const arrival of result.arrivals) {
      const scaled = arrival.amplitude * delayFactor;
      if (!Number.isFinite(scaled) || scaled <= FLOOR) continue;
      bySource.push({ ...arrival, amplitude: scaled });
      const contributions = contributionsById.get(arrival.id) ?? [];
      while (contributions.length < sourceIndex) contributions.push(0);
      contributions[sourceIndex] = scaled;
      contributionsById.set(arrival.id, contributions);
    }
    paths.push(bySource);
  });
  const nodeYear = new Map(graph.nodes.map((node) => [node.id, node.year]));
  const byId = new Map<string, MultiShockwaveArrival>();
  for (const [id, contributions] of contributionsById) {
    while (contributions.length < options.sources.length) contributions.push(0);
    const amplitude = combineAmplitudes(contributions);
    let primary = -1;
    for (let index = 0; index < contributions.length; index += 1) {
      if (contributions[index] <= FLOOR) continue;
      if (primary < 0 || contributions[index] > contributions[primary] + 1e-12) primary = index;
    }
    if (primary < 0) continue;
    const secondary = contributions
      .map((value, index) => ({ value, index }))
      .filter((entry) => entry.index !== primary && entry.value > FLOOR)
      .sort((a, b) => b.value - a.value || a.index - b.index)
      .map((entry) => entry.index);
    const path = paths[primary].find((arrival) => arrival?.id === id)?.path ?? [id];
    byId.set(id, {
      id,
      year: nodeYear.get(id) ?? 0,
      amplitude,
      contributions: [...contributions],
      path,
      primary,
      secondary,
    });
  }
  const arrivals = [...byId.values()].sort((a, b) => a.year - b.year || a.id.localeCompare(b.id));
  return { arrivals, byId, originYear };
}

/** Same propagation restricted to the graph left after counterfactual severing. */
export function propagateAfterSevering(
  graph: CausalGraph,
  severedKeys: ReadonlySet<string>,
  options: ShockwaveOptions,
): ShockwaveResult {
  return propagateShockwave(
    {
      nodes: graph.nodes,
      edges: graph.edges.filter(
        (edge) => !severedKeys.has(`${edge.type}:${edge.from}->${edge.to}`),
      ),
    },
    options,
  );
}
