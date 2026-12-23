#!/usr/bin/env node
/**
 * Playwright performance audit for the stress layers.
 *
 * Usage:
 *   npm run preview                     (in another terminal, after npm run build)
 *   npm run audit:perf
 *
 * Runs 3 consecutive passes at ?stress=2000, ?stress=5000 and ?stress=10000
 * under headless SwiftShader (1x CPU, no throttling, matching the recorded
 * baseline environment). Every pass must meet the compute, frame and heap
 * budgets:
 *   main-thread work median < 2 ms, p99 < 8 ms (immune to host preemption),
 *   wall-clock median <= 16.7 ms, forced-GC heap growth < 1.0 MB.
 * rAF callbacks and input dispatch are timed directly, so an OS scheduling
 * stall inflates only the diagnostic wall-clock tail, never the work budget.
 * Writes docs/performance-audit.json and exits non-zero when any pass fails.
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = process.env.AUDIT_URL_BASE || 'http://127.0.0.1:4173/';
const ROOT = path.resolve(import.meta.dirname, '..');
const PASSES = 3;
const STRESS_MODES = [2000, 5000, 10000];
const THRESHOLD = {
  medianFrameMs: 16.7,
  medianWorkMs: 2.0,
  p99WorkMs: 8.0,
  heapDeltaMB: 1.0,
};
const SCRUB_STEPS = 120;

const browser = await chromium.launch({
  headless: true,
  // expose-gc lets the memory probe force a collection instead of reporting
  // uncollected garbage as a leak. The remaining flags stop Chromium from
  // throttling timers or backgrounds while the pass is measured.
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--js-flags=--expose-gc',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion',
  ],
});

async function measure(stress, pass) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Time every rAF callback: this is main-thread work, independent of how long
  // the OS takes to schedule the next frame.
  await page.addInitScript(() => {
    window.__rafWork = [];
    const original = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      original((time) => {
        const start = performance.now();
        try {
          callback(time);
        } finally {
          window.__rafWork.push(performance.now() - start);
        }
      });
  });
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  await page.goto(`${BASE_URL}?stress=${stress}`, { waitUntil: 'load', timeout: 60000 });
  await page.getByRole('button', { name: 'Thirty Case Studies' }).click();
  await page.locator('input[aria-label="Case study timeline year"]').waitFor();
  await page.waitForTimeout(1200);

  const result = await page.evaluate(async (steps) => {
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
    const yearAt = (index) => Math.round(min + ((max - min) * index) / 79);
    // Warm up React, the Wasm bridge, the compositor, the clustered source and
    // the era LRU before sampling: two full-range sweeps plus a settle, so the
    // heap baseline and frame samples describe steady state, not first-run JIT.
    for (let index = 0; index < 160; index += 1) {
      setter.call(input, String(yearAt(index % 80)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    // The last warm-up input schedules a 600 ms debounced commit; wait for it
    // to flush and render so the sample window is steady state.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const heapBefore = heap();
    // The forced GC above can leave incremental follow-up work; let three
    // frames pass so the sample window measures pacing, not the probe.
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const frames = [];
    let last = performance.now();
    let running = true;
    const tick = (now) => {
      // Stop sampling before the post-run forced GC: a tick that fires after
      // the synchronous collection would otherwise record the GC pause as a
      // frame and fake a tail spike.
      if (!running) return;
      frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const scrub = [];
    const values = [];
    const handlerTimes = [];
    const workStart = window.__rafWork.length;
    for (let index = 0; index < steps; index += 1) {
      const year = yearAt((index * 37) % 80);
      const t0 = performance.now();
      setter.call(input, String(year));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      handlerTimes.push(performance.now() - t0);
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      scrub.push(performance.now() - t0);
      values.push(year);
    }
    running = false;
    // Main-thread compute: every rAF callback plus synchronous input work
    // during the measured window. Unlike wall-clock frame deltas this cannot
    // be inflated by the host descheduling the renderer.
    const work = [...window.__rafWork.slice(workStart), ...handlerTimes]
      .filter((value) => Number.isFinite(value) && value > 0)
      .sort((a, b) => a - b);
    const workAt = (fraction) =>
      work[Math.min(work.length - 1, Math.round((work.length - 1) * fraction))] ?? 0;
    const heapAfter = heap();
    // Drop the first frames: the forced GC above can finalize one frame later,
    // which would otherwise be recorded as a fake >100 ms app spike.
    const sampled = frames.slice(5);
    const spikeFrames = sampled
      .map((ms, index) => ({ index: index + 5, ms: Math.round(ms * 100) / 100 }))
      .filter((entry) => Number.isFinite(entry.ms) && entry.ms > 50);
    const clean = sampled.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
    const at = (fraction) => clean[Math.min(clean.length - 1, Math.round((clean.length - 1) * fraction))] ?? 0;
    const scrubSorted = [...scrub].sort((a, b) => a - b);
    const scrubAt = (fraction) =>
      scrubSorted[Math.min(scrubSorted.length - 1, Math.round((scrubSorted.length - 1) * fraction))] ?? 0;
    const median = at(0.5);
    return {
      frames: clean.length,
      medianFrameMs: Math.round(median * 100) / 100,
      p95FrameMs: Math.round(at(0.95) * 100) / 100,
      p99FrameMs: Math.round(at(0.99) * 100) / 100,
      worstFrameMs: Math.round((clean.at(-1) ?? 0) * 100) / 100,
      framesOver50Ms: clean.filter((value) => value > 50).length,
      spikeFrames,
      workSamples: work.length,
      workMedianMs: Math.round(workAt(0.5) * 100) / 100,
      workP95Ms: Math.round(workAt(0.95) * 100) / 100,
      workP99Ms: Math.round(workAt(0.99) * 100) / 100,
      workMaxMs: Math.round((work.at(-1) ?? 0) * 100) / 100,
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
  }, SCRUB_STEPS);

  if (pass === 1) {
    try {
      await page.screenshot({
        path: path.join(ROOT, 'docs', 'assets', `perf-stress-${stress}.png`),
        scale: 'css',
        timeout: 10000,
      });
    } catch (error) {
      process.stderr.write(
        `screenshot skipped: ${error instanceof Error ? error.message.split('\n')[0] : error}\n`,
      );
    }
  }
  await page.close();

  const passed =
    result.medianFrameMs > 0 &&
    result.medianFrameMs <= THRESHOLD.medianFrameMs &&
    result.workMedianMs < THRESHOLD.medianWorkMs &&
    result.workP99Ms < THRESHOLD.p99WorkMs &&
    (result.heapDeltaMB === null || result.heapDeltaMB <= THRESHOLD.heapDeltaMB);
  return { stress, pass, passed, consoleErrors, result };
}

const runs = [];
try {
  for (const stress of STRESS_MODES) {
    for (let pass = 1; pass <= PASSES; pass += 1) {
      process.stderr.write(`measuring ?stress=${stress} pass ${pass}/${PASSES}...\n`);
      runs.push(await measure(stress, pass));
    }
  }
} finally {
  // Never leak headless Chromium processes when a pass throws.
  await browser.close();
}

const report = {
  generatedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  viewport: '1440x900',
  passes: PASSES,
  stressModes: STRESS_MODES,
  renderer: 'headless Chromium + SwiftShader',
  cpuThrottle: '1x (none)',
  threshold: THRESHOLD,
  pass: runs.every((run) => run.passed),
  runs,
};
await mkdir(path.join(ROOT, 'docs'), { recursive: true });
await writeFile(path.join(ROOT, 'docs', 'performance-audit.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.pass) process.exitCode = 1;
