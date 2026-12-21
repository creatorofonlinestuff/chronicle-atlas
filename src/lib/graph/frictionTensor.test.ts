import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../../data/scenarios';
import {
  FrictionTensor,
  cholesky,
  corridorFrictionFactors,
  determinant,
  eigenvalues,
  inverse,
  isSpd,
  quadraticForm,
  tensorLabel,
  type Tensor2,
} from './frictionTensor';

const scenario = SCENARIOS[0];

describe('SPD tensor algebra', () => {
  it('checks positive definiteness', () => {
    expect(isSpd({ xx: 2, xy: 1, yy: 2 })).toBe(true);
    expect(isSpd({ xx: 1, xy: 2, yy: 1 })).toBe(false);
    expect(isSpd({ xx: 0, xy: 0, yy: 1 })).toBe(false);
    expect(isSpd({ xx: Number.NaN, xy: 0, yy: 1 })).toBe(false);
    expect(determinant({ xx: 2, xy: 1, yy: 2 })).toBe(3);
  });

  it('factors a tensor with Cholesky', () => {
    const g: Tensor2 = { xx: 4, xy: 2, yy: 5 };
    const { l11, l21, l22 } = cholesky(g);
    expect(l11).toBeCloseTo(2, 12);
    expect(l21).toBeCloseTo(1, 12);
    expect(l22).toBeCloseTo(2, 12);
    expect(l11 * l11).toBeCloseTo(g.xx, 12);
    expect(l11 * l21).toBeCloseTo(g.xy, 12);
    expect(l21 * l21 + l22 * l22).toBeCloseTo(g.yy, 12);
    expect(() => cholesky({ xx: 1, xy: 5, yy: 1 })).toThrow(/positive-definite/);
  });

  it('inverts a tensor', () => {
    const g: Tensor2 = { xx: 2, xy: 1, yy: 2 };
    const inv = inverse(g);
    const product = [
      [g.xx * inv.xx + g.xy * inv.xy, g.xx * inv.xy + g.xy * inv.yy],
      [g.xy * inv.xx + g.yy * inv.xy, g.xy * inv.xy + g.yy * inv.yy],
    ];
    expect(product[0][0]).toBeCloseTo(1, 12);
    expect(product[0][1]).toBeCloseTo(0, 12);
    expect(product[1][1]).toBeCloseTo(1, 12);
    expect(() => inverse({ xx: 1, xy: 1, yy: 1 })).toThrow(/singular/);
  });

  it('decomposes eigenvalues and angle', () => {
    expect(eigenvalues({ xx: 4, xy: 0, yy: 1 })).toMatchObject({ major: 4, minor: 1, angle: 0 });
    const rotated = eigenvalues({ xx: 2, xy: 1, yy: 2 });
    expect(rotated.major).toBeCloseTo(3, 12);
    expect(rotated.minor).toBeCloseTo(1, 12);
    expect(Math.abs(rotated.angle)).toBeCloseTo(45, 9);
    expect(tensorLabel({ xx: 4, xy: 0, yy: 1 })).toContain('λ 4.00/1.00');
  });
});

describe('geodesic metric', () => {
  it('reduces to Euclidean length for the identity tensor', () => {
    const tensor = FrictionTensor.constant({ xx: 1, xy: 0, yy: 1 });
    expect(tensor.metricLength([0, 0], [3, 4])).toBeCloseTo(5, 12);
    expect(tensor.metricLength([2, 2], [2, 2])).toBe(0);
  });

  it('stretches along the stiff axis', () => {
    const tensor = FrictionTensor.constant({ xx: 4, xy: 0, yy: 1 });
    expect(tensor.metricLength([0, 0], [3, 0])).toBeCloseTo(6, 12);
    expect(tensor.metricLength([0, 0], [0, 4])).toBeCloseTo(4, 12);
    expect(tensor.metricLength([0, 0], [3, 4])).toBeCloseTo(Math.sqrt(36 + 16), 12);
  });

  it('is symmetric in its endpoints', () => {
    const tensor = FrictionTensor.constant({ xx: 2, xy: 0.7, yy: 1.3 });
    expect(tensor.metricLength([70, 20], [78, 26])).toBeCloseTo(tensor.metricLength([78, 26], [70, 20]), 12);
  });

  it('integrates a position-varying field', () => {
    const tensor = new FrictionTensor((x) => ({ xx: 1 + x, xy: 0, yy: 1 }));
    // ∫₀² sqrt(1 + x) dx = (2/3)(3√3 − 1)
    const exact = (2 / 3) * (3 * Math.sqrt(3) - 1);
    expect(tensor.metricLength([0, 0], [2, 0], 64)).toBeCloseTo(exact, 3);
    expect(quadraticForm({ xx: 2, xy: 1, yy: 2 }, 1, 1)).toBe(6);
  });

  it('rejects a non-SPD field', () => {
    const tensor = new FrictionTensor(() => ({ xx: 1, xy: 3, yy: 1 }));
    expect(() => tensor.metricLength([0, 0], [1, 1])).toThrow(/not SPD/);
    expect(() => tensor.at(0, 0)).toThrow(/not SPD/);
  });

  it('draws the unit level set of the metric', () => {
    const tensor = FrictionTensor.constant({ xx: 4, xy: 0, yy: 1 });
    const ring = tensor.ellipse([10, 20], 1, 32);
    expect(ring).toHaveLength(33);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [x, y] of ring) {
      const vx = x - 10;
      const vy = y - 20;
      expect(quadraticForm({ xx: 4, xy: 0, yy: 1 }, vx, vy)).toBeCloseTo(1, 9);
    }
  });
});

describe('corridor anisotropy factors', () => {
  it('is exactly one for the identity tensor', () => {
    const factors = corridorFrictionFactors(scenario.hubs, scenario.corridors, FrictionTensor.constant({ xx: 1, xy: 0, yy: 1 }));
    expect(Object.keys(factors)).toHaveLength(scenario.corridors.length);
    for (const value of Object.values(factors)) expect(value).toBeCloseTo(1, 12);
  });

  it('penalises corridors along the stiff axis', () => {
    const tensor = FrictionTensor.constant({ xx: 4, xy: 0, yy: 1 });
    const factors = corridorFrictionFactors(scenario.hubs, scenario.corridors, tensor);
    const hubById = new Map(scenario.hubs.map((hub) => [hub.id, hub]));
    for (const corridor of scenario.corridors) {
      const from = hubById.get(corridor.from) as { lon: number; lat: number };
      const to = hubById.get(corridor.to) as { lon: number; lat: number };
      const dx = to.lon - from.lon;
      const dy = to.lat - from.lat;
      const expected = Math.hypot(2 * dx, dy) / Math.hypot(dx, dy);
      expect(factors[corridor.id]).toBeCloseTo(expected, 6);
    }
  });

  it('is deterministic', () => {
    const tensor = FrictionTensor.constant({ xx: 1.4, xy: 0.2, yy: 0.8 });
    expect(corridorFrictionFactors(scenario.hubs, scenario.corridors, tensor)).toEqual(
      corridorFrictionFactors(scenario.hubs, scenario.corridors, tensor),
    );
  });
});
