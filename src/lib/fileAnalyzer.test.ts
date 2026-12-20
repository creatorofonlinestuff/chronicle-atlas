import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import {
  csvPlaces,
  extractPlaces,
  extractYears,
  geojsonPlaces,
  pdfTextStrings,
  salientTerms,
  seedFromAnalysis,
  tokenize,
} from './fileAnalyzer';

const scenario = SCENARIO_BY_ID['grand-trunk'];

describe('file analyzer', () => {
  it('tokenizes prose and drops stopwords', () => {
    const tokens = tokenize('The road and the caravan went to Delhi.');
    expect(tokens).toContain('road');
    expect(tokens).toContain('caravan');
    expect(tokens).not.toContain('the');
    expect(tokens).not.toContain('and');
  });

  it('ranks terms that are salient against the era corpus', () => {
    const terms = salientTerms(['indigo', 'indigo', 'road'], ['road road road', 'caravan road']);
    expect(terms[0].term).toBe('indigo');
    expect(terms[0].count).toBe(2);
    expect(terms[0].bm25).toBeGreaterThan(0);
  });

  it('extracts and tallies explicit years', () => {
    const years = extractYears('In 1600 the caravan moved; again in 1600. By 1707 it had stopped.');
    expect(years[0]).toEqual({ year: 1600, count: 2 });
    expect(years.find((y) => y.year === 1707)?.count).toBe(1);
  });

  it('matches scenario hubs in free text', () => {
    const places = extractPlaces('Caravans reached Delhi and Surat, then Delhi again.', scenario);
    expect(places.find((p) => p.name === 'Delhi')?.count).toBe(2);
    expect(places.find((p) => p.name === 'Surat')?.count).toBe(1);
    expect(places.find((p) => p.name === 'Delhi')?.hubId).toBe('delhi');
  });

  it('parses place rows from CSV', () => {
    const places = csvPlaces('name,lon,lat\nDelhi,77.2,28.6\nBad,not-a-number,28.6');
    expect(places).toEqual([{ name: 'Delhi', lon: 77.2, lat: 28.6 }]);
  });

  it('parses point features from GeoJSON', () => {
    const places = geojsonPlaces({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'Port Alpha' },
          geometry: { type: 'Point', coordinates: [72.8, 21.1] },
        },
        {
          type: 'Feature',
          properties: { name: 'Port Beta' },
          geometry: { type: 'Point', coordinates: [88.3, 22.5] },
        },
      ],
    });
    expect(places).toHaveLength(2);
    expect(places[0]).toEqual({ name: 'Port Alpha', lon: 72.8, lat: 21.1 });
  });

  it('pulls text literals out of PDF content streams', () => {
    const text = pdfTextStrings('BT (Hello) Tj [(World) -20 (again)] TJ ET');
    expect(text).toContain('Hello');
    expect(text).toContain('World');
    expect(text).toContain('again');
  });

  it('forges a scenario seed from years, places and tokens', () => {
    const seed = seedFromAnalysis(
      {
        title: 'Ledger',
        tokens: ['drought', 'tariff', 'tariff', 'grain'],
        years: [{ year: 1600, count: 2 }],
        places: [
          { name: 'Delhi', count: 3, hubId: 'delhi' },
          { name: 'Surat', count: 1, hubId: 'surat' },
        ],
      },
      scenario,
    );
    expect(seed.startYear).toBeLessThanOrEqual(1600);
    expect(seed.endYear).toBeGreaterThan(seed.startYear);
    expect(seed.hubIds).toContain('delhi');
    expect(seed.monsoon).toBe('failure');
    expect(seed.tariff).toBeGreaterThan(0.02);
  });
});
