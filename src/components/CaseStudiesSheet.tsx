import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Compass, Cpu, Globe2, Layers3, MapPin, Milestone, MousePointerClick, Timer } from 'lucide-react';
import type { CaseStudy, CaseStudyTheme } from '../data/caseStudies';
import { CASE_STUDIES } from '../data/caseStudiesData';
import {
  CASE_STUDY_ERAS,
  CASE_STUDY_THEME_ORDER,
  THEME_META,
  formatHistoricalSpan,
  formatHistoricalYear,
  studiesForTheme,
} from '../data/caseStudies';
import type { KnowledgeDossier } from '../lib/historicalKnowledge';
import type { StressEvent } from '../lib/stressBenchmark';
import type { CausalEdge, CausalEdgeType } from '../lib/causalGraph';
import type { Locale } from '../i18n';
import {
  clusterLanes,
  createZeroCopyTimeline,
  engineFor,
  eventsInRange,
  intervalsInRange,
  type WasmTimelineModule,
} from '../lib/wasmTimeline';
import { CaseComparison } from './CaseComparison';
import { CaseStudyAnalysis } from './CaseStudyAnalysis';
import { Sheet, SheetContent } from './ui/sheet';

export interface BoundaryStatus {
  enabled: boolean;
  loading: boolean;
  note: string | null;
}

interface CaseStudiesSheetProps {
  open: boolean;
  year: number;
  theme: CaseStudyTheme | 'all';
  selectedId: string | null;
  boundaryStatus: BoundaryStatus;
  dossier: KnowledgeDossier | null;
  dossierLoading: boolean;
  online: boolean;
  wasmTimeline?: WasmTimelineModule | null;
  /** Synthetic events from ?stress=500, rendered as a separate benchmark band. */
  stressEvents?: StressEvent[];
  /** Deep-linked comparison pair. */
  comparePair?: [string, string] | null;
  edgeTypes?: CausalEdgeType[];
  locale?: Locale;
  severed?: string[];
  onSevered?: (keys: string[]) => void;
  shockSeed?: string | null;
  onShockSeed?: (id: string | null) => void;
  secondShockSeed?: string | null;
  onSecondShockSeed?: (id: string | null) => void;
  onEdgeTypes?: (types: CausalEdgeType[]) => void;
  onComparePair?: (pair: [string, string] | null) => void;
  onTrace?: (edges: CausalEdge[], mode?: 'causal' | 'broken') => void;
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

function timelinePosition(year: number): number {
  return ((year - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;
}

function assignLanes(studies: CaseStudy[], wasm?: WasmTimelineModule | null): Map<string, number> {
  const sorted = [...studies].sort((a, b) => a.span.anchor - b.span.anchor);
  const assigned = clusterLanes(sorted.map((study) => timelinePosition(study.span.anchor)), 2.4, 3, wasm);
  return new Map(sorted.map((study, index) => [study.id, assigned[index] ?? 0]));
}

const StressBand = memo(function StressBand({ events }: { events: StressEvent[] }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    // A fixed 1000x8 backing store is enough at this scale; CSS stretches it.
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(154, 52, 18, 0.42)';
    for (const event of events) {
      const x = Math.round(timelinePosition(event.year) * 10);
      context.fillRect(Math.max(0, Math.min(canvas.width - 1, x)), 0, 1, canvas.height);
    }
  }, [events]);
  return (
    <div className="case-stress-band" aria-label={`${events.length} synthetic stress events`}>
      <span className="case-stress-label">STRESS · {events.length}</span>
      <canvas ref={canvasRef} className="case-stress-canvas" width={1000} height={8} aria-hidden />
    </div>
  );
});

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

/**
 * The register does not depend on the scrub year. Keeping it memoised means a
 * scrub repaints the timeline only, not thirty card backgrounds and badges.
 */
const CaseRegister = memo(function CaseRegister({
  studies,
  selectedId,
  onSelect,
}: {
  studies: CaseStudy[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ol className="case-list">
      {studies.map((study) => (
        <li key={study.id}>
          <button
            type="button"
            className={`case-card ${selectedId === study.id ? 'selected' : ''}`}
            onClick={() => onSelect(study.id)}
            aria-label={`Open case ${study.order}: ${study.title}`}
            aria-current={selectedId === study.id ? 'true' : undefined}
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
      ))}
    </ol>
  );
});

export function CaseStudiesSheet(props: CaseStudiesSheetProps) {
  // The full 38 KB case corpus lives with this lazy studio, not in the shell.
  const studies = CASE_STUDIES;
  const [precision, setPrecision] = useState<'year' | 'decade'>('year');
  const [compareOpen, setCompareOpen] = useState(Boolean(props.comparePair));
  const cursorRef = useRef<HTMLSpanElement | null>(null);
  const lastCursorAt = useRef(0);
  const pendingYear = useRef<number | null>(null);
  const commitTimer = useRef<number | undefined>(undefined);
  const latestYear = useRef(props.year);
  latestYear.current = props.year;
  const onYearRef = useRef(props.onYear);
  onYearRef.current = props.onYear;
  const lanes = useMemo(() => assignLanes(studies, props.wasmTimeline), [studies, props.wasmTimeline]);
  const selected = props.selectedId ? studies.find((study) => study.id === props.selectedId) ?? null : null;
  const visible = useMemo(() => studiesForTheme(studies, props.theme), [studies, props.theme]);
  const activeStudies = useMemo(() => {
    const indices = intervalsInRange(
      studies.map((study) => study.span.start),
      studies.map((study) => study.span.end),
      props.year,
      props.wasmTimeline,
    );
    return indices.map((index) => studies[index]).filter((study): study is CaseStudy => Boolean(study));
  }, [studies, props.year, props.wasmTimeline]);
  const engine = engineFor(props.wasmTimeline);
  const stressIndex = useMemo(
    () =>
      createZeroCopyTimeline(
        props.wasmTimeline,
        (props.stressEvents ?? []).map((event) => ({
          start: event.year,
          end: event.year,
          lon: event.lon,
          lat: event.lat,
        })),
      ),
    [props.wasmTimeline, props.stressEvents],
  );
  const stressNearby = useMemo(() => {
    const events = props.stressEvents ?? [];
    if (!events.length) return 0;
    if (stressIndex) {
      return stressIndex.query(props.year - 25, props.year + 25, [-180, -90, 180, 90], 3).count;
    }
    return eventsInRange(
      events.map((event) => event.year),
      props.year - 25,
      props.year + 25,
      props.wasmTimeline,
    ).length;
  }, [props.stressEvents, props.year, props.wasmTimeline, stressIndex]);
  const step = precision === 'year' ? 1 : 10;

  const togglePrecision = () => {
    const next = precision === 'year' ? 'decade' : 'year';
    setPrecision(next);
    // A decade-stepped range silently snaps its value; commit the snapped year
    // so the readout and the native control never disagree.
    if (next === 'decade') props.onYear(Math.round(props.year / 10) * 10);
  };

  const flushYear = () => {
    if (commitTimer.current !== undefined) {
      window.clearTimeout(commitTimer.current);
      commitTimer.current = undefined;
    }
    const year = pendingYear.current;
    pendingYear.current = null;
    if (year !== null && year !== latestYear.current) onYearRef.current(year);
  };

  const scrubYear = (year: number) => {
    // The cursor transform is throttled and interpolated on the compositor; the
    // heavier derived panels commit after the scrub settles or on release.
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (cursorRef.current && now - lastCursorAt.current > 100) {
      cursorRef.current.style.transform = `translate3d(${timelinePosition(year)}%, 0, 0)`;
      lastCursorAt.current = now;
    }
    pendingYear.current = year;
    if (commitTimer.current !== undefined) window.clearTimeout(commitTimer.current);
    // While dragging, only the composited cursor updates. The heavier panels
    // wait for a settled scrub; pointer/key release flushes immediately.
    commitTimer.current = window.setTimeout(flushYear, 600);
  };

  useEffect(() => () => {
    if (commitTimer.current !== undefined) window.clearTimeout(commitTimer.current);
    const year = pendingYear.current;
    if (year !== null && year !== latestYear.current) onYearRef.current(year);
  }, []);

  useEffect(() => {
    // On mobile the register is replaced by the analysis pane; make sure the
    // reader lands on its header (title + back control) rather than mid-scroll.
    // Desktop keeps its place in the register.
    const narrow = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1000px)').matches;
    if (narrow) document.querySelector<HTMLElement>('.case-sheet')?.scrollTo({ top: 0, behavior: 'auto' });
  }, [props.selectedId, compareOpen]);

  useEffect(() => {
    if (props.comparePair) setCompareOpen(true);
  }, [props.comparePair]);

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
              const count = studies.filter((study) => study.themes.includes(theme)).length;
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
          <div className="case-toolbar-right">
            <button
              type="button"
              className={`chip tiny ${compareOpen ? 'active' : ''}`}
              aria-pressed={compareOpen}
              onClick={() => {
                const next = !compareOpen;
                setCompareOpen(next);
                if (!next) props.onComparePair?.(null);
              }}
              title="Compare two case studies side by side"
            >
              <ArrowLeftRight size={9} strokeWidth={1.8} aria-hidden /> Compare two
            </button>
            <button
              type="button"
              className={`chip tiny ${props.boundaryStatus.enabled ? 'active' : ''}`}
              aria-pressed={props.boundaryStatus.enabled}
              onClick={props.onToggleBoundaries}
              title="Toggle dated historical polities and hide modern borders"
            >
              <Globe2 size={9} strokeWidth={1.8} aria-hidden /> Historical borders
            </button>
          </div>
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
              {activeStudies.length} case{activeStudies.length === 1 ? '' : 's'} active ·{' '}
              {activeStudies.length
                ? `${activeStudies.slice(0, 2).map((study) => study.title).join(' · ')}${
                    activeStudies.length > 2 ? ` +${activeStudies.length - 2}` : ''
                  }`
                : 'no study spans this date'}{' '}
              · {visible.length} by theme
            </span>
            <span className={`chip tiny case-engine-chip ${engine}`} title="Timeline interval queries and lane clustering engine">
              <Cpu size={9} strokeWidth={1.8} aria-hidden /> {engine === 'wasm' ? 'Rust/Wasm' : 'TS fallback'}
            </span>
            <button
              type="button"
              className="chip tiny"
              onClick={togglePrecision}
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
              {studies.map((study) => {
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
                ref={cursorRef}
                style={{ transform: `translate3d(${timelinePosition(props.year)}%, 0, 0)` }}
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
              onChange={(event) => scrubYear(Number(event.target.value))}
              onPointerUp={flushYear}
              onKeyUp={flushYear}
              onBlur={flushYear}
            />
            <div className="case-timeline-labels" aria-hidden>
              <span>2600 BCE</span>
              <span>1 BCE / 1 CE</span>
              <span>1991 CE</span>
            </div>
            {props.stressEvents?.length ? (
              <>
                <StressBand events={props.stressEvents} />
                <p className="muted small case-stress-readout">
                  {stressNearby} of {props.stressEvents.length} synthetic events within ±25 years · benchmark via{' '}
                  <code>?stress={props.stressEvents.length}</code>
                </p>
              </>
            ) : null}
          </div>
          <div className="case-era-bookmarks" role="group" aria-label="Era bookmarks">
            {CASE_STUDY_ERAS.map((era) => (
              <button key={era.id} type="button" className="chip tiny" onClick={() => props.onYear(era.start)}>
                <Milestone size={9} strokeWidth={1.8} aria-hidden /> {era.label}
              </button>
            ))}
          </div>
        </div>

        <div className={`case-sheet-body ${selected || compareOpen ? 'has-selection' : ''}`}>
          <div className="case-list-pane">
            <div className="case-list-head">
              <span className="kicker">Chronological register</span>
              <span className="muted small">{visible.length} entries</span>
            </div>
            <CaseRegister studies={visible} selectedId={selected?.id ?? null} onSelect={props.onSelect} />
          </div>

          <div className="case-detail-pane">
            {compareOpen ? (
              <CaseComparison
                studies={studies}
                initialA={props.comparePair?.[0] ?? selected?.id ?? 'plassey'}
                initialB={
                  props.comparePair?.[1] ??
                  ((selected?.id ?? 'plassey') === 'constantinople-1453' ? 'meiji' : 'constantinople-1453')
                }
                online={props.online}
                locale={props.locale}
                edgeTypes={props.edgeTypes}
                onEdgeTypes={props.onEdgeTypes}
                severed={props.severed}
                onSevered={props.onSevered}
                shockSeed={props.shockSeed}
                onShockSeed={props.onShockSeed}
                secondShockSeed={props.secondShockSeed}
                onSecondShockSeed={props.onSecondShockSeed}
                onPairChange={props.onComparePair}
                onTrace={props.onTrace}
                onBack={() => {
                  setCompareOpen(false);
                  props.onComparePair?.(null);
                }}
                onFly={props.onFly}
              />
            ) : selected ? (
              <CaseStudyAnalysis
                study={selected}
                studies={studies}
                locale={props.locale}
                dossier={props.dossier}
                dossierLoading={props.dossierLoading}
                onFetchDossier={props.onFetchDossier}
                onOpenStudy={(id) => {
                  const next = studies.find((study) => study.id === id);
                  if (next) {
                    props.onSelect(id);
                    props.onYear(next.span.anchor);
                    // A synchronicity jump also moves the camera to the linked region.
                    props.onFly(next);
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
                    const study = studies.find((entry) => entry.id === id);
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
