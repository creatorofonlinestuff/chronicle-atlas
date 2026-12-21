/**
 * Grand-strategy Merkle timeline helpers.
 *
 * Kept separate from the game-theory commander: `gameTheoryAi.ts` decides
 * moves, this module commits them to a content-addressed DAG and replays
 * deterministic "what-if" forks with PCG64.
 */

import { MerkleTimeline, Pcg64, type TimelineDiff, type TurnDelta } from './merkleTimeline';
import { POLICY_LEVERS, type StrategyTurn } from './strategy';

/** Compact, sub-2 KB Merkle delta for one grand-strategy turn. */
export function strategyTurnDelta(turn: StrategyTurn): TurnDelta {
  return {
    turn: turn.index + 1,
    year: turn.year,
    policy: turn.policy,
    trade: Number(turn.trade.toFixed(4)),
    psi: Number(turn.psi.toFixed(5)),
    prosperity: turn.prosperity,
    note: turn.policy ? `enact:${turn.policy}` : 'hold',
  };
}

/** Commit a strategy history as a Merkle-DAG and label its tip. */
export function buildStrategyTimeline(
  history: StrategyTurn[],
  label = 'strategy',
): { timeline: MerkleTimeline; tip: string } {
  const timeline = new MerkleTimeline('strategy');
  let tip = timeline.rootId;
  for (const turn of history) tip = timeline.append(tip, strategyTurnDelta(turn)).id;
  timeline.fork(tip, label);
  return { timeline, tip };
}

/**
 * Fork a timeline `rounds` turns back and replay a deterministic PCG64
 * "what-if" run, returning the diverged timeline and its diff.
 */
export function forkWhatIf(
  base: MerkleTimeline,
  tip: string,
  seed: bigint | string | number,
  rounds = 3,
  rootYear = 0,
): { timeline: MerkleTimeline; head: string; diff: TimelineDiff } {
  const timeline = MerkleTimeline.fromJSON(base.toJSON());
  const path = timeline.pathTo(tip);
  const forkPoint = path[Math.max(0, path.length - 1 - rounds)] ?? path[path.length - 1];
  const rng = new Pcg64(seed, 0x4b1d);
  const choices = POLICY_LEVERS.map((lever) => lever.id);
  let head = forkPoint.id;
  let year = forkPoint.delta?.year || rootYear;
  for (let index = 0; index < rounds; index++) {
    const policy = rng.pick(choices);
    const previous = timeline.node(head).delta;
    year = (previous?.year || year) + 10;
    head = timeline.append(head, {
      turn: forkPoint.depth + index + 1,
      year,
      policy,
      trade: Math.max(0, Number(((previous?.trade ?? 50) + (rng.next() - 0.4) * 12).toFixed(4))),
      psi: Math.min(0.98, Math.max(0.02, Number(((previous?.psi ?? 0.3) + (rng.next() - 0.45) * 0.08).toFixed(5)))),
      prosperity: Math.round(Math.min(100, Math.max(5, (previous?.prosperity ?? 50) + (rng.next() - 0.35) * 10))),
      note: `what-if:${policy}`,
    }).id;
  }
  timeline.fork(head, 'what-if');
  return { timeline, head, diff: timeline.compare(tip, head) };
}
