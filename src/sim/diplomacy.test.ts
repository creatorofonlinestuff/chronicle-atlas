import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { isNash, pairPayoff, solveDiplomacy } from './diplomacy';

const scenario = SCENARIO_BY_ID['partition-1947'];
const factions = scenario.factions;

describe('diplomacy solver', () => {
  it('treaty pairs are mutual gains, tariff wars mutual losses', () => {
    expect(pairPayoff('treaty', 'treaty')).toEqual([2, 2]);
    const [a, b] = pairPayoff('tariff', 'tariff');
    expect(a).toBeLessThan(0);
    expect(b).toBeLessThan(0);
  });

  it('returns a complete action map and blocs', () => {
    const res = solveDiplomacy(factions);
    expect(Object.keys(res.actions)).toHaveLength(factions.length);
    expect(Object.keys(res.utilities)).toHaveLength(factions.length);
    const members = res.blocs.flatMap((b) => b.members);
    expect(members.sort()).toEqual(factions.map((f) => f.id).sort());
  });

  it('reported equilibria are Nash', () => {
    const res = solveDiplomacy(factions);
    if (res.equilibrium) {
      expect(isNash(res.actions, factions)).toBe(true);
    }
  });

  it('respects imposed policies', () => {
    const res = solveDiplomacy(factions, { india: 'tariff' });
    expect(res.actions.india).toBe('tariff');
  });

  it('is deterministic', () => {
    const a = solveDiplomacy(factions);
    const b = solveDiplomacy(factions);
    expect(a.actions).toEqual(b.actions);
    expect(a.utilities).toEqual(b.utilities);
  });

  it('imposition keeps the pinned faction on its chosen policy', () => {
    const imposed = solveDiplomacy(factions, { india: 'tariff' });
    expect(imposed.actions.india).toBe('tariff');
    expect(imposed.utilities.india).toBeTypeOf('number');
  });
});
