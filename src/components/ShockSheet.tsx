import { useMemo, useState } from 'react';
import { Anchor, CloudRain, Coins, Info, MapPin, Shield, Trash2, Zap } from 'lucide-react';
import type { DecisionChoice, Gauge, Scenario } from '../data/types';
import { SHOCK_META, SHOCK_TYPES, applyShocks, createShock, type Shock, type ShockTargetKind, type ShockType } from '../lib/shocks';
import { deltaTone, formatSplitDelta, splitDeltas } from '../lib/split';
import { simulate, type Monsoon } from '../sim/econ';
import { Badge } from './ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Sheet, SheetContent } from './ui/sheet';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';

interface ShockSheetProps {
  open: boolean;
  scenario: Scenario;
  year: number;
  path: DecisionChoice[];
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
  active: Shock[];
  onInject: (shock: Shock) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onPickOnMap: () => void;
  onClose: () => void;
}

const SHOCK_ICON: Record<ShockType, typeof Zap> = {
  'monsoon-failure': CloudRain,
  'port-blockade': Anchor,
  'silver-influx': Coins,
  'garrison-buildup': Shield,
};

export function ShockSheet(props: ShockSheetProps) {
  const [targetKind, setTargetKind] = useState<ShockTargetKind>('hub');
  const [targetId, setTargetId] = useState(props.scenario.hubs[0]?.id ?? '');
  const [shockType, setShockType] = useState<ShockType>('monsoon-failure');

  const targets = targetKind === 'hub' ? props.scenario.hubs : props.scenario.corridors;
  const validTargetId = targets.some((target) => target.id === targetId) ? targetId : targets[0]?.id ?? '';
  const targetLabel =
    targetKind === 'hub'
      ? props.scenario.hubs.find((hub) => hub.id === validTargetId)?.name ?? validTargetId
      : props.scenario.corridors.find((corridor) => corridor.id === validTargetId)?.id ?? validTargetId;

  const candidate = useMemo(
    () => (validTargetId ? createShock(shockType, targetKind, validTargetId) : null),
    [shockType, targetKind, validTargetId],
  );

  const cards = useMemo(() => {
    if (!candidate) return [];
    const opts = { monsoon: props.monsoon, dams: props.dams, gauge: props.gauge };
    const base = simulate(applyShocks(props.scenario, props.active), props.year, props.path, opts);
    const draftShocks = [...props.active.filter((shock) => shock.id !== candidate.id), candidate];
    const draft = simulate(applyShocks(props.scenario, draftShocks), props.year, props.path, opts);
    return splitDeltas(base.metrics, draft.metrics);
  }, [candidate, props.scenario, props.active, props.year, props.path, props.monsoon, props.dams, props.gauge]);

  return (
    <Sheet open={props.open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      <SheetContent
        side="right"
        className="shock-sheet dark-panel"
        kicker={`Shock Injector · ${props.year}`}
        title="What-If Shock Injector"
        description="Inject a one-click shock into a city or corridor and read the ledger delta before it lands."
      >
        <section className="shock-lab" aria-label="Shock laboratory">
          <div className="shock-lab-head">
            <h3 className="section-title">Target</h3>
            <Badge variant="outline">
              <MapPin size={9} strokeWidth={1.9} aria-hidden /> {targetLabel}
            </Badge>
          </div>
          <Tabs
            value={targetKind}
            onValueChange={(value) => {
              const kind = value as ShockTargetKind;
              setTargetKind(kind);
              setTargetId(kind === 'hub' ? props.scenario.hubs[0]?.id ?? '' : props.scenario.corridors[0]?.id ?? '');
            }}
          >
            <TabsList aria-label="Shock target kind">
              <TabsTrigger value="hub">Cities ({props.scenario.hubs.length})</TabsTrigger>
              <TabsTrigger value="corridor">Corridors ({props.scenario.corridors.length})</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="shock-targets" role="listbox" aria-label="Shock targets">
            {targetKind === 'hub'
              ? props.scenario.hubs.map((hub) => (
                  <button
                    key={hub.id}
                    type="button"
                    role="option"
                    aria-selected={hub.id === validTargetId}
                    className={`shock-target ${hub.id === validTargetId ? 'active' : ''}`}
                    onClick={() => setTargetId(hub.id)}
                  >
                    <span className="shock-target-name">{hub.name}</span>
                    <span className="shock-target-kind">{hub.kind ?? 'city'}</span>
                  </button>
                ))
              : props.scenario.corridors.map((corridor) => {
                  const from = props.scenario.hubs.find((hub) => hub.id === corridor.from)?.name ?? corridor.from;
                  const to = props.scenario.hubs.find((hub) => hub.id === corridor.to)?.name ?? corridor.to;
                  return (
                    <button
                      key={corridor.id}
                      type="button"
                      role="option"
                      aria-selected={corridor.id === validTargetId}
                      className={`shock-target ${corridor.id === validTargetId ? 'active' : ''}`}
                      onClick={() => setTargetId(corridor.id)}
                    >
                      <span className="shock-target-name">{from} → {to}</span>
                      <span className="shock-target-kind">{corridor.mode}</span>
                    </button>
                  );
                })}
          </div>

          <h3 className="section-title">Shock</h3>
          <div className="shock-type-grid">
            {SHOCK_TYPES.map((type) => {
              const Icon = SHOCK_ICON[type];
              const meta = SHOCK_META[type];
              return (
                <button
                  key={type}
                  type="button"
                  className={`shock-option ${shockType === type ? 'active' : ''}`}
                  aria-pressed={shockType === type}
                  onClick={() => setShockType(type)}
                >
                  <span className="shock-label"><Icon size={11} strokeWidth={1.9} aria-hidden /> {meta.label}</span>
                  <span className="shock-desc">{meta.description}</span>
                </button>
              );
            })}
          </div>

          <div className="shock-delta-head">
            <h3 className="section-title">Instant delta cards</h3>
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className="info-button compact" aria-label="How the shock deltas are calculated">
                  <Info size={11} strokeWidth={1.8} aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent className="ui-math-popover" align="start">
                <div className="math-popover-head">
                  <h4 className="math-title">How this is calculated</h4>
                </div>
                <p className="math-equation">Δ = simulate(active ∪ candidate) − simulate(active)</p>
                <div className="math-vars">
                  <span className="math-var"><b>active</b> shocks already injected</span>
                  <span className="math-var"><b>candidate</b> selected shock</span>
                  <span className="math-var"><b>simulate</b> the same year, branch and hydrology options</span>
                </div>
                <p className="math-analysis">
                  Only the shock set differs between the two runs, so every delta is attributable to the candidate.
                </p>
              </PopoverContent>
            </Popover>
          </div>
          <div className="shock-cards">
            {cards.map((card) => (
              <div key={card.key} className={`shock-card ${deltaTone(card)}`}>
                <span className="stat-label">{card.label}</span>
                <span className="shock-card-value num">{card.format(card.b)}</span>
                <span className="shock-card-delta num">{formatSplitDelta(card)}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="primary-button shock-inject"
            disabled={!candidate}
            onClick={() => candidate && props.onInject(candidate)}
          >
            <Zap size={12} strokeWidth={1.9} aria-hidden /> Inject shock
          </button>
          <button type="button" className="secondary-button shock-pick-map" onClick={props.onPickOnMap}>
            <MapPin size={12} strokeWidth={1.8} aria-hidden /> Pick on the map instead
          </button>
        </section>

        <section className="shock-active" aria-label="Active shocks">
          <div className="shock-active-head">
            <h3 className="section-title">Active shocks ({props.active.length})</h3>
            {props.active.length > 0 && (
              <button type="button" className="secondary-button small" onClick={props.onClear}>
                Clear all
              </button>
            )}
          </div>
          {props.active.length === 0 ? (
            <p className="muted small">No shocks in this working session. Nothing is written to the saved timeline.</p>
          ) : (
            <ul className="active-shock-list">
              {props.active.map((shock) => {
                const Icon = SHOCK_ICON[shock.type];
                const name =
                  shock.targetKind === 'hub'
                    ? props.scenario.hubs.find((hub) => hub.id === shock.targetId)?.name ?? shock.targetId
                    : shock.targetId;
                return (
                  <li key={shock.id}>
                    <Icon size={11} strokeWidth={1.9} aria-hidden className="shock-glyph small" />
                    <span className="active-shock-name">{SHOCK_META[shock.type].label}</span>
                    <span className="active-shock-target">{name}</span>
                    <button
                      type="button"
                      className="icon-button tiny"
                      aria-label={`Remove ${SHOCK_META[shock.type].label} from ${name}`}
                      onClick={() => props.onRemove(shock.id)}
                    >
                      <Trash2 size={10} strokeWidth={1.8} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </SheetContent>
    </Sheet>
  );
}
