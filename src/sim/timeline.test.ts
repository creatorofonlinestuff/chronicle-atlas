import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import type { DecisionChoice } from '../data/types';
import {
  applyChoice,
  branchTree,
  divergenceFromHistory,
  historicalChoices,
  pathKey,
  timelineHash,
} from './timeline';

const scenario = SCENARIO_BY_ID['grand-trunk'];
const [d1, d2] = scenario.decisions;

const choiceA: DecisionChoice = { decisionId: d1.id, optionId: d1.options[1].id };
const choiceB: DecisionChoice = { decisionId: d2.id, optionId: d2.options[1].id };

describe('timeline engine', () => {
  it('pathKey is order independent and deterministic', () => {
    expect(pathKey([choiceA, choiceB])).toBe(pathKey([choiceB, choiceA]));
    expect(pathKey([choiceA])).not.toBe(pathKey([choiceB]));
    expect(pathKey([])).toBe('recorded');
  });

  it('timelineHash is deterministic and sensitive to year and choices', () => {
    const h1 = timelineHash(scenario, 1600, [choiceA]);
    expect(timelineHash(scenario, 1600, [choiceA])).toBe(h1);
    expect(timelineHash(scenario, 1601, [choiceA])).not.toBe(h1);
    expect(timelineHash(scenario, 1600, [choiceB])).not.toBe(h1);
    expect(h1).toMatch(/^[0-9a-f]{12}$/);
  });

  it('applyChoice replaces a decision and truncates later forks', () => {
    const first = applyChoice(scenario, [], d1, d1.options[1].id);
    const second = applyChoice(scenario, first, d2, d2.options[1].id);
    expect(second).toHaveLength(2);
    const replaced = applyChoice(scenario, second, d1, d1.options[2].id);
    expect(replaced).toHaveLength(1);
    expect(replaced[0].optionId).toBe(d1.options[2].id);
  });

  it('an unmodified path diverges zero from recorded history', () => {
    expect(divergenceFromHistory(scenario, []).score).toBe(0);
    expect(divergenceFromHistory(scenario, historicalChoices(scenario, 1850)).score).toBe(0);
  });

  it('an alternate option raises divergence', () => {
    const alt = divergenceFromHistory(scenario, [choiceA], 1600);
    expect(alt.score).toBeGreaterThan(0);
    expect(alt.differing).toBeGreaterThanOrEqual(1);
    expect(alt.hashA).not.toBe(alt.hashB);
  });

  it('branchTree nests paths by chronological prefix', () => {
    const root = branchTree(scenario, [[], [choiceA], [choiceA, choiceB]]);
    expect(root.children).toHaveLength(1);
    expect(root.children[0].children).toHaveLength(1);
    expect(root.children[0].year).toBe(d1.year);
  });

  it('historicalChoices always picks the historical option', () => {
    for (const choice of historicalChoices(scenario, 9999)) {
      const decision = scenario.decisions.find((d) => d.id === choice.decisionId);
      expect(decision?.options.find((o) => o.id === choice.optionId)?.historical).toBe(true);
    }
  });
});
