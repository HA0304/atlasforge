# AtlasForge UI/UX audit — baseline

Date: 2026-12-09 · Branch `feat/atlasforge-architecture` @ `b326471` (+ uncommitted doc edits) · Auditor: Claude (frontend owner).
Scope: frontend only. No source code was changed. Backend/library modules were read, never modified.

## Method and evidence

- Read: `AGENTS.md`, `AGENTS_ADDENDUM.md`, README, `docs/editor-ui.md` (the **approved visual contract**), `docs/RELEASE_REPORT.md`, `docs/final-audit.md`, `docs/acceptance-tests.md`, scope/requirements docs, all `src/app`, `src/components` and the module surfaces of `src/lib/{editor,studio,cloud,ai}`. Uncommitted changes are Codex-authored doc amendments plus untracked generation fixtures/scripts; none touch the UI.
- Ran the real app: `next build` (default Turbopack, **passes locally in 30 s** — the "blocked locally" note in `RELEASE_REPORT.md` no longer reproduces) and `next start` on 127.0.0.1:3100, driven by Playwright 1.65 / headless Chromium. Chromium lacked `libnspr4/libnss3`; they were fetched user-locally with `apt-get download` (no sudo, nothing installed system-wide).
- axe-core 4.10.2 (installed in scratchpad only, not added to the repo) on 4 states; keyboard Tab traversal; 1440×900, 1366×768, 900×800, 390×844; light + dark; 500- and 2,000-feature stress; malformed/invalid inputs.
- **Caveat:** timings are headless Chromium with software rasterization on WSL2. Treat them as relative, not as user-hardware numbers.
- Screenshots: `docs/ui-audit/before/` (29 files). Raw perf: `docs/ui-audit/perf-before.json`.
- Not tested: authenticated cloud flows (no credentials; per instructions none requested), live AI (`aiConfigured:false`), real touch devices, screen readers, real macOS fonts (the sandbox falls back to DejaVu Sans, so typography judgments are structural, not typeface-specific).

Severity: **S1** broken/blocking · **S2** significant friction or a11y failure · **S3** polish/consistency.

## Screenshot index (`docs/ui-audit/before/`)

| File | State |
|---|---|
| `01-studio-default-1440` | Studio first open, Simple, light |
| `02`–`05` | Generate, Edit (empty), Validate, History panels |
| `06-studio-feature-selected` | Feature selected, History tray left open (map clipped) |
| `07`, `08*` | Objects tray; Advanced objects, edit, Data panel |
| `09-studio-dark` | Dark theme (white canvas) |
| `10`, `11`, `25`, `26` | Sandbox default, Generate panel, generating, generated world |
| `12`, `13`, `14`, `15`, `16` | 1366×768, 900, 390 (Studio, Sandbox, drawer) |
| `17`, `18` | 500 / 2,000 features |
| `19`–`21` | Blank dataset empty state; import errors (non-polygon, not JSON) |
| `22`, `23` | Drawing; invalid (bow-tie) polygon error |
| `24` | Cloud history as guest |

## What works (keep)

- The SVG pipeline is fast at realistic sizes: wheel-zoom is vsync-bound (16.6 ms) at 24 features and fine at 500 (19 ms). Zoom/pan mutate one transform attribute per event (20 mutations / 20 wheels).
- Production first paint 220 ms, 231 KB total transfer; zero console errors/warnings; no horizontal overflow at any width tested.
- The Sandbox's generated world (`26-sandbox-generated-world.png`) is the product's strongest asset — real cartographic character. Generation takes ~0.95 s with a visible stage label ("Partitioning countries") and a Cancel button.
- Error recovery is conservative: bad imports leave the map untouched; one-gesture-one-undo; local autosave and `role="status"` live region exist; both modes and themes persist across reloads; tab order follows visual order.
- Axe finds **no contrast violations** in light or dark chrome and no labelling failures on controls.

## Findings

### A. Visual hierarchy and information density

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| A1 | S2 | Six stacked horizontal bands (header 57 + project bar 72 + map toolbar 45 + meta strip 30 + tray tabs 40 + footer 30 = **274 px**) leave the map **64 % of a 1366×768 viewport** (493 px). Three of the bands repeat state (feature count appears in the project bar *and* meta strip; mode appears in header *and* footer). | `12-studio-1366x768.png` |
| A2 | S2 | The right dock is a stack of identically weighted form blocks ("Dataset", "Editing tools", "Layers", "Export settings", "Ask your dataset"…): no grouping hierarchy, long explanatory paragraphs under every heading ("Validated polygon data, ready for your development workflow."). Advanced Data panel overflows below the fold at 900 px and the spatial-query form lives at its very bottom. | `08c-studio-advanced-data.png` |
| A3 | S2 | 37 of 49 text elements are ≤12 px; 25 are 9–11 px (rail footer 9 px, tray tabs 11 px, hints 10 px). Dense but not scannable; numerics and IDs share the proportional UI face. | font census (`docs/ui-audit/perf-before.json` method) |
| A4 | S3 | Raw numbers shown unformatted: Bounds `-9.56293116454035, 35.323044169833885, …` (15 decimals). | `08c` |
| A5 | S3 | Primary-action ambiguity: "Export JSON" and "Export GeoJSON" sit adjacent with near-identical names; PNG/SVG export for datasets exists only in Advanced. | `01` |

### B. Map interaction and navigation

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| B1 | S1 | **Keyboard finish of a polygon does not work.** README/`docs/editor-ui.md` promise Enter to finish and Backspace to remove the last vertex; only the retired `MapEditor.tsx` implemented them. In the live editor Enter does nothing (verified: 4 vertices, Enter → no polygon; **Finish polygon** button works). Docs and behaviour have drifted. | `22`, `draw8` |
| B2 | S2 | Clicks outside the document bounds while drawing are accepted into the in-progress path (dashed line leaves the sheet) and failure only surfaces on finish, via a raw validator string. No snapping/closing affordance, no live length/area readout. | `22`, `23` |
| B3 | S2 | **Escape closes the right panel** even when nothing is in progress (`EditorWorkspace.tsx:126` sets `setPanelOpen(false)` unconditionally). Surprising and destructive of context. | `draw` log |
| B4 | S2 | The viewport does not re-fit or re-centre when layout changes: opening the tray / selecting from a row / toggling the panel leaves the map clipped (bottom row of the dataset cut off after the tray opens). No "zoom to selection". | `06`, `24` |
| B5 | S2 | Tools are hidden: Select/Pan/Polygon exist only inside the Edit panel; Sandbox's Text/Settlement likewise. Only the active tool name appears in the toolbar. Shortcuts V/H/P/T/S are unlisted anywhere in the UI. Tool state is invisible when another rail category is open. | `01`, `22` |
| B6 | S3 | Zoom control is a floating white pill that covers map content and, in dark mode, stays white (below). | `09` |
| B7 | S3 | No scale bar, no cursor coordinate readout, no CRS badge on the map — baseline expectations for any GIS surface. | all |

### C. Discoverability of existing geospatial capabilities

| Capability (implemented) | Where it lives today | Verdict |
|---|---|---|
| Spatial query (select/count/validate, bbox + attribute predicates, AI planner) | Advanced mode → Data panel → bottom ("Ask your dataset") | **S2 hidden.** Invisible in Simple; no map highlighting of results (only a prop for invalid IDs is passed to the viewport; results only filter the table). |
| QA report (JSON) and linked diagnostics | Tray → QA tab; counter chip `QA 0` | Discoverable but under-powered: no zoom-to-feature, severity, or grouping. |
| Cloud save/open/commit/diff/restore | History rail → "Open cloud history" → tray "Cloud maps" button → sign-in | **S2 three clicks deep**; sign-in/account state absent from header; local-vs-cloud status is only in the 10 px footer. |
| CRS84 / bounds / axis order | Advanced → Data panel only | S3: the single most important geospatial fact is hidden in Simple. |
| PNG/SVG artwork export, palettes (minimalist/political/parchment) | Advanced only (SVG also under History) | S3 scattered. |
| Layers (visibility/lock/order) | Edit panel (read) and Data panel (Advanced) — duplicated | S3. |
| Synthetic dataset generation | Generate rail; capped at 500 features | OK; uses blocking `window.confirm`. |
| Generate-from-prompt | Generate panel, disabled button with no stated reason (AI is unconfigured; `/api/health` already reports `aiConfigured:false`) | **S2** silent disabled state. |

### D. Onboarding and primary journeys

| ID | Sev | Finding |
|---|---|---|
| D1 | S2 | No first-run guidance. `/` silently redirects to `/studio`, which opens on a generated grid of 24 uniform grey rectangles — nothing says what to do first, and nothing signals "geospatial". The product's best visual (generated worlds) is reached only via the Sandbox tab and a destructive confirm. |
| D2 | S2 | Studio is described as *primary* (README) but is the visually weakest surface; Sandbox's default document ("Isle of Mera", crude 8-gon with overlapping 40 px serif labels) is worse than what its own generator produces. |
| D3 | S3 | Empty state for a blank dataset is the single line "This map is empty." with no call to action (`19`). |
| D4 | S3 | Journey cost: *import → inspect attributes → validate → export* needs ≥7 clicks across three regions (header, rail+dock, tray). |

### E. Data import, visualization, analysis

- Import accepts GeoJSON or native JSON through one button and fails safely, but the error is shown as a 10 px footer line plus a tray body with the **contradictory** text "Geometry checks passed" directly under the error (`20`, `21`, `23`). The footer is the only place most errors appear.
- Error text is raw internals: `features[0]: unsupported geometry; beta requires Polygon.`, `features[25].points: expected valid polygon rings …`. Users cannot tell what to fix or where on the map.
- Attribute table: no sort/filter/column control; selection sync works; **no virtualization** (below).
- Properties: fill/stroke are raw hex text fields (no swatch/picker/contrast hint).
- Visualization is limited to one flat fill; no attribute-driven styling, legend or labels for datasets (backend-free; roadmap item).

### F. Responsive behaviour and accessibility

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| F1 | **S1** | **axe `aria-prohibited-attr` (serious), 24 nodes in Studio / 3 in Sandbox, every theme and mode:** `aria-label` placed on `<g>` features without a role (`MapFeature.tsx:142`). | `audit3` |
| F2 | **S1** | **Map features are not keyboard-operable.** 0 `tabindex`/`role=button` inside the SVG; selecting geometry by keyboard requires opening the tray and finding the row. A WCAG 2.1.1 / NFR-06 gap; `docs/editor-ui.md` promises a keyboard-accessible feature list, which today exists only as the collapsed tray table. | `audit3` |
| F3 | S2 | Touch targets: 22 controls < 44 px at 1366, 18 at 900, **12 at 390**. Mobile chrome consumes ~378 px of 844; map is 330×466 at 20 % zoom; "Export GeoJSON" truncated; permanent 60 px rail. | `14`, `15`, `16` |
| F4 | S2 | Dark mode: chrome inverts but the **canvas and zoom control stay white**, producing a glare slab; letter-mark rail chips keep light pastel fills. Theme ignores `prefers-color-scheme` on first visit (hard-coded `'light'`). | `09` |
| F5 | S3 | Focus rings (3 px accent) are good; skip-link absent; tray tabs use `aria-pressed` instead of tab semantics; no landmark labelling beyond `main`/`nav`. | `audit3` |
| F6 | S3 | Colour-only: valid/invalid feature distinction relies on stroke colour on canvas (text equivalents exist in tray). | code |

### G. Loading, empty, error and success states

- Loading: generation shows stage + cancel (good). Cloud list: single line "Cloud request in progress…". No skeletons.
- Empty: blank dataset (D3); cloud guest state is a lone "Cloud maps" button with sign-in behind it.
- Error: footer-only, raw (E). No toasts, no inline banner near the cause, no failing-vertex highlight.
- Success: only the footer string changes ("Created polygon"); no confirmation affordance, no undo toast. Seven live **blocking `window.confirm`** calls (3 in `EditorWorkspace`, 3 in `CloudMaps`, 1 in `WorldGeneration`: generate, blank dataset, replace recovery, cloud open/save/restore) plus one in the retired editor.

### H. Performance and unnecessary rendering

Measured (software-rendered, relative): 

| Features | DOM nodes | Wheel-zoom median / p95 | Notes |
|---:|---:|---:|---|
| 24 | 285 | 16.6 / 16.9 ms | vsync-bound |
| 500 | 3,143 | 19.1 / 33.5 ms | generated in 398 ms |
| 2,000 (import, 1.5 s) | 12,141 | **69.4 / 75.7 ms** (~14 fps) | drag 20 moves 645 ms; **~600 ms stall at commit**; **opening Objects tray 1,024 ms (2,001 `<tr>`)**; **Hide panel 1,594 ms** |

Causes (code inspection, consistent with measurements):
- H1 (S2) Objects table renders every row (no windowing) → ~1 s open at the 2,000 cap.
- H2 (S2) A single 311-line client component owns all state; toggling a panel re-renders the whole workspace, viewport children and table (`EditorWorkspace.tsx`). `invalidFeatureIds={new Set(...)}` is rebuilt each render, defeating child memoisation. Hide panel = 1.6 s at 2,000 features.
- H3 (S2) On each edit: synchronous `qaReport(doc)` memo, `validateEdit`, and a 300 ms-debounced `JSON.stringify(doc)` to localStorage — all on the main thread.
- H4 (S3) Geist Sans/Mono (`layout.tsx`) are preloaded (2 woff2 files) but **never used** — the workspace CSS uses the system stack and `globals.css` sets Arial. Pure waste and an external-font dependency the spec said to avoid.
- H5 (S3) `backdrop-filter: blur(6px)` on header and toolbar — the "Aero" override at the bottom of `EditorWorkspace.module.css` contradicts the approved "solid surfaces, no glass" rule and costs compositing.

### I. Generic AI-generated design patterns present

- Single-letter coloured chips (D/G/E/V/H) as stand-in icons, each with a pastel tint (blue/violet/teal/amber/slate) — categories are encoded by hue plus a letter that is *not* the word's meaning (V = Validate, H = History).
- Marketing-ish helper copy under every heading; "BETA PREVIEW" tracked-caps rail footer; "Beta workspace" label.
- Primary-blue pill CTA top right; light-grey rounded input wells everywhere; floating white zoom pill; identical 7–8 px-radius outline buttons at every hierarchy level.
- Three styling systems coexist: CSS Module (workspace), Tailwind utilities (`CloudMaps.tsx`, `layout.tsx`), and inline/legacy; token duplication (`#245cda` hard-coded in four places; `globals.css` palette `#f7f5ef` unused by the workspace).
- A reference-grade GIS product would instead show coordinates, CRS, units, provenance and validation as ambient, structured data. Today those are either hidden or absent.

### J. Code-health facts that constrain UI work

- `src/components/MapEditor.tsx` (1,445 lines) is **dead code** (no importers) yet is documented as "retained legacy". It holds the only implementation of Enter/Backspace drawing keys (B1).
- `EditorWorkspace.tsx` has 21 lines longer than 300 characters; the render tree is hard to review or memoise without a split.
- `src/lib/editor/workspace.ts` mixes UI preferences with document mutation helpers.
- Docs claim behaviours the UI lacks (B1). `RELEASE_REPORT.md` lists the "Turbopack build blocked locally"; it builds here.

## Cross-reference with professional geospatial tools (principles, not interfaces)

Sources: product documentation for [Felt](https://help.felt.com/getting-started/tour-the-interface) and [Mapbox Studio](https://docs.mapbox.com/console-tools/studio/studio-interface/) retrieved 2026-12-09; QGIS and ArcGIS Pro observations are from general product knowledge (the search returned no usable pages).

| Principle | Where seen | AtlasForge gap |
|---|---|---|
| Basemap recedes; data and tools are foreground; left pane = layers + legend | Felt | Layers buried in the Edit/Data dock; no legend |
| One **selection → properties** contract; style panel appears for the selected layer | Mapbox Studio | Present for features; absent for layers |
| Persistent **status bar**: cursor coordinate, scale, CRS, selection count | QGIS | Absent; the status line holds only the last message |
| **Layers/Contents pane** as the spine of the product; attribute table docked beneath; "zoom to selection" everywhere | QGIS, ArcGIS Pro | Table exists; no zoom-to; layers secondary |
| Contextual command groups (ribbon tabs) rather than permanent clutter | ArcGIS Pro | Rail categories are the right idea, but tool state is invisible |
| Review comments pinned to places; sharing as a first-class step | Felt | Out of scope (collaboration deferred) |

AtlasForge should borrow the *structure* (layers spine, status strip, docked table, selection-driven properties) but not any product's visual vocabulary.

## Backend / library surface seen from the frontend

Read-only; the frontend consumes these and requests changes through the owner:

`GET /api/health` (capabilities: `cloudConfigured`, `aiConfigured`) · `GET/POST /api/auth` (session + CSRF) · `/api/maps/[[...path]]` (list, load, save, commit, revisions, diff inputs, cursors) · `POST /api/generate-map` · `POST /api/spatial-query` · `src/lib/studio/{geojson,query,workflows}` · `src/lib/cloud/diff.ts` (counts/metadata diff only) · generation Worker. See `UI_ROADMAP.md` §Backend dependencies for the specific asks.
