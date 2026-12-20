import { describe, expect, it } from 'vitest';
import {
  blsSuite,
  cosignCommitment,
  deriveAuthorKeypair,
  signCommitment,
  verifyCommitment,
} from './bls';

const commitment = '0x' + 'ab'.repeat(32);

describe('BLS12-381 aggregate branch signatures', () => {
  it('derives deterministic author keypairs', () => {
    const a = deriveAuthorKeypair('reader');
    const b = deriveAuthorKeypair('reader');
    const c = deriveAuthorKeypair('archivist');
    expect(a.publicKey).toBe(b.publicKey);
    expect(a.publicKey).not.toBe(c.publicKey);
    expect(a.publicKey).toHaveLength(blsSuite.publicKeyBytes * 2);
  });

  it('signs and verifies a branch commitment', () => {
    const signature = signCommitment('reader', commitment);
    const { publicKey } = deriveAuthorKeypair('reader');
    expect(signature).toHaveLength(blsSuite.signatureBytes * 2);
    expect(verifyCommitment(signature, commitment, publicKey)).toBe(true);
    expect(verifyCommitment(signature, commitment + '00', publicKey)).toBe(false);
    expect(verifyCommitment(signature, commitment, deriveAuthorKeypair('archivist').publicKey)).toBe(false);
  });

  it('aggregates signatures from multiple authors', () => {
    const attestation = cosignCommitment(['reader', 'archivist', 'cartographer'], commitment);
    expect(attestation.cosigners).toHaveLength(3);
    expect(attestation.verified).toBe(true);
    expect(attestation.aggregateSignature).toHaveLength(blsSuite.signatureBytes * 2);
    expect(attestation.aggregatePublicKey).toHaveLength(blsSuite.publicKeyBytes * 2);
  });

  it('rejects an empty quorum', () => {
    expect(() => cosignCommitment([], commitment)).toThrow(/at least one author/i);
  });
});
