import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { DecisionChoice, EventPin, Scenario } from '../data/types';
import { interpolateSeries, type ReplayDiagnostics } from '../sim/replay';
import { Badge } from './ui/badge';
import { Slider } from './ui/slider';
import { Sparkline } from './Sparkline';

interface TimelineScrubberProps {
  scenario: Scenario;
  year: number;
  playing: boolean;
  speed: number;
  choices: DecisionChoice[];
  diagnostics: ReplayDiagnostics;
  onYear: (year: number) => void;
  onTogglePlay: () => void;
  onSpeed: (speed: number) => void;
  onEvent: (event: EventPin) => void;
  onDecision: (decisionId: string) => void;
}

const EVENT_GLYPH: Record<EventPin['kind'], string> = {
  battle: '⚔',
  treaty: '✎',
  infra: '⌂',
  famine: '☂',
  port: '⚓',
  rebellion: '✶',
  partition: '⊘',
  flood: '≈',
};

function eraMilestones(min: number, max: number): number[] {
  const span = max - min;
  const step = span > 800 ? 200 : span > 400 ? 100 : span > 150 ? 50 : 25;
  const out: number[] = [];
  for (let y = Math.ceil(min / step) * step; y <= max; y += step) out.push(y);
  return out;
}

export function TimelineScrubber(props: TimelineScrubberProps) {
  const { scenario, year } = props;
  const [min, max] = scenario.range;
  const pct = ((year - min) / Math.max(1, max - min)) * 100;
  const clamp = (y: number) => Math.min(max, Math.max(min, y));
  const milestones = eraMilestones(min, max);
  const fiedlerNow = interpolateSeries(props.diagnostics.years, props.diagnostics.fiedler, year);
  const psiNow = interpolateSeries(props.diagnostics.years, props.diagnostics.psi, year);
  const fiedlerPrev = interpolateSeries(props.diagnostics.years, props.diagnostics.fiedler, year - 10);
  const psiPrev = interpolateSeries(props.diagnostics.years, props.diagnostics.psi, year - 10);

  return (
    <div className="scrubber" role="group" aria-label="Timeline scrubber">
      <div className="scrubber-controls">
        <button
          type="button"
          className="play-button"
          onClick={props.onTogglePlay}
          aria-label={props.playing ? 'Pause timeline' : 'Play timeline'}
          title="Play / pause (Space)"
        >
          {props.playing ? <Pause size={13} strokeWidth={2} aria-hidden /> : <Play size={13} strokeWidth={2} aria-hidden />}
        </button>
        <div className="scrubber-year">
          <span className="year-value num">{year}</span>
          <span className="year-era">{scenario.era}</span>
        </div>
        <div className="speed-group" role="group" aria-label="Playback speed presets">
          {[1, 2, 5, 10].map((s) => (
            <button
              key={s}
              type="button"
              className={`speed-button ${props.speed === s ? 'active' : ''}`}
              onClick={() => props.onSpeed(s)}
            >
              {s}x
            </button>
          ))}
        </div>
        <div className="speed-fine">
          <Slider
            aria-label="Playback speed"
            min={1}
            max={10}
            step={1}
            value={[props.speed]}
            onValueChange={([value]) => props.onSpeed(value)}
          />
          <span className="speed-readout num">{props.speed}×</span>
        </div>
        <button type="button" className="step-button" onClick={() => props.onYear(clamp(year - 10))} title="Back one decade (←)">
          <SkipBack size={10} strokeWidth={1.8} aria-hidden /> 10
        </button>
        <button type="button" className="step-button" onClick={() => props.onYear(clamp(year + 10))} title="Forward one decade (→)">
          10 <SkipForward size={10} strokeWidth={1.8} aria-hidden />
        </button>
        <div className="replay-diagnostics" aria-label="Live replay diagnostics">
          <Badge variant="midnight" className="diag">
            <span className="diag-label">Fiedler λ₂</span>
            <Sparkline
              series={[{ values: props.diagnostics.fiedler, color: '#E5A93C' }]}
              width={84}
              height={20}
              ariaLabel="Fiedler connectivity over the era"
            />
            <span className="diag-value num">{fiedlerNow.toFixed(3)}</span>
            <span className={`diag-delta num ${fiedlerNow >= fiedlerPrev ? 'pos' : 'neg'}`}>
              {fiedlerNow >= fiedlerPrev ? '▲' : '▼'}
            </span>
          </Badge>
          <Badge variant="midnight" className="diag">
            <span className="diag-label">Turchin PSI</span>
            <Sparkline
              series={[{ values: props.diagnostics.psi, color: '#C96A56' }]}
              width={84}
              height={20}
              ariaLabel="Turchin political stress over the era"
            />
            <span className="diag-value num">{psiNow.toFixed(1)}</span>
            <span className={`diag-delta num ${psiNow <= psiPrev ? 'pos' : 'neg'}`}>
              {psiNow <= psiPrev ? '▼' : '▲'}
            </span>
          </Badge>
        </div>
      </div>
      <div className="track-wrap">
        <div className="event-ticks" aria-hidden={false}>
          {scenario.events.map((e) => {
            const left = ((e.year - min) / Math.max(1, max - min)) * 100;
            return (
              <button
                key={e.id}
                type="button"
                className={`event-tick event-${e.kind}`}
                style={{ left: `${left}%` }}
                title={`${e.year} · ${e.title}`}
                aria-label={`${e.year}: ${e.title}`}
                onClick={() => props.onEvent(e)}
              >
                <span>{EVENT_GLYPH[e.kind]}</span>
              </button>
            );
          })}
          {scenario.decisions.map((d) => {
            const left = ((d.year - min) / Math.max(1, max - min)) * 100;
            const chosen = props.choices.some((c) => c.decisionId === d.id);
            return (
              <button
                key={d.id}
                type="button"
                className={`decision-tick ${chosen ? 'chosen' : ''}`}
                style={{ left: `${left}%` }}
                title={`${d.year} · ${d.title}`}
                aria-label={`Decision ${d.year}: ${d.title}`}
                onClick={() => props.onDecision(d.id)}
              >
                ◆
              </button>
            );
          })}
        </div>
        <input
          className="year-range"
          type="range"
          min={min}
          max={max}
          value={year}
          step={1}
          aria-label="Year"
          onChange={(e) => props.onYear(Number(e.target.value))}
        />
        <div className="track-progress" style={{ width: `${pct}%` }} />
        <span className="track-cursor" style={{ left: `${pct}%` }} aria-hidden />
        <div className="milestone-rail" aria-hidden>
          {milestones.map((m) => (
            <span
              key={m}
              className={`milestone ${year >= m ? 'past' : ''}`}
              style={{ left: `${((m - min) / Math.max(1, max - min)) * 100}%` }}
            >
              <i />
              <b>{m}</b>
            </span>
          ))}
        </div>
        <div className="range-labels">
          <span>{min}</span>
          <span className="range-hint">Space play · ← → decade · G ghost overlay</span>
          <span>{max}</span>
        </div>
      </div>
    </div>
  );
}
