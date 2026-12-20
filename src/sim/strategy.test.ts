import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import {
  EMPTY_POLICIES,
  MAX_POLICY_LEVEL,
  applyStrategyPolicies,
  advanceDecade,
  enactPolicy,
  initialStrategy,
  lotkaVolterraStep,
  ecologyParams,
  runDecades,
  sinkhorn,
  sinkhornFlow,
  type PolicyLever,
} from './strategy';

const scenario = SCENARIOS[0];

describe('grand strategy engine', () => {
  it('balances sinkhorn marginals', () => {
    const rows = [0.5, 0.3, 0.2];
    const cols = [0.2, 0.5, 0.3];
    const cost = [
      [0, 1, 2],
      [1, 0, 1],
      [2, 1, 0],
    ];
    const plan = sinkhorn(rows, cols, cost, 0.4, 200);
    const rowSums = plan.map((row) => row.reduce((s, v) => s + v, 0));
    const colSums = cols.map((_, j) => plan.reduce((s, row) => s + row[j], 0));
    rowSums.forEach((sum, i) => expect(sum).toBeCloseTo(rows[i], 6));
    colSums.forEach((sum, j) => expect(sum).toBeCloseTo(cols[j], 6));
  });

  it('produces normalised flow shares with bounded entropy', () => {
    const flow = sinkhornFlow(scenario, 60, 0.3);
    expect(flow.shares).toHaveLength(scenario.hubs.length);
    expect(flow.shares.reduce((s, entry) => s + entry.share, 0)).toBeCloseTo(1, 6);
    expect(flow.entropy).toBeGreaterThanOrEqual(0);
    expect(flow.entropy).toBeLessThanOrEqual(1);
    expect(flow.concentration).toBeGreaterThan(0);
    expect(flow.concentration).toBeLessThanOrEqual(1);
  });

  it('is deterministic across repeated decade runs', () => {
    const script: (PolicyLever | null)[] = ['naval', 'granary', null, 'alliance', 'tariff', 'debasement'];
    const a = runDecades(initialStrategy(scenario), script, scenario);
    const b = runDecades(initialStrategy(scenario), script, scenario);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.history).toHaveLength(script.length);
    expect(a.year).toBe(scenario.startYear + script.length * 10);
  });

  it('keeps PSI and the trade ecology bounded under extreme policy', () => {
    let state = initialStrategy(scenario);
    for (let i = 0; i < 24; i++) state = advanceDecade(state, 'debasement', scenario);
    expect(state.psi).toBeGreaterThanOrEqual(0.02);
    expect(state.psi).toBeLessThanOrEqual(0.98);
    expect(state.ecology.trade).toBeGreaterThan(0);
    expect(state.ecology.predation).toBeGreaterThan(0);
    expect(Number.isFinite(state.ecology.trade)).toBe(true);
  });

  it('lets naval escort outgrow a tariff wall', () => {
    const naval = runDecades(initialStrategy(scenario), Array(6).fill('naval'), scenario);
    const tariff = runDecades(initialStrategy(scenario), Array(6).fill('tariff'), scenario);
    expect(naval.ecology.trade).toBeGreaterThan(tariff.ecology.trade);
    expect(naval.psi).toBeLessThan(tariff.psi);
  });

  it('caps each policy lever at three enactments', () => {
    let policies = { ...EMPTY_POLICIES };
    for (let i = 0; i < 6; i++) policies = enactPolicy(policies, 'granary');
    expect(policies.granary).toBe(MAX_POLICY_LEVEL);
  });

  it('rewrites the scenario capacity and wealth without leaving bounds', () => {
    const policies = enactPolicy(enactPolicy({ ...EMPTY_POLICIES }, 'naval'), 'alliance');
    const next = applyStrategyPolicies(scenario, policies);
    const seaBefore = scenario.corridors.filter((c) => c.mode === 'sea');
    for (const corridor of seaBefore) {
      const after = next.corridors.find((c) => c.id === corridor.id);
      expect(after?.capacity).toBeGreaterThan(corridor.capacity);
    }
    for (const hub of next.hubs) {
      expect(hub.baseWealth).toBeGreaterThanOrEqual(5);
      expect(hub.baseWealth).toBeLessThanOrEqual(100);
    }
    expect(applyStrategyPolicies(scenario, EMPTY_POLICIES)).toBe(scenario);
  });

  it('conserves positive lotka-volterra populations', () => {
    let state = { trade: 52, predation: 12 };
    for (let i = 0; i < 40; i++) state = lotkaVolterraStep(state, ecologyParams(EMPTY_POLICIES));
    expect(state.trade).toBeGreaterThan(0);
    expect(state.predation).toBeGreaterThan(0);
    expect(state.trade).toBeLessThan(150 * 3);
  });
});
