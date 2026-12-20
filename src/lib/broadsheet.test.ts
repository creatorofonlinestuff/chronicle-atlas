import { describe, expect, it } from 'vitest';
import { buildBroadsheet, escapeXml, wrapText, type BroadsheetInput } from './broadsheet';

const input: BroadsheetInput = {
  scenarioTitle: 'Grand Trunk Road & Subcontinental Trade',
  year: 1600,
  branch: 'a1f793a86448',
  divergence: 0.0231,
  dispatch: {
    headline: 'THE ROAD DECIDES',
    subhead: 'A caravan of silver reaches the custom house while the monsoon hesitates.',
    paragraphs: [
      'Word reaches the Atlas office that the western road is open and the tolls have been renegotiated.',
      'The keeper of the Agra sarai reports full courtyards and a waiting list of forty bullock carts.',
      'Officials at the durbar declined to speculate beyond the next fiscal year, citing the monsoon.',
    ],
    cable: 'CYPHER TELEGRAM · SECRET\nFROM: The Court\nTO: The Residency\n\n1. Hold the crossing.\n2. Burn after reading.',
  },
  metrics: [
    { label: 'GDP index', value: '3,310' },
    { label: 'Trade volume', value: '88.4' },
    { label: 'Prosperity', value: '80.4' },
    { label: 'Famine risk', value: '72%' },
    { label: 'Water stress', value: '50%' },
    { label: 'Peak load', value: '248%' },
  ],
  grounding: ['Gravity trade: 2,200 vs recorded 1,800', 'Fiedler λ₂: 0.08 vs recorded 0.12'],
  mapImage: 'data:image/png;base64,AAAA',
};

describe('broadsheet generator', () => {
  it('escapes XML and wraps prose', () => {
    expect(escapeXml('Road & Trade <script>')).toBe('Road &amp; Trade &lt;script&gt;');
    const lines = wrapText('one two three four five six', 9);
    expect(lines).toEqual(['one two', 'three', 'four five', 'six']);
    expect(lines.join(' ')).toBe('one two three four five six');
  });

  it('builds a complete editorial card', () => {
    const { svg, filename } = buildBroadsheet(input);
    expect(filename).toBe('chronicle-broadsheet-1600.svg');
    expect(svg).toContain('CHRONICLE · ATLAS');
    expect(svg).toContain('Grand Trunk Road &amp; Subcontinental Trade');
    expect(svg).toContain('D_JS = 0.0231');
    expect(svg).toContain('DIPLOMATIC CABLE · SECRET');
    expect(svg).toContain('data:image/png;base64,AAAA');
    expect(svg).toContain('GDP INDEX');
    expect(svg).toContain('Grounded'.toUpperCase());
    expect(svg).toContain('<svg');
    expect(svg.endsWith('</svg>')).toBe(true);
  });

  it('draws a placeholder without a map capture', () => {
    const { svg } = buildBroadsheet({ ...input, mapImage: null });
    expect(svg).toContain('MAP VIEW UNAVAILABLE');
    expect(svg).not.toContain('base64,AAAA');
  });

  it('never lets markup through', () => {
    const { svg } = buildBroadsheet({
      ...input,
      dispatch: { ...input.dispatch, headline: '<script>alert(1)</script>', cable: 'a < b & c' },
    });
    expect(svg).not.toContain('<script>alert(1)</script>');
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).toContain('a &lt; b &amp; c');
  });

  it('is deterministic', () => {
    expect(buildBroadsheet(input).svg).toBe(buildBroadsheet(input).svg);
  });
});
