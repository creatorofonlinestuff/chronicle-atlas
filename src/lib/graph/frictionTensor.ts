/**
 * Anisotropic terrain friction as a 2D symmetric positive-definite tensor.
 *
 * A friction tensor G(x, y) defines a Riemannian metric: the cost of
 * traversing a curve γ is
 *
 *   L(γ) = ∫_γ sqrt(γ̇ᵀ G(γ) γ̇) ds
 *
 * For a straight segment γ(s) = a + s(b − a), γ̇ = Δ is constant, so the
 * integral reduces to ∫₀¹ sqrt(Δᵀ G(a + sΔ) Δ) ds, evaluated by midpoint
 * quadrature. SPD is checked by Sylvester's criterion (G_xx > 0 and det > 0),
 * which also guarantees a real Cholesky factor and a well-defined norm.
 */

import type { Corridor, Hub } from '../../data/types';

export interface Tensor2 {
  xx: number;
  xy: number;
  yy: number;
}

export type TensorField = Tensor2 | ((x: number, y: number) => Tensor2);

export interface EigenDecomposition {
  major: number;
  minor: number;
  /** Degrees, direction of the major eigenvector. */
  angle: number;
}

const isFiniteTensor = (tensor: Tensor2): boolean =>
  Number.isFinite(tensor.xx) && Number.isFinite(tensor.xy) && Number.isFinite(tensor.yy);

/** Sylvester's criterion for a 2x2 symmetric matrix. */
export function isSpd(tensor: Tensor2, tolerance = 1e-9): boolean {
  if (!isFiniteTensor(tensor)) return false;
  return tensor.xx > tolerance && tensor.xx * tensor.yy - tensor.xy * tensor.xy > tolerance;
}

export function determinant(tensor: Tensor2): number {
  return tensor.xx * tensor.yy - tensor.xy * tensor.xy;
}

export function eigenvalues(tensor: Tensor2): EigenDecomposition {
  const trace = tensor.xx + tensor.yy;
  const root = Math.sqrt(Math.max(0, ((tensor.xx - tensor.yy) / 2) ** 2 + tensor.xy ** 2));
  return {
    major: trace / 2 + root,
    minor: trace / 2 - root,
    angle: (0.5 * Math.atan2(2 * tensor.xy, tensor.xx - tensor.yy) * 180) / Math.PI,
  };
}

/** Lower-triangular Cholesky factor; throws when the tensor is not SPD. */
export function cholesky(tensor: Tensor2): { l11: number; l21: number; l22: number } {
  if (!isSpd(tensor)) throw new Error('friction tensor must be symmetric positive-definite');
  const l11 = Math.sqrt(tensor.xx);
  const l21 = tensor.xy / l11;
  const l22 = Math.sqrt(Math.max(0, tensor.yy - l21 * l21));
  return { l11, l21, l22 };
}

export function inverse(tensor: Tensor2): Tensor2 {
  const det = determinant(tensor);
  if (Math.abs(det) < 1e-12) throw new Error('friction tensor is singular');
  return { xx: tensor.yy / det, xy: -tensor.xy / det, yy: tensor.xx / det };
}

/** Quadratic form vᵀ G v. */
export function quadraticForm(tensor: Tensor2, vx: number, vy: number): number {
  return tensor.xx * vx * vx + 2 * tensor.xy * vx * vy + tensor.yy * vy * vy;
}

export class FrictionTensor {
  constructor(private readonly field: TensorField) {}

  static constant(tensor: Tensor2): FrictionTensor {
    return new FrictionTensor(tensor);
  }

  /** Value at a point; throws when the field is not SPD there. */
  at(x: number, y: number): Tensor2 {
    const raw = typeof this.field === 'function' ? this.field(x, y) : this.field;
    const tensor = { xx: raw.xx, xy: raw.xy, yy: raw.yy };
    if (!isSpd(tensor)) throw new Error(`friction tensor is not SPD at (${x}, ${y})`);
    return tensor;
  }

  /** ∫₀¹ sqrt(Δᵀ G(a + sΔ) Δ) ds by midpoint quadrature. */
  metricLength(from: [number, number], to: [number, number], samples = 8): number {
    const steps = Math.max(1, Math.floor(samples));
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    if (Math.abs(dx) < 1e-15 && Math.abs(dy) < 1e-15) return 0;
    let total = 0;
    for (let sample = 0; sample < steps; sample++) {
      const s = (sample + 0.5) / steps;
      const tensor = this.at(from[0] + s * dx, from[1] + s * dy);
      total += Math.sqrt(Math.max(0, quadraticForm(tensor, dx, dy)));
    }
    return total / steps;
  }

  /** Unit level set { v : vᵀGv = 1 } as a closed lon/lat ring. */
  ellipse(center: [number, number], radius = 1, points = 48): [number, number][] {
    const tensor = this.at(center[0], center[1]);
    const { major, minor, angle } = eigenvalues(tensor);
    const a = radius / Math.sqrt(Math.max(1e-12, major));
    const b = radius / Math.sqrt(Math.max(1e-12, minor));
    const radians = (angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const ring: [number, number][] = [];
    for (let i = 0; i <= points; i++) {
      const t = (i / points) * Math.PI * 2;
      const x = a * Math.cos(t);
      const y = b * Math.sin(t);
      ring.push([center[0] + x * cos - y * sin, center[1] + x * sin + y * cos]);
    }
    return ring;
  }
}

/**
 * Per-corridor anisotropy factor: geodesic length divided by the Euclidean
 * length of the same segment (both in degrees). An identity tensor gives 1;
 * a factor above 1 means the terrain resists travel along that edge.
 */
export function corridorFrictionFactors(
  hubs: Hub[],
  corridors: Corridor[],
  tensor: FrictionTensor,
): Record<string, number> {
  const hubById = new Map(hubs.map((hub) => [hub.id, hub]));
  const factors: Record<string, number> = {};
  for (const corridor of corridors) {
    const from = hubById.get(corridor.from);
    const to = hubById.get(corridor.to);
    if (!from || !to || corridor.from === corridor.to) continue;
    const euclidean = Math.hypot(to.lon - from.lon, to.lat - from.lat);
    if (euclidean < 1e-9) continue;
    const metric = tensor.metricLength([from.lon, from.lat], [to.lon, to.lat]);
    factors[corridor.id] = Math.min(6, Math.max(0.2, metric / euclidean));
  }
  return factors;
}

/** Compact eigen label for the UI. */
export function tensorLabel(tensor: Tensor2): string {
  const { major, minor, angle } = eigenvalues(tensor);
  return `λ ${major.toFixed(2)}/${minor.toFixed(2)} · ${angle.toFixed(0)}°`;
}
