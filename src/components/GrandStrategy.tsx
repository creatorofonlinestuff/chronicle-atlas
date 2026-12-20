import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Coins,
  Handshake,
  Hourglass,
  Landmark,
  RotateCcw,
  Ship,
  Wheat,
  X,
} from 'lucide-react';
import type { Scenario } from '../data/types';
import {
  MAX_POLICY_LEVEL,
  POLICY_LEVERS,
  STRATEGY_EQUATIONS,
  policyCount,
  strategyEquilibriumNote,
  type PolicyLever,
  type StrategyState,
} from '../sim/strategy';
import { Sparkline } from './Sparkline';
import { Badge } from './ui/badge';
import { Tooltip, TooltipProvider } from './ui/tooltip';

const LEVER_ICON: Record<PolicyLever, LucideIcon> = {
  tariff: Landmark,
  naval: Ship,
  granary: Wheat,
  debasement: Coins,
  alliance: Handshake,
};

interface GrandStrategyProps {
  scenario: Scenario;
  state: StrategyState;
  onAdvance: (policy: PolicyLever | null) => void;
  onReset: () => void;
  onClose: () => void;
}

const pct = (value: number) => `${Math.round(value * 100)}%`;

export function GrandStrategy({ scenario, state, onAdvance, onReset, onClose }: GrandStrategyProps) {
  const [pending, setPending] = useState<PolicyLever | null>(null);
  useEffect(() => {
    setPending(null);
  }, [state.turn]);

  const last = state.history[state.history.length - 1];
  const trade = last?.trade ?? state.ecology.trade;
  const predation = last?.predation ?? state.ecology.predation;
  const prosperity = last?.prosperity ?? 50;
  const pendingName = POLICY_LEVERS.find((lever) => lever.id === pending)?.name;
  const hubName = (id: string) => scenario.hubs.find((hub) => hub.id === id)?.name ?? id;

  return (
    <TooltipProvider>
      <aside className="drawer war-room grand-strategy dark-panel" aria-label="Grand strategy">
        <div className="drawer-head">
          <div>
            <p className="kicker">The Long Game · {state.year}</p>
            <h2>Grand Strategy Turn Engine</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close grand strategy">
            <X size={13} strokeWidth={1.8} aria-hidden />
          </button>
        </div>

        <div className="strategy-status">
          <Badge variant="gold">
            <Hourglass size={10} strokeWidth={1.9} aria-hidden /> Decade {state.turn + 1}
          </Badge>
          <span className="muted small">
            {policyCount(state.policies)} enactment{policyCount(state.policies) === 1 ? '' : 's'} · {scenario.era}
          </span>
        </div>

        <div className="strategy-metrics">
          <div className="strategy-metric">
            <span className="stat-label">Trade ecology</span>
            <span className="stat-value">{trade.toFixed(1)}</span>
          </div>
          <div className="strategy-metric">
            <span className="stat-label">Raider pressure</span>
            <span className="stat-value">{predation.toFixed(1)}</span>
          </div>
          <div className="strategy-metric">
            <span className="stat-label">Turchin PSI</span>
            <span className="stat-value">{pct(state.psi)}</span>
          </div>
          <div className="strategy-metric">
            <span className="stat-label">Prosperity</span>
            <span className="stat-value">{prosperity}</span>
          </div>
        </div>

        <div className="strategy-models">
          <div className="strategy-model">
            <h3>Lotka–Volterra trade</h3>
            <code>{STRATEGY_EQUATIONS.lotkaVolterra}</code>
            <p className="muted small">Merchant capital hunts and is hunted by raider pressure.</p>
          </div>
          <div className="strategy-model">
            <h3>Turchin PSI</h3>
            <code>{STRATEGY_EQUATIONS.turchin}</code>
            <p className="muted small">Elite overproduction and immiseration accumulate; subsidies relieve them.</p>
          </div>
          <div className="strategy-model">
            <h3>Sinkhorn flow</h3>
            <code>{STRATEGY_EQUATIONS.sinkhorn}</code>
            <p className="muted small">Entropic optimal transport reallocates trade across the hub network.</p>
          </div>
        </div>

        <h3 className="section-title">Policy Levers</h3>
        <div className="strategy-levers" role="group" aria-label="Policy levers">
          {POLICY_LEVERS.map((lever) => {
            const Icon = LEVER_ICON[lever.id];
            const level = state.policies[lever.id];
            return (
              <Tooltip key={lever.id} label={`${lever.description} (${lever.effect})`}>
                <button
                  type="button"
                  className={`strategy-lever ${pending === lever.id ? 'active' : ''}`}
                  aria-pressed={pending === lever.id}
                  aria-label={lever.name}
                  onClick={() => setPending((current) => (current === lever.id ? null : lever.id))}
                >
                  <Icon size={14} strokeWidth={1.7} aria-hidden />
                  <span className="lever-name">{lever.short}</span>
                  <span className="lever-pips" aria-hidden>
                    {Array.from({ length: MAX_POLICY_LEVEL }).map((_, index) => (
                      <i key={index} className={index < level ? 'filled' : ''} />
                    ))}
                  </span>
                </button>
              </Tooltip>
            );
          })}
        </div>

        <button
          type="button"
          className="primary-button strategy-advance"
          disabled={state.done}
          onClick={() => {
            onAdvance(pending);
            setPending(null);
          }}
        >
          {state.done ? 'Horizon reached' : `Advance decade${pendingName ? ` · ${pendingName}` : ''}`}
          <ArrowRight size={13} strokeWidth={1.9} aria-hidden />
        </button>

        <p className="strategy-reading muted small">{strategyEquilibriumNote(state)}</p>

        {state.history.length >= 2 && (
          <div className="spark-block">
            <div className="spark-head">
              <h3>Trade & stress</h3>
              <span className="legend">
                <i className="swatch gold" /> trade <i className="swatch burgundy" /> PSI
              </span>
            </div>
            <Sparkline
              ariaLabel="Trade ecology and political stress across decades"
              series={[
                { values: state.history.map((turn) => turn.trade), color: '#E5A93C' },
                { values: state.history.map((turn) => turn.psi * 100), color: '#B45309' },
              ]}
            />
          </div>
        )}

        <h3 className="section-title">Sinkhorn Flow</h3>
        <ul className="strategy-flow">
          {state.flow.slice(0, 6).map((entry) => (
            <li key={entry.hubId}>
              <span>{hubName(entry.hubId)}</span>
              <div className="meter thin">
                <div className="meter-fill gold" style={{ width: `${Math.min(100, entry.share * 220)}%` }} />
              </div>
              <span className="num">{pct(entry.share)}</span>
            </li>
          ))}
        </ul>

        <h3 className="section-title">Decade Ledger</h3>
        {state.history.length === 0 ? (
          <p className="muted small">No decades played yet. Choose a lever and advance.</p>
        ) : (
          <ol className="strategy-history">
            {[...state.history].reverse().map((turn) => (
              <li key={turn.index}>
                <span className="num">{turn.year}</span>
                <Badge variant="outline">
                  {turn.policy ? POLICY_LEVERS.find((lever) => lever.id === turn.policy)?.short : 'Hold'}
                </Badge>
                <span className="num">trade {turn.trade.toFixed(1)}</span>
                <span className="num">PSI {pct(turn.psi)}</span>
              </li>
            ))}
          </ol>
        )}

        <footer className="drawer-foot spread">
          <button type="button" className="secondary-button" onClick={onReset}>
            <RotateCcw size={12} strokeWidth={1.8} aria-hidden /> Reset strategy
          </button>
          <span className="muted small">Figures are fictional simulation output.</span>
        </footer>
      </aside>
    </TooltipProvider>
  );
}
