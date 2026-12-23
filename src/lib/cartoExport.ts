/**
 * Cartographic and citation export helpers.
 *
 * Pure builders are testable in jsdom; the PNG compositor is browser-only and
 * returns null when a canvas or the captured map image is unavailable, so the
 * export drawer can degrade to JSON/BibTeX.
 */

export interface CartoStudy {
  id: string;
  title: string;
  span: string;
  region: string;
}

export interface CartoEdge {
  from: string;
  to: string;
  type: string;
}

export interface CartoAttribution {
  source: string;
  license: string;
  licenseUrl: string;
  commit?: string;
}

export interface CartoExportInput {
  scenarioTitle: string;
  year: number;
  branch: string;
  locale: string;
  studies: CartoStudy[];
  edges: CartoEdge[];
  polities: string[];
  severed: string[];
  attribution: CartoAttribution;
  generatedAt?: string;
}

export const CARTO_SCHEMA = 'chronicle-atlas/carto-dossier@1';

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

/** Stable, sorted JSON dossier for a case or causal subgraph. */
export function buildCartoJson(input: CartoExportInput): string {
  const dossier = {
    schema: CARTO_SCHEMA,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    scenario: input.scenarioTitle,
    year: input.year,
    branch: input.branch,
    locale: input.locale,
    polities: sortedUnique(input.polities),
    studies: [...input.studies]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((study) => ({ id: study.id, title: study.title, span: study.span, region: study.region })),
    causalEdges: [...input.edges]
      .map((edge) => ({ from: edge.from, to: edge.to, type: edge.type }))
      .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.type.localeCompare(b.type)),
    severed: sortedUnique(input.severed),
    attribution: {
      source: input.attribution.source,
      license: input.attribution.license,
      licenseUrl: input.attribution.licenseUrl,
      ...(input.attribution.commit ? { commit: input.attribution.commit } : {}),
    },
  };
  return `${JSON.stringify(dossier, null, 2)}\n`;
}

/** Escape BibTeX-sensitive characters without changing the readable text. */
export function escapeBibTeX(value: string): string {
  return value.replace(/[\\{}%&#_$^~]/g, (character) => `\\${character}`);
}

function citationKey(input: CartoExportInput): string {
  const slug = (value: string) => value.replace(/[^A-Za-z0-9]+/g, '').slice(0, 24) || 'Atlas';
  const first = input.studies[0]?.id ?? input.scenarioTitle;
  return `chronicleAtlas${input.year}${slug(first)}`;
}

/** BibTeX entry for the case/causal dossier, including the data attribution. */
export function buildBibTeX(input: CartoExportInput): string {
  const cases = input.studies.map((study) => escapeBibTeX(`${study.title} (${study.span})`)).join('; ');
  const note = [
    `Branch ${input.branch}`,
    cases ? `Cases: ${cases}` : '',
    input.polities.length ? `Polities: ${escapeBibTeX(sortedUnique(input.polities).join(', '))}` : '',
    `Data: ${escapeBibTeX(input.attribution.source)} (${input.attribution.license})`,
    input.attribution.commit ? `commit ${escapeBibTeX(input.attribution.commit.slice(0, 12))}` : '',
  ]
    .filter(Boolean)
    .join('. ');
  return [
    `@misc{${citationKey(input)},`,
    '  author = {{Chronicle Atlas}},',
    `  title = {${escapeBibTeX(`Chronicle Atlas: ${input.scenarioTitle} at ${input.year}`)}},`,
    `  year = {${input.year}},`,
    `  note = {${note}},`,
    `  url = {${escapeBibTeX(input.attribution.licenseUrl)}}`,
    '}',
    '',
  ].join('\n');
}

export interface SnapshotOptions {
  mapImage: string | null;
  year: number;
  polities: string[];
  attribution: string;
  width?: number;
}

/**
 * Composite the captured map with a year, polity legend and GPL attribution
 * watermark. Browser-only; resolves null in jsdom or when capture is absent.
 */
export async function composeMapSnapshot(options: SnapshotOptions): Promise<string | null> {
  if (!options.mapImage) return null;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  // jsdom (and any browser without 2D canvas support) cannot composite; bail
  // before awaiting an image that would never fire load/error there.
  if (!document.createElement('canvas').getContext('2d')) return null;
  const loaded = await new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = options.mapImage as string;
  });
  if (!loaded) return null;
  const width = options.width ?? loaded.naturalWidth ?? loaded.width;
  if (!width) return null;
  const scale = width / Math.max(1, loaded.width);
  const mapHeight = Math.round(loaded.height * scale);
  const legendHeight = 96;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = mapHeight + legendHeight;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(loaded, 0, 0, width, mapHeight);
  context.fillStyle = '#faf3e8';
  context.fillRect(0, mapHeight, width, legendHeight);
  context.fillStyle = '#521322';
  context.font = `600 ${Math.round(width / 44)}px Georgia, serif`;
  context.fillText(`Chronicle Atlas · ${options.year}`, 16, mapHeight + 24);
  context.fillStyle = '#1c1917';
  context.font = `${Math.round(width / 72)}px system-ui, sans-serif`;
  const legend = options.polities.length ? options.polities.slice(0, 4).join(' · ') : 'No active polity snapshot';
  context.fillText(legend.slice(0, 110), 16, mapHeight + 46);
  context.fillStyle = '#6b645f';
  context.fillText(options.attribution.slice(0, 140), 16, mapHeight + 68);
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
