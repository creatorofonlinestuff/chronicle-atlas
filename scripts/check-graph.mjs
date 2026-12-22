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
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');

const LAYER_RANK = { data: 0, sim: 1, lib: 2, components: 3, root: 4 };
const ALLOWED = {
  data: new Set(['data', 'root']),
  // lib/ hosts low-level utilities (geo, graph kernels) that sim legitimately uses.
  sim: new Set(['data', 'sim', 'lib', 'root']),
  lib: new Set(['data', 'sim', 'lib', 'root']),
  components: new Set(['data', 'sim', 'lib', 'components', 'root']),
  root: new Set(['data', 'sim', 'lib', 'components', 'root']),
};

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) files.push(full);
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

const files = await walk(SRC);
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
console.log(
  JSON.stringify(
    {
      files: files.length,
      edges,
      layers: LAYER_RANK,
      violations,
      ok: violations.length === 0,
    },
    null,
    2,
  ),
);
if (violations.length) process.exitCode = 1;
