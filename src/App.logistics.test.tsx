import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./components/MapWorkspace', () => ({
  MapWorkspace: () => <div data-testid="map-workspace" />,
}));

import App from './App';

const openLongGame = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Long game' }));
  fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Logistics' }));
};

describe('logistics, recon and sandbox wiring', () => {
  beforeEach(() => {
    // Reset the whole URL, including any deep-link query left by a previous test.
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
  });

  it('runs a recon action and tightens the estimate', async () => {
    render(<App />);
    await openLongGame();
    expect(await screen.findByText(/0 accepted · 0 gated/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Signal intercept' }));
    expect(await screen.findByText(/1 accepted · 0 gated/)).toBeInTheDocument();
  });

  it('opens the campaign sandbox from the Long Game', async () => {
    render(<App />);
    await openLongGame();
    fireEvent.click(screen.getByRole('button', { name: /Open campaign sandbox/ }));
    expect(await screen.findByRole('heading', { name: 'Scenario Pack Builder' })).toBeInTheDocument();
    expect(screen.getByLabelText('Encoded scenario pack')).toBeInTheDocument();
  });

  it('fuses archival intel from the source drawer', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Source Analyzers' }));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Sources' }));
    const fuse = screen.getAllByRole('button', { name: 'Fuse intel' });
    expect(fuse.length).toBeGreaterThan(0);
    fireEvent.click(fuse[0]);
    expect(screen.getByText(/Archival bearing fused/)).toBeInTheDocument();
  });

  it('switches to a multi-era campaign', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    const enter = await screen.findAllByRole('button', { name: 'Enter campaign' });
    expect(enter).toHaveLength(3);
    fireEvent.click(enter[0]);
    expect(screen.getByText('Mughal-Rajput Consolidation')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    expect(await screen.findByRole('button', { name: 'Return to campaign' })).toBeInTheDocument();
  });
});
