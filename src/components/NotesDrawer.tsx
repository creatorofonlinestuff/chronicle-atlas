import { useState } from 'react';
import type { Metrics, Scenario } from '../data/types';
import type { DiplomacyResult } from '../sim/diplomacy';
import { analyzeNote, type ChronicleNote } from '../lib/notes';

interface NotesDrawerProps {
  scenario: Scenario;
  year: number;
  branchKey: string;
  notes: ChronicleNote[];
  metrics: Metrics;
  recorded?: Metrics;
  diplomacy: DiplomacyResult;
  onAdd: (draft: { text: string; hubId?: string }) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  embedded?: boolean;
}

const STATUS_CLASS: Record<string, string> = {
  consistent: 'pos',
  contradicted: 'neg',
  unverified: '',
};

export function NotesDrawer(props: NotesDrawerProps) {
  const [text, setText] = useState('');
  const [hubId, setHubId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const filtered = props.notes.filter((n) => n.scenarioId === props.scenario.id);
  const selected = filtered.find((n) => n.id === selectedId) ?? filtered[0] ?? null;
  const analysis = selected
    ? analyzeNote(selected, {
        metrics: props.metrics,
        recorded: props.recorded,
        diplomacy: props.diplomacy,
        scenario: props.scenario,
      })
    : null;

  const submit = () => {
    if (!text.trim()) return;
    props.onAdd({ text: text.trim(), hubId: hubId || undefined });
    setText('');
  };

  return (
    <div className={props.embedded ? 'embedded-panel' : 'drawer studio-drawer dark-panel notes-drawer'} aria-label="Chronicle notes">
      <div className="drawer-head">
        <div>
          <p className="kicker">Research Notes · {props.year} · {props.branchKey}</p>
          <h2>Chronicle Notes</h2>
        </div>
        {!props.embedded && (
          <button type="button" className="icon-button" onClick={props.onClose} aria-label="Close notes">
            ✕
          </button>
        )}
      </div>

      <div className="note-compose">
        <textarea
          className="note-input"
          rows={3}
          placeholder="Write a counterfactual annotation: a thesis, a doubt, a source…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="note-compose-row">
          <select className="select" aria-label="Attach note to hub" value={hubId} onChange={(e) => setHubId(e.target.value)}>
            <option value="">General note</option>
            {props.scenario.hubs.map((hub) => (
              <option key={hub.id} value={hub.id}>{hub.name}</option>
            ))}
          </select>
          <button type="button" className="primary-button" onClick={submit} disabled={!text.trim()}>
            File note
          </button>
        </div>
      </div>

      <section className="note-list" aria-label="Filed notes">
        {filtered.length === 0 && <p className="muted small">No notes filed for this scenario yet.</p>}
        {filtered.map((note) => {
          const hub = props.scenario.hubs.find((h) => h.id === note.hubId);
          return (
            <button
              key={note.id}
              type="button"
              className={`note-card ${selected?.id === note.id ? 'active' : ''}`}
              onClick={() => setSelectedId(note.id)}
            >
              <span className="note-meta">
                <b>{note.year}</b>
                <span>{note.branchKey.slice(0, 8)}</span>
                {hub && <span>{hub.name}</span>}
              </span>
              <span className="note-excerpt">{note.text}</span>
            </button>
          );
        })}
      </section>

      {selected && analysis && (
        <section className="note-analysis" aria-label="Note analysis">
          <div className="note-analysis-head">
            <h3>Concept & Claim Analysis</h3>
            <button type="button" className="secondary-button small" onClick={() => props.onDelete(selected.id)}>
              Delete note
            </button>
          </div>
          <div className="stat-grid">
            <div><span className="stat-label">Words</span><span className="stat-value">{analysis.wordCount}</span></div>
            <div><span className="stat-label">Unique terms</span><span className="stat-value">{analysis.uniqueTerms}</span></div>
            <div><span className="stat-label">Entropy</span><span className="stat-value">{analysis.entropy.toFixed(3)} nats</span></div>
            <div><span className="stat-label">Info density</span><span className="stat-value">{(analysis.informationDensity * 100).toFixed(0)}%</span></div>
          </div>
          <h4 className="mini-title">Concept graph centrality</h4>
          <div className="term-cloud">
            {analysis.concepts.map((concept) => (
              <span key={concept.term} className="term-chip" title={`PageRank share ${(concept.centrality * 100).toFixed(1)}%`}>
                {concept.term} <em>{(concept.centrality * 100).toFixed(1)}%</em>
              </span>
            ))}
            {analysis.concepts.length === 0 && <span className="muted small">No concepts extracted.</span>}
          </div>
          <h4 className="mini-title">Causal-claim consistency</h4>
          {analysis.claims.length === 0 && (
            <p className="muted small">No metric-bearing causal claim detected. Mention trade, water, famine, prosperity or corridors to test one.</p>
          )}
          <ul className="claim-list">
            {analysis.claims.map((claim, index) => (
              <li key={index} className={`claim ${claim.status}`}>
                <span className={`badge ${STATUS_CLASS[claim.status]}`}>{claim.status}</span>
                <p>{claim.sentence}</p>
                <em>{claim.evidence}</em>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
