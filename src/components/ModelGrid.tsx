import type { ModelResult } from '../sim/modelIndex';
import { MODEL_BY_ID_ALL, fmtModel } from '../sim/modelIndex';
import { MathInspector } from './MathInspector';

interface ModelGridProps {
  models: ModelResult[];
}

export function ModelGrid({ models }: ModelGridProps) {
  return (
    <div className="model-cards">
      {models.map((m) => {
        const meta = MODEL_BY_ID_ALL[m.id];
        if (!meta) return null;
        return (
          <article key={m.id} className={`model-card group-${meta.group.toLowerCase()}`}>
            <header className="model-card-head">
              <span className="model-number">{String(meta.number).padStart(2, '0')}</span>
              <h3>{meta.short}</h3>
              <MathInspector modelId={m.id} />
            </header>
            <div className="model-value">
              {m.display} <span className="model-unit">{m.unit}</span>
            </div>
            <p className="model-detail">{m.detail}</p>
            {m.bands && (
              <div className="model-band">
                <span>P10 {fmtModel(m.bands.p10)}</span>
                <div className="band-bar">
                  <i
                    style={{
                      left: `${(m.bands.p10 / Math.max(1, m.bands.p90)) * 100}%`,
                      width: `${Math.max(4, ((m.bands.p90 - m.bands.p10) / Math.max(1, m.bands.p90)) * 100)}%`,
                    }}
                  />
                </div>
                <span>P90 {fmtModel(m.bands.p90)}</span>
              </div>
            )}
            <span className={`model-engine group-${meta.group.toLowerCase()}`}>{meta.engine}</span>
          </article>
        );
      })}
    </div>
  );
}
