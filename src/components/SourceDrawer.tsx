import { useMemo, useState } from 'react';
import { BookOpen, Radar, Scale, ScrollText, Search, X } from 'lucide-react';
import type { Metrics, Scenario } from '../data/types';
import {
  SOURCE_KIND_LABEL,
  SOURCE_KINDS,
  sourcesForScenario,
  type ArchivalSource,
  type SourceKind,
} from '../data/sources';
import { SEMANTIC_MODEL, buildSemanticIndex } from '../lib/semanticIndex';
import { Badge } from './ui/badge';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Tooltip, TooltipProvider } from './ui/tooltip';

interface SourceDrawerProps {
  scenario: Scenario;
  year: number;
  branchKey: string;
  metrics: Metrics;
  recorded?: Metrics;
  onClose: () => void;
  onFuseIntel?: (source: ArchivalSource) => void;
  embedded?: boolean;
}

type Filter = 'all' | SourceKind;

const fmt1 = (value: number) => value.toFixed(1);

export function SourceDrawer(props: SourceDrawerProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const sources = useMemo(() => sourcesForScenario(props.scenario.id), [props.scenario.id]);
  const index = useMemo(
    () =>
      buildSemanticIndex(
        sources.map((source) => ({
          id: source.id,
          text: `${source.title} ${source.title} ${source.excerpt} ${source.context} ${source.citation} ${SOURCE_KIND_LABEL[source.kind]}`,
        })),
        { subspaces: 4, centroids: 12, seed: props.scenario.id },
      ),
    [sources, props.scenario.id],
  );
  const trimmed = query.trim();
  const hits = useMemo(() => (trimmed ? index.search(trimmed, sources.length) : []), [index, trimmed, sources.length]);
  const hitById = useMemo(() => new Map(hits.map((hit) => [hit.id, hit])), [hits]);
  const visible = useMemo(() => {
    const filtered = filter === 'all' ? sources : sources.filter((source) => source.kind === filter);
    if (!trimmed) return filtered;
    return [...filtered].sort(
      (a, b) => (hitById.get(a.id)?.rank ?? Number.MAX_SAFE_INTEGER) - (hitById.get(b.id)?.rank ?? Number.MAX_SAFE_INTEGER),
    );
  }, [filter, sources, trimmed, hitById]);
  const recorded = props.recorded;
  const deltas = recorded
    ? [
        { label: 'GDP', branch: props.metrics.gdpIndex, base: recorded.gdpIndex, format: (v: number) => Math.round(v).toLocaleString('en-IN') },
        { label: 'Trade', branch: props.metrics.tradeVolume, base: recorded.tradeVolume, format: fmt1 },
        { label: 'Prosperity', branch: props.metrics.avgProsperity, base: recorded.avgProsperity, format: fmt1 },
      ]
    : [];

  return (
    <TooltipProvider>
      <div
        className={props.embedded ? 'embedded-panel' : 'drawer studio-drawer dark-panel source-drawer'}
        aria-label="Source archive"
      >
        <div className="drawer-head">
          <div>
            <p className="kicker">Primary Sources · {props.year} · {props.branchKey.slice(0, 8)}</p>
            <h2>Source Archive</h2>
          </div>
          {!props.embedded && (
            <button type="button" className="icon-button" onClick={props.onClose} aria-label="Close source archive">
              <X size={13} strokeWidth={1.8} aria-hidden />
            </button>
          )}
        </div>

        <p className="drawer-intro">
          Excerpts are short editorial paraphrases of the cited works, paired with the simulated branch so the
          recorded record and the divergence can be read side by side.
        </p>

        <div className="source-search">
          <Search size={12} strokeWidth={1.9} aria-hidden />
          <input
            type="search"
            className="text-input"
            value={query}
            placeholder="Cross-reference the archive…"
            aria-label="Search the source archive"
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button type="button" className="icon-button" aria-label="Clear source search" onClick={() => setQuery('')}>
              <X size={11} strokeWidth={1.9} aria-hidden />
            </button>
          )}
        </div>
        {trimmed && (
          <p className="muted small source-search-note">
            {hits.length} folios ranked offline · {SEMANTIC_MODEL.quantizer}
          </p>
        )}

        {deltas.length > 0 && (
          <div className="source-compare" aria-label="Recorded versus branch">
            <div className="source-compare-head">
              <span className="kicker">Recorded ink vs your branch</span>
              <Badge variant="midnight">{props.branchKey.slice(0, 10)}</Badge>
            </div>
            <div className="source-compare-grid">
              {deltas.map((row) => {
                const delta = row.branch - row.base;
                return (
                  <div key={row.label} className="source-compare-row">
                    <span className="stat-label">{row.label}</span>
                    <span className="num">{row.format(row.branch)}</span>
                    <span className="num muted">{row.format(row.base)}</span>
                    <span className={`num delta ${Math.abs(delta) < 1e-9 ? '' : delta > 0 ? 'pos' : 'neg'}`}>
                      {delta > 0 ? '+' : ''}
                      {row.format(delta)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
          <TabsList aria-label="Source kinds">
            <TabsTrigger value="all">All ({sources.length})</TabsTrigger>
            {SOURCE_KINDS.map((kind) => (
              <TabsTrigger key={kind} value={kind}>
                {kind === 'primary' ? 'Primary' : kind === 'ledger' ? 'Ledgers' : 'Debates'}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <section className="source-list" aria-label="Archival folios">
          {visible.length === 0 && (
            <p className="muted small">No archival folios are curated for this timeline yet.</p>
          )}
          {visible.map((source) => {
            const hit = hitById.get(source.id);
            return (
              <article key={source.id} className={`source-card source-${source.kind}`}>
                <header className="source-head">
                  <Badge variant={source.kind === 'debate' ? 'gold' : source.kind === 'ledger' ? 'pos' : 'outline'}>
                    {source.kind === 'debate' ? <Scale size={10} strokeWidth={1.9} aria-hidden /> : source.kind === 'ledger' ? <ScrollText size={10} strokeWidth={1.9} aria-hidden /> : <BookOpen size={10} strokeWidth={1.9} aria-hidden />}
                    {SOURCE_KIND_LABEL[source.kind]}
                  </Badge>
                  <span className="num muted small">{source.year}</span>
                  {hit && (
                    <Tooltip label="Product-quantised embedding distance and 64-bit SimHash Hamming distance; computed offline.">
                      <Badge variant="outline">
                        PQ {hit.distance.toFixed(2)} · SH {hit.simhashDistance}
                      </Badge>
                    </Tooltip>
                  )}
                </header>
                <h3>{source.title}</h3>
                <p className="source-citation">{source.citation}</p>
                <blockquote className="source-excerpt">{source.excerpt}</blockquote>
                <p className="source-context muted small">{source.context}</p>
                {source.positions && (
                  <div className="source-positions">
                    {source.positions.map((position) => (
                      <div key={position.school} className="source-position">
                        <b>{position.school}</b>
                        <span>{position.claim}</span>
                      </div>
                    ))}
                  </div>
                )}
                {props.onFuseIntel && (
                  <button
                    type="button"
                    className="chip tiny source-fuse"
                    onClick={() => props.onFuseIntel?.(source)}
                  >
                    <Radar size={9} strokeWidth={1.9} aria-hidden /> Fuse intel
                  </button>
                )}
              </article>
            );
          })}
        </section>

        <Tooltip label="Figures are fictional simulation output, not historical statistics.">
          <p className="drawer-foot">Recorded metrics come from the historical ghost path; branch metrics from your choices.</p>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
