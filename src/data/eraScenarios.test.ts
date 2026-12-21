import { describe, expect, it } from 'vitest';
import { ERA_SCENARIOS, ERA_SCENARIO_BY_ID } from './eraScenarios';
import { SCENARIO_BY_ID, SCENARIOS } from './scenarios';
import { sourcesForScenario } from './sources';

describe('multi-era scenarios', () => {
  it('exports three distinct eras registered in the scenario library', () => {
    expect(ERA_SCENARIOS).toHaveLength(3);
    expect(new Set(ERA_SCENARIOS.map((scenario) => scenario.id)).size).toBe(3);
    for (const scenario of ERA_SCENARIOS) {
      expect(ERA_SCENARIO_BY_ID[scenario.id]).toBe(scenario);
      expect(SCENARIO_BY_ID[scenario.id]).toBe(scenario);
    }
    expect(SCENARIOS.filter((scenario) => scenario.id.startsWith('era-'))).toHaveLength(3);
  });

  it('keeps hubs, corridors, decisions and events internally consistent', () => {
    for (const scenario of ERA_SCENARIOS) {
      expect(scenario.hubs.length).toBeGreaterThanOrEqual(6);
      const hubIds = new Set(scenario.hubs.map((hub) => hub.id));
      expect(hubIds.size).toBe(scenario.hubs.length);
      const corridorIds = new Set(scenario.corridors.map((corridor) => corridor.id));
      expect(corridorIds.size).toBe(scenario.corridors.length);
      for (const corridor of scenario.corridors) {
        expect(hubIds.has(corridor.from)).toBe(true);
        expect(hubIds.has(corridor.to)).toBe(true);
        expect(corridor.from).not.toBe(corridor.to);
        expect(corridor.lengthKm).toBeGreaterThan(0);
        expect(corridor.capacity).toBeGreaterThan(0);
      }
      expect(scenario.range[1]).toBeGreaterThan(scenario.range[0]);
      expect(scenario.startYear).toBeGreaterThanOrEqual(scenario.range[0]);
      expect(scenario.startYear).toBeLessThanOrEqual(scenario.range[1]);
      expect(scenario.decisions.length).toBeGreaterThan(0);
      for (const decision of scenario.decisions) {
        expect(decision.options.length).toBeGreaterThanOrEqual(2);
        expect(decision.year).toBeGreaterThanOrEqual(scenario.range[0]);
        expect(decision.year).toBeLessThanOrEqual(scenario.range[1]);
        for (const option of decision.options) {
          for (const id of Object.keys(option.effects.hubWealth ?? {})) expect(hubIds.has(id)).toBe(true);
          for (const id of Object.keys(option.effects.corridorCapacity ?? {})) expect(corridorIds.has(id)).toBe(true);
        }
      }
      for (const event of scenario.events) {
        if (event.hubId) expect(hubIds.has(event.hubId)).toBe(true);
      }
      for (const basin of scenario.basins) {
        for (const province of basin.provinces) expect(hubIds.has(province)).toBe(true);
        expect(basin.path.length).toBeGreaterThanOrEqual(2);
      }
      for (const faction of scenario.factions) {
        for (const neighbour of faction.neighbors) {
          expect(scenario.factions.some((other) => other.id === neighbour)).toBe(true);
        }
      }
    }
  });

  it('gives every era an archival corpus', () => {
    for (const scenario of ERA_SCENARIOS) {
      expect(sourcesForScenario(scenario.id).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('covers distinct years and centers', () => {
    expect(new Set(ERA_SCENARIOS.map((scenario) => scenario.startYear)).size).toBe(3);
    expect(new Set(ERA_SCENARIOS.map((scenario) => `${scenario.center[0]},${scenario.center[1]}`)).size).toBe(3);
  });
});
