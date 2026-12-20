import { useMemo, useState } from 'react';
import type { Hub, Scenario } from '../data/types';
import { synthesizeScenario, type GazetteerHub } from '../lib/topicStudio';

interface TopicStudioProps {
  gazetteer: GazetteerHub[];
  saved: Scenario[];
  onSave: (scenario: Scenario) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  embedded?: boolean;
}

function parseCustomHubs(text: string): Hub[] {
  const out: Hub[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const parts = line.split(',').map((s) => s.trim());
    if (parts.length < 3) return;
    const lon = Number(parts[parts.length - 2]);
    const lat = Number(parts[parts.length - 1]);
    const name = parts.slice(0, parts.length - 2).join(',').trim();
    if (!name || !Number.isFinite(lon) || !Number.isFinite(lat)) return;
    out.push({
      id: `custom-hub-${index + 1}`,
      name,
      lon,
      lat,
      basePop: 400,
      baseWealth: 50,
      kind: 'city',
      region: 'Custom',
      blurb: 'A hub entered by the reader in the Topic Studio.',
    });
  });
  return out;
}

export function TopicStudio({ gazetteer, saved, onSave, onDelete, onClose, embedded }: TopicStudioProps) {
  const [title, setTitle] = useState('Silk Road Redux');
  const [startYear, setStartYear] = useState('100');
  const [endYear, setEndYear] = useState('600');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>(['gz-samarkand', 'gz-merv', 'gz-kashgar', 'gz-dunhuang']);
  const [customText, setCustomText] = useState('');

  const filtered = gazetteer.filter(
    (hub) =>
      !search ||
      hub.name.toLowerCase().includes(search.toLowerCase()) ||
      hub.region.toLowerCase().includes(search.toLowerCase()),
  );

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  };

  const preview = useMemo(
    () =>
      synthesizeScenario({
        title,
        startYear: Number(startYear) || 1500,
        endYear: Number(endYear) || 1700,
        hubIds: selected,
        customHubs: parseCustomHubs(customText),
      }),
    [title, startYear, endYear, selected, customText],
  );

  return (
    <div className={embedded ? 'embedded-panel' : 'drawer studio-drawer dark-panel topic-studio'} aria-label="Custom topic studio">
      <div className="drawer-head">
        <div>
          <p className="kicker">Any Era · Any Geography</p>
          <h2>Custom Topic Studio</h2>
        </div>
        {!embedded && (
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close topic studio">
            ✕
          </button>
        )}
      </div>

      <div className="studio-form">
        <label className="field-block">
          <span>Topic title</span>
          <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
        </label>
        <div className="year-row">
          <label className="field-block">
            <span>Start year</span>
            <input className="text-input" type="number" value={startYear} onChange={(e) => setStartYear(e.target.value)} />
          </label>
          <label className="field-block">
            <span>End year</span>
            <input className="text-input" type="number" value={endYear} onChange={(e) => setEndYear(e.target.value)} />
          </label>
        </div>

        <label className="field-block">
          <span>Filter the gazetteer</span>
          <input
            className="text-input"
            placeholder="Region or hub name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>

        <div className="gazetteer" role="group" aria-label="Gazetteer hubs">
          {filtered.map((hub) => (
            <label key={hub.id} className="gazetteer-row">
              <input type="checkbox" checked={selected.includes(hub.id)} onChange={() => toggle(hub.id)} />
              <span className="gazetteer-name">{hub.name}</span>
              <span className="gazetteer-region">{hub.region}</span>
            </label>
          ))}
        </div>

        <label className="field-block">
          <span>Custom hubs · one per line · Name, lon, lat</span>
          <textarea
            className="note-input"
            rows={3}
            placeholder="Port Eldorado, 12.4, 41.9"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
          />
        </label>

        <section className="preview-card">
          <p className="kicker">Preview</p>
          <h3>{preview.title}</h3>
          <p className="muted small">{preview.summary}</p>
          <div className="preview-stats">
            <span>{preview.hubs.length} hubs</span>
            <span>{preview.corridors.length} corridors</span>
            <span>{preview.decisions.length} forks</span>
            <span>{preview.era}</span>
          </div>
          <button type="button" className="primary-button" onClick={() => onSave(preview)}>
            Synthesize & open
          </button>
        </section>

        {saved.length > 0 && (
          <section className="saved-topics">
            <h3 className="mini-title">Saved worlds</h3>
            {saved.map((scenario) => (
              <div key={scenario.id} className="saved-topic">
                <button type="button" className="saved-topic-open" onClick={() => onSave(scenario)}>
                  <strong>{scenario.title}</strong>
                  <span>{scenario.era} · {scenario.hubs.length} hubs</span>
                </button>
                <button
                  type="button"
                  className="icon-button tiny"
                  aria-label={`Delete ${scenario.title}`}
                  onClick={() => onDelete(scenario.id)}
                >
                  ✕
                </button>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
