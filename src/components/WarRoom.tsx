import { useState } from 'react';
import type {
  DecisionChoice,
  DiploAction,
  Gauge,
  Scenario,
  SimState,
} from '../data/types';
import { ACTION_LABEL, DIPLO_ACTIONS, type DiplomacyResult } from '../sim/diplomacy';
import { MONSOON_LABEL, type Monsoon, type SparkPoint } from '../sim/econ';
import type { HydroResult } from '../sim/hydro';
import { MODEL_BY_ID_ALL, fmtModel, type ModelResult } from '../sim/modelIndex';
import type { Divergence } from '../sim/timeline';
import { MathInspector } from './MathInspector';
import { Sparkline } from './Sparkline';

export interface EngineStatus {
  econ: 'local' | 'go';
  hydro: 'local' | 'go';
  diplomacy: 'local' | 'py';
  timeline: 'local' | 'wasm';
}

interface WarRoomProps {
  scenario: Scenario;
  sim: SimState;
  ghostSim: SimState | null;
  ghost: boolean;
  year: number;
  path: DecisionChoice[];
  diplomacy: DiplomacyResult;
  diploFixed: Record<string, DiploAction>;
  hydro: HydroResult;
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
  sparkAlt: SparkPoint[];
  sparkHist: SparkPoint[];
  divergence: Divergence;
  engines: EngineStatus;
  models: ModelResult[];
  onGhost: () => void;
  onMonsoon: (m: Monsoon) => void;
  onToggleDam: (id: string) => void;
  onGauge: (g: Gauge | 'auto') => void;
  onFixed: (factionId: string, action: DiploAction | null) => void;
  onResetDiplo: () => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onClose: () => void;
}

type Tab = 'diff' | 'hydro' | 'diplomacy' | 'models';

const fmtInt = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n);
const fmt1 = (n: number) => n.toFixed(1);
const pct = (n: number) => `${(n * 100).toFixed(0)}%`;

interface MetricRow {
  label: string;
  alt: number;
  base: number;
  format: (n: number) => string;
  goodWhenLower?: boolean;
  suffix?: string;
  modelId?: string;
}

export function WarRoom(props: WarRoomProps) {
  const [tab, setTab] = useState<Tab>('diff');
  const { sim, ghostSim, scenario } = props;
  const base = ghostSim?.metrics ?? sim.metrics;
  const rows: MetricRow[] = [
    { label: 'GDP index', alt: sim.metrics.gdpIndex, base: base.gdpIndex, format: fmtInt, modelId: 'solow' },
    { label: 'Trade volume', alt: sim.metrics.tradeVolume, base: base.tradeVolume, format: fmt1, modelId: 'tinbergen' },
    { label: 'Average prosperity', alt: sim.metrics.avgProsperity, base: base.avgProsperity, format: fmt1, modelId: 'krugman' },
    { label: 'Famine risk', alt: sim.metrics.famineRisk, base: base.famineRisk, format: pct, goodWhenLower: true, modelId: 'seir' },
    { label: 'Water stress', alt: sim.metrics.waterStress, base: base.waterStress, format: pct, goodWhenLower: true, modelId: 'muskingum' },
    { label: 'Peak corridor load', alt: sim.metrics.maxUtilization, base: base.maxUtilization, format: pct, goodWhenLower: true, modelId: 'maxflow' },
    { label: 'Coalition poles', alt: sim.metrics.coalitionCount, base: base.coalitionCount, format: fmtInt, modelId: 'qre' },
  ];

  const engineChip = (label: string, lang: string, remote: boolean) => (
    <span className={`engine-chip ${remote ? 'remote' : ''}`} key={label}>
      {label} · {remote ? lang : 'TS fallback'}
    </span>
  );

  return (
    <aside className="drawer war-room dark-panel" aria-label="War room">
      <div className="drawer-head">
        <div>
          <p className="kicker">The War Room · {props.year}</p>
          <h2>Reality Diff & Engines</h2>
        </div>
        <button type="button" className="icon-button" onClick={props.onClose} aria-label="Close war room">
          ✕
        </button>
      </div>
      <div className="engine-chips" aria-label="Engine status">
        {engineChip('Ticks & Routing', 'Go', props.engines.econ === 'go')}
        {engineChip('Hydrology', 'Go', props.engines.hydro === 'go')}
        {engineChip('Diplomacy', 'Python', props.engines.diplomacy === 'py')}
        {engineChip('Timeline Diff', 'Rust/Wasm', props.engines.timeline === 'wasm')}
      </div>

      <div className="tab-group war-tabs" role="tablist" aria-label="War room sections">
        {(['diff', 'hydro', 'diplomacy', 'models'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`tab ${tab === t ? 'active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t === 'diff' ? 'Reality diff' : t === 'hydro' ? 'Hydrology' : t === 'diplomacy' ? 'Diplomacy' : `Models (${props.models.length})`}
          </button>
        ))}
      </div>

      {tab === 'diff' && (
        <div className="war-section">
          <label className="toggle-row">
            <input type="checkbox" checked={props.ghost} onChange={props.onGhost} />
            <span>Historical ghost overlay <em>(recorded ink beneath your branch)</em></span>
          </label>
          <div className="divergence-meter">
            <div className="divergence-head">
              <span>Divergence from recorded history</span>
              <span className="num">{(props.divergence.score * 100).toFixed(0)}%</span>
            </div>
            <div className="meter">
              <div className="meter-fill gold" style={{ width: `${Math.min(100, props.divergence.score * 100)}%` }} />
            </div>
            <p className="muted">
              {props.divergence.differing} decision(s) differ · timeline hashes {props.divergence.hashA} → {props.divergence.hashB} ·
              {' '}{props.divergence.hamming} bits apart
            </p>
          </div>
          <table className="metric-table">
            <thead>
              <tr><th>Metric</th><th>Alternate</th><th>Recorded</th><th>Δ</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const delta = r.alt - r.base;
                const good = r.goodWhenLower ? delta < 0 : delta > 0;
                return (
                  <tr key={r.label}>
                    <td><span className="metric-label">{r.label}{r.modelId && <MathInspector modelId={r.modelId} />}</span></td>
                    <td className="num">{r.format(r.alt)}</td>
                    <td className="num muted">{r.format(r.base)}</td>
                    <td className={`num delta ${Math.abs(delta) < 1e-9 ? '' : good ? 'pos' : 'neg'}`}>
                      {delta > 0 ? '+' : ''}{r.format(delta)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="spark-block">
            <div className="spark-head">
              <h3>GDP trajectory</h3>
              <span className="legend"><i className="swatch burgundy" /> alternate <i className="swatch dashed" /> recorded</span>
            </div>
            <Sparkline
              ariaLabel="GDP trajectory comparison"
              series={[
                { values: props.sparkAlt.map((p) => p.gdpIndex), color: '#6B1D2F' },
                { values: props.sparkHist.map((p) => p.gdpIndex), color: '#8C7A63', dashed: true },
              ]}
            />
          </div>
          <div className="spark-block">
            <div className="spark-head">
              <h3>Prosperity & risk</h3>
              <span className="legend"><i className="swatch gold" /> prosperity <i className="swatch teal" /> famine risk</span>
            </div>
            <Sparkline
              ariaLabel="Prosperity and famine risk"
              series={[
                { values: props.sparkAlt.map((p) => p.avgProsperity), color: '#B45309' },
                { values: props.sparkHist.map((p) => p.avgProsperity), color: '#8C7A63', dashed: true },
                { values: props.sparkAlt.map((p) => p.famineRisk * 100), color: '#2F5D6B' },
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'hydro' && (
        <div className="war-section">
          <h3 className="section-title">Monsoon & Basin Controls</h3>
          <div className="segmented" role="group" aria-label="Monsoon condition">
            {(['normal', 'failure', 'flood'] as Monsoon[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`chip ${props.monsoon === m ? 'active' : ''}`}
                onClick={() => props.onMonsoon(m)}
              >
                {MONSOON_LABEL[m]}
              </button>
            ))}
          </div>
          <div className="dam-grid">
            {scenario.basins.map((b) => (
              <label key={b.id} className="dam-toggle">
                <input
                  type="checkbox"
                  checked={props.dams.includes(b.id)}
                  onChange={() => props.onToggleDam(b.id)}
                />
                <span>{b.name} barrage</span>
                <em>{b.supply} units</em>
              </label>
            ))}
          </div>
          <label className="field-row">
            <span>Rail gauge rerouting</span>
            <select
              value={props.gauge}
              onChange={(e) => props.onGauge(e.target.value as Gauge | 'auto')}
              className="select"
            >
              <option value="auto">As surveyed</option>
              <option value="broad">Broad gauge</option>
              <option value="standard">Standard gauge</option>
              <option value="metre">Metre gauge</option>
            </select>
          </label>
          <div className="stat-grid hydro-stats">
            <div><span className="stat-label">Max relief flow</span><span className="stat-value">{fmt1(props.hydro.maxFlow)}</span></div>
            <div><span className="stat-label">Demand</span><span className="stat-value">{fmt1(props.hydro.totalDemand)}</span></div>
            <div><span className="stat-label">Supply</span><span className="stat-value">{fmt1(props.hydro.totalSupply)}</span></div>
            <div><span className="stat-label">Conservation</span><span className={`stat-value ${props.hydro.conserved ? 'pos' : 'neg'}`}>{props.hydro.conserved ? '✓ holds' : '✕ broken'}</span></div>
          </div>
          <h3 className="section-title">Unmet Provincial Demand</h3>
          {Object.entries(props.hydro.unmet).filter(([, v]) => v > 0.5).length === 0 ? (
            <p className="muted">Every connected province is supplied under the current network.</p>
          ) : (
            <ul className="unmet-list">
              {Object.entries(props.hydro.unmet)
                .filter(([, v]) => v > 0.5)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 8)
                .map(([id, v]) => {
                  const hubId = id.replace('prov:', '');
                  const name = scenario.hubs.find((h) => h.id === hubId)?.name ?? hubId;
                  const demand = props.hydro.totalDemand || 1;
                  return (
                    <li key={id}>
                      <span>{name}</span>
                      <div className="meter thin"><div className="meter-fill warn" style={{ width: `${Math.min(100, (v / demand) * 100 + 12)}%` }} /></div>
                      <span className="num">{v.toFixed(1)}</span>
                    </li>
                  );
                })}
            </ul>
          )}
          <p className="muted small">
            Dinic max-flow over basins, canals and rail links · {props.hydro.saturated.length} edge(s) at saturation ·{' '}
            {props.monsoon === 'failure' ? 'monsoon runoff reduced to 55%' : props.monsoon === 'flood' ? 'flood runoff at 135%' : 'normal runoff'}.
          </p>
        </div>
      )}

      {tab === 'diplomacy' && (
        <div className="war-section">
          <div className="diplo-status">
            <span className={`badge ${props.diplomacy.equilibrium ? 'gold' : ''}`}>
              {props.diplomacy.equilibrium ? `Nash equilibrium · ${props.diplomacy.rounds} rounds` : 'Cycling coalition · no pure equilibrium'}
            </span>
            <button type="button" className="secondary-button small" onClick={props.onResetDiplo}>
              Clear impositions
            </button>
          </div>
          <div className="faction-list">
            {scenario.factions.map((f) => {
              const fixed = props.diploFixed[f.id];
              const action = props.diplomacy.actions[f.id] ?? 'neutral';
              return (
                <div key={f.id} className="faction-card">
                  <span className="faction-swatch" style={{ background: f.color }} />
                  <div className="faction-main">
                    <span className="faction-name">{f.name}</span>
                    <span className="faction-action">
                      {ACTION_LABEL[action]}
                      {fixed && <em> · imposed</em>}
                    </span>
                  </div>
                  <span className="faction-utility num">{props.diplomacy.utilities[f.id]?.toFixed(1)}</span>
                  <select
                    className="select small"
                    aria-label={`Action for ${f.name}`}
                    value={fixed ?? ''}
                    onChange={(e) =>
                      props.onFixed(f.id, e.target.value === '' ? null : (e.target.value as DiploAction))
                    }
                  >
                    <option value="">Equilibrium (auto)</option>
                    {DIPLO_ACTIONS.map((a) => (
                      <option key={a} value={a}>{ACTION_LABEL[a]}</option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
          <h3 className="section-title">Emergent Blocs</h3>
          <div className="bloc-list">
            {props.diplomacy.blocs.map((b) => (
              <div key={b.action} className="bloc">
                <span className="bloc-action">{ACTION_LABEL[b.action]}</span>
                <div className="bloc-members">
                  {b.members.map((id) => {
                    const f = scenario.factions.find((x) => x.id === id);
                    return (
                      <span key={id} className="bloc-chip" style={{ borderColor: f?.color }}>
                        <i style={{ background: f?.color }} />
                        {f?.name ?? id}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="muted small">
            Utilities are best-response payoffs over shared borders. Imposing a policy pins that faction and lets neighbours retaliate.
          </p>
        </div>
      )}

      {tab === 'models' && (
        <div className="war-section">
          <p className="muted small">
            {props.models.length} models run against the {props.year} ledger of this branch. Each medallion prints
            its exact equation and analytical reading.
          </p>
          <div className="model-cards">
            {props.models.map((m) => {
              const meta = MODEL_BY_ID_ALL[m.id];
              if (!meta) return null;
              return (
                <article key={m.id} className={`model-card group-${meta.group.toLowerCase()}`}>
                  <header className="model-card-head">
                    <span className="model-number">{String(meta.number).padStart(2, '0')}</span>
                    <h3>{meta.short}</h3>
                    <MathInspector modelId={m.id} />
                  </header>
                  <div className="model-value">
                    {m.display} <span className="model-unit">{m.unit}</span>
                  </div>
                  <p className="model-detail">{m.detail}</p>
                  {m.bands && (
                    <div className="model-band">
                      <span>P10 {fmtModel(m.bands.p10)}</span>
                      <div className="band-bar">
                        <i
                          style={{
                            left: `${(m.bands.p10 / Math.max(1, m.bands.p90)) * 100}%`,
                            width: `${Math.max(4, ((m.bands.p90 - m.bands.p10) / Math.max(1, m.bands.p90)) * 100)}%`,
                          }}
                        />
                      </div>
                      <span>P90 {fmtModel(m.bands.p90)}</span>
                    </div>
                  )}
                  <span className={`model-engine group-${meta.group.toLowerCase()}`}>{meta.engine}</span>
                </article>
              );
            })}
          </div>
        </div>
      )}

      <footer className="drawer-foot spread">
        <button type="button" className="secondary-button" onClick={props.onExportJson}>
          Export JSON
        </button>
        <button type="button" className="secondary-button" onClick={props.onExportMarkdown}>
          Export Chronicle Report (.md)
        </button>
      </footer>
    </aside>
  );
}
