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
      await page.getByRole('button', { name: 'Models', exact: true }).click();
      await page.getByRole('heading', { name: '34 Mathematical Models' }).waitFor();
    },
  },
  {
    name: 'models-popover',
    run: async (page) => {
      await page.getByRole('button', { name: /How Tinbergen Gravity Model of Bilateral Trade is calculated/ }).click();
      await page.getByRole('dialog', { name: /Tinbergen Gravity Model of Bilateral Trade formula/ }).waitFor();
    },
  },
  { name: 'models-popover-closed', run: async (page) => page.keyboard.press('Escape') },
  { name: 'models-closed', run: async (page) => page.locator('.ui-sheet').waitFor({ state: 'detached' }) },
  {
    name: 'war-room',
    run: async (page) => {
      await page.getByRole('button', { name: 'War Room', exact: true }).click();
      await page.getByRole('tab', { name: /Models \(34\)/ }).click();
    },
  },
  { name: 'war-room-closed', run: async (page) => page.getByRole('button', { name: 'Close war room' }).click() },
  {
    name: 'archive-notes',
    run: async (page) => {
      await page.getByRole('button', { name: 'Studio', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Chronicle Notes' }).click();
      await page.getByRole('heading', { name: 'Chronicle Notes' }).waitFor();
    },
  },
  { name: 'archive-topics', run: async (page) => page.getByRole('tab', { name: /Topics/ }).click() },
  { name: 'archive-closed', run: closeSheet },
  {
    name: 'dispatch',
    run: async (page) => {
      await page.getByRole('button', { name: 'Dispatch', exact: true }).click();
      await page.getByRole('dialog', { name: 'Archival dispatch' }).waitFor();
    },
  },
  { name: 'dispatch-closed', run: async (page) => page.getByRole('button', { name: 'File dispatch' }).click() },
  {
    name: 'dock-collapsed',
    run: async (page) => page.getByRole('button', { name: 'Collapse command dock' }).click(),
  },
]);

await audit('mobile-390x844', mobile, [
  {
    name: 'models-sheet',
    run: async (page) => {
      await page.getByRole('button', { name: 'Models', exact: true }).click();
      await page.getByRole('heading', { name: '34 Mathematical Models' }).waitFor();
    },
  },
  { name: 'models-closed', run: closeSheet },
  {
    name: 'war-room',
    run: async (page) => {
      await page.getByRole('button', { name: 'War Room', exact: true }).click();
    },
  },
  { name: 'war-room-closed', run: async (page) => page.getByRole('button', { name: 'Close war room' }).click() },
  {
    name: 'archive-notes',
    run: async (page) => {
      await page.getByRole('button', { name: 'Studio', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Chronicle Notes' }).click();
      await page.getByRole('heading', { name: 'Chronicle Notes' }).waitFor();
    },
  },
  { name: 'archive-closed', run: closeSheet },
  {
    name: 'dispatch',
    run: async (page) => {
      await page.getByRole('button', { name: 'Dispatch', exact: true }).click();
      await page.getByRole('dialog', { name: 'Archival dispatch' }).waitFor();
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
