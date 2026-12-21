import { useRef, useState, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ResizablePanelsProps {
  first: ReactNode;
  second: ReactNode;
  initial?: number;
  min?: number;
  max?: number;
  className?: string;
  label?: string;
}

/**
 * Two-pane horizontal splitter with pointer capture and keyboard control.
 * A dependency-free stand-in for the shadcn Resizable primitive.
 */
export function ResizablePanels({
  first,
  second,
  initial = 50,
  min = 20,
  max = 80,
  className,
  label = 'Resize panes',
}: ResizablePanelsProps) {
  const [split, setSplit] = useState(initial);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  const move = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    setSplit(clamp(((clientX - rect.left) / rect.width) * 100));
  };

  return (
    <div className={cn('ui-resizable', className)} ref={containerRef}>
      <div className="ui-resizable-pane" style={{ flexBasis: `${split}%` }}>
        {first}
      </div>
      <button
        type="button"
        className={cn('ui-resizable-handle', dragging && 'dragging')}
        role="separator"
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(split)}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
        }}
        onPointerMove={(event) => {
          if (dragging) move(event.clientX);
        }}
        onPointerUp={(event) => {
          setDragging(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') setSplit((value) => clamp(value - 4));
          if (event.key === 'ArrowRight') setSplit((value) => clamp(value + 4));
        }}
      >
        <GripVertical size={11} strokeWidth={1.9} aria-hidden />
      </button>
      <div className="ui-resizable-pane" style={{ flexBasis: `${100 - split}%` }}>
        {second}
      </div>
    </div>
  );
}
