import { useEffect, useMemo, useState } from 'react';
import { Compass, Globe2, Layers3, MapPin, Milestone, MousePointerClick, Timer } from 'lucide-react';
import type { CaseStudy, CaseStudyTheme } from '../data/caseStudies';
import {
  CASE_STUDY_ERAS,
  CASE_STUDY_THEME_ORDER,
  THEME_META,
  formatHistoricalSpan,
  formatHistoricalYear,
  isYearInSpan,
  studiesForTheme,
} from '../data/caseStudies';
import type { KnowledgeDossier } from '../lib/historicalKnowledge';
import { CaseStudyAnalysis } from './CaseStudyAnalysis';
import { Sheet, SheetContent } from './ui/sheet';

export interface BoundaryStatus {
  enabled: boolean;
  loading: boolean;
  note: string | null;
}

interface CaseStudiesSheetProps {
  open: boolean;
  studies: CaseStudy[];
  year: number;
  theme: CaseStudyTheme | 'all';
  selectedId: string | null;
  boundaryStatus: BoundaryStatus;
  dossier: KnowledgeDossier | null;
  dossierLoading: boolean;
  online: boolean;
  onYear: (year: number) => void;
  onTheme: (theme: CaseStudyTheme | 'all') => void;
  onSelect: (id: string | null) => void;
  onFetchDossier: () => void;
  onFly: (study: CaseStudy) => void;
  onToggleBoundaries: () => void;
  onClose: () => void;
}

const MIN_YEAR = -2600;
const MAX_YEAR = 1991;

function assignLanes(studies: CaseStudy[]): Map<string, number> {
  const sorted = [...studies].sort((a, b) => a.span.anchor - b.span.anchor);
  const laneEnds = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const lanes = new Map<string, number>();
  for (const study of sorted) {
    const position = ((study.span.anchor - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;
    let lane = laneEnds.findIndex((end) => position - end >= 2.4);
    if (lane < 0) {
      lane = laneEnds.indexOf(Math.min(...laneEnds));
    }
    laneEnds[lane] = position;
    lanes.set(study.id, lane);
  }
  return lanes;
}

function ShortThemes({ themes }: { themes: CaseStudyTheme[] }) {
  return (
    <>
      {themes.map((theme) => (
        <span key={theme} className="case-card-theme" style={{ borderColor: THEME_META[theme].color }}>
          {THEME_META[theme].short}
        </span>
      ))}
    </>
  );
}

export function CaseStudiesSheet(props: CaseStudiesSheetProps) {
  const [precision, setPrecision] = useState<'year' | 'decade'>('decade');
  const lanes = useMemo(() => assignLanes(props.studies), [props.studies]);
  const selected = props.selectedId ? props.studies.find((study) => study.id === props.selectedId) ?? null : null;
  const visible = useMemo(() => studiesForTheme(props.studies, props.theme), [props.studies, props.theme]);
  const activeCount = props.studies.filter((study) => isYearInSpan(props.year, study.span)).length;
  const step = precision === 'year' ? 1 : 10;

  useEffect(() => {
    // On mobile the register is replaced by the analysis pane; make sure the
    // reader lands on its header (title + back control) rather than mid-scroll.
    // Desktop keeps its place in the register.
    const narrow = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1000px)').matches;
    if (narrow) document.querySelector<HTMLElement>('.case-sheet')?.scrollTo({ top: 0, behavior: 'auto' });
  }, [props.selectedId]);

  return (
    <Sheet open={props.open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      <SheetContent
        side="right"
        className="case-sheet"
        kicker="Thirty case studies · 2600 BCE – 1991 CE"
        title="The Comparative Atlas"
        description="Global history on one scrubber. Every study carries causes, consequences, historiography and a simultaneous-world view; live open-knowledge dossiers are optional and validated."
      >
        <div className="case-sheet-toolbar">
          <div className="case-theme-filters" role="group" aria-label="Filter case studies by theme">
            <button
              type="button"
              className={`chip tiny ${props.theme === 'all' ? 'active' : ''}`}
              aria-pressed={props.theme === 'all'}
              onClick={() => props.onTheme('all')}
            >
              <Layers3 size={9} strokeWidth={1.8} aria-hidden /> All 30
            </button>
            {CASE_STUDY_THEME_ORDER.map((theme) => {
              const meta = THEME_META[theme];
              const count = props.studies.filter((study) => study.themes.includes(theme)).length;
              return (
                <button
                  key={theme}
                  type="button"
                  className={`chip tiny ${props.theme === theme ? 'active' : ''}`}
                  aria-pressed={props.theme === theme}
                  onClick={() => props.onTheme(theme)}
                  title={meta.label}
                >
                  <span aria-hidden style={{ color: meta.color }}>
                    {meta.glyph}
                  </span>
                  {meta.short} <span className="num">{count}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={`chip tiny ${props.boundaryStatus.enabled ? 'active' : ''}`}
            aria-pressed={props.boundaryStatus.enabled}
            onClick={props.onToggleBoundaries}
            title="Toggle dated OpenHistoricalMap outlines and hide modern borders"
          >
            <Globe2 size={9} strokeWidth={1.8} aria-hidden /> Historical borders
          </button>
        </div>

        {props.boundaryStatus.enabled && (
          <p className="case-boundary-note" role="status">
            <Compass size={10} strokeWidth={1.8} aria-hidden />
            {props.boundaryStatus.loading ? 'Querying OpenHistoricalMap for dated outlines…' : props.boundaryStatus.note}
          </p>
        )}

        <div className="case-timeline" aria-label="Case study timeline">
          <div className="case-timeline-head">
            <span className="case-year-readout num">{formatHistoricalYear(props.year)}</span>
            <span className="muted small">
              {activeCount} case{activeCount === 1 ? '' : 's'} active at this date · {visible.length} shown by theme
            </span>
            <button
              type="button"
              className="chip tiny"
              onClick={() => setPrecision((value) => (value === 'year' ? 'decade' : 'year'))}
              title="Toggle keyboard scrubbing precision"
            >
              <Timer size={9} strokeWidth={1.8} aria-hidden /> {precision === 'year' ? 'Year' : 'Decade'} step
            </button>
          </div>
          <div className="case-timeline-track">
            <div className="case-timeline-lanes" aria-hidden>
              {[0, 1, 2].map((lane) => (
                <span key={lane} className="case-timeline-lane" />
              ))}
              {props.studies.map((study) => {
                const left = ((study.span.anchor - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;
                const lane = lanes.get(study.id) ?? 0;
                const dimmed = props.theme !== 'all' && !study.themes.includes(props.theme);
                return (
                  <button
                    key={study.id}
                    type="button"
                    className={`case-timeline-tick ${selected?.id === study.id ? 'selected' : ''} ${dimmed ? 'dimmed' : ''}`}
                    style={{
                      left: `${left}%`,
                      top: `${lane * 11}px`,
                      borderColor: THEME_META[study.themes[0]].color,
                    }}
                    title={`${formatHistoricalSpan(study.span)} · ${study.title}`}
                    aria-label={`${formatHistoricalSpan(study.span)}: ${study.title}`}
                    onClick={() => props.onSelect(study.id)}
                  />
                );
              })}
              <span
                className="case-timeline-cursor"
                style={{ left: `${((props.year - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100}%` }}
              />
            </div>
            <input
              className="case-year-range"
              type="range"
              min={MIN_YEAR}
              max={MAX_YEAR}
              step={step}
              value={props.year}
              aria-label="Case study timeline year"
              onChange={(event) => props.onYear(Number(event.target.value))}
            />
            <div className="case-timeline-labels" aria-hidden>
              <span>2600 BCE</span>
              <span>1 BCE / 1 CE</span>
              <span>1991 CE</span>
            </div>
          </div>
          <div className="case-era-bookmarks" role="group" aria-label="Era bookmarks">
            {CASE_STUDY_ERAS.map((era) => (
              <button key={era.id} type="button" className="chip tiny" onClick={() => props.onYear(era.start)}>
                <Milestone size={9} strokeWidth={1.8} aria-hidden /> {era.label}
              </button>
            ))}
          </div>
        </div>

        <div className={`case-sheet-body ${selected ? 'has-selection' : ''}`}>
          <div className="case-list-pane">
            <div className="case-list-head">
              <span className="kicker">Chronological register</span>
              <span className="muted small">{visible.length} entries</span>
            </div>
            <ol className="case-list">
              {visible.map((study) => {
                const active = isYearInSpan(props.year, study.span);
                return (
                  <li key={study.id}>
                    <button
                      type="button"
                      className={`case-card ${selected?.id === study.id ? 'selected' : ''} ${active ? 'active' : ''}`}
                      onClick={() => props.onSelect(study.id)}
                      aria-label={`Open case ${study.order}: ${study.title}`}
                      aria-current={selected?.id === study.id ? 'true' : undefined}
                    >
                      <span className="case-card-order num">{String(study.order).padStart(2, '0')}</span>
                      <span className="case-card-body">
                        <span className="case-card-meta">
                          <span className="num">{formatHistoricalSpan(study.span)}</span>
                          <span className="case-card-region">{study.region}</span>
                        </span>
                        <strong>{study.title}</strong>
                        <span className="case-card-place">
                          <MapPin size={9} strokeWidth={1.8} aria-hidden /> {study.place.historical} → {study.place.modern}
                        </span>
                        <span className="case-card-themes">
                          <ShortThemes themes={study.themes} />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="case-detail-pane">
            {selected ? (
              <CaseStudyAnalysis
                study={selected}
                studies={props.studies}
                dossier={props.dossier}
                dossierLoading={props.dossierLoading}
                onFetchDossier={props.onFetchDossier}
                onOpenStudy={(id) => {
                  const next = props.studies.find((study) => study.id === id);
                  if (next) {
                    props.onSelect(id);
                    props.onYear(next.span.anchor);
                  }
                }}
                onFly={props.onFly}
                onBack={() => props.onSelect(null)}
                online={props.online}
              />
            ) : (
              <aside className="case-empty" aria-label="Case study introduction">
                <p className="kicker">How to read the atlas</p>
                <h3>Thirty studies, one connected planet</h3>
                <p>
                  Scrub the timeline, filter by theme, then open any entry. Each case separates long-term structure from
                  the immediate trigger, follows first- and second-order consequences, and shows how historians have
                  disagreed about the evidence.
                </p>
                <ul className="case-empty-list">
                  <li>
                    <MousePointerClick size={12} strokeWidth={1.7} aria-hidden />
                    <span>Click a timeline tick or a register entry.</span>
                  </li>
                  <li>
                    <Globe2 size={12} strokeWidth={1.7} aria-hidden />
                    <span>Markers cluster on the map; click a case marker to open it here.</span>
                  </li>
                  <li>
                    <Compass size={12} strokeWidth={1.7} aria-hidden />
                    <span>Historical borders query OpenHistoricalMap and never fall back to modern borders.</span>
                  </li>
                </ul>
                <div className="case-empty-featured">
                  <p className="kicker">Start with</p>
                  {['indus-urbanism', 'muziris-trade', 'plassey', 'partition-1947'].map((id) => {
                    const study = props.studies.find((entry) => entry.id === id);
                    if (!study) return null;
                    return (
                      <button key={id} type="button" className="case-featured-link" onClick={() => props.onSelect(id)}>
                        <span className="num">{formatHistoricalSpan(study.span)}</span>
                        {study.title}
                      </button>
                    );
                  })}
                </div>
              </aside>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
