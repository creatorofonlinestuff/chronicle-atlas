import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import {
  decodeScenarioPack,
  normaliseScenarioPack,
  scenarioPackFromScenario,
  type ScenarioPack,
} from '../sim/scenarioCodec';
import { ScenarioBuilder } from './ScenarioBuilder';

const scenario = SCENARIOS[0];
const pack = scenarioPackFromScenario(scenario, 3);

const renderBuilder = (overrides: { pack?: ScenarioPack; onPack?: (next: ScenarioPack) => void } = {}) => {
  const onPack = vi.fn(overrides.onPack);
  render(
    <ScenarioBuilder scenario={scenario} pack={overrides.pack ?? pack} onPack={onPack} onClose={vi.fn()} />,
  );
  return { onPack };
};

describe('campaign sandbox builder', () => {
  it('renders the Merkle root and a decodable share code', () => {
    renderBuilder();
    expect(screen.getByRole('heading', { name: 'Scenario Pack Builder' })).toBeInTheDocument();
    expect(screen.getByText(/root [0-9a-f]{16}/)).toBeInTheDocument();
    const code = (screen.getByLabelText('Encoded scenario pack') as HTMLTextAreaElement).value;
    expect(code.length).toBeGreaterThan(20);
    expect(decodeScenarioPack(code)).toEqual(normaliseScenarioPack(pack));
  });

  it('emits edited force allocations', () => {
    const { onPack } = renderBuilder();
    const input = screen.getByRole('spinbutton', { name: `Attacker force at ${scenario.hubs[0].name}` });
    fireEvent.change(input, { target: { value: '99' } });
    expect(onPack).toHaveBeenCalledTimes(1);
    const next = onPack.mock.calls[0][0] as ScenarioPack;
    expect(next.forces.find((force) => force.hubId === scenario.hubs[0].id)?.attacker).toBe(99);
  });

  it('emits victory condition changes', () => {
    const { onPack } = renderBuilder();
    fireEvent.change(screen.getByLabelText('Victory condition'), { target: { value: 'supply' } });
    const next = onPack.mock.calls[0][0] as ScenarioPack;
    expect(next.victory.kind).toBe('supply');
  });

  it('adds and removes supply depots', () => {
    const { onPack } = renderBuilder();
    const hub = scenario.hubs.find((item) => !pack.depots.some((depot) => depot.hubId === item.id));
    if (hub) {
      fireEvent.change(screen.getByLabelText('Add supply depot'), { target: { value: hub.id } });
      const added = onPack.mock.calls[0][0] as ScenarioPack;
      expect(added.depots.some((depot) => depot.hubId === hub.id)).toBe(true);
    }
    const first = pack.depots[0];
    fireEvent.click(screen.getByRole('button', { name: `Remove depot at ${scenario.hubs.find((h) => h.id === first.hubId)?.name}` }));
    const removed = onPack.mock.calls[onPack.mock.calls.length - 1][0] as ScenarioPack;
    expect(removed.depots.some((depot) => depot.hubId === first.hubId)).toBe(false);
  });

  it('imports a valid pack and reports an invalid one', () => {
    const { onPack } = renderBuilder();
    const code = (screen.getByLabelText('Encoded scenario pack') as HTMLTextAreaElement).value;
    const importBox = screen.getByLabelText('Import scenario pack');
    fireEvent.change(importBox, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: /Load pack/ }));
    expect(onPack).toHaveBeenCalledWith(normaliseScenarioPack(pack));

    fireEvent.change(importBox, { target: { value: 'not-a-pack' } });
    fireEvent.click(screen.getByRole('button', { name: /Load pack/ }));
    expect(screen.getByText(/not a Chronicle scenario pack|truncated|base64url/)).toBeInTheDocument();
  });
});
