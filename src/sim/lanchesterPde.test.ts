import { describe, expect, it } from 'vitest';
import {
  battlefieldFromHubs,
  cflLimit,
  lanchesterStep,
  solveLanchester,
  type LanchesterGrid,
} from './lanchesterPde';

function makeGrid(rows = 6, cols = 6, cellKm = 120): LanchesterGrid {
  const n = rows * cols;
  const attacker = new Float64Array(n);
  const defender = new Float64Array(n);
  const supply = new Float64Array(n).fill(3);
  // Two armies facing each other across the first two columns: attrition is
  // local at the shared front and the supply field has room to diffuse.
  for (let r = 0; r < rows; r++) {
    attacker[r * cols] = 20;
    defender[r * cols + 1] = 18;
  }
  return { rows, cols, cellKm, attacker, defender, supply };
}

const sum = (field: Float64Array) => field.reduce((total, value) => total + value, 0);

describe('lanchester PDE', () => {
  it('validates the grid shape', () => {
    expect(() => solveLanchester({ ...makeGrid(), rows: 1 })).toThrow(/2 rows/);
    expect(() =>
      solveLanchester({ ...makeGrid(), supply: new Float64Array(3) }),
    ).toThrow(/rows \* cols/);
  });

  it('reports which constraint binds the CFL limit', () => {
    const attritionBound = cflLimit(makeGrid(6, 6, 120), { supplyDiffusion: 8 });
    expect(attritionBound.binding).toBe('attrition');
    expect(attritionBound.limit).toBeCloseTo(attritionBound.attritionLimit, 9);

    const diffusionBound = cflLimit(makeGrid(6, 6, 5), { supplyDiffusion: 8 });
    expect(diffusionBound.binding).toBe('diffusion');
    expect(diffusionBound.limit).toBeCloseTo(diffusionBound.diffusionLimit, 9);
  });

  it('clamps an unstable requested step to 90% of the CFL limit', () => {
    const grid = makeGrid(6, 6, 40);
    const cfl = cflLimit(grid, { supplyDiffusion: 8 });
    const result = solveLanchester(grid, { steps: 2, dt: 1000, supplyDiffusion: 8 });
    expect(result.clamped).toBe(true);
    expect(result.dtUsed).toBeCloseTo(cfl.limit * 0.9, 12);
    expect(result.requestedDt).toBe(1000);
  });

  it('keeps forces non-negative and conserves mass against booked losses', () => {
    const grid = makeGrid(8, 8, 60);
    const result = solveLanchester(grid, {
      steps: 200,
      dt: 1,
      attackerEfficiency: 0.04,
      defenderEfficiency: 0.05,
      supplyDiffusion: 10,
      supplySource: new Float64Array(64).fill(0.15),
      attackerSupplyDraw: 0.004,
      defenderSupplyDraw: 0.004,
    });
    expect(result.invariants.minForce).toBeGreaterThanOrEqual(0);
    expect(result.invariants.minSupply).toBeGreaterThanOrEqual(0);
    expect(Math.abs(result.invariants.massError)).toBeLessThan(1e-6);
    expect(Math.abs(result.invariants.attackerMassError)).toBeLessThan(1e-6);
    expect(Math.abs(result.invariants.defenderMassError)).toBeLessThan(1e-6);
    expect(Math.abs(result.invariants.supplyError)).toBeLessThan(1e-6);
    expect(result.invariants.attackerLosses).toBeGreaterThan(0);
    expect(result.invariants.defenderLosses).toBeGreaterThan(0);
  });

  it('smooths a supply spike while conserving supply without sources or draws', () => {
    const n = 25;
    const supply = new Float64Array(n);
    supply[12] = 100;
    const grid: LanchesterGrid = {
      rows: 5,
      cols: 5,
      cellKm: 100,
      attacker: new Float64Array(n),
      defender: new Float64Array(n),
      supply,
    };
    const before = sum(grid.supply);
    const result = solveLanchester(grid, {
      steps: 20,
      dt: 1,
      supplyDiffusion: 12,
      attackerSupplyDraw: 0,
      defenderSupplyDraw: 0,
    });
    const after = sum(result.finalGrid.supply);
    expect(result.finalGrid.supply[12]).toBeLessThan(100);
    expect(result.finalGrid.supply[7]).toBeGreaterThan(0);
    expect(after).toBeCloseTo(before, 9);
    expect(Math.abs(result.invariants.supplyError)).toBeLessThan(1e-8);
  });

  it('lets the higher-efficiency side prevail under the square law', () => {
    const base = makeGrid();
    const strong = solveLanchester(base, {
      steps: 120,
      dt: 1,
      law: 'square',
      attackerEfficiency: 0.06,
      defenderEfficiency: 0.01,
      supplyDiffusion: 0,
      attackerSupplyDraw: 0,
      defenderSupplyDraw: 0,
    });
    expect(strong.invariants.finalAttacker).toBeGreaterThan(strong.invariants.finalDefender);

    const weak = solveLanchester(base, {
      steps: 120,
      dt: 1,
      law: 'square',
      attackerEfficiency: 0.01,
      defenderEfficiency: 0.06,
      supplyDiffusion: 0,
      attackerSupplyDraw: 0,
      defenderSupplyDraw: 0,
    });
    expect(weak.invariants.finalAttacker).toBeLessThan(weak.invariants.finalDefender);
  });

  it('is deterministic for repeated runs and records field frames on request', () => {
    const grid = makeGrid(5, 7, 90);
    const params = { steps: 12, dt: 0.5, supplyDiffusion: 6, recordFields: true };
    const a = solveLanchester(grid, params);
    const b = solveLanchester(grid, params);
    expect(a.frames).toEqual(b.frames);
    expect(Array.from(a.finalGrid.supply)).toEqual(Array.from(b.finalGrid.supply));
    expect(a.fieldFrames).toHaveLength(13);
    expect(b.fieldFrames).toHaveLength(13);
  });

  it('books every removed unit exactly once per step', () => {
    const grid = makeGrid(4, 4, 80);
    const step = lanchesterStep(
      grid,
      { attackerEfficiency: 0.09, defenderEfficiency: 0.07, supplyDiffusion: 0, attackerSupplyDraw: 0, defenderSupplyDraw: 0 },
      0.5,
    );
    const attackerBefore = sum(grid.attacker);
    const defenderBefore = sum(grid.defender);
    expect(sum(step.grid.attacker)).toBeCloseTo(attackerBefore - step.attackerLosses, 9);
    expect(sum(step.grid.defender)).toBeCloseTo(defenderBefore - step.defenderLosses, 9);
    expect(step.attackerLosses).toBeGreaterThan(0);
    expect(step.defenderLosses).toBeGreaterThan(0);
  });

  it('seeds a two-sided battlefield from scenario hubs', () => {
    const grid = battlefieldFromHubs(
      [
        { lon: 70, lat: 20, basePop: 120, baseWealth: 40 },
        { lon: 90, lat: 25, basePop: 80, baseWealth: 30 },
      ],
      8,
      8,
    );
    expect(grid.attacker).toHaveLength(64);
    expect(sum(grid.attacker)).toBeGreaterThan(0);
    expect(sum(grid.defender)).toBeGreaterThan(0);
    expect(sum(grid.supply)).toBeGreaterThan(64 * 0.3);
  });
});
