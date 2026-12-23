import { describe, expect, it } from 'vitest';
import {
  CARTO_SCHEMA,
  buildBibTeX,
  buildCartoJson,
  composeMapSnapshot,
  escapeBibTeX,
  type CartoExportInput,
} from './cartoExport';

const input: CartoExportInput = {
  scenarioTitle: 'Grand Trunk Road & Subcontinental Trade',
  year: 1757,
  branch: 'abc123',
  locale: 'en',
  studies: [
    { id: 'plassey', title: 'Battle of Plassey', span: '1757 CE', region: 'Bengal' },
    { id: 'meiji', title: 'Meiji Restoration', span: '1868 CE', region: 'Japan' },
  ],
  edges: [
    { from: 'plassey', to: 'partition-1947', type: 'SUZERAINTY_SHIFT' },
    { from: 'meiji', to: 'plassey', type: 'PARALLEL_DEVELOPMENT' },
  ],
  polities: ['Mughal Empire', 'Bengal Subah', 'Mughal Empire'],
  severed: ['TRIGGERED:b->c', 'TRIGGERED:a->b'],
  attribution: {
    source: 'historical-basemaps',
    license: 'GPL-3.0',
    licenseUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
    commit: '2bc211ee968eef5706857a171e68c199ae47c80f',
  },
  generatedAt: '2026-12-23T00:00:00.000Z',
};

describe('cartographic and citation export', () => {
  it('builds a stable, sorted JSON dossier', () => {
    const parsed = JSON.parse(buildCartoJson(input));
    expect(parsed.schema).toBe(CARTO_SCHEMA);
    expect(parsed.polities).toEqual(['Bengal Subah', 'Mughal Empire']);
    expect(parsed.severed).toEqual(['TRIGGERED:a->b', 'TRIGGERED:b->c']);
    expect(parsed.studies.map((study: { id: string }) => study.id)).toEqual(['meiji', 'plassey']);
    expect(parsed.causalEdges.map((edge: { from: string }) => edge.from)).toEqual(['meiji', 'plassey']);
    expect(parsed.attribution.commit).toBe(input.attribution.commit);
    expect(buildCartoJson(input)).toBe(buildCartoJson(input));
  });

  it('escapes BibTeX-sensitive characters', () => {
    expect(escapeBibTeX('A & B % C_1 {x}')).toBe('A \\& B \\% C\\_1 \\{x\\}');
  });

  it('builds a BibTeX entry with the branch, cases and attribution', () => {
    const bib = buildBibTeX(input);
    expect(bib).toContain('@misc{chronicleAtlas1757plassey,');
    expect(bib).toContain('author = {{Chronicle Atlas}},');
    expect(bib).toContain('year = {1757},');
    expect(bib).toContain('Branch abc123');
    expect(bib).toContain('Battle of Plassey');
    expect(bib).toContain('GPL-3.0');
    expect(bib).toContain('commit 2bc211ee968e');
    expect(bib.trim().endsWith('}')).toBe(true);
  });

  it('returns null for the PNG compositor without a browser canvas', async () => {
    await expect(
      composeMapSnapshot({ mapImage: null, year: 1757, polities: [], attribution: 'GPL-3.0' }),
    ).resolves.toBeNull();
    await expect(
      composeMapSnapshot({ mapImage: 'data:image/png;base64,AAAA', year: 1757, polities: [], attribution: 'GPL-3.0' }),
    ).resolves.toBeNull();
  });
});
