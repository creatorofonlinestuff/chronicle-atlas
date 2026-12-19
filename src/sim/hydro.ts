import type { Gauge, Scenario } from '../data/types';
import { GAUGE_FACTOR, MONSOON_FACTOR, type Monsoon } from './econ';

export interface HydroEdge {
  id: string;
  from: string;
  to: string;
  capacity: number;
  kind: 'rail' | 'canal' | 'river';
}

export interface HydroNetwork {
  sources: { id: string; supply: number }[];
  sinks: { id: string; demand: number }[];
  edges: HydroEdge[];
}

export interface HydroResult {
  maxFlow: number;
  totalSupply: number;
  totalDemand: number;
  unmet: Record<string, number>;
  edgeFlow: Record<string, number>;
  conserved: boolean;
  saturated: string[];
}

interface Arc {
  to: number;
  rev: number;
  cap: number;
  original: number;
  edgeId?: string;
}

class Dinic {
  private graph: Arc[][] = [];
  private nodeIndex = new Map<string, number>();
  private names: string[] = [];

  node(id: string): number {
    let idx = this.nodeIndex.get(id);
    if (idx === undefined) {
      idx = this.names.length;
      this.nodeIndex.set(id, idx);
      this.names.push(id);
      this.graph.push([]);
    }
    return idx;
  }

  addEdge(from: string, to: string, cap: number, edgeId?: string): void {
    const u = this.node(from);
    const v = this.node(to);
    const forward: Arc = { to: v, rev: this.graph[v].length, cap, original: cap, edgeId };
    const backward: Arc = { to: u, rev: this.graph[u].length, cap: 0, original: 0, edgeId };
    this.graph[u].push(forward);
    this.graph[v].push(backward);
  }

  maxFlow(source: string, sink: string): {
    flow: number;
    edgeFlow: Record<string, number>;
    saturated: string[];
    imbalance: Record<string, number>;
  } {
    const s = this.node(source);
    const t = this.node(sink);
    let flow = 0;
    const level = new Array<number>(this.graph.length).fill(-1);
    const iter = new Array<number>(this.graph.length).fill(0);
    const bfs = (): boolean => {
      level.fill(-1);
      level[s] = 0;
      const queue = [s];
      for (let qi = 0; qi < queue.length; qi++) {
        const u = queue[qi];
        for (const a of this.graph[u]) {
          if (a.cap > 0 && level[a.to] < 0) {
            level[a.to] = level[u] + 1;
            queue.push(a.to);
          }
        }
      }
      return level[t] >= 0;
    };
    const dfs = (u: number, pushed: number): number => {
      if (u === t) return pushed;
      for (; iter[u] < this.graph[u].length; iter[u]++) {
        const a = this.graph[u][iter[u]];
        if (a.cap <= 0 || level[a.to] !== level[u] + 1) continue;
        const d = dfs(a.to, Math.min(pushed, a.cap));
        if (d > 0) {
          a.cap -= d;
          this.graph[a.to][a.rev].cap += d;
          return d;
        }
      }
      return 0;
    };
    while (bfs()) {
      iter.fill(0);
      let pushed = dfs(s, Infinity);
      while (pushed > 0) {
        flow += pushed;
        pushed = dfs(s, Infinity);
      }
    }
    const edgeFlow: Record<string, number> = {};
    const saturated: string[] = [];
    const imbalance: Record<string, number> = {};
    this.graph.forEach((arcs, u) => {
      for (const a of arcs) {
        if (a.original <= 0) continue;
        const used = a.original - a.cap;
        const fromName = this.names[u];
        const toName = this.names[a.to];
        imbalance[fromName] = (imbalance[fromName] ?? 0) - used;
        imbalance[toName] = (imbalance[toName] ?? 0) + used;
        if (a.edgeId) {
          edgeFlow[a.edgeId] = (edgeFlow[a.edgeId] ?? 0) + used;
          if (used >= a.original - 1e-9) saturated.push(a.edgeId);
        }
      }
    });
    return { flow, edgeFlow, saturated: [...new Set(saturated)], imbalance };
  }
}

export function solveHydro(network: HydroNetwork): HydroResult {
  const dinic = new Dinic();
  const SUPER_SOURCE = '__source__';
  const SUPER_SINK = '__sink__';
  for (const src of network.sources) {
    dinic.addEdge(SUPER_SOURCE, src.id, src.supply);
  }
  for (const sink of network.sinks) {
    dinic.addEdge(sink.id, SUPER_SINK, sink.demand);
  }
  for (const edge of network.edges) {
    dinic.addEdge(edge.from, edge.to, edge.capacity, edge.id);
    dinic.addEdge(edge.to, edge.from, edge.capacity, edge.id);
  }
  const { flow, edgeFlow, saturated, imbalance } = dinic.maxFlow(SUPER_SOURCE, SUPER_SINK);
  const totalSupply = network.sources.reduce((s, x) => s + x.supply, 0);
  const totalDemand = network.sinks.reduce((s, x) => s + x.demand, 0);
  const conserved = Object.entries(imbalance).every(
    ([node, value]) =>
      node === SUPER_SOURCE || node === SUPER_SINK || Math.abs(value) < 1e-6,
  );
  const unmet: Record<string, number> = {};
  const deliveredShare = totalDemand > 0 ? flow / totalDemand : 1;
  for (const sink of network.sinks) {
    unmet[sink.id] = Math.max(0, sink.demand * (1 - deliveredShare));
  }
  return {
    maxFlow: flow,
    totalSupply,
    totalDemand,
    unmet,
    edgeFlow,
    conserved,
    saturated,
  };
}

export interface HydroOptions {
  monsoon?: Monsoon;
  dams?: string[];
  gauge?: Gauge | 'auto';
}

export function buildHydroNetwork(scenario: Scenario, opts: HydroOptions = {}): HydroNetwork {
  const monsoon = opts.monsoon ?? 'normal';
  const monsoonFactor = MONSOON_FACTOR[monsoon];
  const dams = new Set(opts.dams ?? []);
  const gauge = opts.gauge ?? 'auto';
  const sources = scenario.basins.map((b) => ({
    id: `basin:${b.id}`,
    supply: b.supply * b.rainfall * monsoonFactor * (1 + (dams.has(b.id) ? 0.3 : 0)),
  }));
  const provinceIds = new Set<string>();
  for (const b of scenario.basins) for (const p of b.provinces) provinceIds.add(p);
  const hubById = new Map(scenario.hubs.map((h) => [h.id, h]));
  const sinks = [...provinceIds]
    .filter((id) => hubById.has(id))
    .map((id) => {
      const h = hubById.get(id)!;
      return { id: `prov:${id}`, demand: 8 + h.basePop / 50 };
    });
  const edges: HydroEdge[] = [];
  for (const b of scenario.basins) {
    for (const p of b.provinces) {
      if (!hubById.has(p)) continue;
      edges.push({
        id: `canal:${b.id}:${p}`,
        from: `basin:${b.id}`,
        to: `prov:${p}`,
        capacity: 18 + (dams.has(b.id) ? 16 : 0),
        kind: 'canal',
      });
    }
  }
  for (const c of scenario.corridors) {
    if (!hubById.has(c.from) || !hubById.has(c.to)) continue;
    let cap = c.capacity * 0.55;
    if (c.mode === 'rail') {
      cap *= gauge === 'auto' ? (c.gauge ? GAUGE_FACTOR[c.gauge] : 1) : GAUGE_FACTOR[gauge];
    }
    if (c.mode === 'river' || c.mode === 'canal') cap *= monsoonFactor;
    edges.push({
      id: `link:${c.id}`,
      from: `prov:${c.from}`,
      to: `prov:${c.to}`,
      capacity: cap,
      kind: c.mode === 'river' ? 'river' : c.mode === 'rail' ? 'rail' : 'canal',
    });
  }
  return { sources, sinks, edges };
}
