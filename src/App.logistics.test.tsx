import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./components/MapWorkspace', () => ({
  MapWorkspace: () => <div data-testid="map-workspace" />,
}));

import App from './App';

const openLongGame = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
  fireEvent.click(screen.getByRole('button', { name: 'Long game' }));
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Logistics' }));
};

describe('logistics, recon and sandbox wiring', () => {
  beforeEach(() => {
    // Reset the whole URL, including any deep-link query left by a previous test.
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
  });

  it('runs a recon action and tightens the estimate', () => {
    render(<App />);
    openLongGame();
    expect(screen.getByText(/0 accepted · 0 gated/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Signal intercept' }));
    expect(screen.getByText(/1 accepted · 0 gated/)).toBeInTheDocument();
  });

  it('opens the campaign sandbox from the Long Game', () => {
    render(<App />);
    openLongGame();
    fireEvent.click(screen.getByRole('button', { name: /Open campaign sandbox/ }));
    expect(screen.getByRole('heading', { name: 'Scenario Pack Builder' })).toBeInTheDocument();
    expect(screen.getByLabelText('Encoded scenario pack')).toBeInTheDocument();
  });

  it('fuses archival intel from the source drawer', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Source Analyzers' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Sources' }));
    const fuse = screen.getAllByRole('button', { name: 'Fuse intel' });
    expect(fuse.length).toBeGreaterThan(0);
    fireEvent.click(fuse[0]);
    expect(screen.getByText(/Archival bearing fused/)).toBeInTheDocument();
  });

  it('switches to a multi-era campaign', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    const enter = screen.getAllByRole('button', { name: 'Enter campaign' });
    expect(enter).toHaveLength(3);
    fireEvent.click(enter[0]);
    expect(screen.getByText('Mughal-Rajput Consolidation')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Era & Timeline' }));
    expect(screen.getByRole('button', { name: 'Return to campaign' })).toBeInTheDocument();
  });
});
