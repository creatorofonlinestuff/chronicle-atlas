import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { createParticleFilter, particleReadout } from '../sim/particleFilter';
import { createReconSession } from '../sim/reconKalman';
import { supplyReport } from '../sim/supplyTransport';
import { advanceDecade, initialStrategy } from '../sim/strategy';
import { GrandStrategy } from './GrandStrategy';

const scenario = SCENARIOS[0];
const state = advanceDecade(
  advanceDecade(advanceDecade(initialStrategy(scenario), 'naval', scenario), 'granary', scenario),
  'alliance',
  scenario,
);

const renderStrategy = () =>
  render(
    <GrandStrategy
      scenario={scenario}
      state={state}
      supply={supplyReport(scenario)}
      recon={createReconSession(scenario.center)}
      fog={particleReadout(createParticleFilter(scenario.center, { seed: 'test' }))}
      onRecon={vi.fn()}
      onOpenBuilder={vi.fn()}
      onAdvance={vi.fn()}
      onReset={vi.fn()}
      onClose={vi.fn()}
    />,
  );

describe('GrandStrategy analysis', () => {
  it('renders the live Lanchester attrition invariants', () => {
    renderStrategy();
    expect(screen.getByText('Lanchester field')).toBeInTheDocument();
    expect(screen.getByText(/mass error/)).toBeInTheDocument();
    expect(screen.getByText(/min force/)).toBeInTheDocument();
    expect(document.querySelector('.strategy-gauges')).not.toBeNull();
  });

  it('consults the QRE/MCTS commander and adopts a move', () => {
    renderStrategy();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Commander' }));
    fireEvent.click(screen.getByRole('button', { name: /Consult commander/ }));
    expect(document.querySelector('.strategy-qre')).not.toBeNull();
    const adopt = screen.getAllByRole('button', { name: 'Adopt' });
    expect(adopt.length).toBeGreaterThan(0);
    fireEvent.click(adopt[0]);
  });

  it('runs information-set MCTS for the treaty decision', () => {
    renderStrategy();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Commander' }));
    fireEvent.click(screen.getByRole('button', { name: /Run IS-MCTS/ }));
    expect(document.querySelector('.strategy-ismcts')).not.toBeNull();
    expect(screen.getByText(/Information-set search/)).toBeInTheDocument();
  });

  it('forks a what-if Merkle branch and diffs it', () => {
    renderStrategy();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Timeline' }));
    expect(screen.getByRole('separator', { name: 'Resize Merkle panes' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Fork what-if/ }));
    expect(screen.getByText(/What-if head/)).toBeInTheDocument();
    expect(screen.getByText(/Common ancestor/)).toBeInTheDocument();
  });

  it('shows the logistics and treaty desk', () => {
    renderStrategy();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Logistics' }));
    expect(screen.getByText('Sinkhorn supply transport')).toBeInTheDocument();
    expect(screen.getByText('Interdiction desk')).toBeInTheDocument();
    expect(screen.getByText(/Enemy throughput/)).toBeInTheDocument();
    expect(screen.getByText('Treaty desk')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Signal intercept' })).toBeInTheDocument();
    expect(screen.getByText(/Max-flow/)).toBeInTheDocument();
    expect(screen.getByText(/Shapley/)).toBeInTheDocument();
    expect(screen.getByText(/core stable|core \d+ blocking/)).toBeInTheDocument();
  });
});
