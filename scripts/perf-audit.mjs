#!/usr/bin/env node
/**
 * Playwright performance audit for the 500-event stress layer.
 *
 * Usage:
 *   npm run preview
 *   VITE_WASM_TIMELINE=1 npm run build   (before preview, so the Wasm artifact is enabled)
 *   node scripts/perf-audit.mjs
 *
 * It opens ?stress=500, measures requestAnimationFrame pacing while scrubbing
 * the case timeline 80 times, and writes docs/performance-audit.json.
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const URL = process.env.AUDIT_URL || 'http://127.0.0.1:4173/?stress=2000';
const ROOT = path.resolve(import.meta.dirname, '..');
const THRESHOLD_MS = 18;
const THRESHOLD_P95_MS = 22;
const THRESHOLD_WORST_MS = 50;
const THRESHOLD_FPS = 55;

const browser = await chromium.launch({
  headless: true,
  // expose-gc lets the memory probe force a collection instead of reporting
  // uncollected garbage as a leak.
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => consoleErrors.push(String(error)));

await page.goto(URL, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Thirty Case Studies' }).click();
await page.locator('input[aria-label="Case study timeline year"]').waitFor();
await page.waitForTimeout(1200);

const result = await page.evaluate(async () => {
  const input = document.querySelector('input[aria-label="Case study timeline year"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('case timeline input missing');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (!setter) throw new Error('native input setter missing');
  const min = Number(input.min);
  const max = Number(input.max);
  const heap = () => {
    globalThis.gc?.();
    const memory = performance.memory;
    return typeof memory?.usedJSHeapSize === 'number' ? memory.usedJSHeapSize : null;
  };
  const heapBefore = heap();
  // Warm up React, the Wasm bridge and the compositor before sampling.
  for (let index = 0; index < 20; index += 1) {
    setter.call(input, String(Math.round(min + ((max - min) * index) / 10)));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const frames = [];
  let last = performance.now();
  let running = true;
  const tick = (now) => {
    frames.push(now - last);
    last = now;
    if (running) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const scrub = [];
  const values = [];
  for (let index = 0; index < 80; index += 1) {
    const year = Math.round(min + ((max - min) * ((index * 37) % 80)) / 79);
    const t0 = performance.now();
    setter.call(input, String(year));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    scrub.push(performance.now() - t0);
    values.push(year);
  }
  running = false;
  const heapAfter = heap();
  const clean = frames.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const at = (fraction) => clean[Math.min(clean.length - 1, Math.round((clean.length - 1) * fraction))] ?? 0;
  const scrubSorted = [...scrub].sort((a, b) => a - b);
  const scrubAt = (fraction) =>
    scrubSorted[Math.min(scrubSorted.length - 1, Math.round((scrubSorted.length - 1) * fraction))] ?? 0;
  const median = at(0.5);
  return {
    frames: clean.length,
    medianFrameMs: Math.round(median * 100) / 100,
    p95FrameMs: Math.round(at(0.95) * 100) / 100,
    worstFrameMs: Math.round((clean.at(-1) ?? 0) * 100) / 100,
    fps: median > 0 ? Math.round((1000 / median) * 10) / 10 : 0,
    longFrames: clean.filter((value) => value > 18).length,
    scrubs: scrub.length,
    scrubMedianMs: Math.round(scrubAt(0.5) * 100) / 100,
    scrubP95Ms: Math.round(scrubAt(0.95) * 100) / 100,
    distinctYears: new Set(values).size,
    timelineEngine: document.querySelector('.case-engine-chip')?.textContent?.trim() ?? 'unknown',
    stressBand: document.querySelector('.case-stress-label')?.textContent?.trim() ?? 'absent',
    heapBeforeMB: heapBefore === null ? null : Math.round((heapBefore / 1048576) * 10) / 10,
    heapAfterMB: heapAfter === null ? null : Math.round((heapAfter / 1048576) * 10) / 10,
    heapDeltaMB:
      heapBefore === null || heapAfter === null
        ? null
        : Math.round(((heapAfter - heapBefore) / 1048576) * 10) / 10,
  };
});

try {
  await page.screenshot({
    path: path.join(ROOT, 'docs', 'assets', 'perf-stress-2000.png'),
    scale: 'css',
    timeout: 10000,
  });
} catch (error) {
  process.stderr.write(`screenshot skipped: ${error instanceof Error ? error.message.split('\n')[0] : error}\n`);
}
await browser.close();

const memoryPass = result.heapDeltaMB === null || result.heapDeltaMB <= 24;
const pass =
  result.medianFrameMs > 0 &&
  result.medianFrameMs <= THRESHOLD_MS &&
  result.p95FrameMs <= THRESHOLD_P95_MS &&
  result.worstFrameMs <= THRESHOLD_WORST_MS &&
  result.fps >= THRESHOLD_FPS &&
  memoryPass;
const report = {
  generatedAt: new Date().toISOString(),
  url: URL,
  viewport: '1440x900',
  threshold: {
    medianFrameMs: THRESHOLD_MS,
    p95FrameMs: THRESHOLD_P95_MS,
    worstFrameMs: THRESHOLD_WORST_MS,
    fps: THRESHOLD_FPS,
    heapDeltaMB: 24,
  },
  pass,
  consoleErrors,
  result,
};
await mkdir(path.join(ROOT, 'docs'), { recursive: true });
await writeFile(path.join(ROOT, 'docs', 'performance-audit.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!pass) process.exitCode = 1;
