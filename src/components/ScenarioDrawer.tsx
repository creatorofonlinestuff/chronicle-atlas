import type { Scenario } from '../data/types';

interface ScenarioDrawerProps {
  scenarios: Scenario[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

export function ScenarioDrawer({ scenarios, activeId, onSelect, onClose }: ScenarioDrawerProps) {
  return (
    <aside className="drawer scenario-drawer" aria-label="Scenario library">
      <div className="drawer-head">
        <div>
          <p className="kicker">The Atlas Library</p>
          <h2>Choose a timeline</h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close scenario library">
          ✕
        </button>
      </div>
      <div className="scenario-list">
        {scenarios.map((s) => (
          <article key={s.id} className={`scenario-card ${s.id === activeId ? 'active' : ''} ${s.sandbox ? 'sandbox' : ''}`}>
            <div className="scenario-card-top">
              <span className="scenario-era">{s.era}</span>
              <span className="scenario-count">{s.hubs.length} hubs · {s.decisions.length} forks</span>
            </div>
            <h3>{s.title}</h3>
            <p className="scenario-subtitle">{s.subtitle}</p>
            <p className="scenario-summary">{s.summary}</p>
            <button type="button" className="primary-button" onClick={() => onSelect(s.id)}>
              {s.id === activeId ? 'Return to timeline' : 'Enter timeline'}
            </button>
          </article>
        ))}
      </div>
      <p className="drawer-foot">
        Zero login. Every scenario runs entirely in your browser, with optional polyglot engines on the deployed API.
      </p>
    </aside>
  );
}
