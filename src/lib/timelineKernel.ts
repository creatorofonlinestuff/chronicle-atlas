/**
 * Cross-language timeline kernel helpers.
 *
 * The same contracts are implemented in rust-timeline/src/lib.rs (Rust),
 * tests/python/test_timeline_kernel.py (Python) and
 * go-tests/timeline_kernel_test.go (Go), pinned by
 * tests/fixtures/timeline_kernel.json.
 */
import { lodImportance } from './wasmTimeline';

export interface KernelEdge {
  from: string;
  to: string;
  weight: number;
}

export interface LodEventInput {
  years: readonly number[];
  lons: readonly number[];
  lats: readonly number[];
  importance: readonly number[];
}

/**
 * Zoom-adaptive LOD filter shared with Rust (`lod_visible`), Python and Go:
 * events at exactly `year` inside the bbox whose importance passes the zoom
 * threshold.
 */
export function lodVisible(
  events: LodEventInput,
  year: number,
  bbox: readonly [number, number, number, number],
  zoom: number,
): number[] {
  const count = Math.min(
    events.years.length,
    events.lons.length,
    events.lats.length,
    events.importance.length,
  );
  const required = lodImportance(zoom);
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const loLon = Math.min(minLon, maxLon);
  const hiLon = Math.max(minLon, maxLon);
  const loLat = Math.min(minLat, maxLat);
  const hiLat = Math.max(minLat, maxLat);
  const out: number[] = [];
  for (let index = 0; index < count; index += 1) {
    if (events.importance[index] < required) continue;
    if (events.years[index] !== year) continue;
    if (events.lons[index] < loLon || events.lons[index] > hiLon) continue;
    if (events.lats[index] < loLat || events.lats[index] > hiLat) continue;
    out.push(index);
  }
  return out;
}

/**
 * Elapsed years between two historical years.
 *
 * Historical year numbering has no year 0: 1 BCE is -1 and 1 CE is +1, so a
 * span that crosses the era boundary loses one year (-1 to +1 is 1 year,
 * -44 to +14 is 57). Year 0 is rejected as invalid input rather than silently
 * treated as astronomical numbering. Returns null for invalid input.
 */
export function elapsedYears(a: number, b: number): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a === 0 || b === 0) return null;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return hi - lo - (lo < 0 && hi > 0 ? 1 : 0);
}

/** Great-circle distance in km on a sphere of radius 6371 km. */
export function haversineKm(
  from: readonly [number, number],
  to: readonly [number, number],
): number {
  const radius = 6371;
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(to[1] - from[1]);
  const dLon = rad(to[0] - from[0]);
  const lat1 = rad(from[1]);
  const lat2 = rad(to[1]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Dijkstra over non-negative weighted directed edges. Ties are broken by the
 * lexicographically smallest node id so every language returns the same path.
 * Returns null when the target is unreachable or an edge is invalid.
 */
export function weightedShortestPath(
  nodes: readonly string[],
  edges: readonly KernelEdge[],
  from: string,
  to: string,
): { distance: number; path: string[] } | null {
  if (!nodes.includes(from) || !nodes.includes(to)) return null;
  const known = new Set(nodes);
  const usable = edges.filter((edge) => known.has(edge.from) && known.has(edge.to));
  if (usable.some((edge) => !Number.isFinite(edge.weight) || edge.weight < 0)) return null;
  const distance = new Map<string, number>(nodes.map((id) => [id, Number.POSITIVE_INFINITY]));
  distance.set(from, 0);
  const previous = new Map<string, string>();
  const visited = new Set<string>();
  while (visited.size < nodes.length) {
    let current: string | null = null;
    for (const id of nodes) {
      if (visited.has(id)) continue;
      const d = distance.get(id) ?? Number.POSITIVE_INFINITY;
      if (!Number.isFinite(d)) continue;
      if (current === null || d < (distance.get(current) ?? Number.POSITIVE_INFINITY) || (d === distance.get(current) && id < current)) {
        current = id;
      }
    }
    if (current === null) break;
    if (current === to) break;
    visited.add(current);
    for (const edge of usable) {
      if (edge.from !== current) continue;
      const candidate = (distance.get(current) ?? 0) + edge.weight;
      if (candidate < (distance.get(edge.to) ?? Number.POSITIVE_INFINITY)) {
        distance.set(edge.to, candidate);
        previous.set(edge.to, current);
      }
    }
  }
  const total = distance.get(to) ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(total)) return null;
  const path: string[] = [to];
  let cursor = to;
  while (cursor !== from) {
    const step = previous.get(cursor);
    if (step === undefined) return null;
    path.unshift(step);
    cursor = step;
  }
  return { distance: total, path };
}

/** First directed cycle reachable from `start`, as a closed path, or null. */
export function causalCycle(
  nodes: readonly string[],
  edges: readonly KernelEdge[],
  start: string,
): string[] | null {
  const known = new Set(nodes);
  if (!known.has(start)) return null;
  const usable = edges.filter((edge) => known.has(edge.from) && known.has(edge.to));
  const stack: string[] = [];
  const onStack = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string): string[] | null => {
    stack.push(id);
    onStack.add(id);
    for (const edge of usable) {
      if (edge.from !== id) continue;
      if (onStack.has(edge.to)) {
        const cycle = [...stack.slice(stack.indexOf(edge.to)), edge.to];
        stack.pop();
        onStack.delete(id);
        return cycle;
      }
      if (done.has(edge.to)) continue;
      const found = visit(edge.to);
      if (found) {
        stack.pop();
        onStack.delete(id);
        return found;
      }
    }
    stack.pop();
    onStack.delete(id);
    done.add(id);
    return null;
  };
  return visit(start);
}

/**
 * Nodes reachable from `origin` on the undirected projection, in the input
 * node order. Mirrors `reachable_ids` in Rust, Python and Go.
 */
export function reachableIds(
  nodes: readonly string[],
  edges: readonly KernelEdge[],
  origin: string,
): string[] {
  const known = new Set(nodes);
  if (!known.has(origin)) return [];
  const adjacency = new Map<string, Set<string>>(nodes.map((node) => [node, new Set<string>()]));
  for (const edge of edges) {
    if (!known.has(edge.from) || !known.has(edge.to)) continue;
    adjacency.get(edge.from)?.add(edge.to);
    adjacency.get(edge.to)?.add(edge.from);
  }
  const seen = new Set<string>([origin]);
  const queue: string[] = [origin];
  while (queue.length) {
    const current = queue.shift() as string;
    for (const next of [...(adjacency.get(current) ?? [])].sort()) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return nodes.filter((node) => seen.has(node));
}

/**
 * Component-size product when severing one edge disconnects its endpoints,
 * or 0 when the edge is absent or redundant. Mirrors the other three runtimes.
 */
export function edgeCriticality(
  nodes: readonly string[],
  edges: readonly KernelEdge[],
  from: string,
  to: string,
): number {
  const known = new Set(nodes);
  if (!known.has(from) || !known.has(to) || from === to) return 0;
  let removed = false;
  const kept = edges.filter((edge) => {
    if (removed) return true;
    const match = (edge.from === from && edge.to === to) || (edge.from === to && edge.to === from);
    if (!match) return true;
    removed = true;
    return false;
  });
  if (!removed) return 0;
  const fromSide = reachableIds(nodes, kept, from);
  const toSide = reachableIds(nodes, kept, to);
  if (toSide.includes(from)) return 0;
  return fromSide.length * toSide.length;
}
