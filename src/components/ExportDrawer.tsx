import { useMemo, useState } from 'react';
import { BookMarked, Download, FileJson, Image as ImageIcon } from 'lucide-react';
import { CASE_STUDIES } from '../data/caseStudiesData';
import { formatHistoricalSpan } from '../data/caseStudies';
import { buildCausalGraph } from '../lib/causalGraph';
import {
  buildBibTeX,
  buildCartoJson,
  composeMapSnapshot,
  type CartoExportInput,
} from '../lib/cartoExport';
import { translate, type Locale } from '../i18n';
import { Sheet, SheetContent } from './ui/sheet';

interface ExportDrawerProps {
  open: boolean;
  onClose: () => void;
  year: number;
  scenarioTitle: string;
  branch: string;
  locale: Locale;
  polities: string[];
  severed: string[];
  captureMap: () => string | null;
}

function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadDataUrl(filename: string, dataUrl: string): void {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function ExportDrawer(props: ExportDrawerProps) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const graph = useMemo(() => buildCausalGraph(CASE_STUDIES), []);
  const input = useMemo<CartoExportInput>(
    () => ({
      scenarioTitle: props.scenarioTitle,
      year: props.year,
      branch: props.branch,
      locale: props.locale,
      studies: CASE_STUDIES.map((study) => ({
        id: study.id,
        title: study.title,
        span: formatHistoricalSpan(study.span),
        region: study.region,
      })),
      edges: graph.edges.map((edge) => ({ from: edge.from, to: edge.to, type: edge.type })),
      polities: props.polities,
      severed: props.severed,
      attribution: {
        source: 'historical-basemaps',
        license: 'GPL-3.0',
        licenseUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
        commit: '2bc211ee968eef5706857a171e68c199ae47c80f',
      },
    }),
    [props.scenarioTitle, props.year, props.branch, props.locale, props.polities, props.severed, graph],
  );

  const exportJson = () => {
    downloadText(`chronicle-dossier-${props.year}.json`, buildCartoJson(input), 'application/json');
    setStatus('JSON dossier exported.');
  };
  const exportBibTeX = () => {
    downloadText(`chronicle-dossier-${props.year}.bib`, buildBibTeX(input), 'application/x-bibtex');
    setStatus('BibTeX entry exported.');
  };
  const exportPng = async () => {
    setBusy(true);
    const mapImage = props.captureMap();
    const png = await composeMapSnapshot({
      mapImage,
      year: props.year,
      polities: props.polities,
      attribution: 'Data: historical-basemaps (GPL-3.0) · chronicle-atlas.vercel.app',
    });
    setBusy(false);
    if (!png) {
      setStatus('Map snapshot unavailable in this view.');
      return;
    }
    downloadDataUrl(`chronicle-map-${props.year}.png`, png);
    setStatus('PNG map snapshot exported.');
  };

  return (
    <Sheet open={props.open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      <SheetContent
        side="right"
        className="export-sheet dark-panel"
        kicker={`Export & Citation · ${props.year}`}
        title="Cartographic dossier"
        description="Export the current map view or a structured causal-subgraph dossier. All generation happens in this browser."
      >
        <div className="export-actions">
          <button type="button" className="primary-button" onClick={() => void exportPng()} disabled={busy}>
            <ImageIcon size={11} strokeWidth={1.8} aria-hidden /> {busy ? 'Compositing…' : 'PNG map snapshot'}
          </button>
          <button type="button" className="secondary-button" onClick={exportJson}>
            <FileJson size={11} strokeWidth={1.8} aria-hidden /> JSON dossier
          </button>
          <button type="button" className="secondary-button" onClick={exportBibTeX}>
            <BookMarked size={11} strokeWidth={1.8} aria-hidden /> BibTeX citation
          </button>
        </div>
        <dl className="export-readout">
          <div>
            <dt>Year</dt>
            <dd className="num">{props.year}</dd>
          </div>
          <div>
            <dt>Branch</dt>
            <dd className="num">{props.branch}</dd>
          </div>
          <div>
            <dt>Polities</dt>
            <dd>{props.polities.length ? props.polities.join(', ') : 'No active snapshot'}</dd>
          </div>
          <div>
            <dt>Severed edges</dt>
            <dd className="num">{props.severed.length}</dd>
          </div>
          <div>
            <dt>Locale</dt>
            <dd>{translate(props.locale, 'oracle.locale')} · {props.locale}</dd>
          </div>
        </dl>
        <p className="muted small">
          <Download size={9} strokeWidth={1.8} aria-hidden /> The dossier attributes historical-basemaps under
          GPL-3.0 and never includes the raw polygon data.
        </p>
        {status && (
          <p className="export-status" role="status">
            {status}
          </p>
        )}
      </SheetContent>
    </Sheet>
  );
}
