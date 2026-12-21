import { beforeEach, describe, expect, it } from 'vitest';
import { SCENARIOS } from '../../data/scenarios';
import { advanceDecade, initialStrategy } from '../../sim/strategy';
import { setField, readField, createCampaign } from './campaignStore';
import {
  STRATEGY_CAMPAIGN_FIELD,
  createStrategyCampaign,
  parseStoredStrategy,
  persistStrategy,
  restoreStrategy,
  strategyCampaignKey,
} from './strategyCampaign';

const scenario = SCENARIOS[0];

describe('strategy campaign persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('round-trips a played strategy across a reload', async () => {
    const state = advanceDecade(advanceDecade(initialStrategy(scenario), 'naval', scenario), 'granary', scenario);
    const store = createStrategyCampaign(scenario.id);
    await persistStrategy(store, state);

    const restored = restoreStrategy(scenario.id);
    expect(restored).toEqual(state);
    expect(restored).not.toBe(state);
  });

  it('keeps the CRDT clock monotone across fresh stores', async () => {
    const first = advanceDecade(initialStrategy(scenario), 'naval', scenario);
    await persistStrategy(createStrategyCampaign(scenario.id), first);
    const second = advanceDecade(first, 'alliance', scenario);
    // A brand-new store starts at clock 0; it must still supersede the first.
    await persistStrategy(createStrategyCampaign(scenario.id), second);
    expect(restoreStrategy(scenario.id)).toEqual(second);
  });

  it('ignores snapshots from another scenario', () => {
    const state = initialStrategy(scenario);
    const doc = setField(createCampaign('studio'), STRATEGY_CAMPAIGN_FIELD, state);
    expect(parseStoredStrategy(readField(doc, STRATEGY_CAMPAIGN_FIELD), 'partition-1947')).toBeNull();
    expect(parseStoredStrategy(readField(doc, STRATEGY_CAMPAIGN_FIELD), scenario.id)).toEqual(state);
  });

  it('rejects malformed snapshots field by field', () => {
    const base = initialStrategy(scenario);
    const reject = (patch: Record<string, unknown>) =>
      expect(parseStoredStrategy({ ...base, ...patch }, scenario.id)).toBeNull();
    reject({ scenarioId: 'elsewhere' });
    reject({ turn: -1 });
    reject({ turn: 1.5 });
    reject({ psi: 1.2 });
    reject({ done: 'yes' });
    reject({ ecology: { trade: 0, predation: 1 } });
    reject({ ecology: { trade: 10, predation: -1 } });
    reject({ policies: { ...base.policies, naval: 9 } });
    reject({ policies: { ...base.policies, naval: 0.5 } });
    reject({ flow: [{ hubId: 'x', share: -1 }] });
    reject({ history: [{ ...base.history[0], index: 3 }] });
    expect(parseStoredStrategy(null, scenario.id)).toBeNull();
    expect(parseStoredStrategy([], scenario.id)).toBeNull();
  });

  it('returns a fresh snapshot that cannot mutate the store', () => {
    const state = initialStrategy(scenario);
    const parsed = parseStoredStrategy(JSON.parse(JSON.stringify(state)), scenario.id);
    expect(parsed).not.toBeNull();
    parsed!.psi = 0.99;
    parsed!.flow[0].share = 123;
    const again = parseStoredStrategy(JSON.parse(JSON.stringify(state)), scenario.id);
    expect(again?.psi).toBe(state.psi);
    expect(again?.flow[0].share).toBe(state.flow[0].share);
  });

  it('namespaces the storage key by scenario', () => {
    expect(strategyCampaignKey('grand-trunk')).toBe('strategy:grand-trunk');
    expect(strategyCampaignKey('a')).not.toBe(strategyCampaignKey('b'));
  });
});
