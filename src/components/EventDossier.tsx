import type { EventPin, Scenario } from '../data/types';

interface EventDossierProps {
  event: EventPin;
  scenario: Scenario;
  onClose: () => void;
  onFly: (lon: number, lat: number) => void;
}

const KIND_LABEL: Record<EventPin['kind'], string> = {
  battle: 'Battle · military despatch',
  treaty: 'Treaty · diplomatic instrument',
  infra: 'Infrastructure · survey note',
  famine: 'Famine · relief circular',
  port: 'Port · harbour record',
  rebellion: 'Rebellion · intelligence report',
  partition: 'Partition · boundary award',
  flood: 'Flood · meteorological note',
};

export function EventDossier({ event, scenario, onClose, onFly }: EventDossierProps) {
  const hub = event.hubId ? scenario.hubs.find((h) => h.id === event.hubId) : undefined;
  return (
    <aside className="drawer event-dossier" aria-label={`Event dossier for ${event.title}`}>
      <div className="drawer-head">
        <div>
          <p className="kicker">{KIND_LABEL[event.kind]} · {event.year}</p>
          <h2>{event.title}</h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close event dossier">
          ✕
        </button>
      </div>
      <p className="dossier-blurb">{event.summary}</p>
      {event.detail && <p className="event-detail">{event.detail}</p>}
      <div className="dossier-section">
        <h3>Provenance</h3>
        <p className="muted">
          Filed under {scenario.title} · {scenario.era}. The event lies on the recorded timeline; your branch may
          have moved it, muted it, or made it impossible.
        </p>
      </div>
      {hub && (
        <footer className="drawer-foot">
          <button type="button" className="primary-button" onClick={() => onFly(hub.lon, hub.lat)}>
            Fly to {hub.name}
          </button>
        </footer>
      )}
    </aside>
  );
}
