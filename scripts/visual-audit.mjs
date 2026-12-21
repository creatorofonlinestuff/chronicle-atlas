import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.AUDIT_URL ?? 'http://localhost:5173/';
const OUT = join(process.cwd(), 'docs', 'visual-audit');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const errors = [];

async function audit(label, viewport, steps) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (err) => errors.push(`${label}: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('Worker failed to load') && !msg.text().includes('Failed to load resource')) {
      errors.push(`${label}: console ${msg.text()}`);
    }
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3200);
  await page.screenshot({ path: join(OUT, `${label}-01-workspace.png`) });
  let index = 2;
  for (const step of steps) {
    try {
      await step.run(page);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(OUT, `${label}-${String(index).padStart(2, '0')}-${step.name}.png`) });
    } catch (err) {
      errors.push(`${label}/${step.name}: ${err.message.split('\n')[0]}`);
    }
    index += 1;
  }
  await page.close();
}

const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };
const closeSheet = (page) => page.getByRole('button', { name: 'Close panel' }).click();

await audit('desktop-1440x900', desktop, [
  {
    name: 'models-sheet',
    run: async (page) => {
      await page.getByRole('button', { name: '34-Model Lens' }).click();
      await page.getByRole('heading', { name: '34 Mathematical Models' }).waitFor();
    },
  },
  {
    name: 'models-popover',
    run: async (page) => {
      await page
        .getByRole('button', { name: /How Tinbergen Gravity Model of Bilateral Trade is calculated/ })
        .click();
      await page
        .getByRole('dialog', { name: /Tinbergen Gravity Model of Bilateral Trade formula/ })
        .waitFor();
    },
  },
  { name: 'models-popover-closed', run: async (page) => page.keyboard.press('Escape') },
  { name: 'models-closed', run: async (page) => page.locator('.ui-sheet').waitFor({ state: 'detached' }) },
  {
    name: 'war-room',
    run: async (page) => {
      await page.getByRole('button', { name: 'War Room & Oracle' }).click();
      await page.getByRole('tab', { name: /Models \(34\)/ }).click();
    },
  },
  { name: 'war-room-closed', run: closeSheet },
  {
    name: 'archive-notes',
    run: async (page) => {
      await page.getByRole('button', { name: 'Source Analyzers' }).click();
      await page.getByRole('tab', { name: 'Notes' }).click();
      await page.getByRole('heading', { name: 'Chronicle Notes' }).waitFor();
    },
  },
  {
    name: 'archive-topics',
    run: async (page) => {
      await page.getByRole('tab', { name: /Topics/ }).click();
      await page.getByRole('heading', { name: 'Custom Topic Studio' }).waitFor();
    },
  },
  {
    name: 'archive-semantic-search',
    run: async (page) => {
      await page.getByRole('tab', { name: 'Sources' }).click();
      await page.getByRole('searchbox', { name: 'Search the source archive' }).fill('Mughal road sarais caravans');
      await page.locator('.source-search-note').waitFor();
      await page.getByRole('button', { name: 'Fuse intel' }).first().click();
    },
  },
  { name: 'archive-closed', run: closeSheet },
  {
    name: 'dispatch',
    run: async (page) => {
      await page.getByRole('button', { name: 'Era & Timeline' }).click();
      await page.getByRole('button', { name: 'Dispatch', exact: true }).click();
      await page.getByRole('dialog', { name: 'Archival dispatch' }).waitFor();
    },
  },
  { name: 'dispatch-closed', run: async (page) => page.getByRole('button', { name: 'File dispatch' }).click() },
  { name: 'era-closed', run: async (page) => page.keyboard.press('Escape') },
  {
    name: 'grand-strategy-commander',
    run: async (page) => {
      await page.getByRole('button', { name: 'Era & Timeline' }).click();
      await page.getByRole('button', { name: 'Long game' }).click();
      await page.getByRole('heading', { name: 'Grand Strategy Turn Engine' }).waitFor();
      await page.getByRole('tab', { name: 'Commander' }).click();
      await page.getByRole('button', { name: 'Consult commander' }).click();
      await page.locator('.strategy-qre').waitFor();
      await page.getByRole('button', { name: 'Run IS-MCTS' }).click();
      await page.locator('.strategy-ismcts').waitFor();
    },
  },
  {
    name: 'grand-strategy-merkle',
    run: async (page) => {
      await page.getByRole('tab', { name: 'Timeline' }).click();
      await page.getByRole('button', { name: 'Fork what-if' }).click();
      await page.getByText('What-if head').waitFor();
    },
  },
  {
    name: 'grand-strategy-logistics',
    run: async (page) => {
      await page.getByRole('tab', { name: 'Logistics' }).click();
      await page.getByRole('button', { name: 'Signal intercept' }).click();
      await page.getByText('SIR fog posterior').waitFor();
    },
  },
  {
    name: 'treaty-desk',
    run: async (page) => {
      await page
        .getByText('Treaty desk')
        .evaluate((element) => element.closest('.ui-card')?.scrollIntoView({ block: 'center' }));
      await page.getByText(/Asymmetry/).waitFor();
    },
  },
  {
    name: 'campaign-builder',
    run: async (page) => {
      await page.getByRole('button', { name: /Open campaign sandbox/ }).click();
      await page.getByRole('heading', { name: 'Scenario Pack Builder' }).waitFor();
    },
  },
  {
    name: 'campaign-builder-edited',
    run: async (page) => {
      await page.getByRole('spinbutton', { name: /Attacker force at/ }).first().fill('99');
    },
  },
  {
    name: 'campaign-builder-closed',
    run: async (page) => page.getByRole('button', { name: 'Close campaign sandbox' }).click(),
  },
  {
    name: 'theater-overlays',
    run: async (page) => {
      await page.getByRole('button', { name: 'Layers' }).click();
      await page.getByRole('button', { name: 'Recon' }).click();
      await page.getByRole('button', { name: 'Recon' }).click();
      await page.getByRole('button', { name: 'Fog' }).click();
      await page.getByRole('button', { name: 'Fog' }).click();
      await page.keyboard.press('Escape');
    },
  },
  {
    name: 'split-merkle',
    run: async (page) => {
      await page.getByRole('button', { name: 'Layers' }).click();
      await page.getByRole('button', { name: 'Split A/B' }).click();
      await page.getByRole('region', { name: 'Split timeline comparator' }).waitFor();
      await page.locator('.split-merkle').waitFor();
    },
  },
  { name: 'split-closed', run: async (page) => page.getByRole('button', { name: 'Close split comparator' }).click() },
  {
    name: 'era-switcher',
    run: async (page) => {
      await page.getByRole('button', { name: 'Era & Timeline' }).click();
      await page.getByText('Multi-era campaigns').waitFor();
    },
  },
  {
    name: 'era-switched',
    run: async (page) => {
      await page.getByRole('button', { name: 'Enter campaign' }).first().click();
      await page.locator('.ui-sheet').waitFor({ state: 'detached' });
    },
  },
]);

await audit('mobile-390x844', mobile, [
  {
    name: 'models-sheet',
    run: async (page) => {
      await page.getByRole('button', { name: '34-Model Lens' }).click();
      await page.getByRole('heading', { name: '34 Mathematical Models' }).waitFor();
    },
  },
  { name: 'models-closed', run: closeSheet },
  {
    name: 'war-room',
    run: async (page) => {
      await page.getByRole('button', { name: 'War Room & Oracle' }).click();
      await page.getByRole('tab', { name: 'Hydrology' }).click();
    },
  },
  { name: 'war-room-closed', run: closeSheet },
  {
    name: 'archive-notes',
    run: async (page) => {
      await page.getByRole('button', { name: 'Source Analyzers' }).click();
      await page.getByRole('tab', { name: 'Notes' }).click();
      await page.getByRole('heading', { name: 'Chronicle Notes' }).waitFor();
    },
  },
  { name: 'archive-closed', run: closeSheet },
  {
    name: 'dispatch',
    run: async (page) => {
      await page.getByRole('button', { name: 'Era & Timeline' }).click();
      await page.getByRole('button', { name: 'Dispatch', exact: true }).click();
      await page.getByRole('dialog', { name: 'Archival dispatch' }).waitFor();
    },
  },
  { name: 'dispatch-closed', run: async (page) => page.getByRole('button', { name: 'File dispatch' }).click() },
  { name: 'era-closed', run: async (page) => page.keyboard.press('Escape') },
  {
    name: 'grand-strategy',
    run: async (page) => {
      await page.getByRole('button', { name: 'Era & Timeline' }).click();
      await page.getByRole('button', { name: 'Long game' }).click();
      await page.getByRole('heading', { name: 'Grand Strategy Turn Engine' }).waitFor();
    },
  },
  {
    name: 'grand-strategy-logistics',
    run: async (page) => {
      await page.getByRole('tab', { name: 'Logistics' }).click();
      await page.getByRole('button', { name: 'Coastal patrol' }).click();
      await page.getByText('SIR fog posterior').waitFor();
    },
  },
  {
    name: 'grand-strategy-closed',
    run: async (page) => page.getByRole('button', { name: 'Close grand strategy' }).click(),
  },
  {
    name: 'era-switcher',
    run: async (page) => {
      await page.getByRole('button', { name: 'Era & Timeline' }).click();
      await page.getByText('Multi-era campaigns').waitFor();
    },
  },
  {
    name: 'era-switched',
    run: async (page) => {
      await page.getByRole('button', { name: 'Enter campaign' }).first().click();
      await page.locator('.ui-sheet').waitFor({ state: 'detached' });
    },
  },
]);

await browser.close();

if (errors.length) {
  console.log('AUDIT ISSUES:');
  for (const error of errors) console.log(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log('AUDIT CLEAN: no console or page errors.');
}
