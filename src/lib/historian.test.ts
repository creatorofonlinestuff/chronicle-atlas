import { afterEach, describe, expect, it, vi } from 'vitest';
import { CASE_STUDIES, CASE_STUDY_BY_ID } from '../data/caseStudiesData';
import {
  askHistorian,
  citationsIn,
  classifyQuestion,
  deterministicAnswer,
  extractYearClaims,
  relevantStudies,
  validateGroundedAnswer,
} from './historian';
import { historianContext } from './historicalKnowledge';

const indus = CASE_STUDY_BY_ID['indus-urbanism'];
const partition = CASE_STUDY_BY_ID['partition-1947'];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('question routing', () => {
  it('classifies historian intents', () => {
    expect(classifyQuestion('What if the cities had not collapsed?')).toBe('counterfactual');
    expect(classifyQuestion('Compare this with Partition')).toBe('compare');
    expect(classifyQuestion('Why did it happen?')).toBe('cause');
    expect(classifyQuestion('What was the impact afterwards?')).toBe('consequence');
    expect(classifyQuestion('What was happening meanwhile?')).toBe('meanwhile');
    expect(classifyQuestion('What does the primary source say?')).toBe('source');
    expect(classifyQuestion('Tell me about this')).toBe('overview');
  });

  it('collects the selected study and any study named in the question', () => {
    const related = relevantStudies(partition, 'Compare with Meiji Restoration', CASE_STUDIES);
    expect(related[0].id).toBe('partition-1947');
    expect(related.map((study) => study.id)).toContain('meiji');
  });
});

describe('deterministic archive answers', () => {
  it('answers every intent with a citation and no invented years', () => {
    const questions = ['What if X had not happened?', 'Compare with another case', 'Why?', 'What happened after?', 'Meanwhile?', 'What is the evidence?', 'Overview?'];
    for (const question of questions) {
      const result = deterministicAnswer(indus, question, CASE_STUDIES);
      expect(result.mode).toBe('offline');
      expect(result.grounded).toBe(true);
      expect(result.citations.length).toBeGreaterThan(0);
      expect(result.answer).toMatch(/\[CS:[a-z0-9-]+\]/);
      const context = CASE_STUDIES.filter((study) => result.citations.includes(study.id))
        .map(historianContext)
        .join('\n\n');
      const check = validateGroundedAnswer(result.answer, context, new Set(result.citations));
      expect(check.ungroundedYears, `${question}: ${check.ungroundedYears.join(', ')}`).toEqual([]);
    }
  });

  it('never invents a source quote in the counterfactual template', () => {
    const result = deterministicAnswer(partition, 'What if partition had not happened?', CASE_STUDIES);
    expect(result.answer).toContain('Grounded counterfactual');
    expect(result.answer).toContain('not a prediction');
  });
});

describe('citation grounding', () => {
  const context = historianContext(indus);

  it('accepts an answer whose years and citations are in context', () => {
    const answer = 'Harappan cities flourished around 2600 BCE and de-urbanised later. [CS:indus-urbanism]';
    const check = validateGroundedAnswer(answer, context, new Set(['indus-urbanism']));
    expect(check.ok).toBe(true);
    expect(check.hasCitation).toBe(true);
  });

  it('rejects an invented year', () => {
    const answer = 'The cities fell in 1492 after a comet. [CS:indus-urbanism]';
    const check = validateGroundedAnswer(answer, context, new Set(['indus-urbanism']));
    expect(check.ok).toBe(false);
    expect(check.ungroundedYears).toContain('1492');
  });

  it('rejects an unknown citation and an uncited answer', () => {
    expect(
      validateGroundedAnswer('A claim. [CS:not-a-study]', context, new Set(['indus-urbanism'])).invalidCitations,
    ).toEqual(['not-a-study']);
    expect(validateGroundedAnswer('A claim without a citation.', context, new Set(['indus-urbanism'])).hasCitation).toBe(false);
  });

  it('does not mistake large comma-grouped numbers for years', () => {
    const claims = extractYearClaims('One hundred and fifty thousand (150,000) people, in 1947, and 2 million.');
    expect(claims.map((claim) => claim.magnitude)).toEqual([1947]);
  });

  it('extracts citation ids', () => {
    expect(citationsIn('A [CS:meiji] and B [CS:partition-1947].')).toEqual(['meiji', 'partition-1947']);
  });
});

describe('optional oracle', () => {
  it('returns the offline answer when no oracle is requested', async () => {
    const answer = await askHistorian(indus, 'Why did the cities decline?', CASE_STUDIES, { online: false });
    expect(answer.mode).toBe('offline');
  });

  it('accepts a grounded oracle answer', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ source: 'oracle', answer: 'The cities declined after 1900 BCE amid monsoon and river change. [CS:indus-urbanism]' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const answer = await askHistorian(indus, 'Why did the cities decline?', CASE_STUDIES, { online: true });
    expect(answer.mode).toBe('oracle');
    expect(answer.grounded).toBe(true);
    expect(answer.citations).toEqual(['indus-urbanism']);
  });

  it('surfaces the server note when the oracle has no grounded answer', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ source: 'archive', answer: null, note: 'openrouter returned no response' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const answer = await askHistorian(indus, 'Why did the cities decline?', CASE_STUDIES, { online: true });
    expect(answer.mode).toBe('offline');
    expect(answer.rejected).toBe('openrouter returned no response');
  });

  it('falls back when the oracle invents a year', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ source: 'oracle', answer: 'The cities were destroyed in 1492 by invaders. [CS:indus-urbanism]' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const answer = await askHistorian(indus, 'Why did the cities decline?', CASE_STUDIES, { online: true });
    expect(answer.mode).toBe('offline');
    expect(answer.rejected).toContain('ungrounded year');
  });
});
