import { describe, expect, it } from 'vitest';
import fixture from '../../tests/fixtures/timeline_kernel.json';
import {
  causalCycle,
  edgeCriticality,
  elapsedYears,
  haversineKm,
  lodVisible,
  reachableIds,
  weightedShortestPath,
} from './timelineKernel';
import { propagateMultiShockwave, propagateShockwave } from './shockwave';
import { tradeBottleneck } from './graph/tradeFlow';
import type { CausalEdgeType, CausalGraph } from './causalGraph';
import { clusterLanes, eventsInRange, intervalsInRange } from './wasmTimeline';

function pointInRing(point: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

describe('shared cross-language timeline fixture (TypeScript)', () => {
  it('matches event interval queries', () => {
    expect(eventsInRange(fixture.events, fixture.range[0], fixture.range[1])).toEqual(
      fixture.expected_event_indices,
    );
  });

  it('matches case-span interval queries', () => {
    expect(
      intervalsInRange(
        fixture.intervals.starts,
        fixture.intervals.ends,
        fixture.intervals.year,
      ),
    ).toEqual(fixture.intervals.expected);
  });

  it('matches lane packing', () => {
    expect(
      clusterLanes(fixture.lanes.positions, fixture.lanes.min_gap, fixture.lanes.lane_count),
    ).toEqual(fixture.lanes.expected);
  });

  it('counts elapsed years without a year zero', () => {
    fixture.elapsed_years.pairs.forEach((pair, index) => {
      expect(elapsedYears(pair[0], pair[1]), `${pair[0]}..${pair[1]}`).toBe(
        fixture.elapsed_years.expected[index],
      );
    });
    for (const invalid of fixture.elapsed_years.invalid) {
      expect(elapsedYears(invalid, 100)).toBeNull();
      expect(elapsedYears(-100, invalid)).toBeNull();
    }
  });

  it('matches great-circle Haversine distances', () => {
    fixture.haversine.pairs.forEach((pair, index) => {
      const from = pair.from as [number, number];
      const to = pair.to as [number, number];
      expect(haversineKm(from, to)).toBeCloseTo(fixture.haversine.expected_km[index], 6);
      expect(haversineKm(to, from)).toBeCloseTo(fixture.haversine.expected_km[index], 6);
    });
  });

  it('matches weighted causal shortest paths and cycle rejection', () => {
    const { nodes, edges, from, to } = fixture.causal_path;
    const result = weightedShortestPath(nodes, edges, from, to);
    expect(result?.distance).toBeCloseTo(fixture.causal_path.expected_distance, 12);
    expect(result?.path).toEqual(fixture.causal_path.expected_path);
    expect(
      weightedShortestPath(nodes, edges, fixture.causal_path.unreachable.from, fixture.causal_path.unreachable.to),
    ).toBeNull();
    expect(causalCycle(nodes, edges, fixture.causal_path.cycle_start)).toEqual(
      fixture.causal_path.expected_cycle,
    );
    expect(causalCycle(nodes, edges, fixture.causal_path.acyclic_start)).toBeNull();
  });

  it('applies the zoom-adaptive LOD rule', () => {
    const lod = fixture.lod;
    const events = { years: lod.years, lons: lod.lons, lats: lod.lats, importance: lod.importance };
    const bbox = lod.bbox as [number, number, number, number];
    for (const query of lod.queries) {
      expect(lodVisible(events, lod.year, bbox, query.zoom), `zoom ${query.zoom}`).toEqual(query.expected);
    }
  });

  it('matches counterfactual reachability and bridge criticality', () => {
    const cf = fixture.counterfactual;
    expect(reachableIds(cf.nodes, cf.edges, cf.origin)).toEqual(cf.expected_reachable_before);
    const kept = cf.edges.filter(
      (edge) =>
        !(
          (edge.from === cf.severed.from && edge.to === cf.severed.to) ||
          (edge.from === cf.severed.to && edge.to === cf.severed.from)
        ),
    );
    expect(reachableIds(cf.nodes, kept, cf.origin)).toEqual(cf.expected_reachable_after);
    expect(edgeCriticality(cf.nodes, cf.edges, cf.severed.from, cf.severed.to)).toBe(
      cf.expected_criticality,
    );
    expect(edgeCriticality(cf.nodes, cf.edges, cf.non_critical.from, cf.non_critical.to)).toBe(0);
  });

  it('matches the shockwave propagation fixture', () => {
    const shock = fixture.shockwave;
    const graph: CausalGraph = {
      nodes: shock.nodes.map((node) => ({
        id: node.id,
        title: node.id,
        year: node.year,
        region: 'fixture',
        span: [node.year, node.year],
      })),
      edges: shock.edges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        type: edge.type as CausalEdgeType,
        rationale: 'fixture',
        evidence: 'dossier',
      })),
    };
    const result = propagateShockwave(graph, {
      seeds: shock.seeds,
      impulse: shock.impulse,
      attenuation: shock.attenuation,
      transmission: shock.transmission,
    });
    for (const expected of shock.expected) {
      const actual = result.byId.get(expected.id);
      expect(actual, expected.id).toBeDefined();
      expect(Math.abs((actual?.amplitude ?? 0) - expected.amplitude)).toBeLessThanOrEqual(shock.tolerance);
      expect(actual?.year).toBe(expected.year);
      expect(actual?.path).toEqual(expected.path);
    }
  });

  it('matches the multi-origin shockwave superposition fixture', () => {
    const shock = fixture.shockwave;
    const multi = fixture.multi_shockwave;
    const graph: CausalGraph = {
      nodes: shock.nodes.map((node) => ({
        id: node.id,
        title: node.id,
        year: node.year,
        region: 'fixture',
        span: [node.year, node.year],
      })),
      edges: shock.edges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        type: edge.type as CausalEdgeType,
        rationale: 'fixture',
        evidence: 'dossier',
      })),
    };
    const result = propagateMultiShockwave(graph, {
      sources: multi.sources,
      attenuation: multi.attenuation,
      transmission: shock.transmission,
    });
    for (const expected of multi.expected) {
      const actual = result.byId.get(expected.id);
      expect(actual, expected.id).toBeDefined();
      expect(Math.abs((actual?.amplitude ?? 0) - expected.amplitude)).toBeLessThanOrEqual(multi.tolerance);
      actual?.contributions.forEach((value, index) => {
        expect(Math.abs(value - expected.contributions[index])).toBeLessThanOrEqual(multi.tolerance);
      });
      expect(actual?.primary).toBe(expected.primary);
      expect(actual?.secondary).toEqual(expected.secondary);
      expect(actual?.path).toEqual(expected.path);
    }
  });

  it('matches the trade bottleneck flow fixture', () => {
    const trade = fixture.trade_flow;
    const graph: CausalGraph = {
      nodes: trade.nodes.map((id, index) => ({
        id,
        title: id,
        year: index * 10,
        region: 'fixture',
        span: [index * 10, index * 10],
      })),
      edges: trade.edges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        type: edge.type as CausalEdgeType,
        rationale: 'fixture',
        evidence: 'dossier',
      })),
    };
    const result = tradeBottleneck(graph, trade.from, trade.to, { capacity: trade.capacity });
    expect(Math.abs(result.maxFlow - trade.expected_max_flow)).toBeLessThanOrEqual(trade.tolerance);
    expect(Math.abs(result.minCutCapacity - trade.expected_min_cut_capacity)).toBeLessThanOrEqual(
      trade.tolerance,
    );
    expect(Math.abs(result.bottleneckCapacity - trade.expected_bottleneck_capacity)).toBeLessThanOrEqual(
      trade.tolerance,
    );
    expect(
      result.chokepoints
        .filter((edge) => edge.minCut)
        .map((edge) => edge.key)
        .sort(),
    ).toEqual([...trade.expected_min_cut_keys].sort());
    for (const [key, impact] of Object.entries(trade.expected_impacts)) {
      const edge = result.chokepoints.find((entry) => entry.key === key);
      expect(edge, key).toBeDefined();
      expect(Math.abs((edge?.impact ?? 0) - impact)).toBeLessThanOrEqual(trade.tolerance);
    }
  });

  it('matches the π and point-in-polygon numeric fixtures', () => {
    expect(fixture.pi.circumference / fixture.pi.diameter).toBeCloseTo(fixture.pi.expected_ratio, 12);
    const ring = fixture.point_in_polygon.ring as [number, number][];
    expect(pointInRing(fixture.point_in_polygon.point as [number, number], ring)).toBe(
      fixture.point_in_polygon.expected_inside,
    );
    expect(pointInRing(fixture.point_in_polygon.outside as [number, number], ring)).toBe(
      fixture.point_in_polygon.expected_outside,
    );
  });
});
