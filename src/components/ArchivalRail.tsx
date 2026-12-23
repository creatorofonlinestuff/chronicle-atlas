import type { LucideIcon } from 'lucide-react';
import { BookOpen, Hourglass, Library, ScrollText, Share2, Sigma, Swords, Volume2, VolumeX, Zap } from 'lucide-react';
import { Tooltip, TooltipProvider } from './ui/tooltip';

export type RailId = 'era' | 'cases' | 'models' | 'shocks' | 'war' | 'sources';

interface RailItem {
  id: RailId;
  label: string;
  short: string;
  icon: LucideIcon;
  badge?: string;
}

interface ArchivalRailProps {
  active: RailId | null;
  onOpen: (id: RailId) => void;
  onLibrary: () => void;
  onShare: () => void;
  sound: boolean;
  onSound: () => void;
  shockCount: number;
  caseCount: number;
}

export function ArchivalRail(props: ArchivalRailProps) {
  const items: RailItem[] = [
    { id: 'era', label: 'Era & Timeline', short: 'Era', icon: Hourglass },
    { id: 'cases', label: 'Thirty Case Studies', short: 'Cases', icon: BookOpen, badge: String(props.caseCount) },
    { id: 'models', label: '34-Model Lens', short: 'Models', icon: Sigma },
    { id: 'shocks', label: 'Shock Injector', short: 'Shocks', icon: Zap, badge: props.shockCount > 0 ? String(props.shockCount) : undefined },
    { id: 'war', label: 'War Room & Oracle', short: 'War Room', icon: Swords },
    { id: 'sources', label: 'Source Analyzers', short: 'Sources', icon: ScrollText },
  ];

  return (
    <TooltipProvider>
      <nav className="archival-rail" aria-label="Archival command rail">
        <span className="rail-crest" aria-hidden>◈</span>
        {items.map((item) => {
          const Icon = item.icon;
          const active = props.active === item.id;
          return (
            <Tooltip key={item.id} label={item.label} side="right">
              <button
                type="button"
                className={`rail-item ${active ? 'active' : ''}`}
                aria-pressed={active}
                onClick={() => props.onOpen(item.id)}
              >
                <Icon size={16} strokeWidth={1.6} aria-hidden />
                <span className="rail-label">{item.short}</span>
                {item.badge && <span className="rail-badge num">{item.badge}</span>}
                {/* The visible abbreviation names the control; the full label
                    is appended for screen readers without overriding it. */}
                <span className="sr-only">{item.label}</span>
              </button>
            </Tooltip>
          );
        })}
        <span className="rail-rule" aria-hidden />
        <Tooltip label="Timeline library" side="right">
          <button type="button" className="rail-utility" aria-label="Library" onClick={props.onLibrary}>
            <Library size={13} strokeWidth={1.7} aria-hidden />
          </button>
        </Tooltip>
        <Tooltip label="Copy share link" side="right">
          <button type="button" className="rail-utility" aria-label="Share" onClick={props.onShare}>
            <Share2 size={13} strokeWidth={1.7} aria-hidden />
          </button>
        </Tooltip>
        <Tooltip label={props.sound ? 'Mute procedural audio' : 'Enable procedural audio'} side="right">
          <button
            type="button"
            className={`rail-utility ${props.sound ? 'active' : ''}`}
            aria-label={props.sound ? 'Mute procedural audio' : 'Enable procedural audio'}
            aria-pressed={props.sound}
            onClick={props.onSound}
          >
            {props.sound ? <Volume2 size={13} strokeWidth={1.7} aria-hidden /> : <VolumeX size={13} strokeWidth={1.7} aria-hidden />}
          </button>
        </Tooltip>
      </nav>
    </TooltipProvider>
  );
}
