import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const targets = [
  { name: 'chronicle-atlas', url: process.argv[2] || 'https://chronicle-atlas.vercel.app' },
  { name: 'papertrail-tea', url: process.argv[3] || 'https://paper-trail-assessment.vercel.app' },
];

mkdirSync('docs/assets', { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const target of targets) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000);
    await page.screenshot({
      path: `docs/assets/${target.name}.png`,
      timeout: 90000,
      animations: 'disabled',
    });
    console.log(`captured ${target.name}`);
  } catch (error) {
    console.warn(`could not capture ${target.name}: ${error.message}`);
  } finally {
    await page.close();
  }
}
await browser.close();
