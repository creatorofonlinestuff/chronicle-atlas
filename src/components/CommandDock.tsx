import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown, ChevronUp, FlaskConical, Share2, Volume2, VolumeX } from 'lucide-react';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import { Tooltip, TooltipProvider } from './ui/tooltip';
import { cn } from '../lib/utils';

export interface DockItem {
  id: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  active?: boolean;
  badge?: string;
}

export interface StudioItem {
  id: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}

interface CommandDockProps {
  items: DockItem[];
  studioItems: StudioItem[];
  studioOpen: boolean;
  onStudioOpen: (open: boolean) => void;
  sound: boolean;
  onSound: () => void;
  onShare: () => void;
  collapsed: boolean;
  onCollapsed: (collapsed: boolean) => void;
  modelCount: number;
  hidden?: boolean;
}

export function CommandDock({
  items,
  studioItems,
  studioOpen,
  onStudioOpen,
  sound,
  onSound,
  onShare,
  collapsed,
  onCollapsed,
  modelCount,
  hidden,
}: CommandDockProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  return (
    <TooltipProvider>
      <nav
        className={cn('command-dock', collapsed && 'is-collapsed', hidden && 'dock-underlay')}
        aria-label="Chronicle command dock"
      >
        <button
          type="button"
          className="dock-collapse"
          aria-label={collapsed ? 'Expand command dock' : 'Collapse command dock'}
          aria-expanded={!collapsed}
          onClick={() => onCollapsed(!collapsed)}
        >
          {collapsed ? <ChevronUp size={13} strokeWidth={1.8} /> : <ChevronDown size={13} strokeWidth={1.8} />}
        </button>
        <div className="dock-items">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <Tooltip key={item.id} label={item.label}>
                <button
                  type="button"
                  className={cn('dock-button', item.active && 'active')}
                  aria-label={item.label}
                  aria-pressed={item.active}
                  onClick={item.onClick}
                >
                  <Icon size={15} strokeWidth={1.7} aria-hidden />
                  <span className="dock-label">{item.label}</span>
                  {item.badge && <span className="dock-badge num">{item.badge}</span>}
                </button>
              </Tooltip>
            );
          })}
          <div className="studio-menu dock-studio" ref={menuRef}>
            <Tooltip label="Analytical studios">
              <button
                type="button"
                className={cn('dock-button', studioOpen && 'active')}
                aria-label="Studio"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => {
                  const next = !menuOpen;
                  setMenuOpen(next);
                  onStudioOpen(next);
                }}
              >
                <FlaskConical size={15} strokeWidth={1.7} aria-hidden />
                <span className="dock-label">Studio</span>
              </button>
            </Tooltip>
            {menuOpen && (
              <div className="studio-popover dock-studio-popover" role="menu" aria-label="Analytical studios">
                <p className="kicker">Studios</p>
                {studioItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        item.onSelect();
                        setMenuOpen(false);
                        onStudioOpen(false);
                      }}
                    >
                      <Icon size={13} strokeWidth={1.7} aria-hidden />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <Separator orientation="vertical" className="dock-rule" />
        <div className="dock-meta">
          <Badge variant="midnight" className="dock-count num">
            {modelCount} models
          </Badge>
          <Tooltip label="Copy share link">
            <button type="button" className="dock-icon" aria-label="Share" onClick={onShare}>
              <Share2 size={13} strokeWidth={1.7} aria-hidden />
            </button>
          </Tooltip>
          <Tooltip label={sound ? 'Mute procedural audio' : 'Enable procedural audio'}>
            <button
              type="button"
              className={cn('dock-icon', sound && 'active')}
              aria-label={sound ? 'Mute procedural audio' : 'Enable procedural audio'}
              aria-pressed={sound}
              onClick={onSound}
            >
              {sound ? <Volume2 size={13} strokeWidth={1.7} aria-hidden /> : <VolumeX size={13} strokeWidth={1.7} aria-hidden />}
            </button>
          </Tooltip>
        </div>
      </nav>
    </TooltipProvider>
  );
}
