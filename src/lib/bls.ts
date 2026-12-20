import { bls12_381 } from '@noble/curves/bls12-381.js';
import { sha384 } from '@noble/hashes/sha2.js';

const suite = bls12_381.shortSignatures;
const DST = 'CHRONICLE_ATLAS_BLS12381G1_XMD:SHA-256_SSWU_RO_BRANCH_COMMITMENT_';
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string): Uint8Array =>
  new Uint8Array((hex.match(/../g) ?? []).map((b) => parseInt(b, 16)));

export interface AuthorKeypair {
  authorId: string;
  secretKey: ReturnType<typeof suite.keygen>['secretKey'];
  publicKey: string;
}

export function deriveAuthorKeypair(authorId: string): AuthorKeypair {
  const seed = sha384(utf8(`chronicle-atlas:bls-author:${authorId}`));
  const { secretKey, publicKey } = suite.keygen(seed);
  return { authorId, secretKey, publicKey: toHex(publicKey.toBytes()) };
}

function messagePoint(commitment: string) {
  return bls12_381.G1.hashToCurve(utf8(commitment), { DST });
}

export function signCommitment(authorId: string, commitment: string): string {
  const { secretKey } = deriveAuthorKeypair(authorId);
  return toHex(suite.sign(messagePoint(commitment), secretKey).toBytes());
}

export function verifyCommitment(signature: string, commitment: string, publicKey: string): boolean {
  try {
    return suite.verify(
      suite.Signature.fromBytes(fromHex(signature)),
      messagePoint(commitment),
      fromHex(publicKey),
    );
  } catch {
    return false;
  }
}

export interface Cosignature {
  authorId: string;
  publicKey: string;
  signature: string;
}

export interface AggregateAttestation {
  commitment: string;
  cosigners: Cosignature[];
  aggregateSignature: string;
  aggregatePublicKey: string;
  verified: boolean;
}

export function cosignCommitment(authorIds: string[], commitment: string): AggregateAttestation {
  if (authorIds.length === 0) throw new RangeError('At least one author must cosign');
  const cosigners: Cosignature[] = authorIds.map((authorId) => {
    const keypair = deriveAuthorKeypair(authorId);
    const signature = suite.sign(messagePoint(commitment), keypair.secretKey);
    return { authorId, publicKey: keypair.publicKey, signature: toHex(signature.toBytes()) };
  });
  const signatures = cosigners.map((c) => suite.Signature.fromBytes(fromHex(c.signature)));
  const publicKeys = cosigners.map((c) => fromHex(c.publicKey));
  const aggregateSignature = suite.aggregateSignatures(signatures);
  const aggregatePublicKey = suite.aggregatePublicKeys(publicKeys);
  const verified = suite.verify(aggregateSignature, messagePoint(commitment), aggregatePublicKey);
  return {
    commitment,
    cosigners,
    aggregateSignature: toHex(aggregateSignature.toBytes()),
    aggregatePublicKey: toHex(aggregatePublicKey.toBytes()),
    verified,
  };
}

export const blsSuite = {
  curve: 'BLS12-381',
  signatureBytes: 48,
  publicKeyBytes: 96,
  dst: DST,
} as const;
