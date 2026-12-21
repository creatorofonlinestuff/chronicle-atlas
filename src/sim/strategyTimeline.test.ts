import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { initialStrategy, runDecades } from './strategy';
import { buildStrategyTimeline, forkWhatIf, strategyTurnDelta } from './strategyTimeline';

const scenario = SCENARIOS[0];
const history = runDecades(
  initialStrategy(scenario),
  ['naval', 'granary', null, 'alliance', 'tariff', 'debasement'],
  scenario,
).history;

describe('strategy Merkle timeline', () => {
  it('encodes each turn as a compact delta', () => {
    const delta = strategyTurnDelta(history[0]);
    expect(delta.turn).toBe(1);
    expect(delta.note).toBe('enact:naval');
    expect(new TextEncoder().encode(JSON.stringify(delta)).length).toBeLessThan(2048);
    expect(strategyTurnDelta(history[2]).note).toBe('hold');
  });

  it('commits a history deterministically with sub-2 KB turn deltas', () => {
    const a = buildStrategyTimeline(history);
    const b = buildStrategyTimeline(history);
    expect(a.tip).toBe(b.tip);
    expect(a.timeline.pathTo(a.tip)).toHaveLength(history.length + 1);
    for (const delta of a.timeline.replay(a.tip)) {
      expect(new TextEncoder().encode(JSON.stringify(delta)).length).toBeLessThan(2048);
    }
  });

  it('forks deterministically and diffs against the main branch', () => {
    const { timeline, tip } = buildStrategyTimeline(history);
    const a = forkWhatIf(timeline, tip, 'what-if-seed', 3);
    const b = forkWhatIf(timeline, tip, 'what-if-seed', 3);
    const c = forkWhatIf(timeline, tip, 'another-seed', 3);
    expect(a.head).toBe(b.head);
    expect(c.head).not.toBe(a.head);
    expect(a.diff.diverged).toBe(true);
    expect(a.diff.commonAncestor).toBe(timeline.pathTo(tip)[history.length - 3].id);
    expect(a.diff.bOnly).toHaveLength(3);
    expect(a.timeline.branches().length).toBeGreaterThanOrEqual(2);
  });

  it('uses the root year when forking from genesis', () => {
    const { timeline, tip } = buildStrategyTimeline([]);
    const fork = forkWhatIf(timeline, tip, 'seed', 2, 1540);
    expect(fork.diff.bOnly.map((delta) => delta.year)).toEqual([1550, 1560]);
  });
});
