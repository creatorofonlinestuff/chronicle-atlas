import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { ascon128aDecrypt, ascon128aEncrypt } from './ascon';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const SEAL_SUITE = 'ascon-128a+xchacha20-poly1305' as const;

export interface SealedEnvelope {
  v: 1;
  suite: typeof SEAL_SUITE;
  kdf: 'sha256-split';
  salt: string;
  asconNonce: string;
  xNonce: string;
  ciphertext: string;
}

export interface SealOptions {
  salt?: Uint8Array;
  asconNonce?: Uint8Array;
  xNonce?: Uint8Array;
}

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const fromBase64 = (text: string): Uint8Array => {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
};

function concat(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function deriveKeys(passphrase: string, salt: Uint8Array): { asconKey: Uint8Array; xKey: Uint8Array } {
  const base = concat(encoder.encode('chronicle-atlas:seal:v1'), salt, encoder.encode(passphrase));
  return {
    asconKey: sha256(concat(encoder.encode('ascon-128a'), base)).slice(0, 16),
    xKey: sha256(concat(encoder.encode('xchacha20-poly1305'), base)),
  };
}

export function sealScenario(plaintext: string, passphrase: string, options: SealOptions = {}): SealedEnvelope {
  if (!passphrase) throw new RangeError('A passphrase is required to seal a scenario');
  const salt = options.salt ?? randomBytes(16);
  const asconNonce = options.asconNonce ?? randomBytes(16);
  const xNonce = options.xNonce ?? randomBytes(24);
  if (salt.length !== 16) throw new RangeError('Seal salt must be 16 bytes');
  if (asconNonce.length !== 16) throw new RangeError('Ascon nonce must be 16 bytes');
  if (xNonce.length !== 24) throw new RangeError('XChaCha nonce must be 24 bytes');
  const { asconKey, xKey } = deriveKeys(passphrase, salt);
  const inner = ascon128aEncrypt(asconKey, asconNonce, encoder.encode(plaintext));
  const outer = xchacha20poly1305(xKey, xNonce).encrypt(inner);
  return {
    v: 1,
    suite: SEAL_SUITE,
    kdf: 'sha256-split',
    salt: toBase64(salt),
    asconNonce: toBase64(asconNonce),
    xNonce: toBase64(xNonce),
    ciphertext: toBase64(outer),
  };
}

export function openSealedScenario(envelope: SealedEnvelope, passphrase: string): string {
  if (!envelope || envelope.v !== 1) throw new Error('Unsupported sealed envelope version');
  if (envelope.suite !== SEAL_SUITE) throw new Error('Unsupported sealed envelope suite');
  if (envelope.kdf !== 'sha256-split') throw new Error('Unsupported sealed envelope KDF');
  let salt: Uint8Array;
  let asconNonce: Uint8Array;
  let xNonce: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = fromBase64(envelope.salt);
    asconNonce = fromBase64(envelope.asconNonce);
    xNonce = fromBase64(envelope.xNonce);
    ciphertext = fromBase64(envelope.ciphertext);
  } catch {
    throw new Error('Malformed sealed envelope parameters');
  }
  if (salt.length !== 16 || asconNonce.length !== 16 || xNonce.length !== 24 || ciphertext.length < 16) {
    throw new Error('Malformed sealed envelope parameters');
  }
  const { asconKey, xKey } = deriveKeys(passphrase, salt);
  const inner = xchacha20poly1305(xKey, xNonce).decrypt(ciphertext);
  return decoder.decode(ascon128aDecrypt(asconKey, asconNonce, inner));
}

export function envelopeSummary(envelope: SealedEnvelope): string {
  return `${envelope.suite} · ${envelope.ciphertext.length} b64 chars`;
}
