import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import type { DecisionChoice } from '../data/types';
import { generateDispatch, oraclePrompt } from './dispatch';

const scenario = SCENARIO_BY_ID['partition-1947'];
const decision = scenario.decisions[1];
const choice: DecisionChoice = { decisionId: decision.id, optionId: decision.options[1].id };

describe('procedural dispatch engine', () => {
  it('is deterministic for the same state', () => {
    const a = generateDispatch(scenario, 1950, [choice]);
    const b = generateDispatch(scenario, 1950, [choice]);
    expect(a).toEqual(b);
  });

  it('produces a complete front page', () => {
    const article = generateDispatch(scenario, 1950, [choice]);
    expect(article.masthead.length).toBeGreaterThan(0);
    expect(article.headline.length).toBeGreaterThan(0);
    expect(article.paragraphs.length).toBeGreaterThanOrEqual(3);
    expect(article.commodities.length).toBeGreaterThan(0);
    expect(article.cable).toContain('CYPHER TELEGRAM');
    expect(article.weather.length).toBeGreaterThan(0);
  });

  it('changes across years and branches', () => {
    const early = generateDispatch(scenario, 1948, [choice]);
    const late = generateDispatch(scenario, 1975, [choice]);
    expect(JSON.stringify(early)).not.toBe(JSON.stringify(late));
    const other = generateDispatch(scenario, 1950, []);
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(generateDispatch(scenario, 1950, [choice])));
  });

  it('builds an oracle prompt containing the masthead and year', () => {
    const article = generateDispatch(scenario, 1950, [choice]);
    const prompt = oraclePrompt(article, scenario, 1950);
    expect(prompt).toContain(article.masthead);
    expect(prompt).toContain('1950');
    expect(prompt).toContain('JSON');
  });
});
