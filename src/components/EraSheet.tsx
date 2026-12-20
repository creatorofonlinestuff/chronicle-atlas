import { GitBranch, Hourglass, Newspaper, TrendingUp } from 'lucide-react';
import type { DecisionChoice, EventPin, Scenario } from '../data/types';
import type { ReplayDiagnostics } from '../sim/replay';
import { TimelineScrubber } from './TimelineScrubber';
import { Sheet, SheetContent } from './ui/sheet';

interface EraSheetProps {
  open: boolean;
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
  onBranches: () => void;
  onStrategy: () => void;
  onDispatch: () => void;
  onClose: () => void;
}

export function EraSheet(props: EraSheetProps) {
  return (
    <Sheet open={props.open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      <SheetContent
        side="right"
        className="era-sheet"
        kicker={`Era & Timeline · ${props.year}`}
        title={props.scenario.title}
        description={`${props.scenario.era} · ${props.scenario.subtitle}`}
      >
        <TimelineScrubber
          scenario={props.scenario}
          year={props.year}
          playing={props.playing}
          speed={props.speed}
          choices={props.choices}
          diagnostics={props.diagnostics}
          onYear={props.onYear}
          onTogglePlay={props.onTogglePlay}
          onSpeed={props.onSpeed}
          onEvent={props.onEvent}
          onDecision={props.onDecision}
        />

        <div className="era-actions">
          <button type="button" className="secondary-button" onClick={props.onBranches}>
            <GitBranch size={12} strokeWidth={1.8} aria-hidden /> Branch tree
          </button>
          <button type="button" className="secondary-button" onClick={props.onStrategy}>
            <TrendingUp size={12} strokeWidth={1.8} aria-hidden /> Long game
          </button>
          <button type="button" className="secondary-button" onClick={props.onDispatch}>
            <Newspaper size={12} strokeWidth={1.8} aria-hidden /> Dispatch
          </button>
        </div>

        <h3 className="section-title">
          <Hourglass size={11} strokeWidth={1.8} aria-hidden /> Era events
        </h3>
        <ol className="era-event-list">
          {props.scenario.events.map((event) => (
            <li key={event.id}>
              <button
                type="button"
                className={`era-event ${event.year > props.year ? 'future' : 'past'}`}
                onClick={() => props.onEvent(event)}
              >
                <span className="era-event-year num">{event.year}</span>
                <span className="era-event-body">
                  <b>{event.title}</b>
                  <span>{event.summary}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </SheetContent>
    </Sheet>
  );
}
