/**
 * Small linear-algebra helpers shared by the simulation models and the
 * application's note graph. Keeping PageRank here (rather than in the
 * cliodynamics model file) means the note store does not pull the whole model
 * registry into the initial bundle.
 */

function normalise(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  if (total > 0) return values.map((value) => Math.max(0, value) / total);
  const n = values.length;
  return values.map(() => (n ? 1 / n : 0));
}

/** PageRank / random walk with restart over a dense weight matrix. */
export function pageRank(
  weights: number[][],
  damping = 0.85,
  restart?: number[],
  iterations = 200,
  tolerance = 1e-12,
): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const base = restart ? normalise(restart) : new Array<number>(n).fill(1 / n);
  const outgoing = weights.map((row) => row.reduce((sum, weight) => sum + Math.max(0, weight), 0));
  let rank = [...base];
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const next = rank.map((_, i) => {
      let inflow = 0;
      for (let j = 0; j < n; j += 1) {
        const rj = rank[j];
        if (outgoing[j] > 0) inflow += (rj * Math.max(0, weights[j][i])) / outgoing[j];
        else inflow += rj * base[i];
      }
      return (1 - damping) * base[i] + damping * inflow;
    });
    const delta = next.reduce((sum, value, i) => sum + Math.abs(value - rank[i]), 0);
    rank = next;
    if (delta < tolerance) break;
  }
  return normalise(rank);
}
