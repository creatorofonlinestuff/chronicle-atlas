/**
 * Max-flow / min-cut over capacitated directed graphs.
 *
 * Both Dinic's blocking-flow algorithm and Edmonds-Karp (BFS augmenting
 * paths) are implemented so the min-cut bottleneck report can be checked
 * against two independent algorithms. The min cut is recovered from the
 * residual reachability set after the flow is maximal.
 *
 * The Go engine `api/go/hydro-rail-flow.go` solves the same class of problem
 * with Dinic's algorithm on the serverless path.
 */

export interface FlowEdge {
  from: number;
  to: number;
  capacity: number;
}

export type FlowAlgorithm = 'dinic' | 'edmonds-karp';

export interface MaxFlowResult {
  algorithm: FlowAlgorithm;
  maxFlow: number;
  /** Flow on each input edge, in input order. */
  edgeFlows: number[];
  /** Indices of the input edges crossing the minimum cut. */
  minCutEdges: number[];
  minCutCapacity: number;
  /** Nodes reachable from the source in the residual graph. */
  sourceSide: number[];
  sinkSide: number[];
  augmentations: number;
}

interface ResidualEdge {
  to: number;
  rev: number;
  capacity: number;
}

function validate(nodeCount: number, edges: FlowEdge[], source: number, sink: number): void {
  if (!Number.isInteger(nodeCount) || nodeCount <= 0) throw new Error('max-flow needs a positive node count');
  if (!Number.isInteger(source) || source < 0 || source >= nodeCount) throw new Error('source is out of range');
  if (!Number.isInteger(sink) || sink < 0 || sink >= nodeCount) throw new Error('sink is out of range');
  if (source === sink) throw new Error('source and sink must differ');
  edges.forEach((edge, index) => {
    if (!Number.isInteger(edge.from) || edge.from < 0 || edge.from >= nodeCount) {
      throw new Error(`edge ${index} has an out-of-range source`);
    }
    if (!Number.isInteger(edge.to) || edge.to < 0 || edge.to >= nodeCount) {
      throw new Error(`edge ${index} has an out-of-range target`);
    }
    if (!Number.isFinite(edge.capacity) || edge.capacity < 0) {
      throw new Error(`edge ${index} has an invalid capacity`);
    }
  });
}

interface Network {
  residual: ResidualEdge[][];
  forward: ResidualEdge[];
}

function buildNetwork(nodeCount: number, edges: FlowEdge[]): Network {
  const residual: ResidualEdge[][] = Array.from({ length: nodeCount }, () => []);
  const forward: ResidualEdge[] = [];
  edges.forEach((edge) => {
    const a: ResidualEdge = { to: edge.to, rev: residual[edge.to].length, capacity: edge.capacity };
    const b: ResidualEdge = { to: edge.from, rev: residual[edge.from].length, capacity: 0 };
    residual[edge.from].push(a);
    residual[edge.to].push(b);
    forward.push(a);
  });
  return { residual, forward };
}

function residualReachability(residual: ResidualEdge[][], source: number): boolean[] {
  const seen = new Array<boolean>(residual.length).fill(false);
  seen[source] = true;
  const queue = [source];
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head];
    for (const edge of residual[node]) {
      if (edge.capacity > 1e-12 && !seen[edge.to]) {
        seen[edge.to] = true;
        queue.push(edge.to);
      }
    }
  }
  return seen;
}

function finish(
  algorithm: FlowAlgorithm,
  nodeCount: number,
  edges: FlowEdge[],
  network: Network,
  maxFlow: number,
  augmentations: number,
  source: number,
): MaxFlowResult {
  const reachable = residualReachability(network.residual, source);
  const sourceSide: number[] = [];
  const sinkSide: number[] = [];
  for (let node = 0; node < nodeCount; node++) (reachable[node] ? sourceSide : sinkSide).push(node);
  const edgeFlows = network.forward.map((edge, index) => Math.max(0, edges[index].capacity - edge.capacity));
  const minCutEdges = edges.flatMap((edge, index) =>
    reachable[edge.from] && !reachable[edge.to] && edge.capacity > 0 ? [index] : [],
  );
  const minCutCapacity = minCutEdges.reduce((sum, index) => sum + edges[index].capacity, 0);
  return {
    algorithm,
    maxFlow,
    edgeFlows,
    minCutEdges,
    minCutCapacity,
    sourceSide,
    sinkSide,
    augmentations,
  };
}

/** Dinic's blocking-flow max flow. */
export function dinic(nodeCount: number, edges: FlowEdge[], source: number, sink: number): MaxFlowResult {
  validate(nodeCount, edges, source, sink);
  const network = buildNetwork(nodeCount, edges);
  const { residual } = network;
  const level = new Int32Array(nodeCount);
  const cursor = new Int32Array(nodeCount);
  let maxFlow = 0;
  let augmentations = 0;

  const bfs = (): boolean => {
    level.fill(-1);
    level[source] = 0;
    const queue = [source];
    for (let head = 0; head < queue.length; head++) {
      const node = queue[head];
      for (const edge of residual[node]) {
        if (edge.capacity > 1e-12 && level[edge.to] < 0) {
          level[edge.to] = level[node] + 1;
          queue.push(edge.to);
        }
      }
    }
    return level[sink] >= 0;
  };

  const dfs = (node: number, pushed: number): number => {
    if (node === sink) return pushed;
    for (; cursor[node] < residual[node].length; cursor[node]++) {
      const edge = residual[node][cursor[node]];
      if (edge.capacity <= 1e-12 || level[edge.to] !== level[node] + 1) continue;
      const sent = dfs(edge.to, Math.min(pushed, edge.capacity));
      if (sent > 1e-12) {
        edge.capacity -= sent;
        residual[edge.to][edge.rev].capacity += sent;
        return sent;
      }
    }
    return 0;
  };

  while (bfs()) {
    cursor.fill(0);
    for (;;) {
      const pushed = dfs(source, Number.POSITIVE_INFINITY);
      if (pushed <= 1e-12) break;
      maxFlow += pushed;
      augmentations++;
    }
  }
  return finish('dinic', nodeCount, edges, network, maxFlow, augmentations, source);
}

/** Edmonds-Karp: shortest augmenting path by BFS. */
export function edmondsKarp(nodeCount: number, edges: FlowEdge[], source: number, sink: number): MaxFlowResult {
  validate(nodeCount, edges, source, sink);
  const network = buildNetwork(nodeCount, edges);
  const { residual } = network;
  let maxFlow = 0;
  let augmentations = 0;

  for (;;) {
    const parentNode = new Int32Array(nodeCount).fill(-1);
    const parentEdge = new Int32Array(nodeCount).fill(-1);
    parentNode[source] = source;
    const queue = [source];
    for (let head = 0; head < queue.length && parentNode[sink] < 0; head++) {
      const node = queue[head];
      for (let index = 0; index < residual[node].length; index++) {
        const edge = residual[node][index];
        if (edge.capacity > 1e-12 && parentNode[edge.to] < 0) {
          parentNode[edge.to] = node;
          parentEdge[edge.to] = index;
          queue.push(edge.to);
        }
      }
    }
    if (parentNode[sink] < 0) break;
    let bottleneck = Number.POSITIVE_INFINITY;
    for (let node = sink; node !== source; node = parentNode[node]) {
      bottleneck = Math.min(bottleneck, residual[parentNode[node]][parentEdge[node]].capacity);
    }
    for (let node = sink; node !== source; node = parentNode[node]) {
      const edge = residual[parentNode[node]][parentEdge[node]];
      edge.capacity -= bottleneck;
      residual[edge.to][edge.rev].capacity += bottleneck;
    }
    maxFlow += bottleneck;
    augmentations++;
  }
  return finish('edmonds-karp', nodeCount, edges, network, maxFlow, augmentations, source);
}
