import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Metrics } from '../data/types';
import { SCENARIOS } from '../data/scenarios';
import { SourceDrawer } from './SourceDrawer';

const scenario = SCENARIOS.find((item) => item.id === 'partition-1947') ?? SCENARIOS[0];
const metrics: Metrics = {
  year: 1947,
  gdpIndex: 100,
  tradeVolume: 10,
  avgProsperity: 50,
  famineRisk: 0.2,
  waterStress: 0.3,
  coalitionCount: 2,
  maxUtilization: 0.5,
};

describe('SourceDrawer semantic archive', () => {
  it('cross-references folios offline with PQ and SimHash', () => {
    render(
      <SourceDrawer
        scenario={scenario}
        year={1947}
        branchKey="abcdef0123456789"
        metrics={metrics}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('The boundary award, published late')).toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Search the source archive' });
    fireEvent.change(search, { target: { value: 'Indus waters treaty rivers Pakistan commission' } });
    expect(screen.getByText('A treaty between rivals')).toBeInTheDocument();
    expect(document.querySelector('.source-search-note')?.textContent).toContain('ranked offline');
    expect(document.querySelectorAll('.source-card .ui-badge-outline').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Clear source search' }));
    expect((search as HTMLInputElement).value).toBe('');
  });
});
