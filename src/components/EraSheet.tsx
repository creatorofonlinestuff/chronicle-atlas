import { useMemo } from 'react';
import { GitBranch, Hourglass, Landmark, Newspaper, TrendingUp } from 'lucide-react';
import type { DecisionChoice, EventPin, Gauge, Scenario } from '../data/types';
import type { Monsoon } from '../sim/econ';
import { replayDiagnostics } from '../sim/replay';
import { eraFrictionLabel, eraTensorLabel, ERA_CAMPAIGNS, eraCampaignForScenario } from '../sim/eraCampaigns';
import { TimelineScrubber } from './TimelineScrubber';
import { Badge } from './ui/badge';
import { Sheet, SheetContent } from './ui/sheet';

interface EraSheetProps {
  open: boolean;
  scenario: Scenario;
  year: number;
  playing: boolean;
  speed: number;
  choices: DecisionChoice[];
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
  onEnterCampaign: (scenarioId: string) => void;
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
  const eras = ERA_CAMPAIGNS;
  const activeEraId = eraCampaignForScenario(props.scenario.id)?.id ?? null;
  const diagnostics = useMemo(
    () =>
      replayDiagnostics(
        props.scenario,
        props.choices,
        { monsoon: props.monsoon, dams: props.dams, gauge: props.gauge },
        10,
      ),
    [props.scenario, props.choices, props.monsoon, props.dams, props.gauge],
  );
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
          diagnostics={diagnostics}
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
          <Landmark size={11} strokeWidth={1.8} aria-hidden /> Multi-era campaigns
        </h3>
        <div className="era-campaigns">
          {eras.map((campaign) => (
            <article
              key={campaign.id}
              className={`era-campaign ${campaign.id === activeEraId ? 'active' : ''}`}
            >
              <header className="era-campaign-head">
                <span className="kicker">{campaign.era}</span>
                <h4>{campaign.title}</h4>
              </header>
              <p className="muted small">{campaign.blurb}</p>
              <div className="era-campaign-meta">
                <Badge variant="outline">supply ×{campaign.supplyCapacity.toFixed(2)}</Badge>
                <Badge variant="outline">{campaign.corpusLabel}</Badge>
              </div>
              <code className="era-campaign-friction">
                {eraFrictionLabel(campaign)} · {eraTensorLabel(campaign)}
              </code>
              <button type="button" className="secondary-button" onClick={() => props.onEnterCampaign(campaign.scenarioId)}>
                {campaign.id === activeEraId ? 'Return to campaign' : 'Enter campaign'}
              </button>
            </article>
          ))}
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
