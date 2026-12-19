import type { DecisionChoice, Scenario } from '../data/types';
import { optionLabel, type BranchNode } from '../sim/timeline';

export interface CompareStat {
  key: string;
  label: string;
  divergence: number;
  gdpIndex: number;
  tradeVolume: number;
  prosperity: number;
}

interface BranchTreePanelProps {
  scenario: Scenario;
  root: BranchNode;
  activeKey: string;
  compareKeys: string[];
  comparison: CompareStat[];
  onActivate: (path: DecisionChoice[]) => void;
  onToggleCompare: (node: BranchNode) => void;
  onRecorded: () => void;
  onClose: () => void;
}

interface RowProps {
  node: BranchNode;
  scenario: Scenario;
  activeKey: string;
  compareKeys: string[];
  onActivate: (path: DecisionChoice[]) => void;
  onToggleCompare: (node: BranchNode) => void;
}

function TreeRow({ node, scenario, activeKey, compareKeys, onActivate, onToggleCompare }: RowProps) {
  const isRoot = node.path.length === 0;
  const checked = compareKeys.includes(node.key);
  const label = isRoot
    ? 'Recorded history'
    : `${node.year} · ${optionLabel(scenario, node.decisionId ?? '', node.optionId ?? '')}`;
  const decision = node.decisionId ? scenario.decisions.find((d) => d.id === node.decisionId) : undefined;
  return (
    <li className="branch-node">
      <div className={`branch-row ${activeKey === node.key ? 'active' : ''}`}>
        <button type="button" className="branch-activate" onClick={() => onActivate(node.path)}>
          <span className="branch-year">{isRoot ? '◇' : node.year}</span>
          <span className="branch-label">
            {label}
            {decision && <span className="branch-decision">{decision.title}</span>}
          </span>
        </button>
        {!isRoot && (
          <label className="branch-compare" title="Select two branches to compare">
            <input
              type="checkbox"
              checked={checked}
              disabled={!checked && compareKeys.length >= 2}
              onChange={() => onToggleCompare(node)}
            />
            <span>compare</span>
          </label>
        )}
      </div>
      {node.children.length > 0 && (
        <ul className="branch-children">
          {node.children.map((child) => (
            <TreeRow
              key={child.key}
              node={child}
              scenario={scenario}
              activeKey={activeKey}
              compareKeys={compareKeys}
              onActivate={onActivate}
              onToggleCompare={onToggleCompare}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function BranchTreePanel(props: BranchTreePanelProps) {
  return (
    <aside className="drawer branch-drawer" aria-label="Alternate timeline branching tree">
      <div className="drawer-head">
        <div>
          <p className="kicker">Parallel Timelines</p>
          <h2>The Branching Tree</h2>
        </div>
        <button type="button" className="icon-button" onClick={props.onClose} aria-label="Close branch tree">
          ✕
        </button>
      </div>
      <p className="drawer-intro">
        Every fork where your decisions diverged from the recorded path. Click a branch to jump; tick two to compare.
      </p>
      <ul className="branch-tree">
        <TreeRow
          node={props.root}
          scenario={props.scenario}
          activeKey={props.activeKey}
          compareKeys={props.compareKeys}
          onActivate={props.onActivate}
          onToggleCompare={props.onToggleCompare}
        />
      </ul>
      {props.comparison.length === 2 ? (
        <section className="compare-strip" aria-label="Branch comparison">
          {props.comparison.map((c) => (
            <div key={c.key} className="compare-card">
              <p className="kicker">{c.label}</p>
              <p className="compare-div">Divergence {(c.divergence * 100).toFixed(0)}%</p>
              <dl>
                <div><dt>GDP index</dt><dd>{Math.round(c.gdpIndex)}</dd></div>
                <div><dt>Trade</dt><dd>{Math.round(c.tradeVolume)}</dd></div>
                <div><dt>Prosperity</dt><dd>{c.prosperity.toFixed(1)}</dd></div>
              </dl>
            </div>
          ))}
        </section>
      ) : (
        <p className="compare-hint">Select two branches to see them side by side.</p>
      )}
      <footer className="drawer-foot spread">
        <button type="button" className="secondary-button" onClick={props.onRecorded}>
          Return to recorded history
        </button>
      </footer>
    </aside>
  );
}
