import { useEffect, useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Brain,
  Coins,
  GitBranch,
  Handshake,
  Hourglass,
  Landmark,
  Map as MapIcon,
  Radar,
  RotateCcw,
  Ship,
  Swords,
  Truck,
  Wheat,
  X,
} from 'lucide-react';
import type { Scenario } from '../data/types';
import {
  LANCHESTER_EQUATIONS,
  battlefieldFromHubs,
  solveLanchester,
} from '../sim/lanchesterPde';
import {
  RECON_EQUATIONS,
  RECON_ACTIONS,
  reconReadout,
  type ReconActionId,
  type ReconSession,
} from '../sim/reconKalman';
import {
  SUPPLY_EQUATIONS,
  hubLabel,
  supplyInterdictionReport,
  supplyProblemFromScenario,
  supplyReport,
} from '../sim/supplyTransport';
import { eraCampaignForScenario, eraSupplyOptions } from '../sim/eraCampaigns';
import {
  BARGAINING_EQUATIONS,
  bargainingLeverage,
  defaultTreatyTerms,
  solveDiplomacyBargaining,
} from '../sim/diplomacyBargaining';
import { mctsCommand, type CommanderReport } from '../sim/gameTheoryAi';
import {
  IS_MCTS_EQUATIONS,
  treatyReport,
  type TreatyReport,
} from '../sim/informationSetMcts';
import { PARTICLE_EQUATIONS, type ParticleReadout } from '../sim/particleFilter';
import { buildStrategyTimeline, forkWhatIf } from '../sim/strategyTimeline';
import { seedFromKey, type TimelineDiff } from '../sim/merkleTimeline';
import {
  MAX_POLICY_LEVEL,
  POLICY_LEVERS,
  STRATEGY_EQUATIONS,
  policyCount,
  strategyEquilibriumNote,
  type PolicyLever,
  type StrategyState,
} from '../sim/strategy';
import { Sparkline } from './Sparkline';
import { Badge } from './ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { ResizablePanels } from './ui/resizable';
import { ScrollArea } from './ui/scroll-area';
import { Slider } from './ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Tooltip, TooltipProvider } from './ui/tooltip';

const LEVER_ICON: Record<PolicyLever, LucideIcon> = {
  tariff: Landmark,
  naval: Ship,
  granary: Wheat,
  debasement: Coins,
  alliance: Handshake,
};

interface GrandStrategyProps {
  scenario: Scenario;
  state: StrategyState;
  recon: ReconSession;
  fog: ParticleReadout;
  onRecon: (action: ReconActionId) => void;
  onOpenBuilder: () => void;
  onAdvance: (policy: PolicyLever | null) => void;
  onReset: () => void;
  onClose: () => void;
}

const pct = (value: number) => `${Math.round(value * 100)}%`;
const shortHash = (hash: string | null) => (hash ? hash.slice(0, 10) : 'genesis');
const signed = (value: number, digits = 2) => `${value > 0 ? '+' : ''}${value.toFixed(digits)}`;

export function GrandStrategy({
  scenario,
  state,
  recon,
  fog,
  onRecon,
  onOpenBuilder,
  onAdvance,
  onReset,
  onClose,
}: GrandStrategyProps) {
  // Supply is only needed inside this sheet, so the transport engine and era
  // options load with it rather than in the initial shell.
  const supply = useMemo(() => {
    const era = eraCampaignForScenario(scenario.id);
    return supplyReport(scenario, era ? eraSupplyOptions(era) : {});
  }, [scenario]);
  const [pending, setPending] = useState<PolicyLever | null>(null);
  const [lambda, setLambda] = useState(2.4);
  const [report, setReport] = useState<CommanderReport | null>(null);
  const [treatyAi, setTreatyAi] = useState<TreatyReport | null>(null);
  const [interdictionBudget, setInterdictionBudget] = useState(2);
  const [fork, setFork] = useState<{ head: string; diff: TimelineDiff } | null>(null);
  useEffect(() => {
    setPending(null);
    setTreatyAi(null);
  }, [state.turn]);
  useEffect(() => {
    setFork(null);
  }, [state.history.length]);

  const last = state.history[state.history.length - 1];
  const trade = last?.trade ?? state.ecology.trade;
  const predation = last?.predation ?? state.ecology.predation;
  const prosperity = last?.prosperity ?? 50;
  const pendingName = POLICY_LEVERS.find((lever) => lever.id === pending)?.name;
  const hubName = (id: string) => scenario.hubs.find((hub) => hub.id === id)?.name ?? id;

  const battlefield = useMemo(
    () => battlefieldFromHubs(scenario.hubs, 8, 8, 140 * (eraCampaignForScenario(scenario.id)?.terrainFriction.road ?? 1)),
    [scenario.hubs, scenario.id],
  );
  const attrition = useMemo(() => {
    const cells = battlefield.rows * battlefield.cols;
    const source = new Float64Array(cells).fill(0.06 + state.policies.granary * 0.03);
    return solveLanchester(battlefield, {
      steps: 48,
      dt: 1,
      attackerEfficiency: 0.022 + state.policies.naval * 0.004,
      defenderEfficiency: 0.02 + state.policies.tariff * 0.003,
      supplyDiffusion: 9,
      supplySource: source,
      attackerSupplyDraw: 0.003,
      defenderSupplyDraw: 0.003,
    });
  }, [battlefield, state.policies]);
  const attritionLast = attrition.frames[attrition.frames.length - 1];
  const supplyInitial = battlefield.supply.reduce((sum, value) => sum + value, 0);
  const supplyShare = Math.min(1, attritionLast.supply / Math.max(1e-6, supplyInitial));
  const forceShare = attritionLast.attacker / Math.max(1e-6, attritionLast.attacker + attritionLast.defender);
  const massOk = Math.abs(attrition.invariants.massError) < 1e-6;

  const mainTimeline = useMemo(() => buildStrategyTimeline(state.history, 'main'), [state.history]);

  const commander = () => {
    setReport(
      mctsCommand(state, scenario, {
        simulations: 32,
        horizon: 3,
        lambda,
        fog: 0.6,
        seed: `${state.scenarioId}:${state.turn}:${lambda.toFixed(2)}`,
      }),
    );
  };

  const runFork = () => {
    const result = forkWhatIf(
      mainTimeline.timeline,
      mainTimeline.tip,
      seedFromKey(`${state.scenarioId}:${state.turn}`),
      3,
      scenario.startYear,
    );
    setFork({ head: result.head, diff: result.diff });
  };

  const qreEntries = Object.entries(report?.qre ?? {}) as [PolicyLever | 'hold', number][];
  const reconState = reconReadout(recon);
  const meanCost =
    supply.result.sectorCost.filter((value) => value > 0).reduce((sum, value) => sum + value, 0) /
    Math.max(1, supply.result.sectorCost.filter((value) => value > 0).length);
  const leverage = useMemo(() => bargainingLeverage({ lanchester: attrition, supply }), [attrition, supply]);
  const treaty = useMemo(() => {
    const sourceFactions =
      scenario.factions.length >= 2
        ? scenario.factions
        : [
            { id: 'court', name: 'The Court', color: '#6B1D2F', neighbors: [] as string[] },
            { id: 'frontier', name: 'The Frontier', color: '#B45309', neighbors: [] as string[] },
          ];
    const delivered = supply.result.colSums.reduce((sum, value) => sum + value, 0);
    const strengths = sourceFactions.map((faction, index) => ({
      id: faction.id,
      name: faction.name,
      military: Math.max(1, (attritionLast.attacker + attritionLast.defender) * (0.5 + 0.2 * index)),
      supply: Math.min(1, delivered / Math.max(1, supply.result.totalDemand)),
      casualties: index === 0 ? attrition.invariants.attackerLosses : attrition.invariants.defenderLosses,
      resolve: Math.max(0.05, 1 - state.psi),
      wealth: 40 + index * 12,
    }));
    return solveDiplomacyBargaining({
      factions: strengths,
      terms: defaultTreatyTerms(strengths),
      leverage,
      method: 'kalai-smorodinsky',
    });
  }, [scenario.factions, attritionLast, attrition, supply, leverage, state.psi]);

  const interdiction = useMemo(() => {
    const { problem, depotIds, sectorIds } = supplyProblemFromScenario(scenario);
    return supplyInterdictionReport(
      scenario,
      depotIds,
      sectorIds,
      problem.supply,
      problem.demand,
      interdictionBudget,
      1600,
    );
  }, [scenario, interdictionBudget]);

  const consultInformationSets = () => {
    setTreatyAi(
      treatyReport({
        simulations: 160,
        horizon: 3,
        seed: `${state.scenarioId}:${state.turn}:is-mcts`,
      }),
    );
  };

  return (
    <TooltipProvider>
      <aside className="drawer war-room grand-strategy dark-panel" aria-label="Grand strategy">
        <div className="drawer-head">
          <div>
            <p className="kicker">The Long Game · {state.year}</p>
            <h2>Grand Strategy Turn Engine</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close grand strategy">
            <X size={13} strokeWidth={1.8} aria-hidden />
          </button>
        </div>

        <div className="strategy-status">
          <Badge variant="gold">
            <Hourglass size={10} strokeWidth={1.9} aria-hidden /> Decade {state.turn + 1}
          </Badge>
          <span className="muted small">
            {policyCount(state.policies)} enactment{policyCount(state.policies) === 1 ? '' : 's'} · {scenario.era}
          </span>
        </div>

        <div className="strategy-metrics">
          <div className="strategy-metric">
            <span className="stat-label">Trade ecology</span>
            <span className="stat-value">{trade.toFixed(1)}</span>
          </div>
          <div className="strategy-metric">
            <span className="stat-label">Raider pressure</span>
            <span className="stat-value">{predation.toFixed(1)}</span>
          </div>
          <div className="strategy-metric">
            <span className="stat-label">Turchin PSI</span>
            <span className="stat-value">{pct(state.psi)}</span>
          </div>
          <div className="strategy-metric">
            <span className="stat-label">Prosperity</span>
            <span className="stat-value">{prosperity}</span>
          </div>
        </div>

        <div className="strategy-models">
          <div className="strategy-model">
            <h3>Lotka–Volterra trade</h3>
            <code>{STRATEGY_EQUATIONS.lotkaVolterra}</code>
            <p className="muted small">Merchant capital hunts and is hunted by raider pressure.</p>
          </div>
          <div className="strategy-model">
            <h3>Turchin PSI</h3>
            <code>{STRATEGY_EQUATIONS.turchin}</code>
            <p className="muted small">Elite overproduction and immiseration accumulate; subsidies relieve them.</p>
          </div>
          <div className="strategy-model">
            <h3>Sinkhorn flow</h3>
            <code>{STRATEGY_EQUATIONS.sinkhorn}</code>
            <p className="muted small">Entropic optimal transport reallocates trade across the hub network.</p>
          </div>
        </div>

        <h3 className="section-title">Policy Levers</h3>
        <div className="strategy-levers" role="group" aria-label="Policy levers">
          {POLICY_LEVERS.map((lever) => {
            const Icon = LEVER_ICON[lever.id];
            const level = state.policies[lever.id];
            return (
              <Tooltip key={lever.id} label={`${lever.description} (${lever.effect})`}>
                <button
                  type="button"
                  className={`strategy-lever ${pending === lever.id ? 'active' : ''}`}
                  aria-pressed={pending === lever.id}
                  aria-label={lever.name}
                  onClick={() => setPending((current) => (current === lever.id ? null : lever.id))}
                >
                  <Icon size={14} strokeWidth={1.7} aria-hidden />
                  <span className="lever-name">{lever.short}</span>
                  <span className="lever-pips" aria-hidden>
                    {Array.from({ length: MAX_POLICY_LEVEL }).map((_, index) => (
                      <i key={index} className={index < level ? 'filled' : ''} />
                    ))}
                  </span>
                </button>
              </Tooltip>
            );
          })}
        </div>

        <button
          type="button"
          className="primary-button strategy-advance"
          disabled={state.done}
          onClick={() => {
            onAdvance(pending);
            setPending(null);
          }}
        >
          {state.done ? 'Horizon reached' : `Advance decade${pendingName ? ` · ${pendingName}` : ''}`}
          <ArrowRight size={13} strokeWidth={1.9} aria-hidden />
        </button>

        <p className="strategy-reading muted small">{strategyEquilibriumNote(state)}</p>

        {state.history.length >= 2 && (
          <div className="spark-block">
            <div className="spark-head">
              <h3>Trade & stress</h3>
              <span className="legend">
                <i className="swatch gold" /> trade <i className="swatch burgundy" /> PSI
              </span>
            </div>
            <Sparkline
              ariaLabel="Trade ecology and political stress across decades"
              series={[
                { values: state.history.map((turn) => turn.trade), color: '#E5A93C' },
                { values: state.history.map((turn) => turn.psi * 100), color: '#B45309' },
              ]}
            />
          </div>
        )}

        <Tabs defaultValue="attrition" className="strategy-tabs">
          <TabsList aria-label="Strategy analysis">
            <TabsTrigger value="attrition">Attrition</TabsTrigger>
            <TabsTrigger value="commander">Commander</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="logistics">Logistics</TabsTrigger>
          </TabsList>

          <TabsContent value="attrition">
            <Card className="strategy-card">
              <CardHeader>
                <CardTitle>
                  <Swords size={12} strokeWidth={1.8} aria-hidden /> Lanchester field
                </CardTitle>
                <Badge variant={attrition.clamped ? 'gold' : 'pos'}>
                  Δt {attrition.dtUsed.toFixed(2)} · CFL {attrition.cfl.binding}
                </Badge>
              </CardHeader>
              <CardContent>
                <div className="strategy-gauges">
                  <div className="strategy-gauge">
                    <span className="stat-label">Supply state</span>
                    <div className="meter">
                      <div className="meter-fill gold" style={{ width: `${supplyShare * 100}%` }} />
                    </div>
                    <span className="num small">{pct(supplyShare)}</span>
                  </div>
                  <div className="strategy-gauge">
                    <span className="stat-label">Attacker share</span>
                    <div className="meter">
                      <div className="meter-fill burgundy" style={{ width: `${forceShare * 100}%` }} />
                    </div>
                    <span className="num small">{pct(forceShare)}</span>
                  </div>
                </div>
                <Sparkline
                  ariaLabel="Attrition curves for attacker and defender"
                  series={[
                    { values: attrition.frames.map((frame) => frame.attacker), color: '#E5A93C' },
                    { values: attrition.frames.map((frame) => frame.defender), color: '#B45309' },
                  ]}
                />
                <div className="strategy-invariants">
                  <Badge variant={massOk ? 'pos' : 'neg'}>mass error {attrition.invariants.massError.toExponential(1)}</Badge>
                  <Badge variant={attrition.invariants.minForce >= 0 ? 'pos' : 'neg'}>min force ≥ 0</Badge>
                  <Badge variant="outline">{attrition.steps} steps</Badge>
                </div>
                <p className="muted small">
                  <code>{LANCHESTER_EQUATIONS.square}</code> · <code>{LANCHESTER_EQUATIONS.supply}</code> · CFL{' '}
                  <code>{LANCHESTER_EQUATIONS.cfl}</code>
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="commander">
            <Card className="strategy-card">
              <CardHeader>
                <CardTitle>
                  <Brain size={12} strokeWidth={1.8} aria-hidden /> QRE + MCTS commander
                </CardTitle>
                {report && (
                  <Tooltip label={report.postureMeta.description}>
                    <Badge variant={report.postureMeta.tone}>{report.postureMeta.label}</Badge>
                  </Tooltip>
                )}
              </CardHeader>
              <CardContent>
                <label className="strategy-slider">
                  <span className="stat-label">
                    Bounded rationality λ = {lambda.toFixed(1)}
                  </span>
                  <Slider
                    value={[lambda]}
                    min={0.2}
                    max={6}
                    step={0.1}
                    aria-label="Bounded rationality lambda"
                    onValueChange={([value]) => setLambda(value)}
                  />
                </label>
                <button type="button" className="secondary-button" onClick={commander}>
                  <Brain size={12} strokeWidth={1.8} aria-hidden /> Consult commander
                </button>
                {report ? (
                  <>
                    <div className="strategy-qre">
                      {qreEntries.map(([key, probability]) => (
                        <div key={key} className="strategy-qre-row">
                          <span className="stat-label">{key}</span>
                          <div className="meter thin">
                            <div className="meter-fill gold" style={{ width: `${probability * 100}%` }} />
                          </div>
                          <span className="num small">{pct(probability)}</span>
                        </div>
                      ))}
                    </div>
                    <ScrollArea className="strategy-mcts">
                      <ol>
                        {[...report.moves]
                          .sort((a, b) => b.visits - a.visits)
                          .map((move) => (
                            <li key={move.key}>
                              <span className="num">{move.key}</span>
                              <span className="muted small">
                                {move.visits} visits · {move.meanValue.toFixed(2)}
                              </span>
                              <button
                                type="button"
                                className="chip tiny"
                                onClick={() => setPending(move.policy)}
                              >
                                Adopt
                              </button>
                            </li>
                          ))}
                      </ol>
                    </ScrollArea>
                    <p className="muted small">
                      {report.simulations} simulations · {report.nodes} nodes · fog σ {report.fog.toFixed(2)} · seed{' '}
                      {report.seedLabel}
                    </p>
                  </>
                ) : (
                  <p className="muted small">
                    The commander samples decades under fog of war and returns a bounded-rational posture.
                  </p>
                )}
                <button type="button" className="secondary-button" onClick={consultInformationSets}>
                  <GitBranch size={12} strokeWidth={1.8} aria-hidden /> Run IS-MCTS
                </button>
                {treatyAi && (
                  <div className="strategy-ismcts">
                    <p className="stat-label">
                      Information-set search · {treatyAi.simulations} simulations · {treatyAi.infoSets} info sets
                    </p>
                    <div className="strategy-invariants">
                      <Badge variant="gold">{treatyAi.recommendedLabel}</Badge>
                      {treatyAi.actions.slice(0, 3).map((move) => (
                        <Badge key={move.key} variant="outline">
                          {move.key} {move.visits} · {move.meanValue.toFixed(2)}
                        </Badge>
                      ))}
                    </div>
                    <p className="muted small">
                      {treatyAi.worlds.length} hidden worlds · KS utility {treatyAi.meanValue.toFixed(2)} ·{' '}
                      <code>{IS_MCTS_EQUATIONS.kalai}</code>
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="timeline">
            <Card className="strategy-card">
              <CardHeader>
                <CardTitle>
                  <GitBranch size={12} strokeWidth={1.8} aria-hidden /> Merkle branch
                </CardTitle>
                <Badge variant="midnight">{shortHash(mainTimeline.tip)}</Badge>
              </CardHeader>
              <CardContent>
                <ResizablePanels
                  label="Resize Merkle panes"
                  first={
                    <ScrollArea className="strategy-merkle-list">
                      <ol>
                        {mainTimeline.timeline.pathTo(mainTimeline.tip).map((node) => (
                          <li key={node.id}>
                            <span className="num muted small">{node.depth.toString().padStart(2, '0')}</span>
                            <span>{node.delta?.year ?? 0}</span>
                            <Badge variant="outline">{node.delta?.policy ?? 'genesis'}</Badge>
                            <code>{shortHash(node.id)}</code>
                          </li>
                        ))}
                      </ol>
                    </ScrollArea>
                  }
                  second={
                    <div className="strategy-merkle-diff">
                      {fork ? (
                        <>
                          <p className="stat-label">
                            Common ancestor <code>{shortHash(fork.diff.commonAncestor)}</code>
                          </p>
                          <p className="stat-label">
                            What-if head <code>{shortHash(fork.head)}</code>
                          </p>
                          <div className="strategy-invariants">
                            <Badge variant={fork.diff.metricDelta.trade >= 0 ? 'pos' : 'neg'}>
                              trade {signed(fork.diff.metricDelta.trade)}
                            </Badge>
                            <Badge variant={fork.diff.metricDelta.psi <= 0 ? 'pos' : 'neg'}>
                              PSI {signed(fork.diff.metricDelta.psi * 100, 1)}%
                            </Badge>
                            <Badge variant={fork.diff.metricDelta.prosperity >= 0 ? 'pos' : 'neg'}>
                              prosperity {signed(fork.diff.metricDelta.prosperity, 0)}
                            </Badge>
                          </div>
                          <ol className="strategy-merkle-deltas">
                            {fork.diff.bOnly.map((delta) => (
                              <li key={delta.turn}>
                                <span className="num">{delta.year}</span>
                                <span>{delta.policy ?? 'hold'}</span>
                                <span className="num muted small">{delta.trade.toFixed(1)} trade</span>
                              </li>
                            ))}
                          </ol>
                        </>
                      ) : (
                        <p className="muted small">
                          Fork a deterministic what-if run from three turns back and diff it against the main branch.
                        </p>
                      )}
                    </div>
                  }
                />
                <button type="button" className="secondary-button" onClick={runFork}>
                  <GitBranch size={12} strokeWidth={1.8} aria-hidden /> Fork what-if
                </button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="logistics">
            <Card className="strategy-card">
              <CardHeader>
                <CardTitle>
                  <Truck size={12} strokeWidth={1.8} aria-hidden /> Sinkhorn supply transport
                </CardTitle>
                <Badge variant={supply.alerts.some((alert) => alert.severity === 'critical') ? 'neg' : supply.alerts.length > 0 ? 'gold' : 'pos'}>
                  {supply.result.iterations} it · ε {supply.result.epsilon.toFixed(2)}
                </Badge>
              </CardHeader>
              <CardContent>
                <div className="strategy-supply-rows">
                  {supply.sectorIds.slice(0, 6).map((id, sector) => {
                    const delivered = supply.result.colSums[sector] ?? 0;
                    const unmet = supply.result.unmet[sector] ?? 0;
                    const demand = delivered + unmet;
                    const share = demand > 0 ? delivered / demand : 1;
                    const alert = supply.alerts.find((entry) => entry.sector === sector);
                    return (
                      <div key={id} className={`strategy-supply-row ${alert ? `alert-${alert.severity}` : ''}`}>
                        <span className="strategy-supply-name">{hubLabel(scenario.hubs, id)}</span>
                        <div className="meter thin">
                          <div className="meter-fill gold" style={{ width: `${Math.min(100, share * 100)}%` }} />
                        </div>
                        <span className="num small">{pct(share)}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="muted small">
                  {supply.flows.length} routed corridors · mean delivered cost {meanCost.toFixed(1)}
                </p>
                <p className="muted small">
                  Max-flow {supply.network.maxFlow.toFixed(1)} · throughput {pct(supply.network.throughput)} ·
                  min-cut {supply.network.minCutCorridorIds.length} corridor
                  {supply.network.minCutCorridorIds.length === 1 ? '' : 's'}
                </p>
                <div className="strategy-invariants">
                  {supply.network.minCutCorridorIds.slice(0, 4).map((id) => (
                    <Tooltip key={id} label="Corridor crossing the minimum cut">
                      <Badge variant="gold">{id}</Badge>
                    </Tooltip>
                  ))}
                </div>
                <p className="muted small">
                  <code>{SUPPLY_EQUATIONS.sinkhorn}</code>
                </p>
                <div className="strategy-invariants">
                  {supply.alerts.length === 0 ? (
                    <Badge variant="pos">all sectors covered</Badge>
                  ) : (
                    supply.alerts.slice(0, 4).map((alert) => (
                      <Tooltip key={alert.sector} label={alert.reason}>
                        <Badge variant={alert.severity === 'critical' ? 'neg' : 'gold'}>
                          {hubLabel(scenario.hubs, supply.sectorIds[alert.sector])} {pct(alert.satisfaction)}
                        </Badge>
                      </Tooltip>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="strategy-card">
              <CardHeader>
                <CardTitle>
                  <Ship size={12} strokeWidth={1.8} aria-hidden /> Interdiction desk
                </CardTitle>
                <Badge variant={interdiction.optimal ? 'pos' : 'gold'}>
                  {interdiction.optimal ? 'Stackelberg optimum' : 'bounded search'}
                </Badge>
              </CardHeader>
              <CardContent>
                <label className="strategy-slider">
                  <span className="stat-label">Blockade budget B = {interdictionBudget}</span>
                  <Slider
                    value={[interdictionBudget]}
                    min={0}
                    max={4}
                    step={1}
                    aria-label="Interdiction budget"
                    onValueChange={([value]) => setInterdictionBudget(value)}
                  />
                </label>
                <p className="muted small">
                  Enemy throughput {interdiction.baselineMaxFlow.toFixed(1)} →{' '}
                  {interdiction.residualMaxFlow.toFixed(1)} · {pct(interdiction.reductionFraction)} severed
                </p>
                <div className="strategy-invariants">
                  {interdiction.interdictedCorridorIds.length === 0 ? (
                    <Badge variant="outline">no raid</Badge>
                  ) : (
                    interdiction.interdictedCorridorIds.map((id) => (
                      <Badge key={id} variant="neg">
                        {id}
                      </Badge>
                    ))
                  )}
                  <Badge variant="outline">{interdiction.evaluations} follower solves</Badge>
                  <Badge variant="outline">budget used {interdiction.budgetUsed}</Badge>
                </div>
                {interdiction.remainingCutCorridorIds.length > 0 && (
                  <p className="muted small">
                    Residual bottleneck:{' '}
                    {interdiction.remainingCutCorridorIds.slice(0, 4).join(' · ')}
                  </p>
                )}
                <p className="muted small">
                  <code>min_y max_x Flow(x)</code> · naval and air assets sever both directions of a corridor.
                </p>
              </CardContent>
            </Card>

            <Card className="strategy-card">
              <CardHeader>
                <CardTitle>
                  <Radar size={12} strokeWidth={1.8} aria-hidden /> Kalman reconnaissance
                </CardTitle>
                <Badge variant={reconState.gated > 0 ? 'gold' : 'outline'}>
                  95% · {reconState.ellipse.semiMajor.toFixed(2)} × {reconState.ellipse.semiMinor.toFixed(2)}°
                </Badge>
              </CardHeader>
              <CardContent>
                <div className="strategy-gauge">
                  <span className="stat-label">Estimate</span>
                  <span className="num small">
                    {reconState.ellipse.center[0].toFixed(2)}, {reconState.ellipse.center[1].toFixed(2)}
                  </span>
                  <span className="num small">{reconState.ellipse.area.toFixed(2)} deg²</span>
                </div>
                <div className="strategy-recon-actions">
                  {RECON_ACTIONS.map((action) => (
                    <Tooltip key={action.id} label={action.description}>
                      <button type="button" className="chip tiny" onClick={() => onRecon(action.id)}>
                        {action.label}
                      </button>
                    </Tooltip>
                  ))}
                </div>
                <p className="muted small">
                  {recon.accepted} accepted · {recon.gated} gated · decoy posterior {pct(reconState.decoyProbability)} ·{' '}
                  <code>{RECON_EQUATIONS.gate}</code>
                </p>
                <div className="strategy-gauge">
                  <span className="stat-label">SIR fog posterior</span>
                  <span className="num small">
                    H {fog.entropy.toFixed(2)} bits · ESS {fog.ess.toFixed(0)}/{fog.count}
                  </span>
                  <span className="num small">
                    {fog.resamples} resamples · {fog.occupied} occupied cells · spread {fog.spread.toFixed(2)}°
                  </span>
                </div>
                <p className="muted small">
                  <code>{PARTICLE_EQUATIONS.entropy}</code> · <code>{PARTICLE_EQUATIONS.resample}</code>
                </p>
              </CardContent>
            </Card>

            <Card className="strategy-card">
              <CardHeader>
                <CardTitle>
                  <Handshake size={12} strokeWidth={1.8} aria-hidden /> Treaty desk
                </CardTitle>
                <Badge variant={treaty.recommended?.stable ? 'pos' : 'neg'}>
                  {treaty.recommended?.stable ? 'stable' : 'fragile'}
                </Badge>
              </CardHeader>
              <CardContent>
                <p className="muted small">
                  {treaty.evaluated} coalitions · KS{' '}
                  {treaty.kalaiSmorodinsky
                    ? `${treaty.kalaiSmorodinsky.point.a.toFixed(1)} / ${treaty.kalaiSmorodinsky.point.b.toFixed(1)}`
                    : 'no agreement'}{' '}
                  · Nash{' '}
                  {treaty.nash
                    ? `${treaty.nash.point.a.toFixed(1)} / ${treaty.nash.point.b.toFixed(1)}`
                    : 'no agreement'}
                </p>
                <div className="strategy-invariants">
                  {treaty.outcomes.slice(0, 4).map((outcome) => (
                    <Tooltip
                      key={outcome.members.join('+')}
                      label={
                        outcome.defectors.length
                          ? `Defectors: ${outcome.defectors.join(', ')}`
                          : 'Every signatory clears its threshold'
                      }
                    >
                      <Badge variant={outcome.stable ? 'pos' : 'neg'}>
                        {outcome.members.length}-power {outcome.stable ? 'stable' : `${outcome.defectors.length} defect`}
                      </Badge>
                    </Tooltip>
                  ))}
                </div>
                <p className="muted small">
                  Asymmetry {leverage.casualtyAsymmetry.toFixed(2)} · supply {pct(leverage.supplySatisfaction)} ·
                  bottlenecks {leverage.bottlenecks} · <code>{BARGAINING_EQUATIONS.kalai}</code>
                </p>
                <p className="muted small">
                  Shapley{' '}
                  {Object.entries(treaty.shapley)
                    .map(([id, value]) => `${id} ${value.toFixed(1)}`)
                    .join(' · ')}
                </p>
                <div className="strategy-invariants">
                  <Badge variant={treaty.core.stable ? 'pos' : 'neg'}>
                    core {treaty.core.stable ? 'stable' : `${treaty.core.blocking.length} blocking`}
                  </Badge>
                  {treaty.nucleolus && (
                    <Badge variant="outline">
                      nucleolus {Object.values(treaty.nucleolus).map((value) => value.toFixed(1)).join(' / ')}
                    </Badge>
                  )}
                  {treaty.weightedNash && (
                    <Badge variant="gold">weighted Nash {treaty.weightedNash.point.a.toFixed(1)}</Badge>
                  )}
                </div>
              </CardContent>
            </Card>

            <button type="button" className="secondary-button" onClick={onOpenBuilder}>
              <MapIcon size={12} strokeWidth={1.8} aria-hidden /> Open campaign sandbox
            </button>
          </TabsContent>
        </Tabs>

        <h3 className="section-title">Sinkhorn Flow</h3>
        <ul className="strategy-flow">
          {state.flow.slice(0, 6).map((entry) => (
            <li key={entry.hubId}>
              <span>{hubName(entry.hubId)}</span>
              <div className="meter thin">
                <div className="meter-fill gold" style={{ width: `${Math.min(100, entry.share * 220)}%` }} />
              </div>
              <span className="num">{pct(entry.share)}</span>
            </li>
          ))}
        </ul>

        <h3 className="section-title">Decade Ledger</h3>
        {state.history.length === 0 ? (
          <p className="muted small">No decades played yet. Choose a lever and advance.</p>
        ) : (
          <ol className="strategy-history">
            {[...state.history].reverse().map((turn) => (
              <li key={turn.index}>
                <span className="num">{turn.year}</span>
                <Badge variant="outline">
                  {turn.policy ? POLICY_LEVERS.find((lever) => lever.id === turn.policy)?.short : 'Hold'}
                </Badge>
                <span className="num">trade {turn.trade.toFixed(1)}</span>
                <span className="num">PSI {pct(turn.psi)}</span>
              </li>
            ))}
          </ol>
        )}

        <footer className="drawer-foot spread">
          <button type="button" className="secondary-button" onClick={onReset}>
            <RotateCcw size={12} strokeWidth={1.8} aria-hidden /> Reset strategy
          </button>
          <span className="muted small">Figures are fictional simulation output.</span>
        </footer>
      </aside>
    </TooltipProvider>
  );
}
