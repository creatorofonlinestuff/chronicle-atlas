import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./components/MapWorkspace', () => ({
  MapWorkspace: () => <div data-testid="map-workspace" />,
}));

import App from './App';

describe('Chronicle · Atlas app shell', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '#/');
    window.localStorage.clear();
  });

  it('opens on a full-screen workspace with masthead and timeline', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /Chronicle · Atlas/ })).toBeInTheDocument();
    expect(screen.getByTestId('map-workspace')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Year' })).toBeInTheDocument();
    expect(screen.getByText('Grand Trunk Road & Subcontinental Trade')).toBeInTheDocument();
    expect(screen.getByText('Fiedler λ₂')).toBeInTheDocument();
    expect(screen.getByText('Turchin PSI')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '10x' })).toBeInTheDocument();
  });

  it('toggles replay overlays, shock mode and speed', () => {
    render(<App />);
    const flow = screen.getByRole('button', { name: 'Flow' });
    expect(flow).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(flow);
    expect(flow).toHaveAttribute('aria-pressed', 'false');
    const epidemic = screen.getByRole('button', { name: 'Epi' });
    fireEvent.click(epidemic);
    expect(epidemic).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Iso' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shock off' }));
    expect(screen.getByRole('button', { name: 'Shock on' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '10x' }));
    expect(screen.getByRole('button', { name: '10x' })).toHaveClass('active');
    expect(screen.getByRole('button', { name: 'Broadsheet' })).toBeInTheDocument();
  });

  it('switches scenarios from the library', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Library' }));
    expect(screen.getByRole('heading', { name: 'Choose a timeline' })).toBeInTheDocument();
    const enterButtons = screen.getAllByRole('button', { name: /Enter timeline|Return to timeline/ });
    fireEvent.click(enterButtons[1]);
    expect(screen.getByRole('slider', { name: 'Year' })).toHaveValue('1940');
    expect(screen.queryByRole('heading', { name: 'Choose a timeline' })).not.toBeInTheDocument();
  });

  it('opens a decision, forks the branch, and files a dispatch', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Decision 1560/ }));
    const decision = screen.getByRole('dialog', { name: /The Caravanserai Charter/ });
    fireEvent.click(within(decision).getByRole('button', { name: /Concentrate customs at imperial qila/ }));
    const dispatch = screen.getByRole('dialog', { name: 'Archival dispatch' });
    expect(within(dispatch).getByText('Front page')).toBeInTheDocument();
    expect(within(dispatch).getByText(/THE HINDUSTAN CHRONICLE/)).toBeInTheDocument();
    fireEvent.click(within(dispatch).getByRole('button', { name: 'File dispatch' }));
    expect(container.querySelector('.readout-branch strong')?.textContent).toContain('1 fork');
  });

  it('switches monsoon conditions from the war room', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'War Room' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Hydrology' }));
    fireEvent.click(screen.getByRole('button', { name: 'Monsoon failure' }));
    expect(container.querySelector('.monsoon-chip')?.textContent).toBe('Monsoon failure');
    expect(screen.getByText(/Dinic max-flow/)).toBeInTheDocument();
  });

  it('renders all fourteen models with equation inspectors', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'War Room' }));
    fireEvent.click(screen.getByRole('tab', { name: /Models \(34\)/ }));
    expect(screen.getByText('Gravity trade')).toBeInTheDocument();
    expect(screen.getByText('Monte Carlo bands')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: /How Tinbergen Gravity Model of Bilateral Trade is calculated/,
      }),
    );
    const popover = screen.getByRole('dialog', {
      name: /Tinbergen Gravity Model of Bilateral Trade formula/,
    });
    expect(within(popover).getByText(/F_ij = G/)).toBeInTheDocument();
    expect(within(popover).getByText(/Go · \/api\/go\/sim-engine/)).toBeInTheDocument();
  });

  it('files a note and shows concept/claim analysis', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Studio/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chronicle Notes' }));
    fireEvent.change(screen.getByPlaceholderText(/counterfactual annotation/), {
      target: { value: 'Famine risk will rise as the monsoon fails.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'File note' }));
    expect(screen.getByText('Concept & Claim Analysis')).toBeInTheDocument();
    expect(screen.getByText('consistent')).toBeInTheDocument();
    expect(document.querySelector('.note-card')).not.toBeNull();
  });

  it('opens the custom topic studio with a live preview', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Studio/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Custom Topic Studio' }));
    expect(screen.getByRole('heading', { name: 'Custom Topic Studio' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Silk Road Redux')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Synthesize & open' })).toBeInTheDocument();
  });

  it('records a branch in the branching tree panel', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Decision 1560/ }));
    const decision = screen.getByRole('dialog', { name: /The Caravanserai Charter/ });
    fireEvent.click(within(decision).getByRole('button', { name: /Concentrate customs at imperial qila/ }));
    fireEvent.click(screen.getByRole('button', { name: 'File dispatch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Branches' }));
    expect(screen.getByRole('heading', { name: 'The Branching Tree' })).toBeInTheDocument();
    expect(screen.getByText('Recorded history')).toBeInTheDocument();
    expect(screen.getByText(/Concentrate customs at imperial qila/)).toBeInTheDocument();
  });

  it('opens the source archive grounded in primary material', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Studio/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Source Archive' }));
    expect(screen.getByRole('heading', { name: 'Source Archive' })).toBeInTheDocument();
    expect(screen.getByText('The road, measured in kos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Debates' }));
    expect(screen.getByText('Was Mughal India a high-level equilibrium?')).toBeInTheDocument();
  });

  it('plays a grand strategy decade with a policy lever', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Long Game' }));
    expect(screen.getByRole('heading', { name: 'Grand Strategy Turn Engine' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Naval Escort' }));
    fireEvent.click(screen.getByRole('button', { name: /Advance decade/ }));
    expect(screen.getByText('Decade 2')).toBeInTheDocument();
    expect(document.querySelector('.strategy-history')?.textContent).toContain('1550');
  });

  it('toggles the split timeline comparator', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Split A/B' }));
    expect(screen.getByRole('region', { name: 'Split timeline comparator' })).toBeInTheDocument();
    expect(screen.getAllByTestId('map-workspace')).toHaveLength(2);
    expect(screen.getByRole('slider', { name: 'Split curtain' })).toBeInTheDocument();
    expect(screen.getByText('B − A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close split comparator' }));
    expect(screen.getAllByTestId('map-workspace')).toHaveLength(1);
  });
});
