import { describe, expect, it } from 'vitest';
import {
  CASE_STUDY_ERAS,
  eraForYear,
  formatHistoricalSpan,
  formatHistoricalYear,
  isYearInSpan,
  isValidCoordinate,
  nearestStudy,
  parseHistoricalYear,
  studiesAtYear,
  validateCaseStudies,
} from './caseStudies';
import { CASE_STUDIES, CASE_STUDY_BY_ID } from './caseStudiesData';

describe('historical year parsing', () => {
  it('parses BCE and CE tokens into signed years', () => {
    expect(parseHistoricalYear('2600 BCE')).toBe(-2600);
    expect(parseHistoricalYear('480 BC')).toBe(-480);
    expect(parseHistoricalYear('1324 CE')).toBe(1324);
    expect(parseHistoricalYear('1947')).toBe(1947);
    expect(parseHistoricalYear('c. 1200 BCE')).toBe(-1200);
    expect(parseHistoricalYear('circa 550')).toBe(550);
    expect(parseHistoricalYear(-49)).toBe(-49);
    expect(parseHistoricalYear('-49')).toBe(-49);
    expect(parseHistoricalYear(1453)).toBe(1453);
  });

  it('rejects year zero and malformed tokens', () => {
    expect(parseHistoricalYear(0)).toBeNull();
    expect(parseHistoricalYear('0')).toBeNull();
    expect(parseHistoricalYear('0 CE')).toBeNull();
    expect(parseHistoricalYear('yesterday')).toBeNull();
    expect(parseHistoricalYear('')).toBeNull();
    expect(parseHistoricalYear(Number.NaN)).toBeNull();
  });

  it('formats BCE/CE labels without a year zero', () => {
    expect(formatHistoricalYear(-2600)).toBe('2600 BCE');
    expect(formatHistoricalYear(-1)).toBe('1 BCE');
    expect(formatHistoricalYear(1)).toBe('1 CE');
    expect(formatHistoricalYear(1453)).toBe('1453 CE');
    expect(formatHistoricalYear(0)).toBe('1 BCE');
    expect(formatHistoricalYear(-2600, false)).toBe('2600');
  });

  it('formats spans sharing an era suffix, including cross-era ranges', () => {
    expect(formatHistoricalSpan({ start: -2600, end: -1900 })).toBe('2600–1900 BCE');
    expect(formatHistoricalSpan({ start: 1206, end: 1294 })).toBe('1206–1294 CE');
    expect(formatHistoricalSpan({ start: -500, end: 1200 })).toBe('500 BCE – 1200 CE');
    expect(formatHistoricalSpan({ start: 1453, end: 1453 })).toBe('1453 CE');
  });
});

describe('coordinate and span guards', () => {
  it('accepts real lon/lat pairs and rejects out-of-range or non-numeric input', () => {
    expect(isValidCoordinate(85.144, 25.611)).toBe(true);
    expect(isValidCoordinate(-72.198, 19.759)).toBe(true);
    expect(isValidCoordinate(181, 25)).toBe(false);
    expect(isValidCoordinate(85, 91)).toBe(false);
    expect(isValidCoordinate('85', 25)).toBe(false);
    expect(isValidCoordinate(Number.NaN, 25)).toBe(false);
  });

  it('treats spans inclusively and resolves eras', () => {
    expect(isYearInSpan(-480, { start: -480, end: -480 })).toBe(true);
    expect(isYearInSpan(1948, { start: 1791, end: 1804 })).toBe(false);
    expect(eraForYear(-2600).id).toBe('ancient');
    expect(eraForYear(1947).id).toBe('modern');
    expect(CASE_STUDY_ERAS.map((era) => era.id)).toEqual([
      'ancient',
      'classical',
      'medieval',
      'early-modern',
      'modern',
    ]);
  });
});

describe('the thirty case studies', () => {
  it('contains exactly 30 unique, fully populated studies', () => {
    expect(CASE_STUDIES).toHaveLength(30);
    expect(validateCaseStudies(CASE_STUDIES)).toEqual([]);
    expect(new Set(CASE_STUDIES.map((study) => study.id)).size).toBe(30);
    expect(Object.keys(CASE_STUDY_BY_ID)).toHaveLength(30);
  });

  it('spans 2600 BCE to 1991 CE with unique timeline anchors', () => {
    expect(Math.min(...CASE_STUDIES.map((study) => study.span.start))).toBe(-2600);
    expect(Math.max(...CASE_STUDIES.map((study) => study.span.end))).toBe(1991);
    const anchors = CASE_STUDIES.map((study) => study.span.anchor);
    expect(new Set(anchors).size).toBe(30);
    const sorted = [...anchors].sort((a, b) => a - b);
    expect(sorted[0]).toBe(-2600);
    expect(sorted[sorted.length - 1]).toBe(1989);
  });

  it('gives every study a real coordinate, at least two meanwhile notes and two interpretations', () => {
    for (const study of CASE_STUDIES) {
      expect(isValidCoordinate(study.coord.lon, study.coord.lat), study.id).toBe(true);
      expect(study.meanwhile.length, study.id).toBeGreaterThanOrEqual(2);
      expect(study.historiography.interpretations.length, study.id).toBeGreaterThanOrEqual(2);
      expect(study.causes.structural.length, study.id).toBeGreaterThanOrEqual(2);
      expect(study.consequences.secondOrder.length, study.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('resolves every cross-reference and keeps region labels distinct', () => {
    for (const study of CASE_STUDIES) {
      for (const note of study.meanwhile) {
        if (note.caseStudyId) expect(CASE_STUDY_BY_ID[note.caseStudyId], `${study.id} -> ${note.caseStudyId}`).toBeDefined();
      }
      expect(new Set(study.meanwhile.map((note) => note.region)).size, study.id).toBe(study.meanwhile.length);
    }
  });

  it('rejects a tampered study with bad coordinates or a broken span', () => {
    const broken = {
      ...CASE_STUDIES[0],
      id: 'broken-study',
      order: 99,
      coord: { lon: 200, lat: 25 },
      span: { start: 100, end: -100, anchor: 0 },
      themes: [],
    };
    const errors = validateCaseStudies([...CASE_STUDIES.slice(0, 29), broken]);
    expect(errors.some((error) => error.includes('coordinates'))).toBe(true);
    expect(errors.some((error) => error.includes('span.anchor'))).toBe(true);
    expect(errors.some((error) => error.includes('theme'))).toBe(true);
  });

  it('finds active and nearest studies on the global timeline', () => {
    expect(studiesAtYear(CASE_STUDIES, -480).map((study) => study.id)).toContain('salamis');
    expect(studiesAtYear(CASE_STUDIES, 1947).map((study) => study.id)).toContain('partition-1947');
    expect(nearestStudy(CASE_STUDIES, 1453)?.id).toBe('constantinople-1453');
    expect(nearestStudy(CASE_STUDIES, 5000)?.id).toBe('berlin-wall');
  });
});
