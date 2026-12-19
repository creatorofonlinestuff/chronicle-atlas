import type { Hub, Scenario, SimState } from '../data/types';
import { commodityPrices } from '../sim/econ';

interface DossierDrawerProps {
  hub: Hub;
  scenario: Scenario;
  sim: SimState;
  year: number;
  onClose: () => void;
  onFly: (hub: Hub) => void;
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} K`;
  return n.toFixed(0);
}

export function DossierDrawer({ hub, scenario, sim, year, onClose, onFly }: DossierDrawerProps) {
  const state = sim.hubs[hub.id];
  const prices = commodityPrices(scenario, hub.id, year);
  const corridors = scenario.corridors.filter((c) => c.from === hub.id || c.to === hub.id);
  const nameOf = (id: string) => scenario.hubs.find((h) => h.id === id)?.name ?? id;

  return (
    <aside className="drawer dossier-drawer" aria-label={`Dossier for ${hub.name}`}>
      <div className="drawer-head">
        <div>
          <p className="kicker">Archival Dossier · {year}</p>
          <h2>{hub.name}</h2>
          <p className="dossier-meta">
            {hub.kind ?? 'city'} · {hub.region ?? 'the Atlas'}
          </p>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close dossier">
          ✕
        </button>
      </div>

      <p className="dossier-blurb">
        {hub.blurb ?? 'A station of the Atlas, entered from the survey ledger and the trade returns.'}
      </p>

      <section className="dossier-section">
        <h3>State of the Hub</h3>
        <div className="prosperity-row">
          <span>Prosperity</span>
          <span className="num">{state ? state.prosperity.toFixed(1) : hub.baseWealth.toFixed(1)} / 100</span>
        </div>
        <div className="meter">
          <div className="meter-fill" style={{ width: `${state?.prosperity ?? hub.baseWealth}%` }} />
        </div>
        <div className="stat-grid">
          <div>
            <span className="stat-label">Population</span>
            <span className="stat-value">{state ? compact(state.population * 1000) : compact(hub.basePop * 1000)}</span>
          </div>
          <div>
            <span className="stat-label">GDP index</span>
            <span className="stat-value">{state ? state.gdp.toFixed(0) : '—'}</span>
          </div>
          <div>
            <span className="stat-label">Throughput</span>
            <span className="stat-value">{state ? state.throughput.toFixed(1) : '—'}</span>
          </div>
          <div>
            <span className="stat-label">Corridors</span>
            <span className="stat-value">{corridors.length}</span>
          </div>
        </div>
      </section>

      <section className="dossier-section">
        <h3>Commodity Quotations</h3>
        <table className="price-table">
          <tbody>
            {prices.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td className="num">₹ {p.price.toFixed(2)}</td>
                <td className={`trend ${p.delta >= 0 ? 'up' : 'down'}`}>{p.delta >= 0 ? '▲' : '▼'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="dossier-section">
        <h3>Corridors & Freight</h3>
        {corridors.length === 0 && <p className="muted">No surveyed corridor touches this hub yet.</p>}
        <ul className="corridor-list">
          {corridors.map((c) => {
            const cs = sim.corridors.find((x) => x.corridorId === c.id);
            const other = c.from === hub.id ? c.to : c.from;
            const util = cs?.utilization ?? 0;
            return (
              <li key={c.id}>
                <div className="corridor-line">
                  <span className={`mode-badge mode-${c.mode}`}>{c.mode}</span>
                  <span className="corridor-other">{nameOf(other)}</span>
                  <span className={`num ${util > 1 ? 'warn' : ''}`}>{(util * 100).toFixed(0)}%</span>
                </div>
                <div className="meter thin">
                  <div className={`meter-fill ${util > 1 ? 'warn' : ''}`} style={{ width: `${Math.min(100, util * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <footer className="drawer-foot">
        <button type="button" className="primary-button" onClick={() => onFly(hub)}>
          Fly to {hub.name}
        </button>
      </footer>
    </aside>
  );
}
