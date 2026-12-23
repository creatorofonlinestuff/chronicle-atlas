import { useEffect, useState } from 'react';
import { Database, ExternalLink, Scale } from 'lucide-react';
import { loadEraManifest, type EraManifest } from '../lib/eraBoundaries';

// Provenance is runtime data (public/data/eras/manifest.json) so it is never
// bundled. This fallback only exists while the manifest is loading or offline.
const KNOWN_COMMIT = '2bc211ee968eef5706857a171e68c199ae47c80f';

/**
 * Data & Attribution: the legal and architectural separation between the
 * GPL-3.0 era dataset and the application source.
 */
export function DataAttribution() {
  const [manifest, setManifest] = useState<EraManifest | null>(null);

  useEffect(() => {
    let alive = true;
    void loadEraManifest().then((value) => {
      if (alive) setManifest(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  const commit = manifest?.sourceCommit ?? KNOWN_COMMIT;
  const commitUrl =
    manifest?.sourceCommitUrl ?? `https://github.com/aourednik/historical-basemaps/tree/${KNOWN_COMMIT}`;
  const span = manifest?.eras.length
    ? `${manifest.eras[0].label} \u2013 ${manifest.eras[manifest.eras.length - 1].label}`
    : 'years listed in the runtime manifest';

  return (
    <section className="data-attribution" aria-labelledby="data-attribution-title">
      <header className="case-block-head">
        <div>
          <p className="kicker">Provenance &amp; licensing</p>
          <h3 id="data-attribution-title">Data &amp; Attribution</h3>
        </div>
        <span className="case-source-chip offline">
          <Scale size={9} strokeWidth={1.8} aria-hidden /> GPL-3.0 data
        </span>
      </header>

      <dl className="data-attribution-list">
        <div>
          <dt>Upstream dataset</dt>
          <dd>
            <a href="https://github.com/aourednik/historical-basemaps" target="_blank" rel="noreferrer">
              historical-basemaps <ExternalLink size={9} strokeWidth={1.7} aria-hidden />
            </a>{' '}
            by André Ourednik: approximate world-scale polity polygons.
          </dd>
        </div>
        <div>
          <dt>Pinned upstream commit</dt>
          <dd>
            <a href={commitUrl} target="_blank" rel="noreferrer">
              <code>{commit.slice(0, 12)}…</code> <ExternalLink size={9} strokeWidth={1.7} aria-hidden />
            </a>
          </dd>
        </div>
        <div>
          <dt>Data license</dt>
          <dd>
            The derived files under <code>public/data/eras/</code> remain under{' '}
            <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noreferrer">
              GPL-3.0 <ExternalLink size={9} strokeWidth={1.7} aria-hidden />
            </a>
            . Chronicle Atlas attributes them and claims no ownership.
          </dd>
        </div>
        <div>
          <dt>Runtime boundary</dt>
          <dd>
            These files are fetched at runtime (<code>fetch('/data/eras/…')</code>) and are never imported or
            bundled by <code>src/</code> or <code>rust-timeline/</code>; <code>npm run check:graph</code> fails the
            build if that boundary is crossed. The derived polity lineage manifest under{' '}
            <code>public/data/polities/</code> is runtime data under the same terms.
          </dd>
        </div>
        <div>
          <dt>Application source</dt>
          <dd>
            The application code is licensed separately by its author. GPL-3.0 terms apply to the era data files,
            not to the TypeScript, Rust, Go or Python source that reads them at runtime.
          </dd>
        </div>
        <div>
          <dt>Bundled snapshots</dt>
          <dd>
            <Database size={9} strokeWidth={1.7} aria-hidden />{' '}
            {manifest ? `${manifest.eras.length} eras · ${span}` : 'loading the runtime manifest…'}
          </dd>
        </div>
      </dl>

      <p className="muted small">
        The polygons are a work in progress: pre-modern borders were fuzzy, overlapping and disputed. They are shown
        as contextual cartography, never as survey boundaries or academic measurements.
      </p>
    </section>
  );
}
