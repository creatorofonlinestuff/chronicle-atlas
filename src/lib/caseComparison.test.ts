import { describe, expect, it } from 'vitest';
import { CASE_STUDIES, CASE_STUDY_BY_ID } from '../data/caseStudiesData';
import {
  compareCaseStudies,
  elapsedYears,
  overlapYears,
  polityContinuity,
  significantTerms,
  structuralParallelism,
} from './caseComparison';

const plassey = CASE_STUDY_BY_ID['plassey'];
const constantinople = CASE_STUDY_BY_ID['constantinople-1453'];
const indus = CASE_STUDY_BY_ID['indus-urbanism'];
const hammurabi = CASE_STUDY_BY_ID['hammurabi-code'];

describe('significant terms', () => {
  it('drops stopwords, short words and duplicates', () => {
    expect(significantTerms('The Mongol Empire and the empire of the steppe')).toEqual([
      'mongol',
      'steppe',
    ]);
  });
});

describe('cross-case comparison', () => {
  it('finds shared themes and a trade asymmetry for Plassey vs Constantinople', () => {
    const result = compareCaseStudies(plassey, constantinople);
    expect(result.aId).toBe('plassey');
    expect(result.bId).toBe('constantinople-1453');
    expect(result.sharedThemes).toEqual(['empires', 'revolutions']);
    expect(result.summary).toContain('Battle of Plassey');
    expect(result.summary).toContain('Fall of Constantinople');
    expect(result.summary).toContain('304 historical years apart');
    expect(result.tradeNetworkNote).toContain('Battle of Plassey');
    expect(result.historiographyNote).toContain(plassey.historiography.interpretations[0].school);
    expect(result.distanceYears).toBe(304);
    expect(result.temporal.later).toBe('a');
    expect(result.temporal.overlapYears).toBe(0);
    expect(result.geodesicKm).toBeGreaterThan(3000);
    expect(result.polityContinuity).toBe('distinct');
    expect(result.parallelism).toBeGreaterThanOrEqual(0);
    expect(result.parallelism).toBeLessThanOrEqual(100);
  });

  it('counts historical years without a year zero', () => {
    expect(elapsedYears(-1, 1)).toBe(1);
    expect(elapsedYears(-480, 480)).toBe(959);
    expect(elapsedYears(-500, -400)).toBe(100);
    expect(elapsedYears(100, 200)).toBe(100);
    expect(elapsedYears(5, 5)).toBe(0);
    expect(elapsedYears(Number.NaN, 5)).toBe(0);
  });

  it('computes inclusive span overlap', () => {
    expect(overlapYears(indus, hammurabi)).toBe(0);
    const salamis = CASE_STUDY_BY_ID['salamis'];
    const magadha = CASE_STUDY_BY_ID['magadha-rise'];
    expect(overlapYears(salamis, magadha)).toBe(1);
    expect(overlapYears(plassey, constantinople)).toBe(0);
  });

  it('classifies polity continuity and yields a bounded parallelism score', () => {
    expect(polityContinuity(CASE_STUDY_BY_ID['magadha-rise'], CASE_STUDY_BY_ID['ashoka-kalinga'])).toBe('regional');
    expect(polityContinuity(CASE_STUDY_BY_ID['kushan-gandhara'], CASE_STUDY_BY_ID['muziris-trade'])).toBe('regional');
    expect(polityContinuity(plassey, constantinople)).toBe('distinct');
    const identical = structuralParallelism(indus, indus, 12, 5);
    expect(identical).toBe(100);
    expect(structuralParallelism(indus, hammurabi, 0, 0)).toBeLessThan(identical);
  });

  it('still produces a useful cross-theme comparison with no shared themes', () => {
    const result = compareCaseStudies(indus, hammurabi);
    expect(result.sharedThemes).toEqual([]);
    expect(result.summary).toContain('Indus Urban Planning');
    expect(result.summary).toContain('Code of Hammurabi');
    expect(result.sharedPatterns.join(' ')).toContain('cross-theme');
  });

  it('labels shared vocabulary as vocabulary, not causation', () => {
    const result = compareCaseStudies(plassey, hammurabi);
    expect(result.sharedPatterns.join(' ')).toMatch(/lexical overlap, not proof of a shared cause|share little vocabulary/);
    expect(result.sharedTerms).toEqual([...result.sharedTerms].sort());
  });

  it('is deterministic and never emits undefined/NaN across all 435 pairs', () => {
    for (const a of CASE_STUDIES) {
      for (const b of CASE_STUDIES) {
        if (a.id >= b.id) continue;
        const first = compareCaseStudies(a, b);
        expect(first).toEqual(compareCaseStudies(a, b));
        const text = [
          first.summary,
          ...first.sharedPatterns,
          ...first.contrasts,
          first.tradeNetworkNote,
          first.historiographyNote,
        ].join(' ');
        expect(text, `${a.id}/${b.id}`).not.toContain('undefined');
        expect(text, `${a.id}/${b.id}`).not.toContain('NaN');
        expect(first.distanceYears).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
