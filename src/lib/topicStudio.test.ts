import { describe, expect, it } from 'vitest';
import { WORLD_GAZETTEER, synthesizeScenario } from './topicStudio';

describe('topic studio synthesis', () => {
  it('has a unique gazetteer', () => {
    expect(new Set(WORLD_GAZETTEER.map((g) => g.id)).size).toBe(WORLD_GAZETTEER.length);
    expect(WORLD_GAZETTEER.every((g) => Number.isFinite(g.lon) && Number.isFinite(g.lat))).toBe(true);
  });

  it('synthesises a playable scenario from selected hubs', () => {
    const scenario = synthesizeScenario({
      title: 'Hanseatic Test',
      startYear: 1300,
      endYear: 1600,
      hubIds: ['gz-venice', 'gz-amsterdam', 'gz-london'],
    });
    expect(scenario.id.startsWith('custom-')).toBe(true);
    expect(scenario.hubs).toHaveLength(3);
    expect(scenario.corridors.length).toBeGreaterThan(0);
    expect(scenario.decisions).toHaveLength(3);
    expect(scenario.events).toHaveLength(3);
    expect(scenario.basins.length).toBeGreaterThan(0);
    expect(scenario.factions).toHaveLength(4);
    expect(scenario.range).toEqual([1300, 1600]);
    expect(scenario.sandbox).toBe(false);
  });

  it('is deterministic for the same brief', () => {
    const input = { title: 'Same World', startYear: 100, endYear: 600, hubIds: ['gz-merv', 'gz-kashgar'] };
    expect(synthesizeScenario(input).id).toBe(synthesizeScenario(input).id);
  });

  it('accepts custom hubs with coordinates', () => {
    const scenario = synthesizeScenario({
      title: 'Custom World',
      startYear: 1000,
      endYear: 1200,
      customHubs: [
        { id: 'custom-hub-1', name: 'Port Eldorado', lon: 12.4, lat: 41.9, basePop: 400, baseWealth: 50 },
        { id: 'custom-hub-2', name: 'Inland Court', lon: 16.2, lat: 44.1, basePop: 300, baseWealth: 60 },
      ],
    });
    expect(scenario.hubs.map((h) => h.name)).toEqual(['Port Eldorado', 'Inland Court']);
  });

  it('clamps inverted years into a valid range', () => {
    const scenario = synthesizeScenario({ title: 'Inverted', startYear: 1900, endYear: 1800, hubIds: ['gz-delhi', 'gz-mumbai'] });
    expect(scenario.range[1]).toBeGreaterThan(scenario.range[0]);
    expect(scenario.startYear).toBeGreaterThanOrEqual(scenario.range[0]);
  });

  it('falls back to two hubs when nothing is selected', () => {
    const scenario = synthesizeScenario({ title: 'Empty', startYear: 1500, endYear: 1700 });
    expect(scenario.hubs.length).toBeGreaterThanOrEqual(2);
  });
});
