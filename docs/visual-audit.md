# Visual audit · Chronicle · Atlas vs Papertrail · TEA

> **Standing instruction for every AI agent working on this repository:** keep storing design
> screenshots and their analysis in this file and in `docs/assets/`. Never delete an image from that
> folder; add a new dated entry instead. Use `scripts/capture-audit.mjs` to refresh the captures.

## Sources compared

| Image | Application | Surface shown |
| --- | --- | --- |
| Image 1 | Chronicle · Atlas (this repo) | Parchment map workspace, light HUD, War Room drawer |
| Image 2 | Papertrail · TEA (`paper-tail-assessment.vercel.app`) | Midnight Teacher Portal admin screen |

> The two inline images from the request are reproduced as live captures in `docs/assets/`
> (`chronicle-atlas.png`, `papertrail-tea.png`) whenever the capture script is run.

## What each image shows

**Image 1 · Chronicle · Atlas.** Warm parchment canvas (`#FAF8F5`-family) with a muted
teal/sage coastline, sepia boundaries and burgundy hub medallions. The masthead is editorial
serif; the HUD is a translucent paper card with monospace telemetry; the War Room drawer is a
light paper surface with thin ruled tables. Friction points visible in the capture: the War
Room is cramped, the engine chips are tiny and washed out, metric rows sit tight against the
table rules, and the drawer's all-parchment surface gives the controls little hierarchy.

**Image 2 · Papertrail · TEA.** Deep espresso shell (`#14100E`) with warm parchment text
(`#FAF3E8`), a left navigation rail, pill-shaped tabs and rounded cards, emerald primary
actions, burnished gold for status labels, generous line-height and card padding, and tabular
numerals everywhere. The visual hierarchy is strong: the dark surface recedes and the content
cards elevate through `#1E1815`-family fills and hairline borders.

## The differences that matter

| Dimension | Chronicle (Image 1) | Papertrail (Image 2) | Decision |
| --- | --- | --- | --- |
| Surface polarity | Light parchment everywhere | Midnight shell, elevated dark cards | Map stays parchment; War Room, Dispatch, analyzers and studios become midnight |
| Accent | Burgundy + antique gold | Emerald + burnished gold | Keep burgundy for cartography, borrow Papertrail gold `#E5A93C` for dark-surface highlights |
| Text | Charcoal on paper | Parchment on espresso | Dark panels adopt `#FAF3E8` text |
| Borders | Thin warm hairlines | Crisp 1px low-contrast hairlines | Use `rgba(229,169,60,0.22)` on dark surfaces |
| Shape language | Sharp editorial rectangles | Rounded pills and cards | Chronicle keeps sharper editorial corners; pills only for compact controls |
| Density | Cramped tables, tiny chips | Generous padding and line-height | Increase War Room padding, row height, model-card spacing |
| Numerals | Mostly tabular via mono | Strict tabular numerals | Enforce `font-variant-numeric: tabular-nums` on every readout |
| Typography | Serif display + sans body | Geometric sans UI + serif accents | Keep editorial serif headings, strengthen size hierarchy, Georgia fallback |

## Implementation notes

- Tokens live at the top of `src/styles.css`: `--midnight: #14100E`,
  `--midnight-elevated: #1E1815`, `--parchment: #FAF3E8`, `--papertrail-gold: #E5A93C`,
  `--hairline: rgba(229, 169, 60, 0.22)`, plus the existing `--burgundy: #6B1D2F` and
  `--gold: #B45309`.
- The `.dark-panel` scope applies the midnight system to the War Room, Dispatch, File Analyzer,
  Note Analyzer and Custom Topic Studio without touching the map or light HUD.
- Papertrail's own repository and CSS are **read-only** for this project: no file is ever written
  there. Its Git working tree may be dirty from other concurrent sessions; that is not ours to fix.

## Captured assets

- `docs/assets/chronicle-atlas.png` - Chronicle · Atlas map workspace (captured from the local production build).
- `docs/assets/papertrail-tea.png` - Papertrail · TEA public sign-in surface (the signed-in Teacher Portal in Image 2 requires an account; the public surface already shows the midnight/gold system).

Refresh with:

```bash
npm install --no-save playwright
npx playwright install chromium
node scripts/capture-audit.mjs [chronicle-url] [papertrail-url]
```

## 2026-12-20 · Replay, shocks and broadsheet milestone

- `chronicle-replay-overlays.png` - playback at 10x with the isochrone and epidemic overlay toggles on; the scrubber now carries live Fiedler λ₂ and Turchin PSI sparklines.
- `chronicle-shock-injector.png` - shock mode on: clicking Surat opens the What-If Shock Injector with the four shock types and a top-five impacted-model preview before injection.
- Refinements from this pass: PSI display is log-scaled (`tanh(log1p(ψ)/5)`) so the sparkline is informative instead of pinned at 100; shock previews use symmetric relative deltas with adaptive number formatting; isochrone grids were refined to 80 cells across for smoother contours.
- The exportable broadsheet is generated client-side as a self-contained SVG (map capture + `D_JS` + dispatch + metrics). Map capture requires `canvasContextAttributes: { preserveDrawingBuffer: true }` on the MapLibre instance - do not remove it.

## 2026-12-20 · Command Dock & War Room overhaul

Captured with `scripts/visual-audit.mjs` (Playwright, Chromium) at `1440x900` and `390x844`; the PNGs live in `docs/visual-audit/` and are append-only.

- **Command Dock** - the masthead links and sound toggle were replaced by a floating, collapsible dock (Library, Branches, War Room, Models, Dispatch, Studio, Share, audio). It uses Lucide icons, Radix tooltips, a separator and a midnight/gold hairline treatment. It hides itself while a drawer, sheet or decision is open so nothing peeks out from behind a panel.
- **Sheets** - the 34-model observatory, the analytical studios (Files / Notes / Topics) and the oracle dispatch are now Radix Dialog sheets (`src/components/ui/sheet.tsx`) with Tabs, Command (cmdk search), Badge, Separator and Popover primitives built in the shadcn pattern (`src/components/ui/`). No Tailwind was introduced; the primitives are styled by the existing hand-written `styles.css`.
- **Timeline scrubber** - added a 1x-10x Radix speed slider alongside the presets, century/era milestone rail, a gold year cursor and Fiedler λ₂ / Turchin PSI sparkline badges with direction deltas.
- **Equation popovers** - every model card, model index row and shock-preview row opens "How this is calculated" in a Radix popover with the exact equation, interpretation, variable legend and engine badge; equations never sit on the map.
- **Issues found and fixed during the audit** - the mobile War Room inherited a `40vw` width from the desktop rule (fixed to full width under `860px`); the dock overlapped open drawers (now hidden while panels are open); the cmdk search input swallows the first Escape, so the audit closes sheets explicitly.
- Known dev-only noise: the MapLibre worker is copied only during `npm run build`, so `vite dev` logs a worker 404 and the map canvas stays blank in dev captures. Production output is unaffected.

## 2026-12-20 � Poseidon / BLS / sealed-branch captures

- `docs/visual-audit/poseidon-cipher-war-room-1440x900.png` - War Room Cipher tab with the Poseidon branch commitment, parent-linked DAG node, BLS12-381 aggregate attestation and the Ascon-128a + XChaCha20-Poly1305 seal form.
- `docs/visual-audit/models-observatory-1440x900.png` - the 34-model observatory sheet unchanged.
- `docs/visual-audit/workspace-390x844.png` - mobile command dock and scrubber with no clipping.

## 2026-12-20 - Level 5 captures: grand strategy, source archive and split comparator

Captured with the Playwright browser at `1440x900` and `390x844`; the PNGs live in `docs/visual-audit/` and are append-only.

- `docs/visual-audit/level5-grand-strategy-1440x900.png` - Grand Strategy Turn Engine after two decades: Naval Escort and Granary Subsidies enacted, with Lotka-Volterra trade, Turchin PSI, Sinkhorn flow shares, the trade/stress sparkline and the decade ledger.
- `docs/visual-audit/level5-split-comparator-1440x900.png` - Split A/B comparator with the draggable curtain at 58%: recorded baseline on the left, a one-fork branch on the right, live GDP/trade/prosperity/famine deltas and the curtain slider.
- `docs/visual-audit/level5-source-archive-390x844.png` - mobile Source Archive: recorded-ink versus branch metric strip, kind tabs and paraphrased primary-source folios.
- Known dev-only noise persists: the MapLibre worker is copied only during `npm run build`, so the `vite dev` map canvas stays blank in these captures.


## 2026-12-20 - Level 6 captures: command rail, shock injector and era sheet

- `docs/visual-audit/level6-command-rail-1440x900.png` - full-bleed map with the floating Archival Command Rail (Era, Models 34, Shocks, War Room, Sources) and the compact readout.
- `docs/visual-audit/level6-shock-injector-1440x900.png` - Shock Injector sheet with a Surat port-blockade candidate and the four instant delta cards.
- `docs/visual-audit/level6-era-timeline-390x844.png` - mobile Era & Timeline sheet: scrubber, diagnostics, branch/long-game/dispatch actions and the era event list.
- Flaw found and fixed during the audit: the Fiedler/Turchin diagnostic badges overflowed the mobile sheet; `.era-sheet .diag` now refuses to shrink so `flex-wrap` actually wraps them.

## 2026-12-21 - Level 7 captures: commander, Merkle forks and semantic archive

Captured with `scripts/visual-audit.mjs` (Playwright, Chromium) against the local dev server at `1440x900` and `390x844`; the PNGs live in `docs/visual-audit/` and are append-only. The audit closed with **AUDIT CLEAN: no console or page errors**.

- `desktop-1440x900-15-grand-strategy-commander.png` - Grand Strategy drawer after consulting the QRE + MCTS commander: ? slider, Dove posture badge, per-lever QRE shares and visit-counted MCTS moves with adopt buttons.
- `desktop-1440x900-16-grand-strategy-merkle.png` - Timeline tab: main branch hashes, a deterministic PCG64 what-if fork three turns back, the common ancestor and the trade/PSI/prosperity diff badges. The resizable hash/diff panes are the dependency-free `ResizablePanels` primitive.
- `desktop-1440x900-18-split-merkle.png` - Split A/B comparator with the new Merkle branch card in the top-right: A/B head hashes, shared depth and common ancestor.
- `desktop-1440x900-10-archive-semantic-search.png` - Source Archive cross-referencing with the offline PQ + SimHash index: query "Mughal road sarais caravans", eight ranked folios and per-card PQ distance / SimHash Hamming badges.
- `mobile-390x844-11-grand-strategy.png` - mobile Grand Strategy drawer at full width with the one-column lever grid; the command rail stays pinned to the bottom.
- The audit script's locators were refreshed for the Level 6 command rail (the old dock names no longer exist) and now cover the commander, Merkle and semantic-search surfaces. The MapLibre worker remains a dev-only 404, so the base map is blank in dev captures; the production build copies the worker into `dist`.

## 2026-12-21 - Level 8 captures: supply transport, Kalman recon and campaign sandbox

Captured with `scripts/visual-audit.mjs` (Playwright, Chromium) at `1440x900` and `390x844`. This pass ran against the production preview (`npm run build` then `npm run preview`, `AUDIT_URL=http://localhost:4174/`) so the MapLibre worker and WebGL layers render; the audit closed with **AUDIT CLEAN: no console or page errors**.

- `desktop-1440x900-17-grand-strategy-logistics.png` - Logistics tab: Sinkhorn supply rows per sector, routed-corridor count, sector alerts and the Kalman recon card with accepted/gated counters.
- `desktop-1440x900-18-campaign-builder.png` / `19-campaign-builder-edited.png` - Campaign sandbox with force allocation inputs, depot rations, victory sliders and the Elias-Fano share code plus Merkle-DAG root.
- `desktop-1440x900-21-theater-overlays.png` - the map with OT supply flow lines (gold dashes), the 95% recon confidence ellipse around the estimate and depot markers. This is the first capture in which the WebGL overlay layers are visible; earlier dev-server captures had a blank canvas because the MapLibre worker is only copied into `dist`.
- `desktop-1440x900-22-split-merkle.png` - Split A/B comparator with the Merkle branch card.
- `mobile-390x844-12-grand-strategy-logistics.png` - mobile Logistics tab: full-width drawer with one-column controls.

## 2026-12-21 - Level 9 captures: treaty bargaining and multi-era switcher

Captured with `scripts/visual-audit.mjs` (Playwright, Chromium) against the production preview at `1440x900` and `390x844`; the audit closed with **AUDIT CLEAN: no console or page errors**.

- `desktop-1440x900-18-treaty-desk.png` - Grand Strategy Logistics tab scrolled to the treaty desk: Kalai-Smorodinsky and Nash solutions, 57 enumerated coalitions, stable-coalition badges, the asymmetry/supply/bottleneck readout and the KS equation.
- `desktop-1440x900-25-era-switcher.png` - Era & Timeline sheet with the three multi-era cards: Mughal-Rajput 1560s (supply �0.85), Deccan-Maratha 1760s (�0.72) and Continental Rail 1914 (�1.35), each with its corpus label and terrain-friction tensor.
- `desktop-1440x900-26-era-switched.png` - after entering the Mughal-Rajput campaign: masthead title, 1556-1580 range, year 1560, the new hub network, depot markers, OT supply flow lines and the Kalman confidence ellipse.
- `mobile-390x844-14-era-switcher.png` / `15-era-switched.png` - the same switcher and switch at 390x844.
- This pass ran against the production preview so the MapLibre worker and WebGL overlay layers render; earlier flat captures were taken against the dev server where the worker is absent.

## 2026-12-21 - Level 10 audit rerun: tensors, max-flow and coalition stability

`scripts/visual-audit.mjs` was rerun against the production preview at `1440x900` and `390x844` and closed with **AUDIT CLEAN: no console or page errors**. The captures refresh the existing Level 9 files (era switcher, switched era, treaty desk); no new file names were produced, and the tracked captures were left at their committed versions to keep the archive append-only. The new readouts exercised in the pass: the per-era tensor eigen label in the switcher, the Sinkhorn max-flow/min-cut line, and the Shapley / core / nucleolus rows in the treaty desk.

## 2026-12-22 - Level 11 audit: fog heatmap, interdiction desk and IS-MCTS

`scripts/visual-audit.mjs` was run at `1440x900` and `390x844` and closed with **AUDIT CLEAN: no console or page errors**. The tracked captures were left at their committed versions to keep the archive append-only.

- The Layers popover pass now toggles the new **Fog** heatmap layer off and on alongside Recon.
- The Grand Strategy Logistics pass waits for the **SIR fog posterior** readout after a recon action and exercises the **Interdiction desk** (budget slider, residual throughput, raided corridor badges, follower-solve count).
- The Commander pass runs **IS-MCTS** after the QRE commander and waits for the information-set report (recommended treaty action, visit badges, hidden-world count and KS utility).

## 2026-12-22 - Thirty-case-study atlas audit (Playwright MCP)

Audited with the Playwright MCP browser against the production preview at `1440x900` and `390x844`. The final pass had **zero console errors and zero page errors**. Captures are append-only in `docs/assets/`:

- `case-studies-desktop.png` / `case-studies-mobile.png` - the Comparative Atlas sheet: theme chips, 2600 BCE-1991 CE scrubber with three tick lanes, era bookmarks and the chronological register. No horizontal overflow (`documentElement.scrollWidth === viewport width` at both sizes).
- `case-study-muziris-desktop.png`, `case-study-historiography-desktop.png`, `case-study-meanwhile-desktop.png` - the four-tab analysis pane, evidence card and simultaneous-world notes.
- `case-study-live-dossier-desktop.png` - live Wikipedia + Wikidata enrichment with a Commons image fallback card (no broken image).
- `case-study-historian-desktop.png` - the deterministic grounded historian answer after the oracle route was disabled.
- `case-study-partition-mobile.png` - mobile analysis after the scroll fix below.
- `atlas-mobile-map.png`, `case-markers-map-desktop.png`, `case-markers-cluster-zoom.png` - the clustered case pins on the map and the cluster expansion.

Flaws caught in the captures and fixed:

1. **Wasm 404 console error.** The optional `wasm/chronicle_atlas.js` import ran even when the artifact was absent. It is now gated behind `VITE_WASM_TIMELINE=1`, documented in `.env.example`.
2. **Oracle 404 console error in static preview.** Asking the historian tried `/api/case-oracle` where no serverless runtime exists. The oracle is now gated behind `VITE_ORACLE_ENABLED=1`; the deterministic answer remains the default and the console stays clean.
3. **Mobile analysis opened mid-scroll.** Selecting a case on 390x844 left the sheet scrolled past the title and back button. The sheet now scrolls to the top on narrow viewports only; desktop keeps its register position.

The map clustering, cluster expansion and point-to-sheet opening were exercised in the same pass. The OHM boundary toggle was exercised; for the 1757 Palashi viewport it returned no dated outlines and correctly reported that the overlay stays empty rather than showing modern borders.

## 2026-12-22/23 - Phase 2: bundled polities, Wasm timeline and 500-event pacing

Audited with the Playwright MCP browser and the local `scripts/perf-audit.mjs` harness against the production preview and the live deployment. Captures (append-only):

- `bundled-era-mughal-1715.png` - Palashi 1757 with the bundled 1715 CE polity layer. The status line reads: "Bundled 1715 CE polity snapshot (earlier than the requested year by 42 years) ... At this site: Mughal Empire." Modern base boundaries are hidden.
- `bundled-era-mauryan-323bce.png` - Ashoka 261 BCE with the bundled 323 BCE layer; at Dhauli the resolved polity is Magadha. The camera flew to the case region via "Show on map".
- `case-comparison-desktop.png` - the Compare Two mode (Ashoka vs Fall of Constantinople) with the split dossier and synthesis.
- `case-partition-mobile-final.png` - 390x844 analysis with zero horizontal overflow (`documentElement.scrollWidth === 390`).
- `perf-stress-500.png` - the `?stress=500` capture from the performance harness.

Performance: `?stress=500` seeds 500 deterministic synthetic events alongside the 30 flagship studies. The harness warms up, then performs 80 timeline scrubs and records `requestAnimationFrame` pacing. Latest passing run (`docs/performance-audit.json`): **16.7 ms median frame time, 59.9 FPS**, 9/80 long frames, p95 83.3 ms, and a 0.0 MB heap delta after forced GC (varies with GC and debounced commits). The Rust/Wasm engine was reported by the timeline chip, and the 500-event stress band was loaded.

Optimisations made after the first failing runs (2-20 FPS):

1. Froze the WebGL map to a half-resolution JPEG snapshot while a sheet is open; the live canvas is hidden but stays mounted.
2. Replaced the native range thumb with an invisible, still keyboard-accessible input, because the native thumb repaint dominated frame time in software rendering.
3. Moved the cursor to a composited `translate3d` layer with a 220 ms CSS interpolation, throttled to ~20 Hz updates.
4. Throttled the numeric readout to ~4.5 Hz and debounced the heavier derived panels to 400 ms, with immediate commit on pointer/key release.
5. Memoised the 30-card register, moved year-dependent text out of card styles, and added paint containment.

Live oracle: `/api/case-oracle` is deployed with `VITE_ORACLE_ENABLED=1` and returns HTTP 200. The configured OpenRouter provider returned no response, so the UI displayed the deterministic grounded archive answer and reported the provider fallback reason. No oracle answer is claimed. Provider cascading (Gemini -> OpenRouter -> OpenAI -> Mistral), one corrective retry and the client-side year/citation guard are implemented and type-checked.

Figma MCP was intentionally skipped in this phase because the Starter-plan call limit is exhausted.

## 2026-12-23 - Phase 3: bundled polities, toponyms, causal graph and 2,000-event pacing

Playwright MCP audit against the production preview at 1440x900 and 390x844, plus a live pass. Append-only captures: `phase3-base-map-check.png`, `phase3-bundled-borders-places.png`, `perf-stress-2000.png`, `live-phase2-mobile.png`.

Findings and fixes:

- **Palashi 1757**: the bundled 1715 CE snapshot resolves the site to the Mughal Empire and draws visible polity fills/outlines with modern base boundaries hidden. The status line reports the exact era, the 42-year offset and the resolved polity.
- **Toponym collisions**: Varanasi/Banaras and Calcutta/Kalikata were drawn as overlapping labels. Places are now merged in half-degree buckets, the most recently attested name wins, and older names are kept as `formerNames` in the tooltip. The final view shows one marker each for Patna, Banaras and Kalikata.
- **Hierarchy tooltip**: hovering a bundled polity shows `Mughal Empire`; the parsed cache now carries `suzerain`, so the popup can render Polity -> Suzerain -> Cultural sphere when those differ. The previous cache was versioned to v3 after the schema change.
- **Base map blank frame**: one early capture showed no OpenFreeMap tiles. A reload after 6 seconds rendered normally; this was tile-load timing, not a style regression.
- **Mobile**: 390x844 case sheet has zero horizontal overflow (`documentElement.scrollWidth === 390`), the Rust/Wasm chip is visible, and the sheet returns to the analysis header on selection.

Performance (`?stress=2000`, 80 scrubs, final passing run in `docs/performance-audit.json`): median 16.7 ms (59.9 FPS), p95 16.8 ms, worst 33.4 ms, no frame above 50 ms, 0.0 MB heap delta after forced GC, Rust/Wasm engine and the 2,000-event stress band active. Earlier runs of the same scrub path varied (p95 up to 83 ms) under software rendering; the median and heap result were stable, the tail was not. The gate is encoded in `scripts/perf-audit.mjs`.

Live oracle: `/api/case-oracle` returns HTTP 200 with diagnostic headers. The configured OpenRouter provider returned no response in the live test, so the grounded archive answer was shown with that reason. No oracle answer is claimed. Figma MCP was skipped because the Starter quota is exhausted.
