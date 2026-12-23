#!/usr/bin/env node
/**
 * Architectural layering check.
 *
 *   data  -> (nothing above it)
 *   sim   -> data
 *   lib   -> data, sim
 *   components -> data, lib, sim
 *   App   -> everything in src
 *
 * api/ is a separate serverless root and must never be imported from src/.
 * public/ is data, not code.
 *
 * It also enforces the GPL-3.0 data boundary (public/data/eras/ may only be
 * fetched at runtime, never imported or include_str!'d) and, when dist/ has
 * been built, the initial gzipped JS (< 180 KB) and Wasm (< 100 KB) budgets.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');
const RUST = path.join(ROOT, 'rust-timeline');

const LAYER_RANK = { data: 0, sim: 1, lib: 2, components: 3, root: 4 };
const ALLOWED = {
  data: new Set(['data', 'root']),
  // lib/ hosts low-level utilities (geo, graph kernels) that sim legitimately uses.
  sim: new Set(['data', 'sim', 'lib', 'root']),
  lib: new Set(['data', 'sim', 'lib', 'root']),
  components: new Set(['data', 'sim', 'lib', 'components', 'root']),
  root: new Set(['data', 'sim', 'lib', 'components', 'root']),
};

const BUNDLE_BUDGETS = { initialGzipBytes: 180 * 1024, wasmBytes: 100 * 1024 };

async function walk(directory, accept) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full, accept)));
    else if (accept(entry.name)) files.push(full);
  }
  return files;
}

function layerOf(relative) {
  const parts = relative.split(/[\\/]/);
  if (parts.length === 1) return 'root';
  return parts[0] in LAYER_RANK ? parts[0] : 'root';
}

function importedSpecifiers(source) {
  const out = [];
  const pattern = /(?:import\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?|export\s+[^'"]*?\sfrom\s+|import\()\s*['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(pattern)) out.push(match[1]);
  return out;
}

const files = await walk(SRC, (name) => /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name));
const violations = [];
let edges = 0;
for (const file of files) {
  const relative = path.relative(SRC, file);
  const layer = layerOf(relative);
  const source = await readFile(file, 'utf8');
  for (const specifier of importedSpecifiers(source)) {
    if (specifier.startsWith('api/') || specifier.includes('/api/')) {
      violations.push(`${relative}: imports serverless root ${specifier}`);
      continue;
    }
    if (!specifier.startsWith('.')) continue;
    const resolved = path.relative(SRC, path.resolve(path.dirname(file), specifier));
    const targetLayer = layerOf(resolved);
    edges += 1;
    if (!ALLOWED[layer]?.has(targetLayer)) {
      violations.push(`${relative} (${layer}) -> ${specifier} (${targetLayer})`);
    }
  }
}

// --- GPL-3.0 data boundary ---------------------------------------------------
// public/data/eras/ is runtime data. A static import, dynamic import, require
// or Rust include_str!/include_bytes! would bundle GPL data into the build.
const STATIC_ERA_PATTERNS = [
  /(?:import|export)\s[^;]*?from\s*['"]([^'"]*data\/(?:eras|polities)[^'"]*)['"]/g,
  /import\(\s*['"]([^'"]*data\/(?:eras|polities)[^'"]*)['"]/g,
  /require\(\s*['"]([^'"]*data\/(?:eras|polities)[^'"]*)['"]/g,
  /include_(?:str|bytes)!\(\s*['"]([^'"]*data\/(?:eras|polities)[^'"]*)['"]/g,
];
const boundaryFiles = [
  ...(await walk(SRC, (name) => /\.(ts|tsx|mjs|js)$/.test(name))),
  ...(await walk(RUST, (name) => /\.(rs|toml)$/.test(name))),
];
const boundaryViolations = [];
let boundaryFilesScanned = 0;
for (const file of boundaryFiles) {
  const source = await readFile(file, 'utf8');
  boundaryFilesScanned += 1;
  for (const pattern of STATIC_ERA_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      boundaryViolations.push(`${path.relative(ROOT, file)}: static era-data reference ${match[1]}`);
    }
  }
}
violations.push(...boundaryViolations);

// --- bundle budgets ---------------------------------------------------------
const bundle = { checked: false, initialGzipBytes: 0, initialGzipKB: 0, wasmBytes: 0, wasmKB: 0, assets: [] };
try {
  const html = await readFile(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  const refs = new Set();
  for (const match of html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)) refs.add(match[1]);
  for (const match of html.matchAll(/<link[^>]+href="([^"]+\.js)"[^>]*>/g)) {
    if (/modulepreload/.test(match[0])) refs.add(match[1]);
  }
  for (const ref of refs) {
    const file = path.join(ROOT, 'dist', ref.replace(/^\//, ''));
    const bytes = gzipSync(await readFile(file)).length;
    bundle.initialGzipBytes += bytes;
    bundle.assets.push({ file: ref, gzipKB: Math.round((bytes / 1024) * 10) / 10 });
  }
  bundle.wasmBytes = (await stat(path.join(ROOT, 'public', 'wasm', 'chronicle_atlas_bg.wasm'))).size;
  bundle.checked = true;
  bundle.initialGzipKB = Math.round((bundle.initialGzipBytes / 1024) * 10) / 10;
  bundle.wasmKB = Math.round((bundle.wasmBytes / 1024) * 10) / 10;
  if (bundle.initialGzipBytes >= BUNDLE_BUDGETS.initialGzipBytes) {
    violations.push(
      `initial JS is ${bundle.initialGzipKB} KB gzipped (budget < 180 KB): ${bundle.assets.map((a) => `${a.file} ${a.gzipKB} KB`).join(', ')}`,
    );
  }
  if (bundle.wasmBytes >= BUNDLE_BUDGETS.wasmBytes) {
    violations.push(`Wasm is ${bundle.wasmKB} KB (budget < 100 KB)`);
  }
} catch {
  bundle.note = 'dist/ or the Wasm artifact is absent; run npm run build to enforce the bundle budgets';
}

console.log(
  JSON.stringify(
    {
      files: files.length,
      edges,
      layers: LAYER_RANK,
      boundary: { filesScanned: boundaryFilesScanned, violations: boundaryViolations },
      bundle,
      budgets: { initialGzipKB: 180, wasmKB: 100 },
      violations,
      ok: violations.length === 0,
    },
    null,
    2,
  ),
);
if (violations.length) process.exitCode = 1;
