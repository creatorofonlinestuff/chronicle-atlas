import { describe, expect, it } from 'vitest';
import { ascon128aDecrypt, ascon128aEncrypt } from './ascon';

const hex = (s: string): Uint8Array =>
  new Uint8Array((s.match(/../g) ?? []).map((b) => parseInt(b, 16)));
const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

describe('Ascon-AEAD128 (Ascon-128a)', () => {
  it('matches the official KAT for empty plaintext and associated data', () => {
    const key = hex('000102030405060708090A0B0C0D0E0F');
    const nonce = hex('101112131415161718191A1B1C1D1E1F');
    const sealed = ascon128aEncrypt(key, nonce, new Uint8Array());
    expect(toHex(sealed)).toBe('4f9c278211bec9316bf68f46ee8b2ec6');
    expect(ascon128aDecrypt(key, nonce, sealed)).toEqual(new Uint8Array());
  });

  it('matches the official KAT for a one-byte associated data block', () => {
    const key = hex('000102030405060708090A0B0C0D0E0F');
    const nonce = hex('101112131415161718191A1B1C1D1E1F');
    const sealed = ascon128aEncrypt(key, nonce, new Uint8Array(), hex('30'));
    expect(toHex(sealed)).toBe('cccb674fe18a09a285d6ab11b35675c0');
  });

  it('round-trips multi-block plaintext with associated data', () => {
    const key = hex('00112233445566778899AABBCCDDEEFF');
    const nonce = hex('FFEEDDCCBBAA99887766554433221100');
    const ad = new TextEncoder().encode('chronicle header Â· seal 128a');
    const message = new TextEncoder().encode(
      'The Atlas Press records every branch in ink and in field arithmetic. '.repeat(4),
    );
    const sealed = ascon128aEncrypt(key, nonce, message, ad);
    expect(sealed.length).toBe(message.length + 16);
    expect(Array.from(ascon128aDecrypt(key, nonce, sealed, ad))).toEqual(Array.from(message));
  });

  it('rejects a tampered tag or associated data', () => {
    const key = new Uint8Array(16).fill(7);
    const nonce = new Uint8Array(16).fill(9);
    const sealed = ascon128aEncrypt(key, nonce, new TextEncoder().encode('archive'));
    const tampered = sealed.slice();
    tampered[tampered.length - 1] ^= 1;
    expect(() => ascon128aDecrypt(key, nonce, tampered)).toThrow(/authentication/);
    expect(() =>
      ascon128aDecrypt(key, nonce, sealed, new TextEncoder().encode('other ad')),
    ).toThrow(/authentication/);
  });
});

