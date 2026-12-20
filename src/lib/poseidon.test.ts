import { describe, expect, it } from 'vitest';
import {
  branchCommitment,
  commitDagNode,
  commitDagPath,
  fieldToHex,
  poseidonHash,
  poseidonParams,
  poseidonPermute,
} from './poseidon';

describe('Poseidon sponge over Fp', () => {
  it('uses the BLS12-381 scalar field with a width-3 sponge', () => {
    expect(poseidonParams.field).toBe('BLS12-381 scalar field');
    expect(poseidonParams.rate).toBe(2);
    expect(poseidonParams.capacity).toBe(1);
  });

  it('is deterministic and field-valued', () => {
    const a = poseidonHash([1n, 2n, 3n]);
    const b = poseidonHash([1n, 2n, 3n]);
    expect(a).toBe(b);
    expect(a).toMatch(/^0x[0-9a-f]{64}$/);
    expect(BigInt(a)).toBeLessThan(0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n);
  });

  it('separates different messages and orderings', () => {
    expect(poseidonHash([1n, 2n])).not.toBe(poseidonHash([2n, 1n]));
    expect(poseidonHash([1n])).not.toBe(poseidonHash([1n, 0n]));
    expect(poseidonHash(['Delhi'])).not.toBe(poseidonHash(['Agra']));
  });

  it('permutes a full width-3 state bijectively', () => {
    const state = [1n, 2n, 3n];
    const once = poseidonPermute(state);
    const twice = poseidonPermute(once);
    expect(once).toHaveLength(3);
    expect(twice).not.toEqual(once);
    expect(state).toEqual([1n, 2n, 3n]);
  });

  it('commits branches order-sensitively', () => {
    const a = branchCommitment([
      { decisionId: 'd1', optionId: 'o1' },
      { decisionId: 'd2', optionId: 'o2' },
    ]);
    const b = branchCommitment([
      { decisionId: 'd2', optionId: 'o2' },
      { decisionId: 'd1', optionId: 'o1' },
    ]);
    expect(a).not.toBe(b);
    expect(branchCommitment([])).toBe(branchCommitment([]));
  });

  it('builds a parent-linked DAG commitment', () => {
    const root = commitDagNode({ parents: [], year: 1540, payload: 'recorded history' });
    const child = commitDagNode({ parents: [root], year: 1560, payload: 'caravanserai charter' });
    const other = commitDagNode({ parents: [root], year: 1560, payload: 'free passage' });
    expect(child).not.toBe(other);
    expect(commitDagPath([{ parents: [], year: 1540, payload: 'recorded history' }])).toBe(
      commitDagNode({ parents: ['0x0'], year: 1540, payload: 'recorded history' }),
    );
    expect(fieldToHex(0n)).toBe(`0x${'0'.repeat(64)}`);
  });
});
