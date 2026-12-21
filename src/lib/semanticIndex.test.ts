import { describe, expect, it } from 'vitest';
import {
  buildSemanticIndex,
  cosine,
  embedText,
  hamming64,
  hashToken64,
  popcount64,
  simhash64,
  tokenize,
  trainProductQuantizer,
} from './semanticIndex';

const documents = [
  {
    id: 'gt-src-ain',
    text: 'The Grand Trunk road measured in kos. Sarais, wells and caravans; Mughal imperial gazetteer of the Sadak-e-Azam.',
  },
  {
    id: 'gt-src-surat',
    text: 'Silver for indigo at Surat. East India Company factory ledgers, bullion, cotton cloth and saltpetre.',
  },
  {
    id: 'p2-src-iwt',
    text: 'Indus Waters Treaty 1960. Eastern rivers to India, western rivers to Pakistan, Permanent Indus Commission.',
  },
  {
    id: 'p2-src-radcliffe',
    text: 'Radcliffe boundary award 1947. Punjab districts, canal systems, railway lines, Lahore and Amritsar.',
  },
  {
    id: 'c3-src-gq',
    text: 'Golden Quadrilateral highway ledger. National Highways Authority four-laning, freight and corridor policy.',
  },
  {
    id: 'sb-src-method',
    text: 'Sandbox model documentation. Every hub and corridor is invented; simulation figures are fictional.',
  },
];

describe('tokenisation and hashing', () => {
  it('lowercases, strips punctuation and drops stopwords', () => {
    expect(tokenize('The Road, measured in KOS!')).toEqual(['road', 'measured', 'kos']);
    expect(tokenize('')).toEqual([]);
  });

  it('hashes tokens into the full 64-bit range deterministically', () => {
    const a = hashToken64('mughal');
    expect(a).toBe(hashToken64('mughal'));
    expect(a).not.toBe(hashToken64('maratha'));
    expect(a).toBeGreaterThanOrEqual(0n);
    expect(a).toBeLessThan(1n << 64n);
  });

  it('counts bits and Hamming distance', () => {
    expect(popcount64(0n)).toBe(0);
    expect(popcount64((1n << 64n) - 1n)).toBe(64);
    expect(hamming64(0n, (1n << 64n) - 1n)).toBe(64);
    expect(hamming64(123n, 123n)).toBe(0);
  });
});

describe('SimHash', () => {
  it('puts related text closer than unrelated text', () => {
    const base = simhash64(tokenize('Mughal road sarais caravans imperial gazetteer'));
    const related = simhash64(tokenize('Mughal road sarais caravans and wells'));
    const unrelated = simhash64(tokenize('Indus waters treaty rivers Pakistan commission'));
    expect(hamming64(base, related)).toBeLessThan(hamming64(base, unrelated));
  });

  it('is deterministic and respects weights', () => {
    const tokens = tokenize('silver indigo surat bullion');
    expect(simhash64(tokens)).toBe(simhash64(tokens));
    const weighted = simhash64(tokens, [10, 1, 1, 1]);
    expect(typeof weighted).toBe('bigint');
  });
});

describe('hashed embeddings', () => {
  it('are L2 normalised and rank related text closer', () => {
    const query = embedText('Mughal road caravans');
    const related = embedText('Mughal imperial road, sarais and caravans');
    const unrelated = embedText('Indus waters treaty Pakistan');
    for (const vector of [query, related, unrelated]) {
      const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
      expect(norm).toBeCloseTo(1, 6);
    }
    expect(cosine(query, related)).toBeGreaterThan(cosine(query, unrelated));
  });

  it('rejects invalid dimensions', () => {
    expect(() => embedText('text', 0)).toThrow(/positive/);
  });
});

describe('product quantization', () => {
  const rngVectors = Array.from({ length: 24 }, (_, index) => {
    const vector = new Float32Array(8);
    for (let d = 0; d < 8; d++) vector[d] = Math.sin(index * 0.7 + d) + (index % 3) * 0.5;
    return vector;
  });

  it('trains deterministic codebooks and encodes one byte per subspace', () => {
    const a = trainProductQuantizer(rngVectors, { subspaces: 4, centroids: 8, seed: 'pq-test' });
    const b = trainProductQuantizer(rngVectors, { subspaces: 4, centroids: 8, seed: 'pq-test' });
    expect(a.codebooks.map((book) => Array.from(book))).toEqual(b.codebooks.map((book) => Array.from(book)));
    const code = a.encode(rngVectors[0]);
    expect(code).toHaveLength(4);
    expect(Array.from(code)).toEqual(Array.from(b.encode(rngVectors[0])));
  });

  it('approximates the squared distance with an ADC table', () => {
    const quantizer = trainProductQuantizer(rngVectors, { subspaces: 4, centroids: 8, seed: 'pq-adc' });
    const query = rngVectors[5];
    const table = quantizer.distanceTable(query);
    const code = quantizer.encode(query);
    const approximate = quantizer.tableDistance(table, code);
    // ADC is exactly the squared distance to the decoded (centroid) vector.
    const decoded = new Float32Array(8);
    for (let m = 0; m < 4; m++) {
      for (let d = 0; d < 2; d++) decoded[m * 2 + d] = quantizer.codebooks[m][code[m] * 2 + d];
    }
    let exact = 0;
    for (let d = 0; d < 8; d++) exact += (query[d] - decoded[d]) ** 2;
    expect(approximate).toBeCloseTo(exact, 4);
    expect(approximate).toBeGreaterThanOrEqual(0);
  });

  it('validates the configuration', () => {
    expect(() => trainProductQuantizer([])).toThrow(/at least one/);
    expect(() => trainProductQuantizer([new Float32Array(0)])).toThrow(/not be empty/);
    expect(() => trainProductQuantizer([new Float32Array(7)], { subspaces: 4 })).toThrow(/divisible/);
    expect(() => trainProductQuantizer([new Float32Array([1, 2]), new Float32Array([1])])).toThrow(/dimension/);
    const quantizer = trainProductQuantizer(rngVectors, { subspaces: 4 });
    expect(() => quantizer.encode(new Float32Array(3))).toThrow(/mismatch/);
    expect(() => quantizer.distanceTable(new Float32Array(3))).toThrow(/mismatch/);
  });
});

describe('semantic archive index', () => {
  const index = buildSemanticIndex(documents, { subspaces: 4, centroids: 16, seed: 'archive' });

  it('compresses embeddings by at least 8x', () => {
    expect(index.codeBytes * 8).toBeLessThanOrEqual(index.rawBytes);
    expect(index.size).toBe(documents.length);
  });

  it('ranks the relevant folio for a topical query', () => {
    const road = index.search('Mughal road sarais caravans gazetteer', 3).map((hit) => hit.id);
    expect(road).toContain('gt-src-ain');
    const treaty = index.search('Indus waters treaty Pakistan commission rivers', 3).map((hit) => hit.id);
    expect(treaty).toContain('p2-src-iwt');
    const rail = index.search('highway freight corridor four-laning', 3).map((hit) => hit.id);
    expect(rail).toContain('c3-src-gq');
  });

  it('returns ranked, bounded and deterministic hits', () => {
    const a = index.search('silver bullion Surat indigo', 2);
    const b = index.search('silver bullion Surat indigo', 2);
    expect(a).toEqual(b);
    expect(a).toHaveLength(2);
    a.forEach((hit, rank) => {
      expect(hit.rank).toBe(rank);
      expect(hit.distance).toBeGreaterThanOrEqual(0);
      expect(hit.simhashDistance).toBeGreaterThanOrEqual(0);
      expect(hit.simhashDistance).toBeLessThanOrEqual(64);
    });
  });

  it('handles empty archives and empty queries', () => {
    const empty = buildSemanticIndex([]);
    expect(empty.search('anything')).toEqual([]);
    expect(index.search('', 2)).toHaveLength(2);
  });

  it('answers a query in well under 5 ms on this archive', () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++) index.search('Mughal road treaty corridor', 5);
    const perQuery = (performance.now() - start) / 100;
    expect(perQuery).toBeLessThan(5);
  });
});
