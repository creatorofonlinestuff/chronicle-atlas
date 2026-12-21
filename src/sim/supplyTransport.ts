/**
 * Entropic optimal transport for supply allocation.
 *
 * Solves the matrix-scaling problem
 *   min_{P ∈ U(r,c)} <C, P> - ε H(P)
 * with Sinkhorn-Knopp iterations u ← r / (K v), v ← c / (Kᵀ u), K = exp(-C/ε).
 *
 * The problem is balanced with a dummy "unmet demand" row and a dummy
 * "surplus" column, so depots can be short of, or exceed, sector demand
 * without breaking the marginals. Row sums of the real plan never exceed the
 * depot rations; every sector receives delivered + unmet = demand exactly.
 *
 * The same algorithm is mirrored in api/py/counterfactual.py as
 * `sinkhorn_transport`; keep the two in step.
 */

import type { Corridor, CorridorMode, Hub, HubKind, Scenario } from '../data/types';
import { dinic, type FlowEdge } from '../lib/graph/maxFlow';
import { applyInterdiction as applyEdgeInterdiction, interdictNetwork, type InterdictionAsset } from '../lib/graph/networkInterdiction';
import { haversineKm } from '../lib/geo';

export interface TransportProblem {
  /** Depot rations (rows), non-negative. */
  supply: number[];
  /** Sector requirements (columns), non-negative. */
  demand: number[];
  /** Interdiction cost matrix, supply.length x demand.length. */
  cost: number[][];
  /** Entropic regularisation; defaults to a quarter of the mean cost. */
  epsilon?: number;
  iterations?: number;
  tolerance?: number;
  /** Cost of leaving demand unmet; defaults above the observed cost range. */
  unmetPenalty?: number;
  /**
   * Sinkhorn over-relaxation in [1, 1.95]. The fixed point is unchanged; values
   * above 1 accelerate convergence (default 1 = canonical Sinkhorn).
   */
  relaxation?: number;
}

export interface TransportResult {
  /** Real depot x sector allocation. */
  plan: number[][];
  rowSums: number[];
  colSums: number[];
  unmet: number[];
  surplus: number[];
  transportCost: number;
  sectorCost: number[];
  entropy: number;
  objective: number;
  epsilon: number;
  iterations: number;
  converged: boolean;
  rowError: number;
  colError: number;
  totalSupply: number;
  totalDemand: number;
}

export type SupplySeverity = 'critical' | 'strained' | 'ok';

export interface SupplyAlert {
  sector: number;
  demand: number;
  delivered: number;
  unmet: number;
  satisfaction: number;
  averageCost: number;
  severity: SupplySeverity;
  reason: string;
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

function validate(problem: TransportProblem): void {
  const { supply, demand, cost } = problem;
  if (supply.length === 0 || demand.length === 0) throw new Error('transport needs at least one depot and sector');
  if (cost.length !== supply.length) throw new Error('cost must have one row per depot');
  cost.forEach((row, index) => {
    if (row.length !== demand.length) throw new Error(`cost row ${index} must have one entry per sector`);
    for (const value of row) if (!Number.isFinite(value)) throw new Error('cost entries must be finite');
  });
  if (supply.some((value) => !Number.isFinite(value) || value < 0)) throw new Error('supply must be non-negative');
  if (demand.some((value) => !Number.isFinite(value) || value < 0)) throw new Error('demand must be non-negative');
  if (supply.reduce((sum, value) => sum + value, 0) <= 0) throw new Error('supply must carry positive mass');
  if (demand.reduce((sum, value) => sum + value, 0) <= 0) throw new Error('demand must carry positive mass');
}

/** Sinkhorn-Knopp entropic optimal transport with unmet/surplus balancing. */
export function sinkhornTransport(problem: TransportProblem): TransportResult {
  validate(problem);
  const rows = problem.supply.length;
  const cols = problem.demand.length;
  const totalSupply = problem.supply.reduce((sum, value) => sum + value, 0);
  const totalDemand = problem.demand.reduce((sum, value) => sum + value, 0);

  let minCost = Number.POSITIVE_INFINITY;
  let maxCost = Number.NEGATIVE_INFINITY;
  let costSum = 0;
  for (const row of problem.cost) {
    for (const value of row) {
      minCost = Math.min(minCost, value);
      maxCost = Math.max(maxCost, value);
      costSum += value;
    }
  }
  const meanCost = costSum / (rows * cols);
  const epsilon = Math.max(1e-9, problem.epsilon ?? Math.max(1e-6, meanCost * 0.25));
  const iterations = Math.max(1, Math.floor(problem.iterations ?? 240));
  const tolerance = Math.max(1e-12, problem.tolerance ?? 1e-9);
  const unmetPenalty = Math.max(0, problem.unmetPenalty ?? maxCost + (maxCost - minCost) + 1);
  const omega = clamp(problem.relaxation ?? 1, 1, 1.95);
  const relaxed = (previous: number, target: number): number => {
    if (omega === 1) return target;
    if (target <= 0) return 0;
    if (previous <= 0) return target;
    return Math.pow(previous, 1 - omega) * Math.pow(target, omega);
  };

  // Balanced extended problem: extra row for unmet demand, extra column for surplus.
  const extRows = rows + 1;
  const extCols = cols + 1;
  const supplyExt = new Float64Array(extRows);
  const demandExt = new Float64Array(extCols);
  problem.supply.forEach((value, index) => (supplyExt[index] = value));
  problem.demand.forEach((value, index) => (demandExt[index] = value));
  supplyExt[rows] = Math.max(0, totalDemand - totalSupply);
  demandExt[cols] = Math.max(0, totalSupply - totalDemand);
  const totalBalanced = totalSupply + supplyExt[rows];
  if (totalBalanced <= 0) throw new Error('balanced transport mass must be positive');

  const kernel = new Float64Array(extRows * extCols);
  const shift = minCost;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      kernel[i * extCols + j] = Math.exp(-clamp((problem.cost[i][j] - shift) / epsilon, 0, 700));
    }
    kernel[i * extCols + cols] = 1;
  }
  for (let j = 0; j < cols; j++) kernel[rows * extCols + j] = Math.exp(-clamp((unmetPenalty - shift) / epsilon, 0, 700));
  kernel[rows * extCols + cols] = 1;

  const u = new Float64Array(extRows).fill(1);
  const v = new Float64Array(extCols).fill(1);
  let converged = false;
  let usedIterations = 0;
  let rowError = Number.POSITIVE_INFINITY;
  let colError = Number.POSITIVE_INFINITY;
  // Marginal error is only audited periodically: v already enforces the column
  // marginals exactly, so the row residual is the convergence signal and the
  // extra pass would double the inner-loop cost.
  const checkEvery = 8;

  for (let iteration = 0; iteration < iterations; iteration++) {
    usedIterations = iteration + 1;
    // u_i = r_i / (K v)_i
    for (let i = 0, base = 0; i < extRows; i++) {
      let denominator = 0;
      for (let j = 0; j < extCols; j++, base++) denominator += kernel[base] * v[j];
      u[i] = relaxed(u[i], denominator > 1e-300 ? supplyExt[i] / denominator : 0);
    }
    // v_j = c_j / (Kᵀ u)_j
    for (let j = 0; j < extCols; j++) {
      let denominator = 0;
      for (let i = 0, cursor = j; i < extRows; i++, cursor += extCols) denominator += kernel[cursor] * u[i];
      v[j] = relaxed(v[j], denominator > 1e-300 ? demandExt[j] / denominator : 0);
    }
    if (usedIterations % checkEvery !== 0 && usedIterations !== iterations) continue;
    // After the v update the column marginals hold by construction; only the
    // row residual can drift, so that is the convergence signal.
    rowError = 0;
    for (let i = 0, base = 0; i < extRows; i++) {
      let rowSum = 0;
      for (let j = 0; j < extCols; j++, base++) rowSum += u[i] * kernel[base] * v[j];
      const error = Math.abs(rowSum - supplyExt[i]);
      if (error > rowError) rowError = error;
    }
    if (rowError <= tolerance) {
      converged = true;
      break;
    }
  }
  colError = 0;
  for (let j = 0; j < extCols; j++) {
    let colSum = 0;
    for (let i = 0, cursor = j; i < extRows; i++, cursor += extCols) colSum += kernel[cursor] * u[i] * v[j];
    colError = Math.max(colError, Math.abs(colSum - demandExt[j]));
  }

  const plan: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  const rowSums = new Array<number>(rows).fill(0);
  const colSums = new Array<number>(cols).fill(0);
  const unmet = new Array<number>(cols).fill(0);
  const surplus = new Array<number>(rows).fill(0);
  let totalReal = 0;
  let transportCost = 0;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const value = Math.max(0, u[i] * kernel[i * extCols + j] * v[j]);
      plan[i][j] = value;
      rowSums[i] += value;
      colSums[j] += value;
      totalReal += value;
      transportCost += value * problem.cost[i][j];
    }
    surplus[i] = Math.max(0, u[i] * kernel[i * extCols + cols] * v[cols]);
  }
  for (let j = 0; j < cols; j++) unmet[j] = Math.max(0, u[rows] * kernel[rows * extCols + j] * v[j]);

  const sectorCost = colSums.map((delivered, j) => {
    if (delivered <= 1e-12) return 0;
    let weighted = 0;
    for (let i = 0; i < rows; i++) weighted += plan[i][j] * problem.cost[i][j];
    return weighted / delivered;
  });

  let entropy = 0;
  if (totalReal > 0) {
    for (const row of plan) {
      for (const value of row) {
        if (value <= 1e-15) continue;
        const p = value / totalReal;
        entropy -= p * Math.log(p);
      }
    }
  }
  const objective = transportCost - epsilon * entropy;

  return {
    plan,
    rowSums,
    colSums,
    unmet,
    surplus,
    transportCost,
    sectorCost,
    entropy,
    objective,
    epsilon,
    iterations: usedIterations,
    converged,
    rowError,
    colError,
    totalSupply,
    totalDemand,
  };
}

/** Sectors that are starved or forced onto interdicted (expensive) routes. */
export function supplyAlerts(result: TransportResult, threshold = 0.85): SupplyAlert[] {
  const meanCost =
    result.sectorCost.filter((value) => value > 0).reduce((sum, value) => sum + value, 0) /
    Math.max(1, result.sectorCost.filter((value) => value > 0).length);
  const alerts: SupplyAlert[] = [];
  result.colSums.forEach((delivered, sector) => {
    const unmet = result.unmet[sector] ?? 0;
    const demand = delivered + unmet;
    if (demand <= 1e-12) return;
    const satisfaction = delivered / demand;
    const averageCost = result.sectorCost[sector];
    let severity: SupplySeverity = 'ok';
    let reason = 'supplied';
    if (satisfaction < 0.5) {
      severity = 'critical';
      reason = 'depot rations cannot cover demand';
    } else if (satisfaction < threshold) {
      severity = 'strained';
      reason = 'partial coverage';
    } else if (averageCost > meanCost * 1.6 && meanCost > 0) {
      severity = 'strained';
      reason = 'interdicted route raises delivered cost';
    }
    if (severity !== 'ok') {
      alerts.push({
        sector,
        demand,
        delivered,
        unmet,
        satisfaction,
        averageCost,
        severity,
        reason,
      });
    }
  });
  return alerts.sort(
    (a, b) =>
      (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1) ||
      a.satisfaction - b.satisfaction ||
      a.sector - b.sector,
  );
}

/** Copy a cost matrix with extra interdiction cost on raided edges. */
export function applyInterdiction(
  cost: number[][],
  spikes: { from: number; to: number; cost: number }[],
): number[][] {
  const next = cost.map((row) => [...row]);
  for (const spike of spikes) {
    if (spike.from < 0 || spike.from >= next.length) continue;
    if (spike.to < 0 || spike.to >= next[spike.from].length) continue;
    if (!Number.isFinite(spike.cost) || spike.cost <= 0) continue;
    next[spike.from][spike.to] += spike.cost;
    if (spike.from !== spike.to && next[spike.to]?.[spike.from] !== undefined) {
      next[spike.to][spike.from] += spike.cost * 0.8;
    }
  }
  return next;
}

export interface SupplyFlow {
  corridorId: string;
  from: string;
  to: string;
  volume: number;
}

export interface ScenarioSupplyProblem {
  problem: TransportProblem;
  depotIds: string[];
  sectorIds: string[];
}

const DEFAULT_DEPOT_KINDS: HubKind[] = ['capital', 'port'];
const DEFAULT_SECTOR_KINDS: HubKind[] = ['fort', 'city', 'shrine'];

/** Terrain friction per corridor mode and a global capacity multiplier. */
export interface TerrainOptions {
  modeFriction?: Partial<Record<CorridorMode, number>>;
  capacityScale?: number;
  /** Per-corridor anisotropy multiplier from a friction tensor. */
  corridorFriction?: Record<string, number>;
}

export function corridorEdgeCost(corridor: Corridor, raided: boolean, terrain: TerrainOptions = {}): number {
  const friction = Math.max(0.05, terrain.modeFriction?.[corridor.mode] ?? 1);
  const anisotropy = Math.max(0.05, terrain.corridorFriction?.[corridor.id] ?? 1);
  const capacity = Math.max(1, corridor.capacity * Math.max(0.05, terrain.capacityScale ?? 1));
  const base = (corridor.lengthKm / capacity) * friction * anisotropy + corridor.tariff * 40 + 1;
  return raided ? base * 2.5 + 30 : base;
}

/** Dijkstra over the corridor graph; returns hub ids on the cheapest path. */
export function shortestSupplyPath(
  scenario: Pick<Scenario, 'hubs' | 'corridors'>,
  fromId: string,
  toId: string,
  raided: Set<string> = new Set(),
  terrain: TerrainOptions = {},
): string[] {
  if (fromId === toId) return [fromId];
  const hubIds = new Set(scenario.hubs.map((hub) => hub.id));
  if (!hubIds.has(fromId) || !hubIds.has(toId)) return [];
  const adjacency = new Map<string, { to: string; cost: number }[]>();
  for (const corridor of scenario.corridors) {
    if (!hubIds.has(corridor.from) || !hubIds.has(corridor.to) || corridor.from === corridor.to) continue;
    const cost = corridorEdgeCost(corridor, raided.has(corridor.id), terrain);
    if (!adjacency.has(corridor.from)) adjacency.set(corridor.from, []);
    if (!adjacency.has(corridor.to)) adjacency.set(corridor.to, []);
    adjacency.get(corridor.from)?.push({ to: corridor.to, cost });
    adjacency.get(corridor.to)?.push({ to: corridor.from, cost });
  }
  const distance = new Map<string, number>([[fromId, 0]]);
  const previous = new Map<string, string>();
  const visited = new Set<string>();
  while (visited.size < hubIds.size) {
    let current: string | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const [id, value] of distance) {
      if (!visited.has(id) && value < best) {
        best = value;
        current = id;
      }
    }
    if (!current || current === toId) break;
    visited.add(current);
    for (const edge of adjacency.get(current) ?? []) {
      const candidate = best + edge.cost;
      if (candidate < (distance.get(edge.to) ?? Number.POSITIVE_INFINITY)) {
        distance.set(edge.to, candidate);
        previous.set(edge.to, current);
      }
    }
  }
  if (!distance.has(toId)) return [];
  const path = [toId];
  let cursor = toId;
  while (cursor !== fromId) {
    const parent = previous.get(cursor);
    if (!parent) return [];
    path.push(parent);
    cursor = parent;
  }
  return path.reverse();
}

export interface SupplyProblemOptions extends TerrainOptions {
  depotKinds?: HubKind[];
  sectorKinds?: HubKind[];
  raidedCorridors?: Iterable<string>;
}

/**
 * Build a depot/sector transport problem from a scenario: capitals and ports
 * are depots, forts/cities/shrines are sectors, and corridor distance over
 * capacity plus tariff forms the interdiction cost.
 */
export function supplyProblemFromScenario(
  scenario: Scenario,
  options: SupplyProblemOptions = {},
): ScenarioSupplyProblem {
  const depotKinds = options.depotKinds ?? DEFAULT_DEPOT_KINDS;
  const sectorKinds = options.sectorKinds ?? DEFAULT_SECTOR_KINDS;
  let depots = scenario.hubs.filter((hub) => hub.kind && depotKinds.includes(hub.kind));
  if (depots.length === 0) depots = [...scenario.hubs].sort((a, b) => b.baseWealth - a.baseWealth).slice(0, 2);
  const depotIds = new Set(depots.map((hub) => hub.id));
  let sectors = scenario.hubs.filter((hub) => !depotIds.has(hub.id) && hub.kind && sectorKinds.includes(hub.kind));
  if (sectors.length === 0) sectors = scenario.hubs.filter((hub) => !depotIds.has(hub.id));
  if (sectors.length === 0) sectors = [scenario.hubs[0]];
  const raided = new Set(options.raidedCorridors ?? []);

  const cost = depots.map((depot) =>
    sectors.map((sector) => {
      const path = shortestSupplyPath(scenario, depot.id, sector.id, raided, options);
      if (path.length < 2) return haversineKm(depot, sector) * 0.25 + 400;
      let total = 0;
      for (let i = 0; i + 1 < path.length; i++) {
        const from = path[i];
        const to = path[i + 1];
        const corridor = scenario.corridors.find(
          (item) => (item.from === from && item.to === to) || (item.from === to && item.to === from),
        );
        if (corridor) total += corridorEdgeCost(corridor, raided.has(corridor.id), options);
      }
      return total;
    }),
  );

  return {
    problem: {
      supply: depots.map((hub) => Math.max(5, hub.baseWealth * 2 + hub.basePop * 0.02)),
      demand: sectors.map((hub) => Math.max(8, hub.basePop * 0.18 + hub.baseWealth * 0.4)),
      cost,
    },
    depotIds: depots.map((hub) => hub.id),
    sectorIds: sectors.map((hub) => hub.id),
  };
}

/** Route a transport plan along cheapest paths and aggregate flow per corridor. */
export function planSupplyFlows(
  scenario: Pick<Scenario, 'hubs' | 'corridors'>,
  result: TransportResult,
  depotIds: string[],
  sectorIds: string[],
  raided: Set<string> = new Set(),
  terrain: TerrainOptions = {},
): SupplyFlow[] {
  const corridorByPair = new Map<string, Corridor>();
  for (const corridor of scenario.corridors) {
    corridorByPair.set(`${corridor.from}|${corridor.to}`, corridor);
    corridorByPair.set(`${corridor.to}|${corridor.from}`, corridor);
  }
  const volumes = new Map<string, SupplyFlow>();
  result.plan.forEach((row, i) => {
    row.forEach((volume, j) => {
      if (volume <= 1e-6) return;
      const path = shortestSupplyPath(scenario, depotIds[i], sectorIds[j], raided, terrain);
      for (let step = 0; step + 1 < path.length; step++) {
        const corridor = corridorByPair.get(`${path[step]}|${path[step + 1]}`);
        if (!corridor) continue;
        const existing = volumes.get(corridor.id);
        if (existing) existing.volume += volume;
        else {
          volumes.set(corridor.id, {
            corridorId: corridor.id,
            from: corridor.from,
            to: corridor.to,
            volume,
          });
        }
      }
    });
  });
  return [...volumes.values()].sort((a, b) => b.volume - a.volume || a.corridorId.localeCompare(b.corridorId));
}

export interface SupplyReportOptions extends SupplyProblemOptions {
  relaxation?: number;
}

export interface SupplyReport {
  result: TransportResult;
  depotIds: string[];
  sectorIds: string[];
  alerts: SupplyAlert[];
  flows: SupplyFlow[];
  network: SupplyNetworkDiagnostics;
}

export interface SupplyNetworkDiagnostics {
  maxFlow: number;
  /** Max flow divided by total sector demand, in [0, 1]. */
  throughput: number;
  minCutCapacity: number;
  minCutCorridorIds: string[];
  cutDepotIds: string[];
  cutSectorIds: string[];
}

/** Capacitated theater network shared by the min-cut and interdiction desks. */
export interface SupplyFlowNetwork {
  nodeIds: string[];
  source: number;
  sink: number;
  edges: FlowEdge[];
  corridorEdges: { edge: number; corridorId: string }[];
  depotEdges: { edge: number; hubId: string }[];
  sectorEdges: { edge: number; hubId: string }[];
}

export function supplyFlowNetwork(
  scenario: Pick<Scenario, 'hubs' | 'corridors'>,
  depotIds: string[],
  sectorIds: string[],
  supply: number[],
  demand: number[],
): SupplyFlowNetwork {
  const nodeIds = [...new Set([...scenario.hubs.map((hub) => hub.id), ...depotIds, ...sectorIds])];
  const index = new Map(nodeIds.map((id, position) => [id, position]));
  const source = nodeIds.length;
  const sink = nodeIds.length + 1;
  const edges: FlowEdge[] = [];
  const corridorEdges: { edge: number; corridorId: string }[] = [];
  const depotEdges: { edge: number; hubId: string }[] = [];
  const sectorEdges: { edge: number; hubId: string }[] = [];

  depotIds.forEach((id, position) => {
    const node = index.get(id);
    if (node === undefined) return;
    edges.push({ from: source, to: node, capacity: Math.max(0, supply[position] ?? 0) });
    depotEdges.push({ edge: edges.length - 1, hubId: id });
  });
  for (const corridor of scenario.corridors) {
    const from = index.get(corridor.from);
    const to = index.get(corridor.to);
    if (from === undefined || to === undefined || from === to) continue;
    edges.push({ from, to, capacity: corridor.capacity });
    corridorEdges.push({ edge: edges.length - 1, corridorId: corridor.id });
    edges.push({ from: to, to: from, capacity: corridor.capacity });
    corridorEdges.push({ edge: edges.length - 1, corridorId: corridor.id });
  }
  sectorIds.forEach((id, position) => {
    const node = index.get(id);
    if (node === undefined) return;
    edges.push({ from: node, to: sink, capacity: Math.max(0, demand[position] ?? 0) });
    sectorEdges.push({ edge: edges.length - 1, hubId: id });
  });

  return { nodeIds, source, sink, edges, corridorEdges, depotEdges, sectorEdges };
}

/**
 * Dinic max-flow / min-cut across the supply network: source → depots →
 * corridor edges → sectors → sink. The min cut names the corridors (or
 * depot/sector connections) that cap throughput.
 */
export function supplyNetworkDiagnostics(
  scenario: Pick<Scenario, 'hubs' | 'corridors'>,
  depotIds: string[],
  sectorIds: string[],
  supply: number[],
  demand: number[],
): SupplyNetworkDiagnostics {
  const network = supplyFlowNetwork(scenario, depotIds, sectorIds, supply, demand);
  const result = dinic(network.nodeIds.length + 2, network.edges, network.source, network.sink);
  const cut = new Set(result.minCutEdges);
  const totalDemand = demand.reduce((sum, value) => sum + Math.max(0, value), 0);
  return {
    maxFlow: result.maxFlow,
    throughput: totalDemand > 0 ? Math.min(1, result.maxFlow / totalDemand) : 0,
    minCutCapacity: result.minCutCapacity,
    minCutCorridorIds: [
      ...new Set(network.corridorEdges.filter((entry) => cut.has(entry.edge)).map((entry) => entry.corridorId)),
    ],
    cutDepotIds: network.depotEdges.filter((entry) => cut.has(entry.edge)).map((entry) => entry.hubId),
    cutSectorIds: network.sectorEdges.filter((entry) => cut.has(entry.edge)).map((entry) => entry.hubId),
  };
}

export interface SupplyInterdictionReport {
  baselineMaxFlow: number;
  residualMaxFlow: number;
  reduction: number;
  reductionFraction: number;
  budget: number;
  budgetUsed: number;
  optimal: boolean;
  evaluations: number;
  interdictedCorridorIds: string[];
  /** Corridors still crossing the residual min cut after the raid. */
  remainingCutCorridorIds: string[];
}

/**
 * Naval/air interdiction desk: the leader blockades whole corridors (both
 * directions at one cost) and the defender re-routes. The result is the
 * Stackelberg equilibrium found by the exact interdiction solver.
 */
export function supplyInterdictionReport(
  scenario: Pick<Scenario, 'hubs' | 'corridors'>,
  depotIds: string[],
  sectorIds: string[],
  supply: number[],
  demand: number[],
  budget = 2,
  maxEvaluations = 4000,
): SupplyInterdictionReport {
  const network = supplyFlowNetwork(scenario, depotIds, sectorIds, supply, demand);
  const corridorAssets: InterdictionAsset[] = [];
  for (const entry of network.corridorEdges) {
    let asset = corridorAssets.find((item) => item.id === entry.corridorId);
    if (!asset) {
      asset = { id: entry.corridorId, edges: [], cost: 1 };
      corridorAssets.push(asset);
    }
    asset.edges.push(entry.edge);
  }
  const result = interdictNetwork(network.nodeIds.length + 2, network.edges, network.source, network.sink, {
    budget,
    assets: corridorAssets,
    maxEvaluations,
  });
  const residual = dinic(
    network.nodeIds.length + 2,
    applyEdgeInterdiction(network.edges, corridorAssets, result.selectedAssets),
    network.source,
    network.sink,
  );
  const cut = new Set(residual.minCutEdges);
  return {
    baselineMaxFlow: result.baselineMaxFlow,
    residualMaxFlow: result.residualMaxFlow,
    reduction: result.reduction,
    reductionFraction: result.reductionFraction,
    budget,
    budgetUsed: result.budgetUsed,
    optimal: result.optimal,
    evaluations: result.evaluations,
    interdictedCorridorIds: result.selected,
    remainingCutCorridorIds: [
      ...new Set(network.corridorEdges.filter((entry) => cut.has(entry.edge)).map((entry) => entry.corridorId)),
    ],
  };
}

/** One-shot supply picture for the UI: allocation, alerts and routed flows. */
export function supplyReport(scenario: Scenario, options: SupplyReportOptions = {}): SupplyReport {
  const { problem, depotIds, sectorIds } = supplyProblemFromScenario(scenario, options);
  const result = sinkhornTransport({ ...problem, relaxation: options.relaxation ?? 1.6 });
  const raided = new Set(options.raidedCorridors ?? []);
  return {
    result,
    depotIds,
    sectorIds,
    alerts: supplyAlerts(result),
    flows: planSupplyFlows(scenario, result, depotIds, sectorIds, raided, options),
    network: supplyNetworkDiagnostics(scenario, depotIds, sectorIds, problem.supply, problem.demand),
  };
}

/** Human-readable hub label for a depot/sector index. */
export function hubLabel(hubs: Hub[], id: string): string {
  return hubs.find((hub) => hub.id === id)?.name ?? id;
}

export const SUPPLY_EQUATIONS = {
  sinkhorn: 'u = r / (K v), v = c / (Kᵀ u), K = exp(-C/ε)',
  objective: 'min_{P∈U(r,c)} <C,P> - ε H(P)',
  marginals: 'Σ_j P_ij = r_i, Σ_i P_ij = c_j',
  balance: 'P_ext = [[P, surplus], [unmet, 0]]',
} as const;
