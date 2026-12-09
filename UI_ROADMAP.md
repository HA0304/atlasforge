# AtlasForge UI Roadmap

Owner: Claude (frontend engineering + UI/UX). Backend/architecture: **not owned** (see `CLAUDE.md`).
Baseline: audit of 2026-12-09 — evidence in [`docs/ui-audit/AUDIT.md`](docs/ui-audit/AUDIT.md), direction in [`docs/ui-audit/DESIGN_DIRECTION.md`](docs/ui-audit/DESIGN_DIRECTION.md), screenshots in `docs/ui-audit/before/`.
Status of this document: **proposed — awaiting human review.** Nothing below has been implemented.

## 1. Direction in one paragraph

"Survey Sheet": the map is the sheet; chrome is the margin. CRS, extent, cursor coordinates, scale and validation state become ambient, structured UI (tabular monospace, hairline rules, one selection hue, text+shape+colour for state). Chrome shrinks from 274 px to ~152 px so the map gets ≥ 75 % of the viewport. The approved Dec 5 contract is the baseline; six deltas need approval (`DESIGN_DIRECTION.md` §7). A bounded Opus critique informed the revision; the keyboard contract and narrow layout (§8 there) are now part of the plan.

## 2. Process gates (from `AGENTS.md`)

- **Gate-exempt** work = bug, accessibility and performance fixes that keep the approved layout. May proceed after this roadmap is accepted.
- **Gate-bound** work = anything that changes shell layout, tokens, iconography or hierarchy. Requires: one representative screen built from **real application components** in `/design-preview` → real 1440 px browser screenshot → human approval → only then roll out. Screenshot creation is not approval.
- Every change: targeted tests → `npm run lint && npm test && npm run build` at batch boundaries; browser checks for light/dark, keyboard, 390/900/1440 (and 1366×768).
- No CI-workflow edits without approval. No new runtime dependency without approval.

## 3. Prioritised backlog

Priority: **P0** fix first (broken/inaccessible/misleading) · **P1** core redesign and workflows · **P2** polish/scale. Size: S ≤ 0.5 d, M ≈ 1–2 d, L ≈ 3–5 d. Gate: **E** exempt, **B** bound.

### P0 — defects and accessibility (Phase 1, gate-exempt)

| ID | Item | Gate | Size | Affected files | Acceptance criteria | Backend dep. |
|---|---|:-:|:-:|---|---|---|
| R01 | Give SVG features valid semantics; make them keyboard-operable (roving tabindex, Enter/Space select, arrow-key vertex nudge optional, Delete honours locked layers) — AUDIT F1, F2 | E | M | `src/components/MapFeature.tsx`, `MapViewport.tsx`, `EditorWorkspace.tsx` | axe run on 4 states (Studio/Sandbox × light/dark × Simple/Advanced) reports 0 violations; every feature reachable and selectable by keyboard alone; visible focus ring on canvas features; unit test for focus order | None |
| R02 | Implement documented drawing keys: Enter finishes, Backspace removes last vertex, Escape cancels; align README/`editor-ui.md` — B1 | E | S | `MapViewport.tsx` / `EditorWorkspace.tsx`, `README.md` | Browser test: 4 clicks + Enter creates a polygon (one undo entry); Backspace shortens path; keys ignored while typing in inputs | None |
| R03 | Escape must cancel only the active interaction; panel closes only on explicit control or when a mobile drawer has focus — B3 | E | S | `EditorWorkspace.tsx` (keydown handler) | Escape with no active interaction changes nothing; with drawing active it cancels drawing and keeps panel; unit/browser test | None |
| R04 | Human error and success surfaces: banner + "Show on map"; translate known validator strings; raw path in details; fix the contradictory "Geometry checks passed" beside an error; success toast with Undo — E, G | E (banner placement follows existing layout) | M | `EditorWorkspace.tsx` (+ new `src/components/feedback/*`), CSS module | Each of the 3 audited failures (non-polygon import, malformed JSON, self-intersection) shows a plain-language message adjacent to the map, retains the document, never shows "checks passed" while an error is current; `role="alert"` for errors, `role="status"` for success | **Request** (non-blocking): structured error codes from `validateV2`/`validateEdit` (today string paths) — frontend maps known patterns meanwhile |
| R05 | Replace 7 blocking `window.confirm` calls with non-blocking confirm popover/dialog (focus-trapped, Escape closes, names the undo path) | E | M | `EditorWorkspace.tsx`, `CloudMaps.tsx`, `WorldGeneration.tsx` | No `window.confirm` in live code; keyboard-operable; Playwright tests no longer need dialog handlers; destructive default is Cancel | None |
| R06 | Fix viewport behaviour on layout change; add *zoom to selection* / *show on map* for table rows and QA items — B4 | E | M | `MapViewport.tsx`, `EditorWorkspace.tsx`, `src/lib/geometry/viewport.ts` (pure helper + tests) | After opening tray/toggling panel the map is not clipped unless user has panned; selecting an off-screen row brings feature into view; new pure `fitBounds`/`reveal` function unit-tested | None |
| R07 | Performance at the 2,000-feature cap — H1–H3: window the Objects table; memoise panels/viewport; stabilise `invalidFeatureIds`; move autosave serialisation and `qaReport` off the interaction path (idle/Worker) | E | L | `EditorWorkspace.tsx` (split), new `ObjectsTable`, `MapViewport.tsx`, `src/lib/editor/*` | On the audit fixture (`parcels2000.geojson` method, recorded in `perf-before.json`) in the same environment: open Objects ≤ 150 ms, hide panel ≤ 150 ms, drag commit stall ≤ 150 ms, wheel p95 ≤ 40 ms; 24/500-feature results not regressed; no behavioural diff (existing 188 tests green) | None (if QA/serialisation moves to a Worker it uses existing pure modules unchanged) |
| R08 | Dark mode correctness + `prefers-color-scheme` default; neutral dark canvas/zoom control — F4 | E | S | `EditorWorkspace.tsx`, `EditorWorkspace.module.css`, `MapViewport.tsx` (canvas background only for studio appearance) | First visit follows OS scheme; saved preference wins; no white slab behind dataset in dark; contrast axe clean | None |
| R09 | Remove dead weight: unused Geist fonts and `globals.css` Arial/palette conflict; remove `backdrop-filter` blur (returns to spec) — H4, H5 | E | S | `src/app/layout.tsx`, `src/app/globals.css`, `EditorWorkspace.module.css` | No font file requests on `/studio`; computed font = approved stack; no `backdrop-filter` in built CSS; transfer ↓ ≈ 40 KB | None |
| R10 | Disabled-with-reason for unavailable features (prompt generation; cloud when unconfigured) using `/api/health` capabilities | E | S | `WorldGeneration.tsx`, `CloudMaps.tsx`, new small `useCapabilities` hook | "Generate from prompt" explains "AI is not configured on this server; procedural generation is available"; no mock result ever shown | None (endpoint exists) |

### P1 — redesign and workflows (Phases 2–4, gate-bound unless noted)

| ID | Item | Gate | Size | Affected files | Acceptance criteria | Backend dep. |
|---|---|:-:|:-:|---|---|---|
| R11 | **Representative screen** for Survey Sheet (Studio, Simple, dataset selected, QA tray open) in `/design-preview` using real components + tokens; 1440 px screenshot for approval | B | L | `src/app/design-preview/page.tsx`, `StudioPreview.tsx`, new `src/styles/tokens.css`, shell components | Screenshot captured at 1440×900 light **and** dark, submitted; no rollout before written approval; deltas §7 individually accepted/rejected | None |
| R12 | Token layer + restyle shell: CSS custom properties for type/colour/shape/state, single styling system (retire ad-hoc Tailwind in `CloudMaps`), 12 px minimum text, tabular mono for data | B | L | new `tokens.css`, `EditorWorkspace.module.css` → split per component modules, `CloudMaps.tsx`, `WorldGeneration.tsx` | No hex literals in components (lint-style grep test); text ≥ 12 px everywhere; both themes pass axe contrast | None |
| R13 | Re-compose shell: Row 1 + title-block Row 2 + tool strip + status strip; Import/Export menus; chrome ≤ 160 px | B | L | `EditorWorkspace.tsx` split into `Shell`, `TitleBlock`, `ToolStrip`, `StatusStrip`, `Dock`, `Tray` | Canvas ≥ 75 % of viewport at 1366×768 and ≥ 80 % at 1440×900; all existing capabilities reachable (traceability table in `UI_PROGRESS.md`); no feature lost; keyboard + SR labels for every control | None |
| R14 | Icon set: ~16 monoline inline-SVG glyphs (select, pan, polygon, label, settlement, data, generate, edit, validate, history, layers, zoom, fit, import, export, undo/redo); replace letter chips; tooltips with shortcuts, `aria-keyshortcuts` | B | M | new `src/components/icons.tsx`, `ToolStrip`, rail | No dependency added; every icon has text label or accessible name; shortcuts discoverable in-UI | None |
| R15 | Status strip: live cursor coordinates (CRS84 lon/lat; document x/y in Sandbox), visible extent, CRS, selection count, save state; **no scale bar or `1:n` ratio** (geodesic deferred; graticule ticks deferred) | B | M | `MapViewport.tsx` (emit pointer position via ref/callback without re-rendering the tree), `StatusStrip`, `src/lib/geometry/viewport.ts` | Coordinates match transform within 1e-6° in a unit test; pointer move causes no React re-render of features (verified by MutationObserver/profiler); copy-on-click | None |
| R16 | Query & Validate as first-class workflow (under the Validate rail category): structured builder in Simple, results highlighted on sheet, counts, AI planner with explicit unavailable state | B | L | `EditorWorkspace.tsx` (extract `QueryPanel`), `MapViewport.tsx` (highlight set prop), `src/lib/studio/query.ts` consumed unchanged | A user in Simple mode can run bbox + attribute queries without JSON; matches highlighted and listed; empty/error results explained; no query logic changed | **Request** (non-blocking): query results that carry per-feature reasons for `validate`; existing AST is sufficient for beta |
| R17 | Cloud as account control: header sign-in/save state, "Cloud maps" inside the History rail panel, revision list with loading/empty/error states, diff summary view | B | L | `CloudMaps.tsx`, `Dock`, `TitleBlock` | Sign-in reachable in 1 click; guest/unauthenticated/expired/offline states each have defined copy; revision list paginates; confirm for open/restore via R05 component | None for UI shell. **Request** (P2): map thumbnails + `updatedAt` display fields; visual diff geometry (today `diffDocuments` returns counts/metadata only) |
| R18 | Onboarding and empty states: first-run panel on empty/default document, real actions only; Sandbox opens on a generated showcase world (seed 90210, existing example) instead of the crude 8-gon | B (sample choice is E) | M | `src/lib/map/sampleMap.ts` consumers, `EditorWorkspace.tsx`, new `EmptyState` | New browser profile sees "Import GeoJSON · Generate sample · Draw" within the sheet; each button works; Sandbox first paint shows a rendered world; dismiss persists safely (try/catch) | None (reuses `examples/atlasforge-showcase.json`) |
| R19 | Properties/Layers dock: selection-driven grouping, colour swatch + hex with contrast hint, layer rows (visibility/lock/order) with counts; remove duplicate Layers blocks | B | M | `Dock`, `LayersPanel`, `PropertiesPanel` | One Layers surface; per-layer feature count; invalid hex rejected inline; same data operations as today | None |
| R20 | Attribute table: sort, text filter, column resize/visibility, row ↔ map sync, windowing (builds on R07) | B | M | `ObjectsTable` | 2,000 rows scroll at 60 fps (no long tasks > 50 ms in trace); sort stable; filter shown in tray header; keyboard row navigation | None |
| R21 | Responsive: ≤ 900 px single drawer + bottom sheet; tool strip becomes bottom toolbar; ≥ 44 px touch targets; no truncated primary actions; one-hand reach for tools | B | L | `Shell`, `Dock`, CSS | At 390×844: canvas ≥ 60 % of height, all controls ≥ 44×44 CSS px, 0 horizontal overflow, drawer focus-trapped, tools reachable; 900 and 1366 layouts verified; touch pan/zoom never mutates the map | None |

### P2 — polish and scale

| ID | Item | Gate | Size | Affected files | Acceptance criteria | Backend dep. |
|---|---|:-:|:-:|---|---|---|
| R22 | Export dialog with preview and settings (GeoJSON/JSON/SVG/PNG, scale, layers included) | B | M | `ExportDialog` | Preview matches download bytes' dimensions; settings persist; errors via R04 | None |
| R23 | History tab shows the **local undo stack** (labels) and cloud revisions in one timeline | B | M | `HistoryPanel`, `src/lib/editor/history.ts` (read-only use; label metadata is a **request** if not present) | Entries named, jump-to is single undo/redo batch; commit marker distinct from local steps | **Request**: undo entries carry a human label |
| R24 | Attribute-driven styling + legend for datasets (categorical/graduated fill on a property) | B | L | `MapFeature.tsx`, `Legend`, `PropertiesPanel` | Colour-blind-safe palettes; legend lists classes with counts; style stored in existing document style fields only if schema permits — otherwise session-only and labelled so | **Request/decision**: persistence of dataset styles requires a schema field (do not invent client-only persistence silently) |
| R25 | Command palette (`⌘/Ctrl-K`) listing every action + shortcut | B | M | `CommandPalette` | Every toolbar/menu action listed; screen-reader operable | None |
| R26 | Split/retire `MapEditor.tsx` (1,445 lines, dead) after confirming nothing references it; document disposition | E (needs approval to delete) | S | `src/components/MapEditor.tsx`, README/AGENTS notes | Zero importers; tests green; approval recorded in `UI_PROGRESS.md` | None |
| R27 | Visual-regression + a11y suite: Playwright screenshots for 6 states × 2 themes × 3 widths, axe assertions; run locally via `npm run test:browser` extension | E (CI wiring needs approval) | M | `scripts/verify-editor-preview.mjs`, new `tests/ui/*` | Baselines committed under `docs/screenshots/`; diff threshold documented; CI integration **proposed, not edited** | None |
| R28 | Label/legibility pass for Sandbox: collision-aware label placement and size-by-zoom (overlapping 40 px labels in default map) | B | M | `MapFeature.tsx`, `src/lib/export/mapSvg.ts` only if export parity is required | Labels never overlap at fit-zoom on the showcase worlds; export parity retained | **Request** if label placement must be shared with SVG/PNG export (shared module) |
| R29 | Vertex/edge snapping (toggle in status strip) with visible snap indicator; keeps shared boundaries sliver-free | B | M | `MapViewport.tsx`, new pure `src/lib/geometry/snap.ts` + tests (**additive file in a contract directory — needs approval**) | Snap tolerance in screen px converted to world units; unit tests for vertex/edge/none; drag commit remains one undo entry; off by default in Simple | None |
| R30 | Numeric vertex table in Properties (typed lon/lat or x/y), validated through the existing edit path | B | M | `PropertiesPanel`, existing `updatePolygonRingVertex` consumed unchanged | Edits obey bounds/self-intersection rules with R04 messages; one undo entry per commit; precision shown to 6 decimals, full value on copy | None |

## 4. Phase plan

| Phase | Contents | Exit |
|---|---|---|
| 0 ✔ | Audit, direction, docs | This stage |
| 1 | R01–R10 (gate-exempt) in small commits; keyboard contract per `DESIGN_DIRECTION.md` §8 | axe 0 violations; perf targets met; 188+ tests, lint, build green |
| 2 | R11 representative screen → **human approval** | Written approval of 1440 px light+dark screenshot and §7 deltas |
| 3 | R12–R15, R19 (shell, tokens, icons, status) | Canvas ≥ 75 %; traceability table complete |
| 4 | R16–R18, R20–R21 (workflows, responsive) | Journeys in §6 pass in browser |
| 5 | R22–R30 | Visual-regression baselines committed |

## 5. Backend / library dependencies (requests only — not owned by frontend)

None of P0 or the P1 shell items are blocked. The UI **consumes** existing contracts unchanged: `/api/health`, `/api/auth`, `/api/maps/*`, `/api/generate-map`, `/api/spatial-query`, `src/lib/studio/*`, `src/lib/cloud/*`, `src/lib/map/*`, the generation Worker.

Requests to route to the backend owner (Codex is unavailable; **do not implement meanwhile, do not invoke any other provider**). Each needs the user's decision on who owns it:

1. Structured validation errors (`code`, `featureId`, `vertexIndex?`, `params`) from `validateV2`/`validateEdit`/GeoJSON import instead of path strings — enables precise on-map highlights (R04, R16).
2. Per-feature location metadata on QA diagnostics (centroid or bbox) — otherwise the UI computes it from geometry it already has (acceptable fallback).
3. Map list display fields (thumbnail or checksum-keyed preview, `updatedAt`, feature count) from `/api/maps` (R17).
4. Revision diff carrying per-feature change geometry or ids with kind (today counts/metadata) (R17, R23).
5. Undo-entry labels in `src/lib/editor/history.ts` (R23).
6. Dataset style persistence field in the v2 schema (R24).
7. Geodesic units/CRS-aware scale bar — deferred in `architecture-decisions.md`; UI will not fake it.
8. `RELEASE_REPORT.md` note that the default Turbopack build now succeeds locally (it does as of 2026-12-09) — documentation correction for its owner.

## 6. Journeys that define "done" for the redesign

1. **First open → import → validate → export** in ≤ 5 interactions, no guidance needed, keyboard-only possible.
2. **Draw → fix invalid → finish** with a plain-language correction on the sheet.
3. **Query → inspect → zoom to match → export subset-aware QA report.**
4. **Generate world → edit region → export PNG/SVG/JSON** in the Sandbox.
5. **Sign in → save → commit → open prior revision** with explicit loading/empty/error states.
6. All of the above at 1440, 1366×768 and 390 px; light and dark.

## 7. Risks

- Approved contract vs. proposal (mitigated by the gate and by listing §7 deltas separately).
- R07 touches the heart of the editor; keep behaviour identical and covered by existing tests; add the 2,000-feature fixture as a repeatable perf script rather than a flaky unit test.
- Typeface assessments are provisional: the audit sandbox lacked macOS fonts.
- Headless software-rendered timings are relative; re-baseline on real hardware before quoting numbers externally.
