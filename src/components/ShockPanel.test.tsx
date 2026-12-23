import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { createShock } from '../lib/shocks';
import { simulate } from '../sim/econ';
import { ShockPanel } from './ShockPanel';

const scenario = SCENARIO_BY_ID['grand-trunk'];
const sim = simulate(scenario, 1700, [], { monsoon: 'normal', dams: [], gauge: 'auto' });

function renderPanel(overrides: Partial<Parameters<typeof ShockPanel>[0]> = {}) {
  const props = {
    scenario,
    target: { kind: 'hub' as const, id: 'delhi' },
    year: 1700,
    active: [],
    selectedType: null,
    simScenario: scenario,
    sim,
    ghostSim: null,
    path: [],
    monsoon: 'normal' as const,
    dams: [],
    gauge: 'auto' as const,
    onSelectType: vi.fn(),
    onInject: vi.fn(),
    onRemove: vi.fn(),
    onClear: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<ShockPanel {...props} />);
  return props;
}

describe('shock injector panel', () => {
  it('names the target and offers four shocks', () => {
    renderPanel();
    expect(screen.getByRole('heading', { name: 'Delhi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Monsoon Failure/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Port Blockade/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Silver Influx/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Garrison Buildup/ })).toBeInTheDocument();
  });

  it('selects a shock type', () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Monsoon Failure/ }));
    expect(props.onSelectType).toHaveBeenCalledWith('monsoon-failure');
  });

  it('shows the before/after preview and injects', () => {
    const props = renderPanel({ selectedType: 'silver-influx' });
    expect(screen.getByText('Top 5 impacted models')).toBeInTheDocument();
    expect(screen.getAllByText(/→/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Inject shock' }));
    expect(props.onInject).toHaveBeenCalled();
  });

  it('lists active shocks and removes them', () => {
    const active = [createShock('port-blockade', 'hub', 'surat')];
    const props = renderPanel({ active });
    expect(screen.getByText(/Active shocks/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Remove Port Blockade from Surat/ }));
    expect(props.onRemove).toHaveBeenCalledWith(active[0].id);
  });

  it('clears all active shocks', () => {
    const props = renderPanel({ active: [createShock('monsoon-failure', 'hub', 'patna')] });
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(props.onClear).toHaveBeenCalled();
  });
});
