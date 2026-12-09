# Design principles adopted (and why)

AtlasForge's identity is **Survey Sheet**: the map is the sheet, the chrome is the margin. Nothing below is cloned from a reference product; each is a principle taken from one and re-expressed in our own tokens.

| Principle | Source of the idea | What AtlasForge does | Why |
|---|---|---|---|
| Large uninterrupted map; chrome is thin and collapsible | Felt (workspace), Earth Studio (stage-first) | Two-row title block + 36 px status strip; dock and tray collapse and resize (`role=separator`, keyboard operable) | Map was 64 % of a 1366×768 viewport before; the map is the product |
| One contextual panel, rail as the only switcher | Felt layers/properties pane, Mapbox Studio panels | Rail (Data / Generate / Edit / Validate / History) switches one dock; Layers are fixed inside it | Removes the duplicate Layers blocks and the three competing navigation sets found in the audit |
| Ambient instrument readouts | Felt coordinate ticker, QGIS status bar | Mono readout of cursor lon/lat (or document x/y), extent, CRS, selection, save state; updated outside React | Engineering users need CRS/extent at a glance; no scale bar because geodesic scale is not implemented |
| Compact, discoverable engineering controls | Mapbox Studio, Linear | 28 px dense controls, 12 px minimum text, tooltips with shortcuts, monoline icons; ≥44 px on touch | Density without clutter; every control has an accessible name |
| Analysis as a first-class workflow | Kepler.gl filters/table | Validate → structured query builder, results highlighted on the sheet and filtered in a windowed, sortable table | Query was hidden behind Advanced; now discoverable and verifiable |
| Restrained colour, one selection hue | Linear, Felt | Warm paper neutrals, a single violet `--flag` for selection/focus, state = text + shape + colour | Never colour alone; the map's own fills stay the loudest thing on screen |
| Honest states | All | Loading / empty / error / success surfaces; disabled-with-reason for AI and cloud via `/api/health`; no decorative controls | Project rule: never replace missing functionality with decorative controls |
| Non-blocking confirmation and undo-first | Linear, Felt | Confirm dialog (focus-trapped, Escape cancels) instead of `window.confirm`; success toast carries Undo | Blocking dialogs froze the page and hid the undo path |
| Keyboard contract | QGIS, Linear | Enter finishes, Backspace removes a vertex, Escape cancels only the active interaction; roving tabindex on features | Documented keys did not work; features were keyboard-inoperable |

Deliberately avoided: gradients, glassmorphism, oversized headings, large rounded cards, decorative animation, non-functional dashboard widgets.

Evidence the principles hold: `docs/ui-audit/after/` real captures; axe 0 violations across 30 runs; 18 workflow checks (`scripts/verify-workspace-ui.mjs`).

Limits: Google Earth Studio is behind a sign-in wall and could not be inspected; its influence is limited to "stage-first". The `docs/design-references` folder named in the brief does not exist in the repo, so comparison was made against live reference-site captures. Typeface-specific judgments need a macOS/Windows check (this sandbox falls back to DejaVu Sans).
