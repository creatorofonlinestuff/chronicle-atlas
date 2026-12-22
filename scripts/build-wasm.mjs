#!/usr/bin/env node
/**
 * Compile the Rust timeline kernel to WebAssembly and generate the JS glue.
 * Requires: rustup target wasm32-unknown-unknown, wasm-bindgen-cli matching
 * the wasm-bindgen version in rust-timeline/Cargo.lock.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const WASM = path.join(ROOT, 'rust-timeline', 'target', 'wasm32-unknown-unknown', 'release', 'chronicle_atlas_timeline.wasm');
const OUT = path.join(ROOT, 'public', 'wasm');

execFileSync(
  'cargo',
  ['build', '--manifest-path', 'rust-timeline/Cargo.toml', '--target', 'wasm32-unknown-unknown', '--features', 'wasm', '--release'],
  { cwd: ROOT, stdio: 'inherit' },
);
mkdirSync(OUT, { recursive: true });
execFileSync(
  process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen',
  ['--target', 'web', '--out-dir', OUT, '--out-name', 'chronicle_atlas', WASM],
  { cwd: ROOT, stdio: 'inherit' },
);
process.stdout.write(`Wasm timeline written to ${OUT}\n`);
