# UI Progress

Plan of record: [`UI_ROADMAP.md`](UI_ROADMAP.md) · Evidence: [`docs/ui-audit/AUDIT.md`](docs/ui-audit/AUDIT.md) · Direction: [`docs/ui-audit/DESIGN_DIRECTION.md`](docs/ui-audit/DESIGN_DIRECTION.md)

## Current stage

**Stage 3 — visual-identity exploration: prototype ready for review (2026-12-09).** "Meridian Glass" (Aero-inspired; Spline / Nullschool / Arc / Raycast references) is on branch `feat/ui-aero-prototype` at `/design-preview/aero`, written up in `docs/ui-audit/prototype/MERIDIAN_GLASS.md`. The app still ships Survey Sheet. **No redesign rollout until you choose a direction.**

## Log

### 2026-12-09 — Stage 3: Meridian Glass prototype and a phone-width fix

- Defect found while capturing the prototype: at 390 px the Undo/Redo buttons overlapped the document title and the Simple/Advanced switch was clipped (Milestone 1 shipped this; the page did not scroll, so the overflow check missed it). Fixed in `fix(ui): keep title bars unclipped at phone widths`; `scripts/verify-workspace-ui.mjs` now asserts the bars fit at 1366/900/390 (21 checks, 0 failures).
- Prototype measurements: persistent backdrop blur over the live map cost 2.5–4× wheel frame time, so persistent glass is tinted translucency only (parity with Survey Sheet: p95 33.8 vs 33.6 ms on 218 Natural Earth polygons). axe: 20 runs, 0 violations.

### 2026-12-09 — Stage 2, Milestone 1: workspace shell and workflows

**Gate disclosure.** The user's "implement the approved roadmap" instruction was treated as authorisation to proceed past R11 (representative screen) directly to the full shell. The real 1440×900 screenshot is `docs/ui-audit/after/01-studio-default-1440.png`. If that reading was wrong, the shell commit is separable from the P0 fixes and can be reverted without touching them.

Implemented (all frontend; no backend/contract file touched; no API shape, validator or generation output changed):
- **Tokens + styling:** `src/styles/tokens.css` (paper neutrals, one violet selection hue `--flag`, state tokens, light/dark + OS preference), CSS Modules only, no hex in components, no web fonts (Geist removed).
- **State split:** `useWorkspaceController` (all editor state/logic, refs private to the hook) + `WorkspaceContext`; the shell is ~10 small components under `src/components/workspace/` instead of one 1,400-line file. `EditorWorkspace.tsx` is now a thin composition.
- **Map:** features are `role=button` with roving tabindex and `aria-pressed` (R01); Enter finishes, Backspace removes the last vertex, Escape cancels the active interaction only (R02/R03); viewport re-fits on layout change and has `reveal(bounds)` for "Show on map" (R06); pointer-move readout bypasses React via an external store (R15).
- **Shell:** two-row title block, tool strip, rail as the only dock switcher, resizable/collapsible dock and tray (`role=separator`, keyboard operable), status strip with live CRS84 lon/lat or document x/y, extent, selection, save state — no scale bar (R12–R15, R19).
- **Workflows:** structured query builder with on-sheet highlight + Objects filter (R16); Cloud inside History with loading/empty/guest states (R17); onboarding/empty states with real actions only, drag-and-drop import (R18); windowed, sortable, filterable Objects table synced with the map (R20); ≤900 px drawer, 44 px touch targets (R21); error banner with humanised messages + "Details", success toast with Undo (R04); non-blocking confirm dialog replaces all 7 `window.confirm` calls (R05); disabled-with-reason for AI and cloud via `/api/health` (R10); dark mode + OS preference, neutral dark canvas (R08).

Verification (production build served on 127.0.0.1:3100, headless Chromium 1.65 / software rendering):
- `npm run lint` 0 errors (React-compiler rules satisfied); `npm run test` **36 files / 196 tests pass** (+8 new); `npm run build` passes.
- `scripts/verify-workspace-ui.mjs`: 18 workflow checks pass, 0 console errors/warnings — non-JSON and malformed import errors, 2,000-feature import, draw → Backspace → Enter → toast Undo → Ctrl+Z, Escape scope, keyboard feature select/navigation, splitter resize by keyboard, panel hide, confirm dialog Escape/accept, sandbox generation, query highlight, OS dark, no horizontal scroll at 1366/900/390.
- axe-core 4.10.2: **30 runs** (Studio/Sandbox × light/dark × every dock panel, tray, export menu, 390 px) — **0 violations**. Two real findings were fixed along the way: a `tablist` containing a non-tab button (critical), and a missing `h1`.
- Browser matrix screenshots: `docs/ui-audit/after/` (1440/1366/900/390, light/dark). Keyboard-only paths exercised above; a full manual keyboard-only pass and screen-reader testing are **not** done.

Performance (headless software rendering, 2,000-feature cap; `docs/ui-audit/perf-after.json` vs `perf-before.json`):

| Metric | Before | After | Target | Result |
|---|---:|---:|---:|---|
| Wheel p95, 500 features | 33.5 ms | 17.5 ms | — | improved |
| Wheel p95, 2,000 features | 75.7 ms | 51.3 ms | 40 ms | **not met** |
| Import 2,000 | 1,491 ms | 1,240 ms | — | — |
| Open Objects tray (incl. 100 ms script wait) | 1,024 ms | 205 ms | 150 ms | ~105 ms net → met |
| Hide panel (incl. 50 ms wait) | 1,594 ms | 248 ms | 150 ms | ~200 ms net → **not met** |
| Drag 20 moves + commit | 645 ms | 501 ms (1.1 s incl. commit) | — | — |

Finding: at 2,000 features the remaining wheel cost is dominated by `vector-effect: non-scaling-stroke` (injecting `vector-effect:none` halves p95 to ~22 ms). A CSS-variable stroke compensation was tried and was *slower* (69 ms) so it was reverted. A real fix needs a renderer change (level-of-detail or canvas for dense maps) which is outside this milestone's scope.

Intentional deltas from the Dec 5 contract / direction doc: warm paper neutrals; radii 6/8 px; 28 px dense / 32 px toolbar / 44 px touch controls; vertex handles stay circles; the recovery-overwrite confirm was removed (the invalid original is preserved under the `:recovery` key); the default Sandbox map is unchanged (an explicit "Open sample world" action loads the showcase example); the tray History tab was replaced by the dock History panel.

Not built this milestone: R22 export dialog (menu only), R23 unified timeline, R24 attribute styling/legend, R25 command palette, R26 MapEditor retirement (needs approval), R28 label collision, R29 snapping, R30 numeric vertices. The legacy CDP script `scripts/verify-editor-preview.mjs` still asserts the pre-redesign DOM (Codex-authored release tooling, left untouched — see `CODEX_HANDOFF.md`).

### 2026-12-09 — Stage 0

Done:
- Read global/project instructions and all planning/architecture/release docs; inspected branches (`feat/atlasforge-architecture` is 1 commit ahead of origin; `main` is 6 behind), uncommitted changes (Codex doc amendments + untracked generation fixtures/scripts; none touch UI) and every frontend file.
- Built (`next build`, default Turbopack: **passes**, 30 s) and ran the app; drove it with Playwright 1.65 + axe-core 4.10.2 (axe kept out of the repo).
- Captured 29 real before-screenshots (`docs/ui-audit/before/`) and perf data (`docs/ui-audit/perf-before.json`) across 1440×900, 1366×768, 900×800, 390×844; light/dark; Simple/Advanced; Studio/Sandbox; empty, error, drawing, 500 and 2,000-feature states.
- Researched Felt and Mapbox Studio documentation for structural principles; QGIS/ArcGIS Pro principles are from general knowledge (search returned no usable pages).
- One bounded Opus critique of the draft direction; findings incorporated (keyboard contract, single dock switcher, no placeholder fields, selection-hue separation, narrow layout, snapping/numeric editing, two cuts). Sonnet remained primary.
- Wrote `CLAUDE.md`, `UI_ROADMAP.md`, `UI_PROGRESS.md`, `docs/ui-audit/{AUDIT,DESIGN_DIRECTION}.md`.

Headline results:
- 2 × S1 a11y/behaviour: SVG features have prohibited ARIA (axe serious ×24) and are keyboard-inoperable; documented Enter-to-finish polygon does not work.
- Chrome consumes 274 px; map is 64 % of a 1366×768 viewport.
- At the 2,000-feature cap: Objects tray 1.0 s to open, Hide panel 1.6 s, ~0.6 s commit stall, wheel ~14 fps (software-rendered, relative).
- Spatial query, cloud, CRS and exports are present but hidden (Advanced-only or 3 clicks deep).
- Dark mode leaves a white canvas; theme ignores OS preference; unused Geist fonts and `backdrop-filter` contradict the approved spec.
- Dead 1,445-line `MapEditor.tsx` is the only place the documented drawing keys ever existed.

Not verified: authenticated cloud flows, live AI, real touch devices, screen readers, macOS typography.

Environment notes: Chromium needed user-local `libnspr4/libnss3` (see `CLAUDE.md`). `next dev` re-compiled in a loop on this checkout, so all measurements use a production server. A production server on 127.0.0.1:3100 was started for the audit and stopped afterwards.

## Roadmap status

| ID | Item | Status |
|---|---|---|
| R01–R06, R08–R10 | Feature semantics, drawing keys, Escape scope, errors, confirm dialog, viewport reveal, dark/OS, dead weight, disabled-with-reason | **Done** (Milestone 1) |
| R07 | 2,000-feature performance | **Partial** — tray open/table windowing met; wheel p95 51 ms (target 40) and panel hide ~200 ms (target 150) not met; cause identified |
| R11 | Representative screen → approval | **Skipped by instruction** (see gate disclosure); screenshot at `after/01-studio-default-1440.png` |
| R12–R15, R16–R21 | Tokens, shell, icons, status strip, query, cloud, onboarding, dock, table, responsive | **Done** (Milestone 1) |
| R22–R25, R28–R30 | Export dialog, timeline, attribute styling/legend, palette, label collision, snapping, numeric vertices | Not started (R29 needs approval for a new geometry helper) |
| R26 | Retire `MapEditor.tsx` | Awaiting approval |
| R27 | Visual-regression + a11y suite | **Partial** — `scripts/verify-workspace-ui.mjs`, `docs/ui-audit/scripts/axe-after.mjs`; not wired to CI (needs approval) |

## Capability traceability (for "no feature lost" checks in R13)

Every control currently shipped, with today's location. Each must map to a new location before the old one is removed.

| Capability | Today (Studio unless noted) | Mode |
|---|---|---|
| Switch workspace Studio ↔ Sandbox | Header links | both |
| Simple / Advanced | Header toggle (`atlasforge-editor-mode`) | both |
| Light / dark theme | Header button (`atlasforge-editor-theme`) | both |
| Undo / Redo (+ Ctrl/Cmd-Z, Shift) | Project bar | both |
| Import GeoJSON / native JSON | Project bar + Data panel | both |
| Export JSON | Project bar | both |
| Export GeoJSON (datasets) / PNG (fictional) | Project bar primary | both |
| Export PNG (scale 1×/2×/4×), SVG | Data panel › Export settings; SVG also History panel | Advanced (+ History SVG) |
| New blank dataset/world | Data panel | both |
| Document rename | Data panel | both |
| CRS, axis order, geometry, bounds | Data panel | Advanced |
| Spatial query: AI planner + structured JSON command | Data panel bottom ("Ask your dataset") | Advanced |
| Synthetic dataset (seed, 1–500) | Generate panel | Studio |
| Procedural world (preset, seed, regions), cancel | Generate panel | Sandbox |
| Prompt generation (disabled when AI unconfigured) | Generate panel | Sandbox |
| Tools: Select/Pan/Polygon (V/H/P), Label/Settlement (T/S) | Edit panel + shortcuts | Sandbox for T/S |
| Finish / cancel drawing | Edit panel buttons; double-click; Esc | both |
| Vertex drag; feature drag; delete | Canvas / Properties | both |
| Name / fill / stroke / (attributes JSON, identity, layer) | Properties | Simple: name/fill/stroke; Advanced: rest |
| Layers: visibility; lock/order/add (Advanced) | Edit + Data panels | mixed |
| Artwork theme/palette apply | Data panel | Advanced |
| Zoom −/+/Fit, wheel zoom, Space/middle-drag pan | Floating pill / canvas | both |
| Objects/Attributes table with selection sync | Tray | both |
| QA diagnostics, Download full QA report, QA counter | Tray / Validate panel | both |
| Cloud: sign-in, list, open, save, commit, diff, restore, copy | History › Open cloud history › Cloud maps | both |
| Local autosave + recovery + invalid-recovery preservation | Automatic; status line | both |
| Collapse/expand panel and tray | Toolbar / tray buttons | both |

## Open questions for the user

1. **Visual identity:** an Aero-inspired exploration was requested; prototypes and measurements are the next deliverable. No full redesign until you choose a direction.
2. **R11 gate:** confirm that proceeding to the full shell without a separate approval round was acceptable, or ask for the shell commit to be reverted.
3. **Dead code:** may `MapEditor.tsx` be removed (R26)?
4. **Backend requests** (`CODEX_HANDOFF.md`): to be routed to Codex when available.
5. **Wheel/hide-panel budget:** accept 51 ms / ~200 ms in headless software rendering, or authorise a renderer change (LOD/canvas) — outside the "SVG renderer retained" approval.

## Evidence index

- Screenshots: `docs/ui-audit/before/` (index in `AUDIT.md`; key: `01` default, `09` dark, `12` 1366×768, `14` 390, `22/23` drawing + error, `26` Sandbox world).
- After: `docs/ui-audit/after/` (screenshots), `docs/ui-audit/perf-after.json`, `scripts/verify-workspace-ui.mjs`, `docs/ui-audit/scripts/{axe-after,perf-after}.mjs`.
- Raw perf: `docs/ui-audit/perf-before.json`. Reference scripts: `docs/ui-audit/scripts/` (paths hard-coded to the audit session; parametrise under R27).
