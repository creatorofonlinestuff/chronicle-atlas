/**
 * Offline semantic indexing for the source archive.
 *
 * - 64-bit SimHash over token features (BigInt, so no 53-bit precision loss)
 *   gives a cheap Hamming-distance prefilter.
 * - Product Quantization splits the hashed embedding into M subspaces, learns
 *   K centroids per subspace with deterministic k-means, and stores one byte
 *   per subspace. Queries use asymmetric distance computation (ADC): build a
 *   M x K table once, then each document costs M table lookups.
 *
 * Everything is deterministic and local; no network, no model weights.
 */

import { Pcg64 } from '../sim/merkleTimeline';

const TEXT = new TextEncoder();

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it', 'its',
  'of', 'on', 'or', 'the', 'their', 'this', 'to', 'was', 'were', 'with', 'which', 'while', 'that',
  'these', 'those', 'has', 'have', 'had', 'not', 'but', 'they', 'them', 'than', 'then', 'so', 'such',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

/** FNV-1a 64 with a splitmix64 finalizer. */
export function hashToken64(token: string): bigint {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (const byte of TEXT.encode(token)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * prime);
  }
  hash ^= hash >> 33n;
  hash = BigInt.asUintN(64, hash * 0xff51afd7ed558ccdn);
  hash ^= hash >> 33n;
  hash = BigInt.asUintN(64, hash * 0xc4ceb9fe1a85ec53n);
  hash ^= hash >> 33n;
  return BigInt.asUintN(64, hash);
}

export function popcount64(value: bigint): number {
  let x = BigInt.asUintN(64, value);
  let count = 0;
  while (x !== 0n) {
    x &= x - 1n;
    count++;
  }
  return count;
}

export function hamming64(a: bigint, b: bigint): number {
  return popcount64(a ^ b);
}

export function simhash64(tokens: string[], weights?: number[]): bigint {
  const vector = new Float64Array(64);
  tokens.forEach((token, index) => {
    const hash = hashToken64(token);
    const weight = weights?.[index] ?? 1;
    for (let bit = 0; bit < 64; bit++) {
      vector[bit] += ((hash >> BigInt(bit)) & 1n) === 1n ? weight : -weight;
    }
  });
  let out = 0n;
  for (let bit = 0; bit < 64; bit++) if (vector[bit] > 0) out |= 1n << BigInt(bit);
  return out;
}

export const DEFAULT_EMBED_DIM = 32;

/** Signed feature hashing with L2 normalisation. */
export function embedText(text: string, dimension = DEFAULT_EMBED_DIM): Float32Array {
  if (!Number.isInteger(dimension) || dimension <= 0) throw new Error('embedding dimension must be positive');
  const vector = new Float32Array(dimension);
  for (const token of tokenize(text)) {
    const hash = hashToken64(token);
    const index = Number(hash % BigInt(dimension));
    const sign = ((hash >> 63n) & 1n) === 1n ? -1 : 1;
    vector[index] += sign * (1 + Math.log(1 + token.length));
  }
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm);
  if (norm > 0) for (let i = 0; i < dimension; i++) vector[i] /= norm;
  return vector;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) throw new Error('cosine needs equal dimensions');
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / Math.max(1e-12, Math.sqrt(na) * Math.sqrt(nb));
}

export interface PqConfig {
  /** Number of subspaces (bytes per code). */
  subspaces?: number;
  /** Centroids per subspace (<= 256). */
  centroids?: number;
  iterations?: number;
  seed?: bigint | string | number;
}

export interface ProductQuantizer {
  subspaces: number;
  centroids: number;
  dimension: number;
  subDimension: number;
  codebooks: Float32Array[];
  encode(vector: Float32Array): Uint8Array;
  distanceTable(query: Float32Array): Float32Array;
  tableDistance(table: Float32Array, code: Uint8Array): number;
}

function squaredDistance(a: ArrayLike<number>, aOffset: number, b: ArrayLike<number>, bOffset: number, length: number): number {
  let total = 0;
  for (let i = 0; i < length; i++) {
    const diff = a[aOffset + i] - b[bOffset + i];
    total += diff * diff;
  }
  return total;
}

/**
 * Train PQ codebooks with deterministic k-means (PCG64-seeded initialisation,
 * farthest-point reseeding for empty clusters).
 */
export function trainProductQuantizer(vectors: Float32Array[], config: PqConfig = {}): ProductQuantizer {
  if (vectors.length === 0) throw new Error('PQ training needs at least one vector');
  const dimension = vectors[0].length;
  if (dimension === 0) throw new Error('PQ vectors must not be empty');
  for (const vector of vectors) if (vector.length !== dimension) throw new Error('PQ vectors must share a dimension');
  const subspaces = Math.max(1, Math.floor(config.subspaces ?? 4));
  if (dimension % subspaces !== 0) throw new Error('PQ dimension must be divisible by the subspace count');
  const subDimension = dimension / subspaces;
  const centroids = Math.min(256, Math.max(1, Math.floor(config.centroids ?? 16)));
  const iterations = Math.max(1, Math.floor(config.iterations ?? 24));
  const rng = new Pcg64(config.seed ?? 'pq', 0x9e37);
  const codebooks: Float32Array[] = [];

  for (let subspace = 0; subspace < subspaces; subspace++) {
    const offset = subspace * subDimension;
    const points = vectors.map((vector) => vector.subarray(offset, offset + subDimension));
    const book = new Float32Array(centroids * subDimension);
    // Deterministic k-means++ style seeding: first point random, then farthest.
    const chosen = new Set<number>();
    let first = rng.int(points.length);
    chosen.add(first);
    for (let k = 1; k < centroids; k++) {
      let best = -1;
      let bestDistance = -1;
      for (let i = 0; i < points.length; i++) {
        if (chosen.has(i)) continue;
        let nearest = Number.POSITIVE_INFINITY;
        for (const c of chosen) nearest = Math.min(nearest, squaredDistance(points[i], 0, points[c], 0, subDimension));
        if (nearest > bestDistance) {
          bestDistance = nearest;
          best = i;
        }
      }
      chosen.add(best >= 0 ? best : rng.int(points.length));
    }
    [...chosen].slice(0, centroids).forEach((point, k) => {
      for (let d = 0; d < subDimension; d++) book[k * subDimension + d] = points[point][d];
    });

    const assignment = new Uint16Array(points.length);
    for (let iteration = 0; iteration < iterations; iteration++) {
      let moved = 0;
      for (let i = 0; i < points.length; i++) {
        let best = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (let k = 0; k < centroids; k++) {
          const distance = squaredDistance(points[i], 0, book, k * subDimension, subDimension);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = k;
          }
        }
        if (assignment[i] !== best) {
          assignment[i] = best;
          moved++;
        }
      }
      const sums = new Float64Array(centroids * subDimension);
      const counts = new Uint32Array(centroids);
      for (let i = 0; i < points.length; i++) {
        const k = assignment[i];
        counts[k]++;
        for (let d = 0; d < subDimension; d++) sums[k * subDimension + d] += points[i][d];
      }
      for (let k = 0; k < centroids; k++) {
        if (counts[k] === 0) {
          // Reseed an empty centroid with the worst-represented point.
          let worst = 0;
          let worstDistance = -1;
          for (let i = 0; i < points.length; i++) {
            const distance = squaredDistance(points[i], 0, book, assignment[i] * subDimension, subDimension);
            if (distance > worstDistance) {
              worstDistance = distance;
              worst = i;
            }
          }
          for (let d = 0; d < subDimension; d++) book[k * subDimension + d] = points[worst][d];
        } else {
          for (let d = 0; d < subDimension; d++) book[k * subDimension + d] = sums[k * subDimension + d] / counts[k];
        }
      }
      if (moved === 0) break;
    }
    codebooks.push(book);
  }

  const quantizer: ProductQuantizer = {
    subspaces,
    centroids,
    dimension,
    subDimension,
    codebooks,
    encode(vector: Float32Array): Uint8Array {
      if (vector.length !== dimension) throw new Error('PQ encode dimension mismatch');
      const code = new Uint8Array(subspaces);
      for (let subspace = 0; subspace < subspaces; subspace++) {
        const offset = subspace * subDimension;
        const book = codebooks[subspace];
        let best = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (let k = 0; k < centroids; k++) {
          const distance = squaredDistance(vector, offset, book, k * subDimension, subDimension);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = k;
          }
        }
        code[subspace] = best;
      }
      return code;
    },
    distanceTable(query: Float32Array): Float32Array {
      if (query.length !== dimension) throw new Error('PQ query dimension mismatch');
      const table = new Float32Array(subspaces * centroids);
      for (let subspace = 0; subspace < subspaces; subspace++) {
        const offset = subspace * subDimension;
        const book = codebooks[subspace];
        for (let k = 0; k < centroids; k++) {
          table[subspace * centroids + k] = squaredDistance(query, offset, book, k * subDimension, subDimension);
        }
      }
      return table;
    },
    tableDistance(table: Float32Array, code: Uint8Array): number {
      let total = 0;
      for (let subspace = 0; subspace < subspaces; subspace++) total += table[subspace * centroids + code[subspace]];
      return total;
    },
  };
  return quantizer;
}

export interface SemanticDocument {
  id: string;
  text: string;
}

export interface SemanticHit {
  id: string;
  distance: number;
  simhashDistance: number;
  rank: number;
}

export interface SemanticIndexConfig extends PqConfig {
  /** Maximum SimHash Hamming distance for the prefilter (0-64). */
  simhashThreshold?: number;
  dimension?: number;
}

export class SemanticIndex {
  readonly documents: SemanticDocument[];
  readonly quantizer: ProductQuantizer;
  readonly codes: Uint8Array[];
  readonly hashes: bigint[];
  readonly embeddings: Float32Array[];
  readonly simhashThreshold: number;
  readonly dimension: number;

  constructor(documents: SemanticDocument[], quantizer: ProductQuantizer, embeddings: Float32Array[], threshold: number) {
    this.documents = documents;
    this.quantizer = quantizer;
    this.embeddings = embeddings;
    this.codes = embeddings.map((vector) => quantizer.encode(vector));
    this.hashes = documents.map((document) => simhash64(tokenize(document.text)));
    this.simhashThreshold = threshold;
    this.dimension = quantizer.dimension;
  }

  get size(): number {
    return this.documents.length;
  }

  get codeBytes(): number {
    return this.codes.reduce((sum, code) => sum + code.byteLength, 0);
  }

  get rawBytes(): number {
    return this.embeddings.length * this.dimension * 4;
  }

  search(query: string, k = 8): SemanticHit[] {
    if (this.documents.length === 0) return [];
    const embedding = embedText(query, this.dimension);
    const queryHash = simhash64(tokenize(query));
    const table = this.quantizer.distanceTable(embedding);
    const hamming = this.hashes.map((hash) => hamming64(queryHash, hash));
    const passing = hamming.flatMap((distance, index) => (distance <= this.simhashThreshold ? [index] : []));
    // The SimHash band is a prefilter, not a hard gate: when it is too narrow
    // fill the candidate set with the closest hashes so a short query still
    // returns k results. ADC runs only on the resulting candidates.
    let candidates = passing;
    if (passing.length < k) {
      const rest = hamming
        .flatMap((distance, index) => (distance > this.simhashThreshold ? [index] : []))
        .sort((a, b) => hamming[a] - hamming[b] || a - b);
      candidates = [...passing, ...rest];
    }
    return candidates
      .map((index) => ({
        id: this.documents[index].id,
        distance: this.quantizer.tableDistance(table, this.codes[index]),
        simhashDistance: hamming[index],
      }))
      .sort((a, b) => a.distance - b.distance || a.simhashDistance - b.simhashDistance || a.id.localeCompare(b.id))
      .slice(0, Math.max(0, k))
      .map((hit, rank) => ({ ...hit, rank }));
  }
}

export function buildSemanticIndex(documents: SemanticDocument[], config: SemanticIndexConfig = {}): SemanticIndex {
  const dimension = config.dimension ?? DEFAULT_EMBED_DIM;
  const embeddings = documents.map((document) => embedText(document.text, dimension));
  if (documents.length === 0) {
    const quantizer = trainProductQuantizer([new Float32Array(dimension)], config);
    return new SemanticIndex([], quantizer, [], config.simhashThreshold ?? 28);
  }
  const quantizer = trainProductQuantizer(embeddings, config);
  return new SemanticIndex(documents, quantizer, embeddings, config.simhashThreshold ?? 28);
}

export const SEMANTIC_MODEL = {
  hash: 'SimHash-64 (FNV-1a + splitmix64 finalizer)',
  quantizer: 'PQ: M subspaces × K centroids, ADC lookup',
  embedding: 'signed feature hashing, L2 normalised',
} as const;
