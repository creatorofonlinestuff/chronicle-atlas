import type { Decision, DecisionEffects } from '../data/types';

interface DecisionPanelProps {
  decision: Decision;
  currentOptionId?: string;
  onChoose: (optionId: string) => void;
  onClose: () => void;
}

const EFFECT_LABEL: Record<string, string> = {
  tariff: 'Duty',
  rail: 'Rail',
  water: 'Water',
  security: 'Security',
  trade: 'Trade',
  urban: 'Urban',
  rainfall: 'Rainfall',
};

function effectChips(effects: DecisionEffects): string[] {
  const chips: string[] = [];
  for (const [key, value] of Object.entries(effects)) {
    if (key === 'hubWealth' || key === 'corridorCapacity' || key === 'bloc') continue;
    if (typeof value !== 'number' || value === 0) continue;
    const sign = value > 0 ? '+' : '';
    if (key === 'tariff' || key === 'rainfall') {
      chips.push(`${EFFECT_LABEL[key]} ${sign}${(value * 100).toFixed(0)}%`);
    } else {
      chips.push(`${EFFECT_LABEL[key] ?? key} ${sign}${value}`);
    }
  }
  if (effects.hubWealth) chips.push(`${Object.keys(effects.hubWealth).length} hub shifts`);
  if (effects.corridorCapacity) chips.push(`${Object.keys(effects.corridorCapacity).length} corridor works`);
  if (effects.bloc) chips.push(`Bloc · ${effects.bloc}`);
  return chips;
}

export function DecisionPanel({ decision, currentOptionId, onChoose, onClose }: DecisionPanelProps) {
  return (
    <div className="modal-scrim" role="presentation" onClick={onClose}>
      <section
        className="decision-panel paper"
        role="dialog"
        aria-modal="true"
        aria-labelledby="decision-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="decision-head">
          <div>
            <p className="kicker">A Fork in the Chronicle · {decision.year}</p>
            <h2 id="decision-title">{decision.title}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Defer decision">
            ✕
          </button>
        </header>
        <p className="decision-prompt">{decision.prompt}</p>
        <p className="decision-context">{decision.context}</p>
        <div className="option-list">
          {decision.options.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`option-card ${option.historical ? 'historical' : ''} ${currentOptionId === option.id ? 'active' : ''}`}
              onClick={() => onChoose(option.id)}
            >
              <span className="option-top">
                <span className="option-label">{option.label}</span>
                {option.historical && <span className="badge gold">As recorded</span>}
              </span>
              <span className="option-detail">{option.detail}</span>
              <span className="effect-chips">
                {effectChips(option.effects).map((chip) => (
                  <span key={chip} className="effect-chip">{chip}</span>
                ))}
              </span>
            </button>
          ))}
        </div>
        <footer className="decision-foot">
          <span>Choosing an option forks your timeline. The recorded path stays available in the branch tree.</span>
          <button type="button" className="secondary-button" onClick={onClose}>
            Defer
          </button>
        </footer>
      </section>
    </div>
  );
}
