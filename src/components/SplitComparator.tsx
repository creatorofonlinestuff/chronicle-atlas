import { useMemo, useRef, useState } from 'react';
import { GitBranch, GitCompare, GripVertical, X } from 'lucide-react';
import type { Decision, DecisionChoice, Gauge, Hub, Scenario } from '../data/types';
import { clampCurtain, curtainClip, deltaTone, formatSplitDelta, splitDeltas } from '../lib/split';
import { simulate, type Monsoon } from '../sim/econ';
import { commitPathPair } from '../sim/merkleTimeline';
import { MapWorkspace, type MapHandle } from './MapWorkspace';
import { Badge } from './ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Slider } from './ui/slider';

interface CameraLike {
  lon: number;
  lat: number;
  zoom: number;
}

interface SplitComparatorProps {
  scenario: Scenario;
  year: number;
  pathA: DecisionChoice[];
  pathB: DecisionChoice[];
  labelA: string;
  labelB: string;
  monsoon: Monsoon;
  dams: string[];
  gauge: Gauge | 'auto';
  initialCamera?: CameraLike | null;
  onHubClick: (hub: Hub) => void;
  onDecisionClick: (decision: Decision) => void;
  onClose: () => void;
}

const sameCamera = (a: CameraLike, b: CameraLike) =>
  Math.abs(a.lon - b.lon) < 1e-4 && Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.zoom - b.zoom) < 1e-4;

export function SplitComparator(props: SplitComparatorProps) {
  const { scenario, year, pathA, pathB, monsoon, dams, gauge } = props;
  const [position, setPosition] = useState(58);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleA = useRef<MapHandle | null>(null);
  const handleB = useRef<MapHandle | null>(null);
  const applied = useRef<{ a: CameraLike | null; b: CameraLike | null }>({ a: null, b: null });

  const simA = useMemo(() => simulate(scenario, year, pathA, { monsoon, dams, gauge }), [scenario, year, pathA, monsoon, dams, gauge]);
  const simB = useMemo(() => simulate(scenario, year, pathB, { monsoon, dams, gauge }), [scenario, year, pathB, monsoon, dams, gauge]);
  const deltas = useMemo(() => splitDeltas(simA.metrics, simB.metrics), [simA, simB]);
  const merkle = useMemo(
    () => commitPathPair(pathA, pathB, [props.labelA, props.labelB]),
    [pathA, pathB, props.labelA, props.labelB],
  );

  const syncCamera = (side: 'a' | 'b', camera: CameraLike) => {
    const expected = applied.current[side];
    if (expected && sameCamera(expected, camera)) {
      applied.current[side] = null;
      return;
    }
    const otherSide = side === 'a' ? 'b' : 'a';
    const other = otherSide === 'a' ? handleA.current : handleB.current;
    if (!other) return;
    applied.current[otherSide] = camera;
    other.jumpTo(camera);
  };

  const moveCurtain = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    setPosition(clampCurtain(((clientX - rect.left) / rect.width) * 100));
  };

  const overlays = { particles: false, epidemic: false, isochrones: false };

  return (
    <section className="split-workspace" aria-label="Split timeline comparator" ref={containerRef}>
      <div className="split-pane split-pane-a">
        <MapWorkspace
          scenario={scenario}
          sim={simA}
          ghostSim={null}
          ghost={false}
          year={year}
          pathChoices={pathA}
          overlays={overlays}
          initialCamera={props.initialCamera ?? undefined}
          onHubClick={props.onHubClick}
          onDecisionClick={props.onDecisionClick}
          onCameraChange={(camera) => syncCamera('a', camera)}
          onMapReady={(handle) => {
            handleA.current = handle;
          }}
        />
        <span className="split-side-label left">
          <Badge variant="midnight">A</Badge>
          {props.labelA}
        </span>
      </div>

      <div className="split-pane split-veil" style={{ clipPath: curtainClip(position) }}>
        <MapWorkspace
          scenario={scenario}
          sim={simB}
          ghostSim={null}
          ghost={false}
          year={year}
          pathChoices={pathB}
          overlays={overlays}
          initialCamera={props.initialCamera ?? undefined}
          onHubClick={props.onHubClick}
          onDecisionClick={props.onDecisionClick}
          onCameraChange={(camera) => syncCamera('b', camera)}
          onMapReady={(handle) => {
            handleB.current = handle;
          }}
        />
        <span className="split-side-label right">
          <Badge variant="gold">B</Badge>
          {props.labelB}
        </span>
      </div>

      <div className="split-curtain" style={{ left: `${position}%` }}>
        <button
          type="button"
          className={`split-handle ${dragging ? 'dragging' : ''}`}
          role="slider"
          aria-label="Split curtain"
          aria-valuemin={2}
          aria-valuemax={98}
          aria-valuenow={Math.round(position)}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
          }}
          onPointerMove={(event) => {
            if (dragging) moveCurtain(event.clientX);
          }}
          onPointerUp={(event) => {
            setDragging(false);
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') setPosition((value) => clampCurtain(value - 2));
            if (event.key === 'ArrowRight') setPosition((value) => clampCurtain(value + 2));
          }}
        >
          <GripVertical size={13} strokeWidth={1.9} aria-hidden />
        </button>
      </div>

      <div className="split-toolbar">
        <span className="split-toolbar-title">
          <GitCompare size={13} strokeWidth={1.8} aria-hidden />
          <b>Timeline A vs B</b>
        </span>
        <Slider
          className="split-slider"
          value={[position]}
          min={2}
          max={98}
          step={1}
          aria-label="Curtain position"
          onValueChange={([value]) => setPosition(clampCurtain(value))}
        />
        <button type="button" className="icon-button" onClick={props.onClose} aria-label="Close split comparator">
          <X size={13} strokeWidth={1.8} aria-hidden />
        </button>
      </div>

      <div className="split-deltas" aria-label="Live deltas, timeline B minus timeline A">
        <span className="split-deltas-kicker">B − A</span>
        {deltas.map((entry) => (
          <div key={entry.key} className={`split-delta ${deltaTone(entry)}`}>
            <span className="split-delta-label">{entry.label}</span>
            <span className="split-delta-value num">{formatSplitDelta(entry)}</span>
          </div>
        ))}
      </div>

      <Card className="split-merkle" aria-label="Merkle branch diff">
        <CardHeader>
          <CardTitle>
            <GitBranch size={11} strokeWidth={1.9} aria-hidden /> Merkle branches
          </CardTitle>
          <Badge variant="outline">shared depth {merkle.diff.sharedDepth}</Badge>
        </CardHeader>
        <CardContent>
          <div className="split-merkle-row">
            <Badge variant="midnight">A</Badge>
            <code title={merkle.a}>{merkle.a.slice(0, 12)}</code>
            <span className="muted small">+{merkle.diff.aOnly.length}</span>
          </div>
          <div className="split-merkle-row">
            <Badge variant="gold">B</Badge>
            <code title={merkle.b}>{merkle.b.slice(0, 12)}</code>
            <span className="muted small">+{merkle.diff.bOnly.length}</span>
          </div>
          <div className="split-merkle-row">
            <span className="stat-label">common</span>
            <code title={merkle.diff.commonAncestor ?? 'none'}>
              {merkle.diff.commonAncestor ? merkle.diff.commonAncestor.slice(0, 12) : 'none'}
            </code>
          </div>
          {merkle.diff.diverged && (
            <p className="muted small split-merkle-note">
              A {merkle.diff.aOnly[0]?.note ?? '−'} → B {merkle.diff.bOnly[0]?.note ?? '−'}
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
