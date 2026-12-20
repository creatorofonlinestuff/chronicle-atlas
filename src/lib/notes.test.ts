import { describe, expect, it } from 'vitest';
import type { Metrics } from '../data/types';
import { analyzeNote, claimChecks, conceptCentrality, createNote, parseNotes } from './notes';

const metrics: Metrics = {
  year: 1700,
  gdpIndex: 5000,
  tradeVolume: 200,
  avgProsperity: 62,
  famineRisk: 0.72,
  waterStress: 0.58,
  coalitionCount: 3,
  maxUtilization: 1.2,
};

const recorded: Metrics = { ...metrics, tradeVolume: 240, famineRisk: 0.4 };

describe('notes', () => {
  it('drops invalid notes and clamps text on parse', () => {
    const parsed = parseNotes([
      { id: 'n1', text: 'valid', year: 1700, scenarioId: 'grand-trunk', branchKey: 'abc' },
      { id: 'n2', text: 42, year: 1700, scenarioId: 'grand-trunk', branchKey: 'abc' },
      { nonsense: true },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed?.[0].id).toBe('n1');
  });

  it('returns null for a non-array payload', () => {
    expect(parseNotes({})).toBeNull();
  });

  it('extracts a concept graph with centrality shares', () => {
    const concepts = conceptCentrality('canal canal water water famine relief canal'.split(' '));
    expect(concepts.length).toBeGreaterThan(0);
    expect(concepts[0].term).toBe('canal');
    expect(concepts.reduce((s, c) => s + c.centrality, 0)).toBeLessThanOrEqual(1.0001);
  });

  it('marks a claim consistent with a worsening metric', () => {
    const claims = claimChecks('Famine risk will rise as the monsoon fails.', { metrics, recorded });
    expect(claims[0].status).toBe('consistent');
    expect(claims[0].evidence).toContain('famine risk');
  });

  it('marks a claim contradicted by the ledger', () => {
    const claims = claimChecks('Trade will boom across the northern markets.', { metrics, recorded });
    expect(claims[0].status).toBe('contradicted');
  });

  it('ignores sentences with no simulated metric', () => {
    expect(claimChecks('The caravanserai keeper was tired.', { metrics, recorded })).toEqual([]);
  });

  it('computes bounded information measures', () => {
    const note = createNote({ text: 'Canal water famine relief', year: 1700, scenarioId: 'grand-trunk', branchKey: 'k' });
    const analysis = analyzeNote(note, { metrics, recorded });
    expect(analysis.wordCount).toBe(4);
    expect(analysis.entropy).toBeGreaterThan(0);
    expect(analysis.informationDensity).toBeGreaterThanOrEqual(0);
    expect(analysis.informationDensity).toBeLessThanOrEqual(1);
  });

  it('stamps notes with their year, branch and optional hub', () => {
    const note = createNote({ text: 'x', year: 1700, scenarioId: 'grand-trunk', branchKey: 'branch', hubId: 'delhi' });
    expect(note.year).toBe(1700);
    expect(note.branchKey).toBe('branch');
    expect(note.hubId).toBe('delhi');
    expect(note.createdAt.length).toBeGreaterThan(10);
  });
});
