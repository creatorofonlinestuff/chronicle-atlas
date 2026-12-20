import type { CorridorMode } from '../data/types';
import { haversineKm } from '../lib/geo';
import { MONSOON_FACTOR } from './econ';
import { mulberry32 } from './hash';
import type { ModelContext } from './models';

// ---------- 1 · Sinkhorn-Knopp entropic optimal transport ----------

export interface SinkhornResult {
  transport: number[][];
  cost: number;
  imbalance: number;
  iterations: number;
  u: number[];
  v: number[];
}

export function sinkhornKnopp(
  supply: number[],
  demand: number[],
  cost: number[][],
  epsilon = 0.5,
  iterations = 300,
  tolerance = 1e-12,
): SinkhornResult {
  const n = supply.length;
  const m = demand.length;
  const totalSupply = supply.reduce((s, x) => s + Math.max(0, x), 0) || 1;
  const totalDemand = demand.reduce((s, x) => s + Math.max(0, x), 0) || 1;
  const a = supply.map((x) => Math.max(0, x) / totalSupply);
  const b = demand.map((x) => Math.max(0, x) / totalDemand);
  const K = cost.map((row) => row.map((c) => Math.exp(-Math.max(0, c) / Math.max(1e-9, epsilon))));
  const u = new Array<number>(n).fill(1);
  const v = new Array<number>(m).fill(1);
  let used = 0;
  let imbalance = Infinity;
  for (let iteration = 0; iteration < iterations; iteration++) {
    used = iteration + 1;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < m; j++) sum += K[i][j] * v[j];
      u[i] = a[i] / Math.max(1e-300, sum);
    }
    for (let j = 0; j < m; j++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += K[i][j] * u[i];
      v[j] = b[j] / Math.max(1e-300, sum);
    }
    imbalance = 0;
    for (let i = 0; i < n; i++) {
      let row = 0;
      for (let j = 0; j < m; j++) row += K[i][j] * u[i] * v[j];
      imbalance = Math.max(imbalance, Math.abs(row - a[i]));
    }
    for (let j = 0; j < m; j++) {
      let col = 0;
      for (let i = 0; i < n; i++) col += K[i][j] * u[i] * v[j];
      imbalance = Math.max(imbalance, Math.abs(col - b[j]));
    }
    if (imbalance < tolerance) break;
  }
  const transport = K.map((row, i) => row.map((k, j) => k * u[i] * v[j]));
  let total = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) total += transport[i][j] * Math.max(0, cost[i][j]);
  }
  return { transport, cost: total, imbalance, iterations: used, u, v };
}

// ---------- 2 · Gomory-Hu cut tree ----------

export interface WeightedLink {
  from: string;
  to: string;
  capacity: number;
}

export interface CutTreeEdge {
  from: string;
  to: string;
  cut: number;
}

export function edmondsKarp(
  nodes: string[],
  links: WeightedLink[],
  source: string,
  sink: string,
): { value: number; reachable: string[] } {
  const n = nodes.length;
  const index = new Map(nodes.map((id, i) => [id, i]));
  const s = index.get(source);
  const t = index.get(sink);
  if (s === undefined || t === undefined || s === t) return { value: 0, reachable: [] };
  const cap: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (const link of links) {
    const i = index.get(link.from);
    const j = index.get(link.to);
    if (i === undefined || j === undefined || i === j) continue;
    cap[i][j] += Math.max(0, link.capacity);
    cap[j][i] += Math.max(0, link.capacity);
  }
  let value = 0;
  for (;;) {
    const parent = new Array<number>(n).fill(-1);
    parent[s] = s;
    const queue = [s];
    for (let qi = 0; qi < queue.length && parent[t] === -1; qi++) {
      const u = queue[qi];
      for (let v = 0; v < n; v++) {
        if (parent[v] === -1 && cap[u][v] > 1e-12) {
          parent[v] = u;
          queue.push(v);
        }
      }
    }
    if (parent[t] === -1) break;
    let bottleneck = Infinity;
    for (let v = t; v !== s; v = parent[v]) bottleneck = Math.min(bottleneck, cap[parent[v]][v]);
    for (let v = t; v !== s; v = parent[v]) {
      cap[parent[v]][v] -= bottleneck;
      cap[v][parent[v]] += bottleneck;
    }
    value += bottleneck;
  }
  const seen = new Array<boolean>(n).fill(false);
  seen[s] = true;
  const queue = [s];
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi];
    for (let v = 0; v < n; v++) {
      if (!seen[v] && cap[u][v] > 1e-12) {
        seen[v] = true;
        queue.push(v);
      }
    }
  }
  return { value, reachable: nodes.filter((_, i) => seen[i]) };
}

export function gomoryHu(
  nodes: string[],
  links: WeightedLink[],
): { tree: CutTreeEdge[]; minCuts: Record<string, Record<string, number>> } {
  const n = nodes.length;
  const parent = new Array<number>(n).fill(0);
  const cut = new Array<number>(n).fill(0);
  for (let s = 1; s < n; s++) {
    const t = parent[s];
    const res = edmondsKarp(nodes, links, nodes[s], nodes[t]);
    cut[s] = res.value;
    const side = new Set(res.reachable);
    for (let i = s + 1; i < n; i++) {
      if (parent[i] === t && side.has(nodes[i])) parent[i] = s;
    }
    if (side.has(nodes[parent[t]])) {
      parent[s] = parent[t];
      parent[t] = s;
      cut[s] = cut[t];
      cut[t] = res.value;
    }
  }
  const tree: CutTreeEdge[] = [];
  const adjacency = new Map<string, { to: string; cut: number }[]>();
  for (let i = 1; i < n; i++) {
    const edge = { from: nodes[i], to: nodes[parent[i]], cut: cut[i] };
    tree.push(edge);
    (adjacency.get(edge.from) ?? adjacency.set(edge.from, []).get(edge.from)!).push({ to: edge.to, cut: edge.cut });
    (adjacency.get(edge.to) ?? adjacency.set(edge.to, []).get(edge.to)!).push({ to: edge.from, cut: edge.cut });
  }
  const minCuts: Record<string, Record<string, number>> = {};
  for (const source of nodes) {
    const result: Record<string, number> = {};
    const best = new Map<string, number>([[source, Infinity]]);
    const queue = [source];
    for (let qi = 0; qi < queue.length; qi++) {
      const u = queue[qi];
      for (const next of adjacency.get(u) ?? []) {
        const candidate = Math.min(best.get(u) ?? Infinity, next.cut);
        if (candidate > (best.get(next.to) ?? -1)) {
          best.set(next.to, candidate);
          queue.push(next.to);
        }
      }
    }
    for (const node of nodes) result[node] = node === source ? 0 : best.get(node) ?? 0;
    minCuts[source] = result;
  }
  return { tree, minCuts };
}

// ---------- 3 · Spectral Laplacian / Fiedler value ----------

export function jacobiEigenvaluesSymmetric(input: number[][], maxIterations = 120): number[] {
  const n = input.length;
  const a = input.map((row) => [...row]);
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-20) break;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const sign = theta >= 0 ? 1 : -1;
        const t = sign / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let i = 0; i < n; i++) {
          const aip = a[i][p];
          const aiq = a[i][q];
          a[i][p] = c * aip - s * aiq;
          a[i][q] = s * aip + c * aiq;
        }
        for (let j = 0; j < n; j++) {
          const apj = a[p][j];
          const aqj = a[q][j];
          a[p][j] = c * apj - s * aqj;
          a[q][j] = s * apj + c * aqj;
        }
      }
    }
  }
  return a.map((row, i) => row[i]);
}

export function fiedlerValue(weights: number[][]): { lambda2: number; eigenvalues: number[] } {
  const n = weights.length;
  if (n === 0) return { lambda2: 0, eigenvalues: [] };
  const degree = weights.map((row) => row.reduce((s, w) => s + Math.max(0, w), 0));
  const laplacian = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      if (i === j) return 1;
      if (degree[i] <= 0 || degree[j] <= 0) return 0;
      return -Math.max(0, weights[i][j]) / Math.sqrt(degree[i] * degree[j]);
    }),
  );
  const eigenvalues = jacobiEigenvaluesSymmetric(laplacian).sort((a, b) => a - b);
  const lambda2 = Math.max(0, eigenvalues[1] ?? 0);
  return { lambda2, eigenvalues };
}

// ---------- 4 · Katz and eigenvector centrality ----------

export function katzCentrality(
  weights: number[][],
  alphaRatio = 0.5,
  iterations = 200,
): { katz: number[]; eigenvector: number[]; lambdaMax: number } {
  const n = weights.length;
  let vector = new Array<number>(n).fill(1 / Math.sqrt(Math.max(1, n)));
  let lambda = 0;
  for (let iteration = 0; iteration < iterations; iteration++) {
    const next = weights.map((row) => row.reduce((s, w, j) => s + Math.max(0, w) * vector[j], 0));
    const norm = Math.sqrt(next.reduce((s, x) => s + x * x, 0));
    if (norm < 1e-12) break;
    lambda = norm;
    vector = next.map((x) => x / norm);
  }
  if (lambda === 0) {
    return { katz: new Array(n).fill(0), eigenvector: new Array(n).fill(0), lambdaMax: 0 };
  }
  const alpha = alphaRatio / lambda;
  let katz = new Array<number>(n).fill(1);
  for (let iteration = 0; iteration < iterations; iteration++) {
    katz = katz.map((_, i) =>
      1 + alpha * weights.reduce((s, row, j) => s + Math.max(0, row[i]) * katz[j], 0),
    );
  }
  const katzSum = katz.reduce((s, x) => s + x, 0) || 1;
  const eigenSum = vector.reduce((s, x) => s + Math.abs(x), 0) || 1;
  return {
    katz: katz.map((x) => x / katzSum),
    eigenvector: vector.map((x) => Math.abs(x) / eigenSum),
    lambdaMax: lambda,
  };
}

// ---------- 5 · RK4 arms race ----------

export function rk4Step(system: (state: number[]) => number[], state: number[], dt: number): number[] {
  const k1 = system(state);
  const k2 = system(state.map((x, i) => x + (dt / 2) * k1[i]));
  const k3 = system(state.map((x, i) => x + (dt / 2) * k2[i]));
  const k4 = system(state.map((x, i) => x + dt * k3[i]));
  return state.map((x, i) => x + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

export function rk4Trajectory(
  system: (state: number[]) => number[],
  initial: number[],
  dt: number,
  steps: number,
): number[][] {
  const out: number[][] = [[...initial]];
  let state = [...initial];
  for (let i = 0; i < steps; i++) {
    state = rk4Step(system, state, dt);
    out.push(state);
  }
  return out;
}

export function armsRaceRk4(
  p: { a: number; b: number; m: number; n: number; r: number; s: number },
  initial: [number, number] = [12, 8],
  dt = 0.05,
  steps = 240,
): { trajectory: [number, number][]; final: [number, number]; stable: boolean } {
  const system = ([x, y]: number[]) => [p.a * y - p.m * x + p.r, p.b * x - p.n * y + p.s];
  const raw = rk4Trajectory(system, initial, dt, steps);
  return {
    trajectory: raw.map(([x, y]) => [x, y]),
    final: [raw[raw.length - 1][0], raw[raw.length - 1][1]],
    stable: p.m * p.n > p.a * p.b,
  };
}

// ---------- 6 · Moran's I ----------

export function moransI(
  values: number[],
  points: [number, number][],
  bandwidthKm = 600,
): { i: number; expected: number; weightSum: number } {
  const n = values.length;
  const expected = -1 / Math.max(1, n - 1);
  if (n < 3) return { i: 0, expected, weightSum: 0 };
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const z = values.map((v) => v - mean);
  const denominator = z.reduce((s, v) => s + v * v, 0);
  if (denominator < 1e-12) return { i: 0, expected, weightSum: 0 };
  let weightSum = 0;
  let numerator = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d = haversineKm(
        { lon: points[i][0], lat: points[i][1] },
        { lon: points[j][0], lat: points[j][1] },
      );
      const w = Math.exp(-d / Math.max(1, bandwidthKm));
      weightSum += w;
      numerator += w * z[i] * z[j];
    }
  }
  if (weightSum < 1e-12) return { i: 0, expected, weightSum };
  return { i: (n / weightSum) * (numerator / denominator), expected, weightSum };
}

// ---------- 7 · Huff market capture ----------

export function huffProbabilities(
  origins: [number, number][],
  hubs: [number, number][],
  attractions: number[],
  alpha = 1,
  beta = 1.5,
): number[][] {
  return origins.map((o) => {
    const utilities = hubs.map((h, j) => {
      const distance = Math.max(1, haversineKm(
        { lon: o[0], lat: o[1] },
        { lon: h[0], lat: h[1] },
      ));
      return Math.pow(Math.max(1e-9, attractions[j]), alpha) * Math.pow(distance, -beta);
    });
    const total = utilities.reduce((s, u) => s + u, 0) || 1;
    return utilities.map((u) => u / total);
  });
}

// ---------- 8 · Cournot-Bertrand oligopoly ----------

export function cournotBertrand(p: {
  intercept: number;
  slope: number;
  costs: [number, number];
  tolls: [number, number];
  distances: [number, number];
}): {
  quantities: [number, number];
  price: number;
  profits: [number, number];
  tariffRevenue: number;
  bertrandPrice: number;
} {
  const a = p.intercept;
  const b = Math.max(1e-9, p.slope);
  const effectiveCosts: [number, number] = [
    p.costs[0] + p.tolls[0] * p.distances[0],
    p.costs[1] + p.tolls[1] * p.distances[1],
  ];
  let q1 = 0;
  let q2 = 0;
  for (let iteration = 0; iteration < 300; iteration++) {
    const next1 = Math.max(0, (a - effectiveCosts[0] - b * q2) / (2 * b));
    const next2 = Math.max(0, (a - effectiveCosts[1] - b * q1) / (2 * b));
    const delta = Math.abs(next1 - q1) + Math.abs(next2 - q2);
    q1 = next1;
    q2 = next2;
    if (delta < 1e-12) break;
  }
  const price = Math.max(0, a - b * (q1 + q2));
  return {
    quantities: [q1, q2],
    price,
    profits: [(price - effectiveCosts[0]) * q1, (price - effectiveCosts[1]) * q2],
    tariffRevenue: p.tolls[0] * p.distances[0] * q1 + p.tolls[1] * p.distances[1] * q2,
    bertrandPrice: (a + effectiveCosts[0] + effectiveCosts[1]) / 3,
  };
}

// ---------- 9 · Percolation ----------

export interface PercolationResult {
  pc: number;
  curve: { occupancy: number; giant: number }[];
  trials: number;
}

class UnionFind {
  private parent: number[];
  private size: number[];
  private max = 1;

  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
    this.size = new Array<number>(n).fill(1);
  }

  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }

  union(a: number, b: number): void {
    let ra = this.find(a);
    let rb = this.find(b);
    if (ra === rb) return;
    if (this.size[ra] < this.size[rb]) [ra, rb] = [rb, ra];
    this.parent[rb] = ra;
    this.size[ra] += this.size[rb];
    if (this.size[ra] > this.max) this.max = this.size[ra];
  }

  get largest(): number {
    return this.max;
  }
}

export function percolationThreshold(
  nodeCount: number,
  edges: { a: number; b: number }[],
  trials = 80,
  seed = 11,
  threshold = 0.5,
): PercolationResult {
  const rnd = mulberry32(seed);
  const steps = 20;
  const samples: number[] = [];
  const curve = new Array<number>(steps).fill(0);
  const m = edges.length;
  for (let trial = 0; trial < trials; trial++) {
    const order = Array.from({ length: m }, (_, i) => i);
    for (let i = m - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const uf = new UnionFind(nodeCount);
    let added = 0;
    let pc = 1;
    for (let k = 1; k <= steps; k++) {
      const target = Math.floor((k / steps) * m);
      while (added < target) {
        const edge = edges[order[added]];
        uf.union(edge.a, edge.b);
        added++;
      }
      const giant = uf.largest / nodeCount;
      curve[k - 1] += giant;
      if (pc === 1 && giant >= threshold) pc = k / steps;
    }
    samples.push(pc);
  }
  return {
    pc: samples.reduce((s, x) => s + x, 0) / Math.max(1, samples.length),
    curve: curve.map((g, i) => ({ occupancy: (i + 1) / steps, giant: g / Math.max(1, trials) })),
    trials,
  };
}

// ---------- 10 · Time-dependent A* / isochrones ----------

export interface TimeLink {
  to: string;
  hours: number;
}

const MODE_SPEED: Record<CorridorMode, number> = {
  road: 55,
  rail: 45,
  river: 18,
  sea: 24,
  canal: 12,
};

export function seasonalGraph(
  ctx: ModelContext,
  extra: Partial<Record<CorridorMode, number>> = {},
): Record<string, TimeLink[]> {
  const hubs = new Map(ctx.scenario.hubs.map((h) => [h.id, h]));
  const monsoonFactor = 1 / Math.max(0.3, MONSOON_FACTOR[ctx.monsoon]);
  const seasonal: Record<CorridorMode, number> = {
    road: 1,
    rail: 1,
    river: monsoonFactor,
    canal: monsoonFactor * 1.1,
    sea: 1,
  };
  const graph: Record<string, TimeLink[]> = {};
  for (const corridor of ctx.scenario.corridors) {
    const a = hubs.get(corridor.from);
    const b = hubs.get(corridor.to);
    if (!a || !b) continue;
    const mountain = a.lat > 32 || b.lat > 32 ? 1.25 : 1;
    const factor = seasonal[corridor.mode] * (extra[corridor.mode] ?? 1) * (corridor.mode === 'road' ? mountain : 1);
    const hours = (corridor.lengthKm / MODE_SPEED[corridor.mode]) * factor;
    (graph[corridor.from] ??= []).push({ to: corridor.to, hours });
    (graph[corridor.to] ??= []).push({ to: corridor.from, hours });
  }
  return graph;
}

export function dijkstraTimes(
  graph: Record<string, TimeLink[]>,
  source: string,
): Record<string, number> {
  const dist: Record<string, number> = { [source]: 0 };
  const settled = new Set<string>();
  const queue = new Set<string>([source]);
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
    settled.add(current);
    for (const link of graph[current] ?? []) {
      if (settled.has(link.to)) continue;
      const next = best + link.hours;
      if (next < (dist[link.to] ?? Infinity) - 1e-12) {
        dist[link.to] = next;
        queue.add(link.to);
      }
    }
  }
  return dist;
}

export function aStar(
  graph: Record<string, TimeLink[]>,
  source: string,
  target: string,
  heuristic: (node: string) => number,
): { path: string[]; cost: number } | null {
  if (source === target) return { path: [source], cost: 0 };
  if (!graph[source] || !graph[target]) return null;
  const gScore: Record<string, number> = { [source]: 0 };
  const cameFrom: Record<string, string> = {};
  const open = new Set<string>([source]);
  const closed = new Set<string>();
  while (open.size > 0) {
    let current: string | null = null;
    let best = Infinity;
    for (const node of open) {
      const score = (gScore[node] ?? Infinity) + heuristic(node);
      if (score < best) {
        best = score;
        current = node;
      }
    }
    if (current === null) break;
    if (current === target) {
      const path = [target];
      let node = target;
      while (node !== source) {
        node = cameFrom[node];
        path.unshift(node);
      }
      return { path, cost: gScore[target] };
    }
    open.delete(current);
    closed.add(current);
    for (const link of graph[current] ?? []) {
      if (closed.has(link.to)) continue;
      const tentative = (gScore[current] ?? 0) + link.hours;
      if (tentative < (gScore[link.to] ?? Infinity) - 1e-12) {
        gScore[link.to] = tentative;
        cameFrom[link.to] = current;
        open.add(link.to);
      }
    }
  }
  return null;
}
