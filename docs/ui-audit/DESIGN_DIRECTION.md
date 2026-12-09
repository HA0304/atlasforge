# Design direction — "Survey Sheet"

Status: **proposal for human approval** (revised after a bounded Opus design critique, see §8). The December 5 visual contract in `docs/editor-ui.md` is approved and authoritative; this direction *builds on it*. Every point that changes an approved rule is listed in §7 and may not ship until approved through the UI implementation gate (`AGENTS.md`).

## 1. Concept

The interface is the margin of a plotted survey sheet. The map is the sheet; everything a surveyor prints in the margin — datum/CRS, extent, scale, coordinates, revision, checked-by status — becomes live, ambient, structured UI. AtlasForge's differentiator is that it is *evidence-bearing*: validated geometry, declared CRS, reproducible seeds, immutable revisions. The interface should look like it knows that.

It must read as a serious engineering instrument (QGIS/ArcGIS rigour) with a clean, modern surface (Felt/Mapbox clarity) and still leave room for the Sandbox's expressive cartography, which stays **document content**, never chrome.

## 2. Principles

1. **Sheet first.** The map gets ≥ 75 % of the viewport height at 1366×768 (today 64 %). Chrome is two horizontal bands plus a status strip.
2. **Coordinates are evidence.** CRS, units, extent, cursor position and scale are always visible, set in tabular monospace.
3. **State is data, not decoration.** Validation, save state, selection and generation state are structured text + shape + colour — never colour alone, never a footer afterthought.
4. **One signal colour.** The "flag" hue marks selection/active-edit only. It is not used for categories, validation or CTAs.
5. **Ink, not glow.** Solid paper/ink surfaces, 1 px hairline rules, no blur, no gradients; shadows only on floating menus/dialogs.
6. **Progressive disclosure of parameters, not of capability.** Simple hides knobs; every shipped capability remains reachable in ≤ 2 clicks and is named in the UI.
7. **Truthful controls.** No control without a function; every disabled control says why (AI unconfigured, nothing selected, locked layer).

## 3. Layout (1440 × 900 reference)

```
┌ Row 1 · 44px ─ ▣ AtlasForge │ Studio  Sandbox │            Simple|Advanced  ☾  [Account]
├ Row 2 · 44px ─ ‹Document name›  ▪CRS84 · lon/lat  ▪24 features   ⟲ ⟳  Import ▾ Export ▾
├─┬────────────────────────────────────────────────────────────┬──────────────┤
│R│ ┌T┐                                                         │ Dock 288px   │
│A│ │O│          S H E E T   (canvas)                            │ Properties / │
│I│ │O│                                                          │ Layers /     │
│L│ │L│                                           ▭ scale        │ Query        │
│ │ └S┘                                                          │              │
├─┴─ Tray tabs 36px  Objects · QA 0 · History ───────────────────┴──────────────┤
│ Status 28px: lon −3.1204  lat 41.8812 │ view 18.7° × 14.0° │ CRS84 │ 1 selected │ ● Local · saved │
└───────────────────────────────────────────────────────────────────────────────┘
```

Chrome budget: 44 + 44 + 36 + 28 = **152 px** (today 274 px) → 616 px canvas at 768 (80 %).

- **Row 1** — identity and global mode. Replaces header + part of project bar.
- **Row 2 (title block)** — document name (inline-editable), CRS/extent chip, feature count, save state, undo/redo, Import/Export *menus* (GeoJSON, JSON, SVG, PNG all in one place; removes the "Export JSON vs Export GeoJSON" ambiguity).
- **Tool strip** — a vertical palette docked to the canvas's left edge: Select (V), Pan (H), Polygon (P), plus Label (T) / Settlement (S) in Sandbox; zoom −/+ and Fit sit at its foot (replacing the floating white zoom pill). Always visible; shows active tool, shortcuts in tooltips + `aria-keyshortcuts`. Replaces the in-panel "Editing tools" block and the toolbar's tool-name text.
- **Left rail** — keep the five approved categories (Data, Generate, Edit, Validate, History) with word labels; swap letter chips for 16 px monoline glyphs.
- **Dock** — keep 288 px, selection-driven. **The rail is the only switcher for dock content** (Data, Generate, Edit, Validate — which now holds Query — and History — which now holds Cloud maps); no extra dock modes. A fixed **Layers** section stays at the bottom of the dock in every category (the layers spine). Group rule: *selection → properties → layer → dataset*; no helper paragraphs under headings.
- **Tray** — keep (collapsed by default per spec); attribute table gains sort/filter and windowed rows; QA rows have "show on map".
- **Status strip** — one band replacing the meta strip + footer: live cursor coordinates, visible extent (not a fake scale denominator), CRS, selection, and the `role="status"` message/save state. Only fields that are real are shown. In the Sandbox the cursor reads **document x / y** and no CRS chip is shown (fictional space is not geography). The cursor readout is a ref-isolated component so pointer movement never re-renders the workspace.

## 4. Type, colour, shape (tokens, additive to the approved set)

Approved tokens remain the baseline (`#f4f5f7 / #fff / #18202c / #586477 / #dbe0e7 / #245cda`; dark `#15191f / #20262e / #eef2f7 / #adb8c8 / #3c4654 / #8eb4ff`).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--flag` (selection) | `#6d28d9` | `#b79bff` | selection outline, active tool, drawing path. Violet chosen to sit far from warn (amber) and err (red); ≥ 3:1 on sheet and on the teal dataset fill; **must be verified under deuteranopia/protanopia simulation in R11** |
| `--ok` / `--warn` / `--err` | `#1d6f45` / `#8a5a00` / `#b3261e` | `#6bd49b` / `#f2c14e` / `#ff8f85` | always paired with ●/▲/◆ glyph + word |
| `--sheet` | `#fafbfc` | `#1a2028` | dataset sheet fill (neutral per spec) |
| `--canvas` | `#e9edf2` | `#0f1319` | surround; **fixes the white-slab dark mode** |
| `--rule` | `#dbe0e7` | `#3c4654` | all 1 px dividers |
| `--font-ui` | approved system stack | | no web font |
| `--font-data` | `ui-monospace, SFMono-Regular, Menlo, Consolas` | | coordinates, IDs, counts; `font-variant-numeric: tabular-nums` |

Scale: **12** (minimum, meta/captions) · **13** body · **14** section labels · **16** document title. No 9–11 px text. Numbers formatted for humans (bounds to 4–6 decimals with full precision on copy).

Shape: hairline rules over fills; **radius stays at the approved 8/12**. Vertex handles are **squares** (surveyor control points); selected feature gets a 2 px `--flag` outline + 8 px handles. Invalid features get a ◆ marker anchored to the failing vertex when the error identifies one, otherwise the feature's bbox corner (never the centroid, which can fall outside a self-intersecting shape), plus a stroke change.

Motion: ≤ 120 ms opacity/position on state changes only; honour `prefers-reduced-motion`.

## 5. Signature interactions

- **Show on map / zoom to selection** everywhere a feature is named (table row, QA diagnostic, query result). Selection pans/zooms only when the feature is off-screen.
- **Inline, human errors:** a banner under the title block with a plain sentence ("Polygon crosses itself near vertex 3"), a *Show on map* action, and the failing vertices highlighted; the raw validator path moves to a "details" disclosure. Success is a 3 s toast with **Undo**.
- **Non-blocking confirms:** replace `window.confirm` with an inline confirm popover that names the consequence and the undo path.
- **Query as a first-class tool:** a Validate/Query dock mode available in Simple (structured builder: field · operator · value + bbox draw), with matches highlighted on the sheet and listed with counts; the AI planner shows an explicit "AI unavailable" state driven by `/api/health`.
- **Truthful measurement:** no metric scale bar and no `1:n` ratio until geodesic units are specified (deferred in `architecture-decisions.md`). CRS84 datasets show the visible extent in degrees; fictional maps show document units. Edge graticule ticks are deferred.
- **Precision editing:** vertex snapping (to vertices/edges, toggle in the status strip) and a numeric vertex table in Properties for typed lon/lat edits — pure frontend/geometry-helper work, the difference between an editor and a sketch tool.
- **Empty states with real actions:** blank dataset → "Import GeoJSON · Generate sample · Draw polygon"; first run offers the same plus "Open sample world".
- **Cloud as an account control:** sign-in/save state in Row 1/2; "Cloud maps" moves out of the tray button into the History rail category's dock panel.

## 6. Voice and anti-patterns

Voice: terse, technical, unit-bearing ("24 features · CRS84 · saved 10:42 local"). No marketing copy, no exclamation, no "beta preview" decoration.

Retire: letter-in-coloured-square icons; pastel category hues; floating white zoom pill; backdrop blur; paragraph helper text under every heading; equal-weight outline buttons at every hierarchy level; hard-coded hex in components.

## 7. Deltas from the approved contract (each needs explicit human approval)

| # | Delta | Reason |
|---|---|---|
| 1 | Merge header + project bar + toolbar + meta + footer into 2 bands + status strip | A1 (64 % canvas) |
| 2 | Tool strip on canvas edge (with zoom/Fit) instead of in-panel tool block and floating zoom pill | B5, B6 |
| 3 | Category pastel hues → monochrome glyph + word; new violet `--flag` selection hue | I, F4; hue ≠ meaning |
| 4 | Query exposed in Simple (under Validate), Cloud maps under History rail | C |
| 5 | Import/Export consolidated into menus | A5 |
| 6 | Removing backdrop blur | **Returns to** the spec ("no glass"); listed for transparency |

Dropped after critique: radius change (8/12 retained) and edge graticule ticks.

## 8. Keyboard contract and narrow layout (added after critique)

**Keyboard contract (ships with Phase 1, independent of visuals).** Tab reaches title block → tool strip → rail → canvas features (roving tabindex; arrows move between features in document order) → dock → tray → status strip. `V/H/P/T/S` select tools (ignored while typing). While drawing: Enter finishes, Backspace removes the last vertex, Escape cancels drawing only. With a feature focused: Enter/Space selects, Delete removes (locked layers refuse with a visible reason), Shift+arrows nudge by one screen pixel in world units as one undo entry. A "Skip to map" link is the first tab stop. Escape never closes the dock except in the mobile drawer.

**Narrow layout (≤ 900 px; 390 px reference).** Row 1 collapses to wordmark + menu; Row 2 to document name + save dot + overflow menu; the tool strip becomes a **bottom toolbar** (≥ 44 px targets) above the status strip; the status strip reduces to coordinates + save state; one drawer at a time (rail opens it; focus-trapped; Escape/scrim closes); tray becomes a bottom sheet. Target: canvas ≥ 60 % of a 844 px-high viewport.

**Critique provenance.** One bounded Opus pass (read-only, ≈ 450 words) reviewed this direction. Accepted: keyboard contract, single dock switcher, no placeholder fields, selection-hue separation, narrow layout, snapping/numeric editing, cutting radius and graticule. The primary model retained authority over all decisions.
