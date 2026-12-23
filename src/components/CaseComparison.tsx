import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, MapPin, Route, Sparkles } from 'lucide-react';
import type { CaseStudy } from '../data/caseStudies';
import { THEME_META, formatHistoricalSpan } from '../data/caseStudies';
import { compareCaseStudies } from '../lib/caseComparison';
import {
  CAUSAL_EDGE_TYPES,
  buildCausalGraph,
  causalPath,
  filteredCausalPath,
  type CausalEdge,
  type CausalEdgeType,
} from '../lib/causalGraph';
import { counterfactualDiff, edgeKey, severEdges } from '../lib/counterfactual';
import { propagateMultiShockwave, propagateShockwave } from '../lib/shockwave';
import { tradeBottleneck } from '../lib/graph/tradeFlow';
import { askHistorian, type HistorianAnswer } from '../lib/historian';
import { translate, type Locale } from '../i18n';

interface CaseComparisonProps {
  studies: CaseStudy[];
  initialA: string;
  initialB: string;
  online: boolean;
  locale?: Locale;
  edgeTypes?: CausalEdgeType[];
  onEdgeTypes?: (types: CausalEdgeType[]) => void;
  onPairChange?: (pair: [string, string]) => void;
  onTrace?: (edges: CausalEdge[], mode?: 'causal' | 'broken') => void;
  severed?: string[];
  onSevered?: (keys: string[]) => void;
  shockSeed?: string | null;
  onShockSeed?: (id: string | null) => void;
  secondShockSeed?: string | null;
  onSecondShockSeed?: (id: string | null) => void;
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
  const [localSevered, setLocalSevered] = useState<string[]>(props.severed ?? []);
  const [localSecondSeed, setLocalSecondSeed] = useState<string | null>(null);
  // Controlled when App supplies the deep-linked second seed, uncontrolled otherwise.
  const secondSeed = props.secondShockSeed !== undefined ? props.secondShockSeed : localSecondSeed;
  const setSecondSeed = (value: string | null) => {
    setLocalSecondSeed(value);
    props.onSecondShockSeed?.(value);
  };
  // Controlled when App supplies the deep-linked state, uncontrolled otherwise.
  const severed = props.severed ?? localSevered;
  const setSevered = (updater: string[] | ((current: string[]) => string[])) => {
    const next = typeof updater === 'function' ? updater(severed) : updater;
    setLocalSevered(next);
    props.onSevered?.(next);
  };
  const locale = props.locale ?? 'en';
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  const a = props.studies.find((study) => study.id === aId) ?? props.studies[0];
  const b = props.studies.find((study) => study.id === bId) ?? props.studies[1];
  const comparison = useMemo(() => compareCaseStudies(a, b), [a, b]);
  const graph = useMemo(() => buildCausalGraph(props.studies), [props.studies]);
  const activeTypes = props.edgeTypes?.length ? props.edgeTypes : [...CAUSAL_EDGE_TYPES];
  const severedSet = useMemo(() => new Set(severed), [severed]);
  const activeGraph = useMemo(
    () => (severed.length ? severEdges(graph, severedSet) : graph),
    [graph, severed.length, severedSet],
  );
  const directEdges = activeGraph.edges.filter(
    (edge) =>
      activeTypes.includes(edge.type) &&
      ((edge.from === a.id && edge.to === b.id) || (edge.from === b.id && edge.to === a.id)),
  );
  const path = useMemo(() => {
    if (activeTypes.length === CAUSAL_EDGE_TYPES.length) return causalPath(activeGraph, a.id, b.id);
    return filteredCausalPath(activeGraph, a.id, b.id, activeTypes)?.edges ?? null;
  }, [activeGraph, a.id, b.id, activeTypes]);
  const diff = useMemo(
    () => (severed.length ? counterfactualDiff(graph, severedSet, a.id) : null),
    [graph, severed.length, severedSet, a.id],
  );
  const shockSeed = props.shockSeed ?? a.id;
  const shock = useMemo(
    () => propagateShockwave(activeGraph, { seeds: [shockSeed], impulse: 1, attenuation: 0.05 }),
    [activeGraph, shockSeed],
  );
  const multiShock = useMemo(
    () =>
      propagateMultiShockwave(activeGraph, {
        sources: [
          { seeds: [shockSeed], impulse: 1 },
          ...(secondSeed && secondSeed !== shockSeed ? [{ seeds: [secondSeed], impulse: 1 }] : []),
        ],
        attenuation: 0.05,
      }),
    [activeGraph, shockSeed, secondSeed],
  );
  const bottleneck = useMemo(
    () => tradeBottleneck(activeGraph, a.id, b.id),
    [activeGraph, a.id, b.id],
  );
  const traceRipple = () => {
    const edges: CausalEdge[] = [];
    for (const arrival of shock.arrivals) {
      for (let step = 1; step < arrival.path.length; step += 1) {
        const from = arrival.path[step - 1];
        const to = arrival.path[step];
        const edge = graph.edges.find(
          (entry) => (entry.from === from && entry.to === to) || (entry.from === to && entry.to === from),
        );
        if (edge && !edges.includes(edge)) edges.push(edge);
      }
    }
    props.onTrace?.(edges);
  };
  useEffect(() => {
    props.onPairChange?.([a.id, b.id]);
    // Only the pair is shareable state; the callback is stable in App.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id, b.id]);
  const toggleType = (type: CausalEdgeType) => {
    const next = activeTypes.includes(type)
      ? activeTypes.filter((entry) => entry !== type)
      : [...activeTypes, type];
    props.onEdgeTypes?.(next.length ? next : [...CAUSAL_EDGE_TYPES]);
  };

  const compare = async () => {
    setBusy(true);
    const result = await askHistorian(a, `Compare ${a.title} with ${b.title}`, props.studies, {
      online: props.online,
      locale: props.locale,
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
          <div className="compare-graph-filters" role="group" aria-label="Filter causal edges by type">
            {CAUSAL_EDGE_TYPES.map((type) => {
              const active = activeTypes.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  className={`chip tiny ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => toggleType(type)}
                >
                  {type.replaceAll('_', ' ').toLowerCase()}
                </button>
              );
            })}
          </div>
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
          {path && path.length > 0 && props.onTrace && (
            <button type="button" className="secondary-button small" onClick={() => props.onTrace?.(path)}>
              <Route size={10} strokeWidth={1.8} aria-hidden /> Trace causal chain on the map
            </button>
          )}
        </div>

        <div className="compare-counterfactual">
          <div className="compare-counterfactual-head">
            <b>{t('counterfactual.title')}</b>
            {severed.length > 0 && (
              <button type="button" className="chip tiny" onClick={() => setSevered([])}>
                {t('counterfactual.restore')}
              </button>
            )}
          </div>
          {path && path.length > 0 ? (
            <ul className="counterfactual-edges">
              {path.map((edge) => {
                const key = edgeKey(edge);
                const cut = severedSet.has(key);
                return (
                  <li key={key}>
                    <span className="counterfactual-edge-name">
                      {edge.from} → {edge.to}
                    </span>
                    <span className="chip tiny">{edge.type.replaceAll('_', ' ').toLowerCase()}</span>
                    <button
                      type="button"
                      className={`chip tiny ${cut ? 'active' : ''}`}
                      aria-pressed={cut}
                      onClick={() =>
                        setSevered((current) =>
                          cut ? current.filter((entry) => entry !== key) : [...current, key],
                        )
                      }
                    >
                      {cut ? t('counterfactual.restoreEdge') : t('counterfactual.sever')}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted small">No connected path to sever in the current graph.</p>
          )}
          {diff && (
            <>
              <dl className="counterfactual-readout">
                <div>
                  <dt>{t('counterfactual.orphaned')}</dt>
                  <dd>{diff.orphanedComponents.flat().join(', ') || '—'}</dd>
                </div>
                <div>
                  <dt>{t('counterfactual.lostSupport')}</dt>
                  <dd>{diff.lost.join(', ') || '—'}</dd>
                </div>
                <div>
                  <dt>{t('counterfactual.criticality')}</dt>
                  <dd className="num">{diff.criticality.map((entry) => entry.pairs).join(' / ') || '0'}</dd>
                </div>
                <div>
                  <dt>{t('counterfactual.betweennessShift')}</dt>
                  <dd className="num">
                    {diff.centrality
                      .filter((entry) => entry.delta < 0)
                      .slice(0, 3)
                      .map((entry) => `${entry.id} ${entry.delta.toFixed(2)}`)
                      .join(' · ') || '0'}
                  </dd>
                </div>
              </dl>
              {diff.severed.length > 0 && props.onTrace && (
                <button
                  type="button"
                  className="secondary-button small severed"
                  onClick={() => props.onTrace?.(diff.severed, 'broken')}
                >
                  <Route size={10} strokeWidth={1.8} aria-hidden /> {t('counterfactual.trace')}
                </button>
              )}
            </>
          )}
        </div>

        <div className="compare-shockwave">
          <div className="compare-counterfactual-head">
            <b>{t('shockwave.title')}</b>
            <label className="shockwave-seed">
              <span>{t('shockwave.seed')}</span>
              <select
                value={shockSeed}
                aria-label={t('shockwave.seed')}
                onChange={(event) => props.onShockSeed?.(event.target.value)}
              >
                {activeGraph.nodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="shockwave-second-seed">
              <span>{t('shockwave.secondSeed')}</span>
              <select
                value={secondSeed ?? ''}
                aria-label={t('shockwave.secondSeed')}
                onChange={(event) => setSecondSeed(event.target.value || null)}
              >
                <option value="">—</option>
                {activeGraph.nodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ol className="shockwave-arrivals">
            {shock.arrivals.slice(0, 8).map((arrival) => (
              <li key={arrival.id}>
                <span className="num shockwave-year">{arrival.year}</span>
                <span className="shockwave-path" title={arrival.path.join(' → ')}>
                  {arrival.path.map((id) => activeGraph.nodes.find((node) => node.id === id)?.title ?? id).join(' → ')}
                </span>
                <span className="shockwave-bar" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, arrival.amplitude * 100)}%` }} />
                </span>
                <span className="num shockwave-amp">{arrival.amplitude.toFixed(3)}</span>
              </li>
            ))}
          </ol>
          {secondSeed && secondSeed !== shockSeed && (
            <ol className="shockwave-arrivals shockwave-combined" aria-label={t('shockwave.combined')}>
              {multiShock.arrivals.slice(0, 5).map((arrival) => (
                <li key={arrival.id}>
                  <span className="num shockwave-year">{arrival.year}</span>
                  <span className="shockwave-path">
                    {activeGraph.nodes.find((node) => node.id === arrival.id)?.title ?? arrival.id}
                  </span>
                  <span className="shockwave-bar" aria-hidden="true">
                    <i style={{ width: `${Math.min(100, arrival.amplitude * 100)}%` }} />
                  </span>
                  <span className="num shockwave-amp">{arrival.amplitude.toFixed(3)}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="muted small">
            {t('shockwave.amplitude')}: I₀ · Π transmission · e^(−λΔt); severed edges are excluded.
          </p>
          {shock.arrivals.length > 0 && props.onTrace && (
            <button type="button" className="secondary-button small" onClick={traceRipple}>
              <Route size={10} strokeWidth={1.8} aria-hidden /> {t('shockwave.trace')}
            </button>
          )}
        </div>

        {bottleneck.maxFlow > 0 && (
          <div className="compare-chokepoints" role="group" aria-label={t('shockwave.chokepoints')}>
            <div className="compare-counterfactual-head">
              <b>{t('shockwave.chokepoints')}</b>
              <span className="muted small num">
                {t('shockwave.bottleneck')}: {bottleneck.bottleneckCapacity.toFixed(2)}
              </span>
            </div>
            <ul className="counterfactual-edges chokepoint-list">
              {bottleneck.chokepoints
                .filter((edge) => edge.impact > 0)
                .slice(0, 3)
                .map((edge) => {
                  const cut = severedSet.has(edge.key);
                  return (
                    <li key={edge.key}>
                      <span className="counterfactual-edge-name">
                        {edge.from} → {edge.to}
                      </span>
                      <span className="chip tiny">{edge.type.replaceAll('_', ' ').toLowerCase()}</span>
                      <span className="num">−{edge.impact.toFixed(2)}</span>
                      <button
                        type="button"
                        className={`chip tiny ${cut ? 'active' : ''}`}
                        aria-pressed={cut}
                        onClick={() =>
                          setSevered((current) =>
                            cut ? current.filter((entry) => entry !== edge.key) : [...current, edge.key],
                          )
                        }
                      >
                        {cut ? t('counterfactual.restoreEdge') : t('counterfactual.sever')}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>
        )}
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
            {answer.enrichment && <p className="muted small">{answer.enrichment}</p>}
            <footer>
              <span
                className={`case-source-chip ${answer.mode === 'oracle' ? 'live' : 'offline'}`}
                title={
                  answer.provenance
                    ? `Providers: ${answer.provenance.providers} · open breakers: ${answer.provenance.openBreakers} · pruned citations: ${answer.provenance.citationsPruned}`
                    : 'The deterministic archive synthesizer uses only the curated dossier.'
                }
              >
                {answer.mode === 'oracle' ? t('provenance.live') : t('provenance.archiveFallback')}
              </span>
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
