import { useMemo, useState } from 'react';
import { Compass, SearchX } from 'lucide-react';
import { ALL_MODELS, MODEL_BY_ID_ALL, evaluateAllModels, type ModelResult } from '../sim/modelIndex';
import type { DecisionChoice, Gauge, Scenario, SimState } from '../data/types';
import type { Monsoon } from '../sim/econ';
import { Badge } from './ui/badge';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from './ui/command';
import { Sheet, SheetContent } from './ui/sheet';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { MathInspector } from './MathInspector';
import { Separator } from './ui/separator';

interface ModelsSheetProps {
  open: boolean;
  onClose: () => void;
  year: number;
  scenario: Scenario;
  sim: SimState;
  ghostSim: SimState | null;
  path: DecisionChoice[];
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
}

type GroupFilter = 'all' | 'Go' | 'Python' | 'TypeScript';

const GROUPS: { id: GroupFilter; label: string }[] = [
  { id: 'all', label: 'All 34' },
  { id: 'Go', label: 'Go' },
  { id: 'Python', label: 'Python' },
  { id: 'TypeScript', label: 'TypeScript' },
];

export function ModelsSheet({ open, onClose, year, scenario, sim, ghostSim, path, monsoon, dams, gauge }: ModelsSheetProps) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GroupFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // The 34-model registry is only evaluated while this sheet is mounted.
  const models: ModelResult[] = useMemo(
    () =>
      evaluateAllModels({
        scenario,
        year,
        sim,
        ghost: ghostSim ?? sim,
        path,
        monsoon,
        dams,
        gauge,
      }),
    [scenario, year, sim, ghostSim, path, monsoon, dams, gauge],
  );

  const registry = useMemo(() => [...ALL_MODELS].sort((a, b) => a.number - b.number), []);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return registry.filter((m) => {
      if (group !== 'all' && m.group !== group) return false;
      if (!q) return true;
      return `${m.name} ${m.short} ${m.group} ${m.engine} ${m.equation}`.toLowerCase().includes(q);
    });
  }, [registry, query, group]);

  const selectedMeta = MODEL_BY_ID_ALL[selectedId ?? filtered[0]?.id ?? ''];
  const selectedResult = selectedMeta ? models.find((m) => m.id === selectedMeta.id) : undefined;

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent
        side="right"
        className="models-sheet dark-panel"
        kicker={`The Observatory · ${year}`}
        title="34 Mathematical Models"
        description="Every engine in the Atlas: Go, Python and TypeScript mirrors evaluated against this branch."
      >
        <Tabs value={group} onValueChange={(value) => setGroup(value as GroupFilter)} className="models-tabs">
          <TabsList aria-label="Model engine group">
            {GROUPS.map((g) => (
              <TabsTrigger key={g.id} value={g.id}>
                {g.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <Command shouldFilter={false} className="model-command">
          <CommandInput
            placeholder="Search by model, engine or equation…"
            value={query}
            onValueChange={setQuery}
            aria-label="Search models"
          />
          <CommandList>
            <CommandEmpty>
              <SearchX size={14} strokeWidth={1.6} aria-hidden /> No model matches that reading.
            </CommandEmpty>
            <CommandGroup heading={`${filtered.length} in the registry`}>
              {filtered.map((meta) => (
                <CommandItem
                  key={meta.id}
                  value={`${meta.short} ${meta.name} ${meta.group}`}
                  onSelect={() => setSelectedId(meta.id)}
                  className="model-index-row"
                  aria-current={selectedMeta?.id === meta.id}
                >
                  <span className="model-number">{String(meta.number).padStart(2, '0')}</span>
                  <span className="model-index-name">{meta.short}</span>
                  <Badge variant={meta.group === 'Go' ? 'gold' : meta.group === 'Python' ? 'pos' : 'default'}>
                    {meta.group}
                  </Badge>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>

        {selectedMeta && (
          <section className="model-focus" aria-label={`${selectedMeta.name} details`}>
            <header className="model-focus-head">
              <div>
                <p className="kicker">Model {String(selectedMeta.number).padStart(2, '0')} · {selectedMeta.group}</p>
                <h3>{selectedMeta.name}</h3>
              </div>
              <MathInspector modelId={selectedMeta.id} />
            </header>
            <Separator />
            {selectedResult ? (
              <div className="model-focus-value">
                <span className="model-value num">{selectedResult.display}</span>
                <span className="model-unit">{selectedResult.unit}</span>
                <p className="muted small">{selectedResult.detail}</p>
              </div>
            ) : (
              <p className="muted small">This model has no reading on the current branch ledger.</p>
            )}
            <p className="model-focus-analysis">{selectedMeta.analysis}</p>
            <div className="model-focus-vars">
              {selectedMeta.variables.map((v) => (
                <span key={v.symbol} className="math-var">
                  <b>{v.symbol}</b> {v.meaning}
                </span>
              ))}
            </div>
            <footer className="model-focus-foot">
              <Badge variant="gold">{selectedMeta.engine}</Badge>
              <span className="muted small"><Compass size={11} strokeWidth={1.7} aria-hidden /> Equation opens in the popover, never on the map.</span>
            </footer>
          </section>
        )}
      </SheetContent>
    </Sheet>
  );
}
