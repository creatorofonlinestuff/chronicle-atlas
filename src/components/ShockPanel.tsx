import type { Scenario } from '../data/types';
import { SHOCK_META, SHOCK_TYPES, shockTargetName, type Shock, type ShockType } from '../lib/shocks';
import { fmtModel } from '../sim/modelIndex';
import { MathInspector } from './MathInspector';

export interface ShockPreviewRow {
  id: string;
  name: string;
  before: number;
  after: number;
  delta: number;
}

function fmtShock(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs < 0.01) return n.toExponential(2);
  if (abs < 1) return n.toFixed(3);
  if (abs < 100) return n.toFixed(2);
  return fmtModel(n);
}

interface ShockPanelProps {
  scenario: Scenario;
  target: { kind: 'hub' | 'corridor'; id: string };
  year: number;
  active: Shock[];
  selectedType: ShockType | null;
  preview: ShockPreviewRow[];
  onSelectType: (type: ShockType) => void;
  onInject: () => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onClose: () => void;
}

export function ShockPanel(props: ShockPanelProps) {
  const targetName = shockTargetName(props.scenario, {
    id: 'preview',
    type: props.selectedType ?? 'monsoon-failure',
    targetKind: props.target.kind,
    targetId: props.target.id,
  });
  return (
    <aside className="drawer studio-drawer dark-panel shock-panel" aria-label="What-if shock injector">
      <div className="drawer-head">
        <div>
          <p className="kicker">What-If Shock Injector · {props.year}</p>
          <h2>{targetName}</h2>
        </div>
        <button type="button" className="icon-button" onClick={props.onClose} aria-label="Close shock injector">
          ✕
        </button>
      </div>
      <p className="drawer-intro">
        Inject a localized counterfactual shock into this {props.target.kind}. The preview ranks the five models
        that move most; shocks stay active until you clear them.
      </p>

      <div className="shock-grid" role="group" aria-label="Shock type">
        {SHOCK_TYPES.map((type) => {
          const meta = SHOCK_META[type];
          return (
            <button
              key={type}
              type="button"
              className={`shock-option ${props.selectedType === type ? 'active' : ''}`}
              onClick={() => props.onSelectType(type)}
              aria-pressed={props.selectedType === type}
            >
              <span className="shock-glyph" aria-hidden>{meta.glyph}</span>
              <span className="shock-label">{meta.label}</span>
              <span className="shock-desc">{meta.description}</span>
            </button>
          );
        })}
      </div>

      {props.selectedType && (
        <section className="shock-preview" aria-label="Impact preview">
          <h3 className="mini-title">Top 5 impacted models</h3>
          {props.preview.length === 0 ? (
            <p className="muted small">Evaluating the perturbation…</p>
          ) : (
            <ul className="preview-list">
              {props.preview.map((row) => (
                <li key={row.id}>
                  <span className="preview-name">
                    {row.name}
                    <MathInspector modelId={row.id} compact />
                  </span>
                  <span className="preview-values num">
                    {fmtShock(row.before)} → {fmtShock(row.after)}
                  </span>
                  <span className={`preview-delta ${row.after >= row.before ? 'pos' : 'neg'}`}>
                    {row.after >= row.before ? '+' : ''}
                    {(row.delta * 100).toFixed(1)}%
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="primary-button" onClick={props.onInject}>
            Inject shock
          </button>
        </section>
      )}

      <section className="shock-active">
        <div className="shock-active-head">
          <h3 className="mini-title">Active shocks · {props.active.length}</h3>
          {props.active.length > 0 && (
            <button type="button" className="secondary-button small" onClick={props.onClear}>
              Clear all
            </button>
          )}
        </div>
        {props.active.length === 0 ? (
          <p className="muted small">No shocks active. The map shows the unperturbed branch.</p>
        ) : (
          <ul className="active-shock-list">
            {props.active.map((shock) => (
              <li key={shock.id}>
                <span className="shock-glyph small" aria-hidden>{SHOCK_META[shock.type].glyph}</span>
                <span className="active-shock-name">{SHOCK_META[shock.type].label}</span>
                <span className="active-shock-target">{shockTargetName(props.scenario, shock)}</span>
                <button
                  type="button"
                  className="icon-button tiny"
                  aria-label={`Remove ${SHOCK_META[shock.type].label} from ${shockTargetName(props.scenario, shock)}`}
                  onClick={() => props.onRemove(shock.id)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
