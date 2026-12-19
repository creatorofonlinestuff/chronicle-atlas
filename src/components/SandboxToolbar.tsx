import type { CorridorMode } from '../data/types';
import type { SandboxMode } from './MapWorkspace';

interface SandboxToolbarProps {
  mode: SandboxMode;
  corridorMode: CorridorMode;
  pendingHubName?: string;
  hubCount: number;
  corridorCount: number;
  onMode: (mode: SandboxMode) => void;
  onCorridorMode: (mode: CorridorMode) => void;
  onCancel: () => void;
}

const MODES: CorridorMode[] = ['road', 'rail', 'river', 'canal'];

export function SandboxToolbar(props: SandboxToolbarProps) {
  return (
    <div className="sandbox-toolbar" role="toolbar" aria-label="Sandbox tools">
      <div className="sandbox-row">
        <span className="sandbox-title">Sandbox</span>
        <button
          type="button"
          className={`chip ${props.mode === 'add-hub' ? 'active' : ''}`}
          onClick={() => props.onMode(props.mode === 'add-hub' ? 'idle' : 'add-hub')}
        >
          + Hub
        </button>
        <button
          type="button"
          className={`chip ${props.mode === 'draw-corridor' ? 'active' : ''}`}
          onClick={() => props.onMode(props.mode === 'draw-corridor' ? 'idle' : 'draw-corridor')}
        >
          ⟋ Corridor
        </button>
        {props.mode !== 'idle' && (
          <button type="button" className="chip ghost" onClick={props.onCancel}>
            Cancel
          </button>
        )}
      </div>
      {props.mode === 'draw-corridor' && (
        <div className="sandbox-row">
          <span className="sandbox-label">Mode</span>
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              className={`chip small ${props.corridorMode === m ? 'active' : ''}`}
              onClick={() => props.onCorridorMode(m)}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      <div className="sandbox-hint">
        {props.mode === 'add-hub' && 'Click anywhere on the map to found a new hub.'}
        {props.mode === 'draw-corridor' &&
          (props.pendingHubName
            ? `${props.pendingHubName} selected. Click a second hub to connect.`
            : 'Click the first hub to start a corridor.')}
        {props.mode === 'idle' && `${props.hubCount} hubs · ${props.corridorCount} corridors in your sandbox.`}
      </div>
    </div>
  );
}
