import { describe, expect, it } from 'vitest';
import { envelopeSummary, openSealedScenario, sealScenario, SEAL_SUITE } from './seal';

const fixed = {
  salt: new Uint8Array(16).fill(3),
  asconNonce: new Uint8Array(16).fill(4),
  xNonce: new Uint8Array(24).fill(5),
};

describe('Sealed scenario envelopes', () => {
  it('round-trips a scenario through Ascon-128a and XChaCha20-Poly1305', () => {
    const plaintext = JSON.stringify({ title: 'Grand Trunk Road', year: 1560, forks: ['charter', 'qila'] });
    const envelope = sealScenario(plaintext, 'correct horse battery staple', fixed);
    expect(envelope.suite).toBe(SEAL_SUITE);
    expect(envelopeSummary(envelope)).toContain('ascon-128a+xchacha20-poly1305');
    expect(openSealedScenario(envelope, 'correct horse battery staple')).toBe(plaintext);
  });

  it('is deterministic when the nonces are supplied', () => {
    const a = sealScenario('sealed chronicle', 'ink', fixed);
    const b = sealScenario('sealed chronicle', 'ink', fixed);
    expect(a).toEqual(b);
    expect(sealScenario('sealed chronicle', 'gold', fixed).ciphertext).not.toBe(a.ciphertext);
  });

  it('rejects a wrong passphrase and a tampered ciphertext', () => {
    const envelope = sealScenario('private branch', 'parchment', fixed);
    expect(() => openSealedScenario(envelope, 'midnight')).toThrow();
    const tampered = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -2) + (envelope.ciphertext.endsWith('A') ? 'B' : 'A') + '=' };
    expect(() => openSealedScenario(tampered, 'parchment')).toThrow();
  });

  it('validates envelope metadata before decrypting', () => {
    const envelope = sealScenario('branch', 'key', fixed);
    expect(() => openSealedScenario({ ...envelope, v: 2 as unknown as 1 }, 'key')).toThrow(/version/);
    expect(() => openSealedScenario({ ...envelope, salt: 'short' }, 'key')).toThrow(/parameters/);
  });

  it('requires a passphrase', () => {
    expect(() => sealScenario('branch', '')).toThrow(/passphrase/);
  });
});
