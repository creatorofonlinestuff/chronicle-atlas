const MASK64 = (1n << 64n) - 1n;
const RATE = 16;
const IV = 1n | (12n << 16n) | (8n << 20n) | (128n << 24n) | (16n << 40n);
const DSEP = 0x80n << 56n;

const P12 = [0xf0n, 0xe1n, 0xd2n, 0xc3n, 0xb4n, 0xa5n, 0x96n, 0x87n, 0x78n, 0x69n, 0x5an, 0x4bn];
const P8 = [0xb4n, 0xa5n, 0x96n, 0x87n, 0x78n, 0x69n, 0x5an, 0x4bn];

function rotr(x: bigint, n: number): bigint {
  const k = BigInt(n);
  return ((x >> k) | (x << (64n - k))) & MASK64;
}

function round(s: bigint[], c: bigint): void {
  s[2] ^= c;
  s[0] ^= s[4];
  s[4] ^= s[3];
  s[2] ^= s[1];
  let t0 = s[0] ^ (~s[1] & s[2]);
  let t1 = s[1] ^ (~s[2] & s[3]);
  let t2 = s[2] ^ (~s[3] & s[4]);
  let t3 = s[3] ^ (~s[4] & s[0]);
  let t4 = s[4] ^ (~s[0] & s[1]);
  t1 ^= t0;
  t0 ^= t4;
  t3 ^= t2;
  t2 = ~t2 & MASK64;
  s[0] = (t0 ^ rotr(t0, 19) ^ rotr(t0, 28)) & MASK64;
  s[1] = (t1 ^ rotr(t1, 61) ^ rotr(t1, 39)) & MASK64;
  s[2] = (t2 ^ rotr(t2, 1) ^ rotr(t2, 6)) & MASK64;
  s[3] = (t3 ^ rotr(t3, 10) ^ rotr(t3, 17)) & MASK64;
  s[4] = (t4 ^ rotr(t4, 7) ^ rotr(t4, 41)) & MASK64;
}

function permute(s: bigint[], constants: bigint[]): void {
  for (const c of constants) round(s, c);
}

function load(bytes: Uint8Array, offset: number, n: number): bigint {
  let x = 0n;
  for (let i = 0; i < n; i++) x |= BigInt(bytes[offset + i]) << BigInt(8 * i);
  return x;
}

function store(out: Uint8Array, offset: number, x: bigint, n: number): void {
  for (let i = 0; i < n; i++) out[offset + i] = Number((x >> BigInt(8 * i)) & 0xffn);
}

const pad = (n: number): bigint => 1n << BigInt(8 * n);
const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

function init(key: Uint8Array, nonce: Uint8Array): bigint[] {
  if (key.length !== 16) throw new RangeError('Ascon-128a key must be 16 bytes');
  if (nonce.length !== 16) throw new RangeError('Ascon-128a nonce must be 16 bytes');
  const k0 = load(key, 0, 8);
  const k1 = load(key, 8, 8);
  const s = [IV, k0, k1, load(nonce, 0, 8), load(nonce, 8, 8)];
  permute(s, P12);
  s[3] ^= k0;
  s[4] ^= k1;
  return s;
}

function absorbAd(s: bigint[], ad: Uint8Array): void {
  if (ad.length === 0) return;
  let offset = 0;
  let remaining = ad.length;
  while (remaining >= RATE) {
    s[0] ^= load(ad, offset, 8);
    s[1] ^= load(ad, offset + 8, 8);
    permute(s, P8);
    offset += RATE;
    remaining -= RATE;
  }
  if (remaining >= 8) {
    s[0] ^= load(ad, offset, 8);
    s[1] ^= load(ad, offset + 8, remaining - 8);
    s[1] ^= pad(remaining - 8);
  } else {
    s[0] ^= load(ad, offset, remaining);
    s[0] ^= pad(remaining);
  }
  permute(s, P8);
}

export function ascon128aEncrypt(
  key: Uint8Array,
  nonce: Uint8Array,
  plaintext: Uint8Array,
  associatedData: Uint8Array = new Uint8Array(),
): Uint8Array {
  const s = init(key, nonce);
  absorbAd(s, associatedData);
  s[4] ^= DSEP;
  const out = new Uint8Array(plaintext.length + 16);
  let offset = 0;
  let remaining = plaintext.length;
  while (remaining >= RATE) {
    s[0] ^= load(plaintext, offset, 8);
    s[1] ^= load(plaintext, offset + 8, 8);
    store(out, offset, s[0], 8);
    store(out, offset + 8, s[1], 8);
    permute(s, P8);
    offset += RATE;
    remaining -= RATE;
  }
  if (remaining >= 8) {
    s[0] ^= load(plaintext, offset, 8);
    s[1] ^= load(plaintext, offset + 8, remaining - 8);
    store(out, offset, s[0], 8);
    store(out, offset + 8, s[1], remaining - 8);
    s[1] ^= pad(remaining - 8);
  } else {
    s[0] ^= load(plaintext, offset, remaining);
    store(out, offset, s[0], remaining);
    s[0] ^= pad(remaining);
  }
  s[2] ^= load(key, 0, 8);
  s[3] ^= load(key, 8, 8);
  permute(s, P12);
  s[3] ^= load(key, 0, 8);
  s[4] ^= load(key, 8, 8);
  store(out, plaintext.length, s[3], 8);
  store(out, plaintext.length + 8, s[4], 8);
  return out;
}

export function ascon128aDecrypt(
  key: Uint8Array,
  nonce: Uint8Array,
  sealed: Uint8Array,
  associatedData: Uint8Array = new Uint8Array(),
): Uint8Array {
  if (sealed.length < 16) throw new RangeError('Ascon-128a ciphertext is shorter than the tag');
  const s = init(key, nonce);
  absorbAd(s, associatedData);
  s[4] ^= DSEP;
  const ctLength = sealed.length - 16;
  const out = new Uint8Array(ctLength);
  let offset = 0;
  let remaining = ctLength;
  while (remaining >= RATE) {
    const c0 = load(sealed, offset, 8);
    const c1 = load(sealed, offset + 8, 8);
    store(out, offset, s[0] ^ c0, 8);
    store(out, offset + 8, s[1] ^ c1, 8);
    s[0] = c0;
    s[1] = c1;
    permute(s, P8);
    offset += RATE;
    remaining -= RATE;
  }
  if (remaining >= 8) {
    const c0 = load(sealed, offset, 8);
    const c1 = load(sealed, offset + 8, remaining - 8);
    store(out, offset, s[0] ^ c0, 8);
    store(out, offset + 8, s[1] ^ c1, remaining - 8);
    s[0] = c0;
    s[1] = (s[1] & ~((1n << BigInt(8 * (remaining - 8))) - 1n)) | c1;
    s[1] ^= pad(remaining - 8);
  } else {
    const c0 = load(sealed, offset, remaining);
    store(out, offset, s[0] ^ c0, remaining);
    s[0] = (s[0] & ~((1n << BigInt(8 * remaining)) - 1n)) | c0;
    s[0] ^= pad(remaining);
  }
  s[2] ^= load(key, 0, 8);
  s[3] ^= load(key, 8, 8);
  permute(s, P12);
  s[3] ^= load(key, 0, 8);
  s[4] ^= load(key, 8, 8);
  const tag = new Uint8Array(16);
  store(tag, 0, s[3], 8);
  store(tag, 8, s[4], 8);
  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= tag[i] ^ sealed[ctLength + i];
  if (diff !== 0) throw new Error('Ascon-128a authentication failed');
  return out;
}

export function ascon128aSeal(key: Uint8Array, nonce: Uint8Array, plaintext: Uint8Array): Uint8Array {
  return ascon128aEncrypt(key, nonce, plaintext);
}

export const asconBytes = { concat };
