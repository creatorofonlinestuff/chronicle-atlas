import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, MapPin, Sparkles } from 'lucide-react';
import type { CaseStudy } from '../data/caseStudies';
import { THEME_META, formatHistoricalSpan } from '../data/caseStudies';
import { compareCaseStudies } from '../lib/caseComparison';
import { buildCausalGraph, causalPath } from '../lib/causalGraph';
import { askHistorian, type HistorianAnswer } from '../lib/historian';

interface CaseComparisonProps {
  studies: CaseStudy[];
  initialA: string;
  initialB: string;
  online: boolean;
  onBack: () => void;
  onFly: (study: CaseStudy) => void;
}

function StudyColumn({ study, onFly }: { study: CaseStudy; onFly: (study: CaseStudy) => void }) {
  return (
    <article className="compare-column">
      <p className="kicker">
        {formatHistoricalSpan(study.span)} · {study.region}
      </p>
      <h3>{study.title}</h3>
      <div className="compare-themes">
        {study.themes.map((theme) => (
          <span key={theme} className="case-card-theme" style={{ borderColor: THEME_META[theme].color }}>
            {THEME_META[theme].short}
          </span>
        ))}
      </div>
      <p className="compare-place">
        <MapPin size={9} strokeWidth={1.8} aria-hidden /> {study.place.historical} → {study.place.modern}
      </p>
      <dl className="compare-facts">
        <dt>Polity</dt>
        <dd>{study.polity.name}</dd>
        <dt>Trigger</dt>
        <dd>{study.causes.trigger}</dd>
        <dt>First-order outcome</dt>
        <dd>{study.consequences.firstOrder[0]}</dd>
        <dt>Long ripple</dt>
        <dd>{study.consequences.secondOrder[0]}</dd>
        <dt>Primary evidence</dt>
        <dd>{study.historiography.primary.citation}</dd>
      </dl>
      <button type="button" className="secondary-button" onClick={() => onFly(study)}>
        <MapPin size={10} strokeWidth={1.8} aria-hidden /> Fly to this case
      </button>
    </article>
  );
}

export function CaseComparison(props: CaseComparisonProps) {
  const [aId, setAId] = useState(props.initialA);
  const [bId, setBId] = useState(props.initialB);
  const [answer, setAnswer] = useState<HistorianAnswer | null>(null);
  const [busy, setBusy] = useState(false);

  const a = props.studies.find((study) => study.id === aId) ?? props.studies[0];
  const b = props.studies.find((study) => study.id === bId) ?? props.studies[1];
  const comparison = useMemo(() => compareCaseStudies(a, b), [a, b]);
  const graph = useMemo(() => buildCausalGraph(props.studies), [props.studies]);
  const directEdges = graph.edges.filter(
    (edge) => (edge.from === a.id && edge.to === b.id) || (edge.from === b.id && edge.to === a.id),
  );
  const path = useMemo(() => causalPath(graph, a.id, b.id), [graph, a.id, b.id]);

  const compare = async () => {
    setBusy(true);
    const result = await askHistorian(a, `Compare ${a.title} with ${b.title}`, props.studies, {
      online: props.online,
    });
    setAnswer(result);
    setBusy(false);
  };

  return (
    <section className="case-comparison" aria-label={`Compare ${a.title} with ${b.title}`}>
      <header className="case-analysis-head">
        <button type="button" className="case-back" onClick={props.onBack}>
          <ArrowLeft size={12} strokeWidth={1.8} aria-hidden /> All case studies
        </button>
        <p className="kicker">Comparative synthesis</p>
        <h2>Two cases, one question</h2>
        <p className="case-subtitle">
          Split view of shared structure, divergent outcomes and competing historiography. The synthesis only
          recombines fields from the two dossiers.
        </p>
      </header>

      <div className="compare-selectors">
        <label>
          <span className="kicker">Case A</span>
          <select
            value={a.id}
            aria-label="Compare case A"
            onChange={(event) => {
              const next = event.target.value;
              setAId(next);
              if (next === bId) setBId(props.studies.find((study) => study.id !== next)?.id ?? bId);
              setAnswer(null);
            }}
          >
            {props.studies.map((study) => (
              <option key={study.id} value={study.id}>
                {formatHistoricalSpan(study.span)} · {study.title}
              </option>
            ))}
          </select>
        </label>
        <ArrowLeftRight size={14} strokeWidth={1.6} aria-hidden className="compare-arrows" />
        <label>
          <span className="kicker">Case B</span>
          <select
            value={b.id}
            aria-label="Compare case B"
            onChange={(event) => {
              const next = event.target.value;
              setBId(next);
              if (next === aId) setAId(props.studies.find((study) => study.id !== next)?.id ?? aId);
              setAnswer(null);
            }}
          >
            {props.studies.map((study) => (
              <option key={study.id} value={study.id}>
                {formatHistoricalSpan(study.span)} · {study.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="compare-grid">
        <StudyColumn study={a} onFly={props.onFly} />
        <StudyColumn study={b} onFly={props.onFly} />
      </div>

      <section className="compare-matrix-block" aria-label="Comparison matrix">
        <dl className="compare-matrix">
          <div>
            <dt>Elapsed years</dt>
            <dd className="num">{comparison.distanceYears}</dd>
          </div>
          <div>
            <dt>Temporal overlap</dt>
            <dd className="num">{comparison.temporal.overlapYears} yrs</dd>
          </div>
          <div>
            <dt>Great-circle</dt>
            <dd className="num">{comparison.geodesicKm.toLocaleString('en-IN')} km</dd>
          </div>
          <div>
            <dt>Polity context</dt>
            <dd>{comparison.polityContinuity}</dd>
          </div>
          <div>
            <dt>Parallelism</dt>
            <dd className="num">{comparison.parallelism}/100</dd>
          </div>
        </dl>
        <div className="compare-meter" aria-hidden="true">
          <span style={{ width: `${comparison.parallelism}%` }} />
        </div>
        <p className="muted small">
          Parallelism is a heuristic over shared themes, dossier vocabulary, polity context and temporal proximity
          &mdash; not a causal score. Elapsed years use historical numbering with no year zero.
        </p>
        <div className="compare-graph">
          <p>
            <b>Causal graph</b>{' '}
            {directEdges.length
              ? `Direct edge: ${directEdges.map((edge) => edge.type).join(', ')}.`
              : 'No direct typed edge between A and B.'}
          </p>
          <p>
            {path && path.length
              ? `Shortest typed path: ${path.map((edge) => edge.type).join(' \u2192 ')}.`
              : 'No connected path in the current graph; the comparison remains analytical.'}
          </p>
        </div>
      </section>

      <section className="compare-synthesis" aria-label="Synthesis">
        <h3>Synthesis</h3>
        <p>{comparison.summary}</p>
        <ul className="case-list-bullets">
          {comparison.sharedPatterns.map((pattern) => (
            <li key={pattern}>{pattern}</li>
          ))}
          <li>{comparison.tradeNetworkNote}</li>
          <li>{comparison.historiographyNote}</li>
        </ul>
        <h4>Asymmetric consequences</h4>
        <ul className="case-list-bullets long">
          {comparison.contrasts.map((contrast) => (
            <li key={contrast}>{contrast}</li>
          ))}
        </ul>
      </section>

      <section className="compare-historian" aria-label="Grounded comparison">
        <button type="button" className="primary-button" onClick={() => void compare()} disabled={busy}>
          <Sparkles size={11} strokeWidth={1.8} aria-hidden /> {busy ? 'Synthesizing…' : 'Ask the grounded historian to compare'}
        </button>
        {answer && (
          <div className="case-answer">
            <p>{answer.answer}</p>
            <footer>
              <span className="case-answer-intent">{answer.intent}</span>
              {answer.citations.map((id) => (
                <span key={id} className="case-citation">
                  [CS:{id}]
                </span>
              ))}
            </footer>
            {answer.rejected && <p className="case-answer-rejected">{answer.rejected}</p>}
          </div>
        )}
      </section>
    </section>
  );
}
