import { bls12_381_Fr } from '@noble/curves/bls12-381.js';
import {
  grainGenConstants,
  poseidon,
  validateOpts,
} from '@noble/curves/abstract/poseidon.js';
import { sha256 } from '@noble/hashes/sha2.js';

const Fp = bls12_381_Fr;
const RATE = 2;
const CAPACITY = 1;
const WIDTH = RATE + CAPACITY;
const ROUNDS_FULL = 8;
const ROUNDS_PARTIAL = 57;
const SBOX_POWER = 5;

const DOMAIN_BRANCH = 0x4252414e43n;
const DOMAIN_NODE = 0x4e4f4445n;

const generated = grainGenConstants({
  Fp,
  t: WIDTH,
  roundsFull: ROUNDS_FULL,
  roundsPartial: ROUNDS_PARTIAL,
});

const permutation = poseidon(
  validateOpts({
    Fp,
    t: WIDTH,
    roundsFull: ROUNDS_FULL,
    roundsPartial: ROUNDS_PARTIAL,
    sboxPower: SBOX_POWER,
    mds: generated.mds,
    roundConstants: generated.roundConstants,
  }),
);

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

export function hexToField(hex: string): bigint {
  return Fp.create(BigInt(hex));
}

export function fieldToHex(value: bigint): string {
  return `0x${value.toString(16).padStart(64, '0')}`;
}

export function fieldFromBytes(bytes: Uint8Array): bigint {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return Fp.create(value);
}

export function fieldFromString(text: string): bigint {
  return fieldFromBytes(sha256(utf8(text)));
}

export function poseidonPermute(state: bigint[]): bigint[] {
  if (state.length !== WIDTH) throw new RangeError(`Poseidon permutation expects ${WIDTH} field elements`);
  return permutation(state.map((x) => Fp.create(x)));
}

export function poseidonSponge(inputs: bigint[]): bigint {
  const state: bigint[] = new Array(WIDTH).fill(0n);
  const padded = [...inputs.map((x) => Fp.create(x)), 1n];
  for (let offset = 0; offset < padded.length; offset += RATE) {
    for (let i = 0; i < RATE; i++) {
      const value = padded[offset + i] ?? 0n;
      state[i] = Fp.add(state[i], value);
    }
    const next = poseidonPermute(state);
    for (let i = 0; i < WIDTH; i++) state[i] = next[i];
  }
  return state[0];
}

export function poseidonHash(inputs: (bigint | string | Uint8Array)[]): string {
  const encoded = inputs.map((input) =>
    typeof input === 'bigint'
      ? input
      : input instanceof Uint8Array
        ? fieldFromBytes(input)
        : fieldFromString(input),
  );
  return fieldToHex(poseidonSponge(encoded));
}

export interface BranchChoice {
  decisionId: string;
  optionId: string;
}

export function branchCommitment(choices: BranchChoice[]): string {
  return fieldToHex(
    poseidonSponge([
      DOMAIN_BRANCH,
      BigInt(choices.length),
      ...choices.map((c) => fieldFromString(`${c.decisionId}|${c.optionId}`)),
    ]),
  );
}

export interface DagNodeInput {
  parents: string[];
  year: number;
  payload: string;
}

export function commitDagNode(node: DagNodeInput): string {
  return fieldToHex(
    poseidonSponge([
      DOMAIN_NODE,
      BigInt(node.parents.length),
      ...node.parents.map(hexToField),
      Fp.create(BigInt(Math.trunc(node.year))),
      fieldFromString(node.payload),
    ]),
  );
}

export function commitDagPath(nodes: DagNodeInput[]): string {
  let parent = '0x0';
  for (const node of nodes) {
    parent = commitDagNode({ ...node, parents: [parent] });
  }
  return parent;
}

export const poseidonParams = {
  field: 'BLS12-381 scalar field',
  width: WIDTH,
  rate: RATE,
  capacity: CAPACITY,
  roundsFull: ROUNDS_FULL,
  roundsPartial: ROUNDS_PARTIAL,
  sboxPower: SBOX_POWER,
} as const;
