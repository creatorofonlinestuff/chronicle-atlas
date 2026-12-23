import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./components/MapWorkspace', () => ({
  MapWorkspace: () => <div data-testid="map-workspace" />,
}));

import App from './App';

describe('Chronicle · Atlas app shell', () => {
  beforeEach(() => {
    // Reset the whole URL, including any deep-link query left by a previous test.
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
  });

  it('opens on a full-screen workspace with masthead and timeline', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /Chronicle · Atlas/ })).toBeInTheDocument();
    expect(screen.getByTestId('map-workspace')).toBeInTheDocument();
    expect(screen.getByText('Grand Trunk Road & Subcontinental Trade')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    expect(screen.getByRole('slider', { name: 'Year' })).toBeInTheDocument();
    expect(screen.getByText('Fiedler λ₂')).toBeInTheDocument();
    expect(screen.getByText('Turchin PSI')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '10x' })).toBeInTheDocument();
  });

  it('toggles replay overlays, shock mode and speed', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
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
    expect(screen.getByRole('button', { name: 'Broadsheet' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    fireEvent.click(screen.getByRole('button', { name: '10x' }));
    expect(screen.getByRole('button', { name: '10x' })).toHaveClass('active');
  });

  it('switches scenarios from the library', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Grand Trunk Road & Subcontinental Trade/ }));
    expect(screen.getByRole('heading', { name: 'Choose a timeline' })).toBeInTheDocument();
    const enterButtons = screen.getAllByRole('button', { name: /Enter timeline|Return to timeline/ });
    fireEvent.click(enterButtons[1]);
    expect(screen.queryByRole('heading', { name: 'Choose a timeline' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    expect(screen.getByRole('slider', { name: 'Year' })).toHaveValue('1940');
  });

  it('opens a decision, forks the branch, and files a dispatch', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'War Room & Oracle' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Hydrology' }));
    fireEvent.click(screen.getByRole('button', { name: 'Monsoon failure' }));
    expect(container.querySelector('.monsoon-chip')?.textContent).toBe('Monsoon failure');
    expect(screen.getByText(/Dinic max-flow/)).toBeInTheDocument();
  });

  it('renders the model lens with equation inspectors', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '34-Model Lens' }));
    expect(screen.getByRole('heading', { name: '34 Mathematical Models' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Gravity trade'));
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
    fireEvent.click(screen.getByRole('button', { name: 'Source Analyzers' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Notes' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Source Analyzers' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Topics' }));
    expect(screen.getByRole('heading', { name: 'Custom Topic Studio' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Silk Road Redux')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Synthesize & open' })).toBeInTheDocument();
  });

  it('records a branch in the branching tree panel', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    fireEvent.click(screen.getByRole('button', { name: /Decision 1560/ }));
    const decision = screen.getByRole('dialog', { name: /The Caravanserai Charter/ });
    fireEvent.click(within(decision).getByRole('button', { name: /Concentrate customs at imperial qila/ }));
    fireEvent.click(screen.getByRole('button', { name: 'File dispatch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    fireEvent.click(screen.getByRole('button', { name: 'Branch tree' }));
    expect(screen.getByRole('heading', { name: 'The Branching Tree' })).toBeInTheDocument();
    expect(screen.getByText('Recorded history')).toBeInTheDocument();
    expect(screen.getByText(/Concentrate customs at imperial qila/)).toBeInTheDocument();
  });

  it('opens the source archive grounded in primary material', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Source Analyzers' }));
    expect(screen.getByRole('heading', { name: 'Source Archive' })).toBeInTheDocument();
    expect(screen.getByText('The road, measured in kos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Debates' }));
    expect(screen.getByText('Was Mughal India a high-level equilibrium?')).toBeInTheDocument();
  });

  it('plays a grand strategy decade with a policy lever', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    fireEvent.click(screen.getByRole('button', { name: 'Long game' }));
    expect(screen.getByRole('heading', { name: 'Grand Strategy Turn Engine' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Naval Escort' }));
    fireEvent.click(screen.getByRole('button', { name: /Advance decade/ }));
    expect(screen.getByText('Decade 2')).toBeInTheDocument();
    expect(document.querySelector('.strategy-history')?.textContent).toContain('1550');
  });

  it('injects a one-click shock with delta cards', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Shock Injector' }));
    expect(screen.getByRole('heading', { name: 'What-If Shock Injector' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /Surat/ }));
    fireEvent.click(screen.getByRole('button', { name: /Port Blockade/ }));
    expect(document.querySelectorAll('.shock-card')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: /Inject shock/ }));
    expect(screen.getByText('Active shocks (1)')).toBeInTheDocument();
    expect(document.querySelector('.active-shock-list')?.textContent).toContain('Port Blockade');
  });

  it('opens the thirty-study atlas and answers with grounded history', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Thirty Case Studies' }));
    expect(screen.getByRole('heading', { name: 'The Comparative Atlas' })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Case study timeline year' })).toHaveValue('1453');
    fireEvent.click(screen.getByRole('button', { name: /^Trade/ }));
    fireEvent.click(screen.getByRole('button', { name: /Open case 10:/ }));
    expect(screen.getByRole('heading', { name: /Indian Ocean Monsoon Navigation/ })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Meanwhile' }));
    expect(screen.getByText('Meanwhile in the world')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'What if this had not happened?' }));
    expect(await screen.findByText(/Grounded counterfactual/)).toBeInTheDocument();
    expect(screen.getByText('Deterministic archive')).toBeInTheDocument();
  });

  it('toggles the split timeline comparator', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Split A/B' }));
    expect(screen.getByRole('region', { name: 'Split timeline comparator' })).toBeInTheDocument();
    expect(screen.getAllByTestId('map-workspace')).toHaveLength(2);
    expect(screen.getByRole('slider', { name: 'Split curtain' })).toBeInTheDocument();
    expect(screen.getByText('B − A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close split comparator' }));
    expect(screen.getAllByTestId('map-workspace')).toHaveLength(1);
  });
});
