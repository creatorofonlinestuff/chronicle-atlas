export interface BroadsheetInput {
  scenarioTitle: string;
  year: number;
  branch: string;
  divergence: number;
  dispatch: {
    headline: string;
    subhead: string;
    paragraphs: string[];
    cable: string;
  };
  metrics: { label: string; value: string }[];
  grounding: string[];
  mapImage?: string | null;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
    } else if ((line + ' ' + word).length <= maxChars) {
      line += ' ' + word;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitLines(text: string, maxChars: number, maxLines: number): string[] {
  const lines = wrapText(text, maxChars);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = kept[maxLines - 1].slice(0, Math.max(1, maxChars - 1)) + '…';
  return kept;
}

function textBlock(
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
  attrs: string,
): string {
  return lines
    .map(
      (line, index) =>
        `<text x="${x}" y="${y + index * lineHeight}" ${attrs}>${escapeXml(line)}</text>`,
    )
    .join('\n');
}

export function buildBroadsheet(input: BroadsheetInput): { svg: string; filename: string } {
  const width = 1200;
  const height = 1750;
  const headlineLines = fitLines(input.dispatch.headline, 40, 2);
  const subheadLines = fitLines(input.dispatch.subhead, 76, 2);
  const paragraphLines = input.dispatch.paragraphs.flatMap((p) => fitLines(p, 56, 18));
  const columnHeight = 19;
  const leftColumn = paragraphLines.slice(0, columnHeight);
  const rightColumn = paragraphLines.slice(columnHeight, columnHeight * 2);
  const cableLines = fitLines(input.dispatch.cable.replace(/\n+/g, ' · '), 108, 7);
  const metricCells = input.metrics.slice(0, 6);
  const groundingLines = fitLines(`GROUNDED IN: ${input.grounding.join(' · ') || 'the recorded archive'}`, 120, 2);

  const map = input.mapImage
    ? `<image href="${escapeXml(input.mapImage)}" x="80" y="240" width="1040" height="470" preserveAspectRatio="xMidYMid slice" clip-path="url(#mapClip)" />
       <rect x="80" y="240" width="1040" height="470" fill="none" stroke="#1C1917" stroke-width="1.5" />`
    : `<g>
         <rect x="80" y="240" width="1040" height="470" fill="#F1E6D2" stroke="#1C1917" stroke-width="1.5" />
         ${Array.from({ length: 9 }, (_, i) => `<line x1="${80 + i * 130}" y1="240" x2="${80 + i * 130}" y2="710" stroke="#B8A88C" stroke-width="0.6" />`).join('')}
         ${Array.from({ length: 4 }, (_, i) => `<line x1="80" y1="${240 + i * 117}" x2="1120" y2="${240 + i * 117}" stroke="#B8A88C" stroke-width="0.6" />`).join('')}
         <text x="600" y="485" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="#786A55">MAP VIEW UNAVAILABLE IN THIS EXPORT</text>
       </g>`;

  const metrics = metricCells
    .map((metric, index) => {
      const col = index % 3;
      const row = Math.floor(index / 3);
      const x = 90 + col * 350;
      const y = 1495 + row * 58;
      return `<text x="${x}" y="${y}" font-family="Consolas, monospace" font-size="11" letter-spacing="1.5" fill="#786A55">${escapeXml(metric.label.toUpperCase())}</text>
              <text x="${x}" y="${y + 22}" font-family="Georgia, serif" font-size="22" fill="#1C1917">${escapeXml(metric.value)}</text>`;
    })
    .join('\n');

  const divergenceWidth = Math.max(2, Math.min(1040, input.divergence * 4000));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Chronicle Atlas archival broadsheet">
  <defs>
    <clipPath id="mapClip"><rect x="80" y="240" width="1040" height="470" /></clipPath>
    <pattern id="grain" width="6" height="6" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r="0.55" fill="#1C1917" opacity="0.05" />
      <circle cx="4" cy="4" r="0.4" fill="#6B1D2F" opacity="0.04" />
    </pattern>
  </defs>
  <rect width="${width}" height="${height}" fill="#FAF3E8" />
  <rect width="${width}" height="${height}" fill="url(#grain)" />
  <rect x="36" y="36" width="1128" height="1678" fill="none" stroke="#6B1D2F" stroke-width="2" />
  <rect x="44" y="44" width="1112" height="1662" fill="none" stroke="#B45309" stroke-width="0.8" />

  <text x="600" y="128" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="64" letter-spacing="6" fill="#1C1917">CHRONICLE · ATLAS</text>
  <text x="600" y="162" text-anchor="middle" font-family="Consolas, monospace" font-size="12" letter-spacing="4" fill="#786A55">AN ARCHIVAL BROADSHEET OF COUNTERFACTUAL GEOGRAPHY</text>
  <line x1="80" y1="186" x2="1120" y2="186" stroke="#1C1917" stroke-width="2" />
  <line x1="80" y1="192" x2="1120" y2="192" stroke="#1C1917" stroke-width="0.7" />

  <text x="80" y="218" font-family="Georgia, serif" font-size="17" fill="#1C1917">${escapeXml(input.scenarioTitle)}</text>
  <text x="1120" y="218" text-anchor="end" font-family="Consolas, monospace" font-size="11" letter-spacing="1.5" fill="#786A55">ANNO ${input.year} · BRANCH ${escapeXml(input.branch.slice(0, 12))}</text>

  ${map}

  <rect x="80" y="728" width="1040" height="62" fill="#B45309" opacity="0.07" stroke="#B45309" stroke-opacity="0.35" />
  <text x="96" y="753" font-family="Consolas, monospace" font-size="12" letter-spacing="2" fill="#6B1D2F">REALITY DIVERGENCE · D_JS = ${input.divergence.toFixed(4)} NATS</text>
  <text x="1104" y="753" text-anchor="end" font-family="Consolas, monospace" font-size="10" fill="#786A55">JS BOUND ln 2 = 0.6931</text>
  <rect x="96" y="765" width="1008" height="6" fill="#1C1917" opacity="0.1" />
  <rect x="96" y="765" width="${divergenceWidth}" height="6" fill="#6B1D2F" />

  ${textBlock(headlineLines, 80, 838, 50, 'font-family="Georgia, serif" font-size="45" font-weight="bold" fill="#1C1917"')}
  ${textBlock(subheadLines, 80, 884 + (headlineLines.length - 1) * 18, 28, 'font-family="Georgia, serif" font-size="19" font-style="italic" fill="#4A443E"')}

  <line x1="80" y1="945" x2="1120" y2="945" stroke="#1C1917" stroke-width="0.8" />
  ${textBlock(leftColumn, 80, 975, 22, 'font-family="Georgia, serif" font-size="15.5" fill="#1C1917"')}
  ${textBlock(rightColumn, 610, 975, 22, 'font-family="Georgia, serif" font-size="15.5" fill="#1C1917"')}

  <rect x="80" y="1308" width="1040" height="156" fill="#12100E" />
  <text x="96" y="1334" font-family="Consolas, monospace" font-size="11" letter-spacing="3" fill="#E5A93C">DIPLOMATIC CABLE · SECRET</text>
  ${textBlock(cableLines, 96, 1360, 20, 'font-family="Consolas, monospace" font-size="12.5" fill="#FAF3E8"')}

  ${metrics}

  ${textBlock(groundingLines, 80, 1644, 17, 'font-family="Consolas, monospace" font-size="10" letter-spacing="1" fill="#786A55"')}

  <line x1="80" y1="1678" x2="1120" y2="1678" stroke="#1C1917" stroke-width="0.7" />
  <text x="80" y="1698" font-family="Consolas, monospace" font-size="9.5" letter-spacing="1.5" fill="#786A55">PRINTED AT THE ATLAS PRESS · SIMULATION FIGURES ARE FICTIONAL</text>
  <text x="1120" y="1698" text-anchor="end" font-family="Consolas, monospace" font-size="9.5" letter-spacing="1.5" fill="#786A55">CHRONICLE-ATLAS.VERCEL.APP</text>
</svg>`;

  return { svg, filename: `chronicle-broadsheet-${input.year}.svg` };
}
