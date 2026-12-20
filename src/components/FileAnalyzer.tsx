import { useState } from 'react';
import type { Hub, Scenario } from '../data/types';
import { analyzeFile, type AnalyzedDocument } from '../lib/fileAnalyzer';
import { synthesizeScenario } from '../lib/topicStudio';

interface FileAnalyzerProps {
  scenario: Scenario;
  onSaveScenario: (scenario: Scenario) => void;
  onClose: () => void;
  embedded?: boolean;
}

export function FileAnalyzer({ scenario, onSaveScenario, onClose, embedded }: FileAnalyzerProps) {
  const [doc, setDoc] = useState<AnalyzedDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File | null) => {
    setDoc(null);
    setError(null);
    if (!file) return;
    setBusy(true);
    try {
      setDoc(await analyzeFile(file, scenario));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.');
    } finally {
      setBusy(false);
    }
  };

  const forge = () => {
    if (!doc) return;
    const seedHubs: Hub[] = doc.seed.hubIds
      .map((id, index) => {
        const hub = scenario.hubs.find((h) => h.id === id);
        return hub ? { ...hub, id: `seed-hub-${index + 1}` } : null;
      })
      .filter((h): h is Hub => Boolean(h));
    const customHubs = [...doc.extraHubs, ...seedHubs];
    const forged = synthesizeScenario({
      title: doc.seed.title.replace(/ · Counterfactual Seed$/, ''),
      startYear: doc.seed.startYear,
      endYear: doc.seed.endYear,
      hubIds: [],
      customHubs,
    });
    onSaveScenario(forged);
  };

  const body = (
    <>
      <div className="drawer-head">
        <div>
          <p className="kicker">Primary Source · File Analyzer</p>
          <h2>Read the Archive</h2>
        </div>
        {!embedded && (
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close file analyzer">
            ✕
          </button>
        )}
      </div>
      <label className="file-drop">
        <span className="file-drop-title">Drop a chronicle, treaty, ledger or dataset</span>
        <span className="file-drop-sub">PDF · TXT · MD · CSV · GeoJSON</span>
        <input
          type="file"
          accept=".pdf,.txt,.md,.markdown,.csv,.geojson,.json"
          onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
        />
      </label>
      {busy && <p className="muted small">Extracting text, salience, places and years…</p>}
      {error && <p className="error-line">{error}</p>}

      {doc && (
        <>
          <div className="analyzer-file">
            <span className="badge gold">{doc.kind}</span>
            <strong>{doc.name}</strong>
            <span className="muted small">
              {doc.characters.toLocaleString()} chars · {doc.tokenCount} tokens · drift {doc.drift.toFixed(3)} · entropy {doc.entropy.toFixed(2)} nats
            </span>
          </div>

          <section className="dossier-section">
            <h3>Salient terms · TF-IDF / BM25</h3>
            <div className="term-cloud">
              {doc.topTerms.map((term) => (
                <span key={term.term} className="term-chip" title={`TF-IDF ${term.tfidf.toFixed(3)} · BM25 ${term.bm25.toFixed(3)} · ${term.count}×`}>
                  {term.term} <em>{term.bm25.toFixed(1)}</em>
                </span>
              ))}
            </div>
          </section>

          <section className="dossier-section">
            <h3>Spatio-temporal signals</h3>
            <div className="signal-grid">
              <div>
                <span className="stat-label">Years</span>
                <span className="stat-value">
                  {doc.years.slice(0, 6).map((y) => y.year).join(', ') || 'none detected'}
                </span>
              </div>
              <div>
                <span className="stat-label">Places</span>
                <span className="stat-value">
                  {doc.places.slice(0, 5).map((p) => p.name).join(', ') || 'none detected'}
                </span>
              </div>
            </div>
          </section>

          <section className="dossier-section seed-card">
            <h3>Proposed counterfactual seed</h3>
            <p className="seed-title">{doc.seed.title}</p>
            <dl className="seed-facts">
              <div><dt>Era</dt><dd>{doc.seed.startYear} – {doc.seed.endYear}</dd></div>
              <div><dt>Hubs</dt><dd>{doc.seed.hubIds.length}</dd></div>
              <div><dt>Corridor pairs</dt><dd>{doc.seed.corridorPairs.length}</dd></div>
              <div><dt>Tariff prior</dt><dd>{(doc.seed.tariff * 100).toFixed(1)}%</dd></div>
              <div><dt>Monsoon prior</dt><dd>{doc.seed.monsoon}</dd></div>
            </dl>
            <button type="button" className="primary-button" onClick={forge}>
              Forge scenario & open
            </button>
          </section>

          {doc.notes.length > 0 && (
            <ul className="analyzer-notes">
              {doc.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="embedded-panel" aria-label="File analyzer">
        {body}
      </div>
    );
  }

  return (
    <aside className="drawer studio-drawer dark-panel" aria-label="File analyzer">
      {body}
    </aside>
  );
}
