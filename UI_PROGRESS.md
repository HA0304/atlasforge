# UI Progress

Plan of record: [`UI_ROADMAP.md`](UI_ROADMAP.md) · Evidence: [`docs/ui-audit/AUDIT.md`](docs/ui-audit/AUDIT.md) · Direction: [`docs/ui-audit/DESIGN_DIRECTION.md`](docs/ui-audit/DESIGN_DIRECTION.md)

## Current stage

**Stage 0 — audit and design direction: COMPLETE (2026-12-09). Stopped as instructed.**
No application source was modified. No implementation has started. Next action requires the user's decision (see *Open questions*).

## Log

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

| ID | Item | Prio | Gate | Status |
|---|---|:-:|:-:|---|
| R01 | Feature semantics + keyboard operability | P0 | E | Proposed |
| R02 | Drawing keys (Enter/Backspace/Escape) | P0 | E | Proposed |
| R03 | Escape scope | P0 | E | Proposed |
| R04 | Human error/success surfaces | P0 | E | Proposed |
| R05 | Replace `window.confirm` | P0 | E | Proposed |
| R06 | Viewport re-fit, zoom-to-selection | P0 | E | Proposed |
| R07 | 2,000-feature performance | P0 | E | Proposed |
| R08 | Dark mode + OS preference | P0 | E | Proposed |
| R09 | Remove unused fonts / blur / conflicts | P0 | E | Proposed |
| R10 | Disabled-with-reason states | P0 | E | Proposed |
| R11 | Representative screen → human approval | P1 | B | Blocked on user go-ahead |
| R12–R21 | Tokens, shell, icons, status strip, query, cloud, onboarding, dock, table, responsive | P1 | B | Blocked on R11 approval |
| R22–R30 | Export dialog, history timeline, styling/legend, palette, dead-code retire, visual regression, labels, snapping, numeric vertices | P2 | mixed | Proposed |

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

1. **Approve the roadmap?** In particular: start Phase 1 (gate-exempt fixes R01–R10) now, in small verified commits?
2. **Direction:** is "Survey Sheet" acceptable to take to a representative screen (R11), including the six deltas in `DESIGN_DIRECTION.md` §7?
3. **Dead code:** may `MapEditor.tsx` (1,445 lines, no importers) be removed later (R26)?
4. **Backend requests** (`UI_ROADMAP.md` §5): who owns them while Codex is unavailable — defer, or explicitly transfer specific items to Claude?
5. **Git:** the audit deliverables are committed locally only. Pushing would also publish the pre-existing local commit `b326471` ("bench: …"), which I did not author. Push anyway, or leave unpushed?

## Evidence index

- Screenshots: `docs/ui-audit/before/` (index in `AUDIT.md`; key: `01` default, `09` dark, `12` 1366×768, `14` 390, `22/23` drawing + error, `26` Sandbox world).
- Raw perf: `docs/ui-audit/perf-before.json`. Reference scripts: `docs/ui-audit/scripts/` (paths hard-coded to the audit session; parametrise under R27).
