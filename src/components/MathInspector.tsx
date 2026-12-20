import { useState } from 'react';
import { Sigma } from 'lucide-react';
import { MODEL_BY_ID_ALL } from '../sim/modelIndex';
import { Badge } from './ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Separator } from './ui/separator';

interface MathInspectorProps {
  modelId: string;
  label?: string;
  compact?: boolean;
}

export function MathInspector({ modelId, label, compact }: MathInspectorProps) {
  const [open, setOpen] = useState(false);
  const meta = MODEL_BY_ID_ALL[modelId];
  if (!meta) return null;
  return (
    <span className="math-inspector">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={compact ? 'info-button compact' : 'info-button'}
            aria-label={label ?? `How ${meta.name} is calculated`}
            aria-expanded={open}
          >
            <Sigma size={compact ? 10 : 11} strokeWidth={2} aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="math-popover ui-math-popover"
          aria-label={`${meta.name} formula`}
          side="bottom"
          align="start"
        >
          <span className="math-popover-head">
            <span className="kicker">
              How this is calculated · Model {String(meta.number).padStart(2, '0')} · {meta.group}
            </span>
          </span>
          <strong className="math-title">{meta.name}</strong>
          <code className="math-equation">{meta.equation}</code>
          <span className="math-analysis">{meta.analysis}</span>
          <Separator className="math-rule" />
          <span className="math-vars">
            {meta.variables.map((v) => (
              <span key={v.symbol} className="math-var">
                <b>{v.symbol}</b> {v.meaning}
              </span>
            ))}
          </span>
          <Badge variant="gold" className="math-engine">{meta.engine}</Badge>
        </PopoverContent>
      </Popover>
    </span>
  );
}
