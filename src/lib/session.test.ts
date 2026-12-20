import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { synthesizeScenario } from './topicStudio';
import { defaultSession, parseSession } from './session';

const scenario = SCENARIO_BY_ID['grand-trunk'];
const decision = scenario.decisions[0];

describe('session snapshot parsing', () => {
  it('round-trips the default session', () => {
    const session = defaultSession(scenario);
    expect(parseSession(JSON.parse(JSON.stringify(session)))).toEqual(session);
  });

  it('rejects unknown scenarios and non-objects', () => {
    expect(parseSession(null)).toBeNull();
    expect(parseSession('nope')).toBeNull();
    expect(parseSession({ scenarioId: 'atlantis' })).toBeNull();
  });

  it('clamps the year and drops invalid path choices', () => {
    const parsed = parseSession({
      scenarioId: 'grand-trunk',
      year: 5000,
      path: [
        { decisionId: decision.id, optionId: decision.options[0].id },
        { decisionId: 'missing', optionId: 'x' },
        { decisionId: decision.id, optionId: 'not-an-option' },
      ],
    });
    expect(parsed?.year).toBe(scenario.range[1]);
    expect(parsed?.path).toEqual([{ decisionId: decision.id, optionId: decision.options[0].id }]);
  });

  it('sanitises sandbox hubs and corridors', () => {
    const parsed = parseSession({
      scenarioId: 'sandbox',
      sandboxHubs: [
        { id: 'sb-hub-1', name: 'New Hub', lon: 78, lat: 22, basePop: 400, baseWealth: 50, kind: 'port' },
        { id: 'bad', name: 'Bad', lon: 'x', lat: 22, basePop: 1, baseWealth: 1 },
      ],
      sandboxCorridors: [
        { id: 'c1', from: 'sb-hub-1', to: 'sb-delhi', mode: 'rail', lengthKm: 500, capacity: 60, tariff: 0.04 },
        { id: 'c2', from: 'sb-hub-1', to: 'ghost-hub', mode: 'rail', lengthKm: 500, capacity: 60, tariff: 0.04 },
      ],
    });
    expect(parsed?.sandboxHubs).toHaveLength(1);
    expect(parsed?.sandboxHubs[0].kind).toBe('port');
    expect(parsed?.sandboxCorridors).toHaveLength(1);
    expect(parsed?.sandboxCorridors[0].from).toBe('sb-hub-1');
  });

  it('deduplicates visited branches and always includes the active and recorded paths', () => {
    const parsed = parseSession({
      scenarioId: 'grand-trunk',
      path: [{ decisionId: decision.id, optionId: decision.options[1].id }],
      visited: [[], [{ decisionId: decision.id, optionId: decision.options[1].id }]],
    });
    expect(parsed?.visited).toHaveLength(2);
  });

  it('drops malformed camera and monsoon values', () => {
    const parsed = parseSession({
      scenarioId: 'grand-trunk',
      camera: { lon: 'x', lat: 2, zoom: 3 },
      monsoon: 'hurricane',
      gauge: 'toy',
    });
    expect(parsed?.camera).toBeNull();
    expect(parsed?.monsoon).toBe('normal');
    expect(parsed?.gauge).toBe('auto');
  });

  it('keeps a valid camera', () => {
    const parsed = parseSession({ scenarioId: 'grand-trunk', camera: { lon: 77, lat: 22, zoom: 5 } });
    expect(parsed?.camera).toEqual({ lon: 77, lat: 22, zoom: 5 });
  });

  it('restores a custom scenario and accepts it as the active scenario', () => {
    const custom = synthesizeScenario({
      title: 'Restored World',
      startYear: 1200,
      endYear: 1400,
      hubIds: ['gz-venice', 'gz-aleppo'],
    });
    const parsed = parseSession({ scenarioId: custom.id, customScenarios: [custom] });
    expect(parsed?.customScenarios).toHaveLength(1);
    expect(parsed?.scenarioId).toBe(custom.id);
  });

  it('drops an invalid custom scenario without losing the session', () => {
    const parsed = parseSession({ scenarioId: 'grand-trunk', customScenarios: [{ id: 'custom-bad' }] });
    expect(parsed?.customScenarios).toEqual([]);
    expect(parsed?.scenarioId).toBe('grand-trunk');
  });
});
