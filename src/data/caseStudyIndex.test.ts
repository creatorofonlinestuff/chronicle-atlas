import { describe, expect, it } from 'vitest';
import { CASE_STUDIES } from './caseStudiesData';
import { CASE_STUDY_INDEX, CASE_STUDY_INDEX_BY_ID } from './caseStudyIndex';

describe('lightweight case index', () => {
  it('mirrors the full corpus without drift', () => {
    expect(CASE_STUDY_INDEX).toHaveLength(CASE_STUDIES.length);
    expect(Object.keys(CASE_STUDY_INDEX_BY_ID)).toHaveLength(CASE_STUDIES.length);
    for (const study of CASE_STUDIES) {
      expect(CASE_STUDY_INDEX_BY_ID[study.id]).toEqual({
        id: study.id,
        title: study.title,
        region: study.region,
        themes: study.themes,
        anchor: study.span.anchor,
        start: study.span.start,
        end: study.span.end,
        lon: study.coord.lon,
        lat: study.coord.lat,
      });
    }
  });
});
