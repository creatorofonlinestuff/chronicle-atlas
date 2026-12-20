import { useState } from 'react';
import { MODEL_BY_ID_ALL } from '../sim/modelIndex';

interface MathInspectorProps {
  modelId: string;
  label?: string;
}

export function MathInspector({ modelId, label }: MathInspectorProps) {
  const [open, setOpen] = useState(false);
  const meta = MODEL_BY_ID_ALL[modelId];
  if (!meta) return null;
  return (
    <span className="math-inspector">
      <button
        type="button"
        className="info-button"
        aria-label={label ?? `How ${meta.name} is calculated`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        i
      </button>
      {open && (
        <span className="math-popover" role="dialog" aria-label={`${meta.name} formula`}>
          <span className="math-popover-head">
            <span className="kicker">
              Model {String(meta.number).padStart(2, '0')} · {meta.group}
            </span>
            <button
              type="button"
              className="icon-button tiny"
              aria-label="Close formula"
              onClick={() => setOpen(false)}
            >
              ✕
            </button>
          </span>
          <strong className="math-title">{meta.name}</strong>
          <code className="math-equation">{meta.equation}</code>
          <span className="math-analysis">{meta.analysis}</span>
          <span className="math-vars">
            {meta.variables.map((v) => (
              <span key={v.symbol} className="math-var">
                <b>{v.symbol}</b> {v.meaning}
              </span>
            ))}
          </span>
          <span className="math-engine">{meta.engine}</span>
        </span>
      )}
    </span>
  );
}
