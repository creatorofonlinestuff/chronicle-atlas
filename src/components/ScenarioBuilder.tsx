import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  FileUp,
  MapPin,
  Shield,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import type { Scenario } from '../data/types';
import {
  MAX_PACK_CHARS,
  VICTORY_KINDS,
  decodeScenarioPack,
  encodeScenarioPack,
  scenarioPackMerkleRoot,
  scenarioPackSummary,
  type ScenarioPack,
  type VictoryKind,
} from '../sim/scenarioCodec';
import { Badge } from './ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { ScrollArea } from './ui/scroll-area';
import { Slider } from './ui/slider';
import { Tooltip, TooltipProvider } from './ui/tooltip';

interface ScenarioBuilderProps {
  scenario: Scenario;
  pack: ScenarioPack;
  onPack: (pack: ScenarioPack) => void;
  onClose: () => void;
}

const hubName = (scenario: Scenario, id: string) => scenario.hubs.find((hub) => hub.id === id)?.name ?? id;

export function ScenarioBuilder({ scenario, pack, onPack, onClose }: ScenarioBuilderProps) {
  const [importText, setImportText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const encoded = useMemo(() => {
    try {
      return { text: encodeScenarioPack(pack), error: null as string | null };
    } catch (err) {
      return { text: '', error: err instanceof Error ? err.message : String(err) };
    }
  }, [pack]);
  const root = useMemo(() => scenarioPackMerkleRoot(pack), [pack]);

  const updateForce = (hubId: string, patch: Partial<{ attacker: number; defender: number }>) => {
    onPack({
      ...pack,
      forces: pack.forces.map((force) => (force.hubId === hubId ? { ...force, ...patch } : force)),
    });
  };

  const updateDepot = (hubId: string, rations: number) => {
    onPack({
      ...pack,
      depots: pack.depots.map((depot) => (depot.hubId === hubId ? { ...depot, rations } : depot)),
    });
  };

  const copy = async () => {
    if (!navigator.clipboard) {
      setError('Clipboard is unavailable in this browser.');
      return;
    }
    try {
      await navigator.clipboard.writeText(encoded.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('Clipboard write was refused.');
    }
  };

  const load = () => {
    try {
      const decoded = decodeScenarioPack(importText.trim());
      onPack(decoded);
      setError(null);
      setImportText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <TooltipProvider>
      <aside className="drawer war-room dark-panel scenario-builder" aria-label="Campaign sandbox">
        <div className="drawer-head">
          <div>
            <p className="kicker">Campaign Sandbox · {scenario.era}</p>
            <h2>Scenario Pack Builder</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close campaign sandbox">
            <X size={13} strokeWidth={1.8} aria-hidden />
          </button>
        </div>

        <p className="drawer-intro">
          Allocate starting forces, place supply depots and set victory conditions. Packs are compressed with
          Elias-Fano indices and committed with a Merkle-DAG root before sharing.
        </p>

        <div className="builder-status">
          <Badge variant="gold">{scenarioPackSummary(pack)}</Badge>
          <Tooltip label="SHA-256 Merkle-DAG root over every pack field">
            <Badge variant="midnight">root {root.slice(0, 16)}</Badge>
          </Tooltip>
        </div>

        <Card className="builder-card">
          <CardHeader>
            <CardTitle>
              <Swords size={12} strokeWidth={1.8} aria-hidden /> Force allocations
            </CardTitle>
            <Badge variant="outline">{pack.forces.length} hubs</Badge>
          </CardHeader>
          <CardContent>
            <ScrollArea className="builder-scroll">
              {pack.forces.map((force) => (
                <div key={force.hubId} className="builder-row">
                  <span className="builder-name">{hubName(scenario, force.hubId)}</span>
                  <label className="builder-field">
                    <span>atk</span>
                    <input
                      type="number"
                      min={0}
                      className="text-input num"
                      aria-label={`Attacker force at ${hubName(scenario, force.hubId)}`}
                      value={force.attacker}
                      onChange={(event) => updateForce(force.hubId, { attacker: Math.max(0, Number(event.target.value) || 0) })}
                    />
                  </label>
                  <label className="builder-field">
                    <span>def</span>
                    <input
                      type="number"
                      min={0}
                      className="text-input num"
                      aria-label={`Defender force at ${hubName(scenario, force.hubId)}`}
                      value={force.defender}
                      onChange={(event) => updateForce(force.hubId, { defender: Math.max(0, Number(event.target.value) || 0) })}
                    />
                  </label>
                </div>
              ))}
            </ScrollArea>
          </CardContent>
        </Card>

        <Card className="builder-card">
          <CardHeader>
            <CardTitle>
              <Shield size={12} strokeWidth={1.8} aria-hidden /> Supply depots
            </CardTitle>
            <Badge variant="outline">{pack.depots.length} depots</Badge>
          </CardHeader>
          <CardContent>
            {pack.depots.length === 0 && <p className="muted small">No depots yet. Add one from the hub list.</p>}
            {pack.depots.map((depot) => (
              <div key={depot.hubId} className="builder-row">
                <span className="builder-name">
                  <MapPin size={9} strokeWidth={1.8} aria-hidden /> {hubName(scenario, depot.hubId)}
                </span>
                <label className="builder-field">
                  <span>rations</span>
                  <input
                    type="number"
                    min={0}
                    className="text-input num"
                    aria-label={`Rations at ${hubName(scenario, depot.hubId)}`}
                    value={depot.rations}
                    onChange={(event) => updateDepot(depot.hubId, Math.max(0, Number(event.target.value) || 0))}
                  />
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove depot at ${hubName(scenario, depot.hubId)}`}
                  onClick={() => onPack({ ...pack, depots: pack.depots.filter((entry) => entry.hubId !== depot.hubId) })}
                >
                  <X size={10} strokeWidth={1.9} aria-hidden />
                </button>
              </div>
            ))}
            <select
              className="select builder-add"
              aria-label="Add supply depot"
              value=""
              onChange={(event) => {
                const hubId = event.target.value;
                if (!hubId || pack.depots.some((depot) => depot.hubId === hubId)) return;
                onPack({ ...pack, depots: [...pack.depots, { hubId, rations: 20 }].sort((a, b) => a.hubId.localeCompare(b.hubId)) });
              }}
            >
              <option value="">Add a depot…</option>
              {scenario.hubs
                .filter((hub) => !pack.depots.some((depot) => depot.hubId === hub.id))
                .map((hub) => (
                  <option key={hub.id} value={hub.id}>
                    {hub.name}
                  </option>
                ))}
            </select>
          </CardContent>
        </Card>

        <Card className="builder-card">
          <CardHeader>
            <CardTitle>
              <Trophy size={12} strokeWidth={1.8} aria-hidden /> Victory conditions
            </CardTitle>
            <Badge variant="gold">{Math.round(pack.victory.threshold * 100)}%</Badge>
          </CardHeader>
          <CardContent>
            <div className="builder-row">
              <span className="builder-name">Condition</span>
              <select
                className="select"
                aria-label="Victory condition"
                value={pack.victory.kind}
                onChange={(event) => onPack({ ...pack, victory: { ...pack.victory, kind: event.target.value as VictoryKind } })}
              >
                {VICTORY_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </div>
            <label className="builder-field wide">
              <span>Threshold {Math.round(pack.victory.threshold * 100)}%</span>
              <Slider
                value={[pack.victory.threshold * 100]}
                min={5}
                max={100}
                step={1}
                aria-label="Victory threshold"
                onValueChange={([value]) => onPack({ ...pack, victory: { ...pack.victory, threshold: value / 100 } })}
              />
            </label>
            <label className="builder-field wide">
              <span>Horizon {pack.victory.decades} decades</span>
              <Slider
                value={[pack.victory.decades]}
                min={1}
                max={20}
                step={1}
                aria-label="Victory horizon"
                onValueChange={([value]) => onPack({ ...pack, victory: { ...pack.victory, decades: value } })}
              />
            </label>
          </CardContent>
        </Card>

        <Card className="builder-card">
          <CardHeader>
            <CardTitle>
              <FileDown size={12} strokeWidth={1.8} aria-hidden /> Share pack
            </CardTitle>
            <Badge variant={encoded.text.length > MAX_PACK_CHARS * 0.8 ? 'gold' : 'pos'}>
              {encoded.text.length} / {MAX_PACK_CHARS} chars
            </Badge>
          </CardHeader>
          <CardContent>
            {encoded.error ? (
              <p className="builder-error">{encoded.error}</p>
            ) : (
              <textarea className="text-input builder-code num" readOnly aria-label="Encoded scenario pack" value={encoded.text} rows={4} />
            )}
            <div className="builder-actions">
              <button type="button" className="secondary-button" onClick={copy} disabled={!encoded.text}>
                {copied ? <Check size={12} strokeWidth={1.9} aria-hidden /> : <Copy size={12} strokeWidth={1.8} aria-hidden />}
                {copied ? 'Copied' : 'Copy code'}
              </button>
            </div>
            <textarea
              className="text-input builder-code num"
              aria-label="Import scenario pack"
              placeholder="Paste a scenario pack code…"
              value={importText}
              rows={3}
              onChange={(event) => setImportText(event.target.value)}
            />
            <div className="builder-actions">
              <button type="button" className="secondary-button" onClick={load} disabled={!importText.trim()}>
                <FileUp size={12} strokeWidth={1.8} aria-hidden /> Load pack
              </button>
            </div>
            {error && <p className="builder-error">{error}</p>}
          </CardContent>
        </Card>

        <footer className="drawer-foot spread">
          <span className="muted small">Packs stay in this browser.</span>
          <Badge variant="outline">seed {pack.seed}</Badge>
        </footer>
      </aside>
    </TooltipProvider>
  );
}
