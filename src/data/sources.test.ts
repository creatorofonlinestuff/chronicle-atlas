import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from './scenarios';
import { ARCHIVAL_SOURCES, SOURCE_KINDS, sourcesForScenario } from './sources';

describe('archival sources', () => {
  it('keeps ids unique and scenarios real', () => {
    const ids = new Set(ARCHIVAL_SOURCES.map((source) => source.id));
    expect(ids.size).toBe(ARCHIVAL_SOURCES.length);
    for (const source of ARCHIVAL_SOURCES) {
      expect(SCENARIO_BY_ID[source.scenarioId], source.scenarioId).toBeDefined();
      expect(SOURCE_KINDS).toContain(source.kind);
      expect(source.title.length).toBeGreaterThan(0);
      expect(source.citation.length).toBeGreaterThan(0);
      expect(source.excerpt.length).toBeGreaterThan(40);
      expect(source.context.length).toBeGreaterThan(0);
    }
  });

  it('curates at least one folio for every shipped scenario', () => {
    for (const id of Object.keys(SCENARIO_BY_ID)) {
      expect(sourcesForScenario(id).length, id).toBeGreaterThanOrEqual(1);
    }
  });

  it('gives every debate two or more positions', () => {
    for (const source of ARCHIVAL_SOURCES.filter((entry) => entry.kind === 'debate')) {
      expect(source.positions?.length ?? 0).toBeGreaterThanOrEqual(2);
      for (const position of source.positions ?? []) {
        expect(position.school.length).toBeGreaterThan(0);
        expect(position.claim.length).toBeGreaterThan(0);
      }
    }
  });
});
