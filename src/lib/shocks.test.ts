import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { SHOCK_TYPES, applyShocks, createShock, shockTargetName } from './shocks';

const scenario = SCENARIO_BY_ID['grand-trunk'];

describe('shock injector', () => {
  it('returns the scenario untouched without shocks', () => {
    expect(applyShocks(scenario, [])).toBe(scenario);
  });

  it('dries river capacity and wealth on a monsoon failure', () => {
    const shocked = applyShocks(scenario, [createShock('monsoon-failure', 'hub', 'patna')]);
    const river = scenario.corridors.find((c) => c.from === 'patna' && c.mode === 'river');
    if (!river) throw new Error('expected a river corridor at Patna');
    const before = river.capacity;
    const after = shocked.corridors.find((c) => c.id === river.id)?.capacity ?? 0;
    expect(after).toBeLessThan(before);
    const hub = shocked.hubs.find((h) => h.id === 'patna');
    expect(hub?.baseWealth).toBeLessThan(scenario.hubs.find((h) => h.id === 'patna')!.baseWealth);
  });

  it('raises wealth and capacity on a silver influx', () => {
    const shocked = applyShocks(scenario, [createShock('silver-influx', 'hub', 'surat')]);
    const hub = shocked.hubs.find((h) => h.id === 'surat');
    expect(hub?.baseWealth).toBeGreaterThan(scenario.hubs.find((h) => h.id === 'surat')!.baseWealth);
    const corridor = scenario.corridors.find((c) => c.from === 'surat' || c.to === 'surat');
    if (corridor) {
      expect(shocked.corridors.find((c) => c.id === corridor.id)?.capacity).toBeGreaterThan(corridor.capacity);
    }
  });

  it('chokes a sea corridor under port blockade', () => {
    const sea = scenario.corridors.find((c) => c.mode === 'sea');
    if (!sea) throw new Error('expected a sea corridor');
    const shocked = applyShocks(scenario, [createShock('port-blockade', 'corridor', sea.id)]);
    expect(shocked.corridors.find((c) => c.id === sea.id)?.capacity).toBeLessThan(sea.capacity);
  });

  it('compounds repeated shocks', () => {
    const once = applyShocks(scenario, [createShock('monsoon-failure', 'corridor', 'gt-10')]);
    const twice = applyShocks(scenario, [
      createShock('monsoon-failure', 'corridor', 'gt-10'),
      createShock('monsoon-failure', 'corridor', 'gt-10'),
    ]);
    const first = once.corridors.find((c) => c.id === 'gt-10')!.capacity;
    const second = twice.corridors.find((c) => c.id === 'gt-10')!.capacity;
    expect(second).toBeLessThan(first);
  });

  it('ignores unknown targets', () => {
    const shocked = applyShocks(scenario, [createShock('silver-influx', 'hub', 'nowhere')]);
    expect(shocked.hubs.map((h) => h.baseWealth)).toEqual(scenario.hubs.map((h) => h.baseWealth));
  });

  it('names hub and corridor targets', () => {
    expect(shockTargetName(scenario, createShock('monsoon-failure', 'hub', 'delhi'))).toBe('Delhi');
    const corridor = scenario.corridors[0];
    expect(shockTargetName(scenario, createShock('port-blockade', 'corridor', corridor.id))).toContain('↔');
  });

  it('offers four shock types', () => {
    expect(SHOCK_TYPES).toHaveLength(4);
  });
});
