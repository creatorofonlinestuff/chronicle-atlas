import type { DecisionChoice, EventPin, Scenario } from '../data/types';
import { interpolateSeries, type ReplayDiagnostics } from '../sim/replay';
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

export function TimelineScrubber(props: TimelineScrubberProps) {
  const { scenario, year } = props;
  const [min, max] = scenario.range;
  const pct = ((year - min) / Math.max(1, max - min)) * 100;
  const clamp = (y: number) => Math.min(max, Math.max(min, y));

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
          {props.playing ? '❚❚' : '▶'}
        </button>
        <div className="scrubber-year">
          <span className="year-value">{year}</span>
          <span className="year-era">{scenario.era}</span>
        </div>
        <div className="speed-group" role="group" aria-label="Playback speed">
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
        <button type="button" className="step-button" onClick={() => props.onYear(clamp(year - 10))} title="Back one decade (←)">
          ‹ 10
        </button>
        <button type="button" className="step-button" onClick={() => props.onYear(clamp(year + 10))} title="Forward one decade (→)">
          10 ›
        </button>
        <div className="replay-diagnostics" aria-label="Live replay diagnostics">
          <div className="diag">
            <span className="diag-label">Fiedler λ₂</span>
            <Sparkline
              series={[{ values: props.diagnostics.fiedler, color: '#2F5D6B' }]}
              width={104}
              height={24}
              ariaLabel="Fiedler connectivity over the era"
            />
            <span className="diag-value num">
              {interpolateSeries(props.diagnostics.years, props.diagnostics.fiedler, year).toFixed(3)}
            </span>
          </div>
          <div className="diag">
            <span className="diag-label">Turchin PSI</span>
            <Sparkline
              series={[{ values: props.diagnostics.psi, color: '#6B1D2F' }]}
              width={104}
              height={24}
              ariaLabel="Turchin political stress over the era"
            />
            <span className="diag-value num">
              {interpolateSeries(props.diagnostics.years, props.diagnostics.psi, year).toFixed(1)}
            </span>
          </div>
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
        <div className="range-labels">
          <span>{min}</span>
          <span className="range-hint">Space play · ← → decade · G ghost overlay</span>
          <span>{max}</span>
        </div>
      </div>
    </div>
  );
}
