# World Studio and progressive disclosure (Simple mode)

Status: implemented on `feat/ui-world-studio` for review; not merged. Baseline: the Meridian Glass light theme (floating panels over a full-bleed map, restrained blue accents). Dark follows the same skin.

## Product framing
- **World Studio** (`/sandbox`, formerly "World Sandbox") is the primary workspace: `/` opens it and it is listed first.
- **Developer Studio** (`/studio`) is the specialist workspace for geospatial datasets, unchanged in capability.
- The route `/sandbox` and every stored key (`atlasforge:*`, workspace storage) are unchanged so existing links and saved work keep working; only the user-facing name changed.

## What Simple mode shows
| Concern | Simple (default) | Advanced |
|---|---|---|
| CRS chip, cursor lon/lat, extent, "CRS84", coordinates/axis/bounds in Data | hidden | shown |
| Spatial query builder, "Ask in words" | hidden | Validate panel |
| QA diagnostics | "Issues" appears in the rail **only when problems exist**; plain-language list, click to see it on the map | Validate panel + QA tab + JSON report |
| Vertex counts, feature ids, layer/JSON attribute editors | hidden | shown |
| Objects table | collapsed bar; when opened: Name and Type only | collapsed by default; full attribute columns, QA tab |
| Object properties | open themselves when something is selected or a shape is being drawn (desktop), close with the selection; on phones an "Edit" rail item appears instead | Edit category in the rail |
| Rail | World, Generate, History (+ Issues when needed), collapsible to icons | all five categories |
| Keyboard shortcut lists | none on screen; tooltips on tools and buttons (`aria-keyshortcuts` too) | same |

Side panels: the properties dock closes with its close button or the title-bar toggle; the rail collapses with its chevron (preference remembered). A dismissed Properties panel stays closed for that selection.

## Also changed
- Fit-to-sheet, reveal and the initial fit now aim at the area not covered by floating panels (`data-float` markers, measured on demand; skipped at 900 px and below where panels are docked). This fixes the known Turkey-under-the-dock limitation from the prototype review.
- The world generator stays mounted but hidden when another panel is shown, so an in-flight generation survives switching panels (previously it was visible under every panel in World Studio).

## Not done / open
- Default theme still follows the OS preference (light unless the OS or the user says dark). Say if light should be forced.
- The sample world is still the original 8-gon "Isle of Mera"; a richer first-run world is a content decision.
- `docs/editor-ui.md` (the approved Dec 5 contract) still describes the earlier layout and the old names.
- Not verified: authenticated cloud flows, real touch devices, screen readers, macOS/Windows typography.
