import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CASE_STUDIES } from '../data/caseStudiesData';
import {
  commonsFileFromUrl,
  enrichCaseStudy,
  fetchWikipediaSummary,
  historianContext,
  parseCommonsImage,
  parseSparqlResults,
  parseWikidataEntity,
  parseWikidataTime,
  parseWikipediaSummary,
  readCache,
  wikidataSparqlUrl,
  wikipediaSummaryUrl,
  type FetchLike,
} from './historicalKnowledge';

function jsonResponse(data: unknown, ok = true): Response {
  return { ok, json: async () => data } as unknown as Response;
}

const study = CASE_STUDIES[0];

describe('Wikipedia summary validation', () => {
  it('accepts a real summary and caps the extract', () => {
    const parsed = parseWikipediaSummary({
      title: 'Indus Valley Civilisation',
      extract: 'The Indus Valley Civilisation was a Bronze Age civilisation in the northwestern regions of South Asia.',
      description: 'Bronze Age civilisation',
      coordinates: { lon: 68.1, lat: 27.3 },
      thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Mohenjo-daro.jpg/320px-Mohenjo-daro.jpg', width: 320, height: 240 },
      content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Indus_Valley_Civilisation' } },
      pageid: 123,
    });
    expect(parsed?.title).toBe('Indus Valley Civilisation');
    expect(parsed?.coordinates).toEqual({ lon: 68.1, lat: 27.3 });
    expect(parsed?.thumbnail?.width).toBe(320);
    expect(parsed?.pageId).toBe(123);
  });

  it('rejects disambiguation pages, missing extracts and invalid coordinates', () => {
    expect(parseWikipediaSummary({ type: 'disambiguation', title: 'Muziris', extract: 'X' })).toBeNull();
    expect(parseWikipediaSummary({ title: 'Muziris' })).toBeNull();
    const parsed = parseWikipediaSummary({
      title: 'Bad coordinates',
      extract: 'Text',
      coordinates: { lon: 999, lat: 27 },
      thumbnail: { source: 'http://insecure.example/x.jpg', width: 10, height: 10 },
    });
    expect(parsed?.coordinates).toBeUndefined();
    expect(parsed?.thumbnail).toBeUndefined();
  });

  it('encodes titles in the REST URL and returns null on a failed request', async () => {
    expect(wikipediaSummaryUrl('Indus Valley Civilisation')).toBe(
      'https://en.wikipedia.org/api/rest_v1/page/summary/Indus_Valley_Civilisation',
    );
    const fetchImpl = vi.fn(async () => jsonResponse({}, false)) as unknown as FetchLike;
    await expect(fetchWikipediaSummary('Indus Valley Civilisation', fetchImpl)).resolves.toBeNull();
  });
});

describe('Wikidata and Commons validation', () => {
  it('parses coordinates, inception and instance-of claims', () => {
    const entity = parseWikidataEntity({
      entities: {
        Q1: {
          id: 'Q1',
          labels: { en: { value: 'Magadha' } },
          descriptions: { en: { value: 'ancient kingdom' } },
          claims: {
            P625: [{ mainsnak: { datavalue: { value: { latitude: 25.6, longitude: 85.1 } } } }],
            P571: [{ mainsnak: { datavalue: { value: { time: '-0500-00-00T00:00:00Z' } } } }],
            P31: [{ mainsnak: { datavalue: { value: { 'numeric-id': 5 } } } }],
          },
        },
      },
    });
    expect(entity?.id).toBe('Q1');
    expect(entity?.coordinate).toEqual({ lon: 85.1, lat: 25.6 });
    expect(entity?.inception).toBe('-0500-00-00T00:00:00Z');
    expect(entity?.instanceOf).toEqual(['Q5']);
  });

  it('rejects missing entities and malformed responses', () => {
    expect(parseWikidataEntity({ entities: { '-1': { id: '-1', missing: '' } } })).toBeNull();
    expect(parseWikidataEntity(null)).toBeNull();
  });

  it('parses SPARQL bindings', () => {
    const rows = parseSparqlResults({
      results: {
        bindings: [
          { capitalLabel: { value: 'Pataliputra' }, inception: { value: '+320-00-00T00:00:00Z' } },
          { capitalLabel: { value: 'Too many?' }, bogus: 'not an object' },
        ],
      },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].capitalLabel).toBe('Pataliputra');
    expect(rows[1].bogus).toBeUndefined();
    expect(wikidataSparqlUrl('SELECT * WHERE { ?s ?p ?o }')).toContain('query=SELECT%20*');
  });

  it('strips HTML attribution from Commons metadata', () => {
    const image = parseCommonsImage({
      query: {
        pages: {
          '1': {
            title: 'File:Mohenjo-daro.jpg',
            imageinfo: [
              {
                thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Mohenjo-daro.jpg/640px-Mohenjo-daro.jpg',
                thumbwidth: 640,
                thumbheight: 480,
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:Mohenjo-daro.jpg',
                extmetadata: {
                  Artist: { value: '<a href="x">Jane Doe</a>' },
                  LicenseShortName: { value: 'CC BY-SA 4.0' },
                },
              },
            ],
          },
        },
      },
    });
    expect(image?.artist).toBe('Jane Doe');
    expect(image?.license).toBe('CC BY-SA 4.0');
    expect(image?.width).toBe(640);
  });

  it('parses Wikidata time strings without inventing a year zero', () => {
    expect(parseWikidataTime('+1754-00-00T00:00:00Z')).toBe(1754);
    expect(parseWikidataTime('-0044-03-15T00:00:00Z')).toBe(-44);
    expect(parseWikidataTime('0000-00-00T00:00:00Z')).toBeNull();
    expect(parseWikidataTime(undefined)).toBeNull();
  });
});

describe('Commons file recovery', () => {
  it('recovers file names from thumb and original Wikimedia URLs', () => {
    expect(
      commonsFileFromUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Mohenjo-daro.jpg/320px-Mohenjo-daro.jpg'),
    ).toBe('File:Mohenjo-daro.jpg');
    expect(commonsFileFromUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Mohenjo-daro.jpg')).toBe(
      'File:Mohenjo-daro.jpg',
    );
    expect(commonsFileFromUrl('https://example.com/image.jpg')).toBeNull();
    expect(commonsFileFromUrl(undefined)).toBeNull();
  });
});

describe('enrichCaseStudy fallbacks', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('stays offline and keeps the curated dossier when every API fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const dossier = await enrichCaseStudy(study, { fetchImpl, now: 1_000 });
    expect(dossier.source).toBe('offline');
    expect(dossier.studyId).toBe(study.id);
    expect(dossier.wikipedia).toBeUndefined();
    expect(dossier.notes.length).toBeGreaterThanOrEqual(2);
    expect(study.title).toContain('Indus');
  });

  it('merges live data, caches it and serves the cache on a later failure', async () => {
    const fetchImpl = vi.fn(async (input: string) => {
      if (input.includes('en.wikipedia.org')) {
        return jsonResponse({
          title: 'Indus Valley Civilisation',
          extract: 'A Bronze Age civilisation of the northwest.',
          thumbnail: {
            source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Mohenjo-daro.jpg/320px-Mohenjo-daro.jpg',
            width: 320,
            height: 240,
          },
          coordinates: { lon: 68.14, lat: 27.33 },
        });
      }
      if (input.includes('wikidata.org')) {
        return jsonResponse({ entities: { Q1: { id: 'Q1', labels: { en: { value: 'Indus Valley Civilisation' } }, claims: {} } } });
      }
      if (input.includes('commons.wikimedia.org')) {
        return jsonResponse({
          query: {
            pages: {
              '1': {
                title: 'File:Mohenjo-daro.jpg',
                imageinfo: [
                  {
                    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Mohenjo-daro.jpg/640px-Mohenjo-daro.jpg',
                    thumbwidth: 640,
                    thumbheight: 480,
                    extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' } },
                  },
                ],
              },
            },
          },
        });
      }
      return jsonResponse({}, false);
    }) as unknown as FetchLike;
    const live = await enrichCaseStudy(study, { fetchImpl, now: 2_000 });
    expect(live.source).toBe('live');
    expect(live.wikipedia?.title).toBe('Indus Valley Civilisation');
    expect(live.wikidata?.id).toBe('Q1');
    expect(live.commons?.license).toBe('CC BY-SA 4.0');
    expect(readCache('dossier:indus-urbanism', 2_001)).not.toBeNull();
    const failing = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const cached = await enrichCaseStudy(study, { fetchImpl: failing, now: 2_002 });
    expect(cached.source).toBe('cache');
    expect(cached.wikipedia?.title).toBe('Indus Valley Civilisation');
  });

  it('builds a context block from curated facts only', () => {
    const context = historianContext(CASE_STUDIES[28]);
    expect(context).toContain('CASE partition-1947');
    expect(context).toContain('1947');
    expect(context).toContain('Radcliffe');
    expect(context).not.toContain('undefined');
  });
});
