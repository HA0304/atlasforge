# Meridian Glass — visual-identity prototype (awaiting approval)

**Status:** prototype only. Reachable at `/design-preview/aero`; the app (`/studio`, `/sandbox`) still ships Survey Sheet. Nothing here is rolled out until you choose a direction (UI implementation gate, `AGENTS.md`).

Same components, same DOM, same keyboard and screen-reader behaviour as the shipped UI. The prototype is a skin (`data-skin="aero"`): tokens in `src/styles/tokens.css`, layout and surface rules in `workspace.module.css` / `ui.module.css`, a default-palette override in `MapViewport.module.css`. No functionality was added, removed or simulated.

## Identity in one line
*A night instrument:* the map runs edge-to-edge on a dark void, and the chrome floats over it as tinted glass. Every glass surface carries a 1 px specular top edge, the surface you are working in lights up with a luminous rim, and data draws as silver edges whose state shows in light (cyan selection with glow, blue query highlight).

Recognisable without the logo by: the full-bleed void with floating, separated glass bars; the specular top edge; the luminous active rim; the `label │ value` instrument ticker along the bottom; and silver-line data on near-black.

## What was taken from each reference — and what was not
| Reference (studied as) | Taken | Deliberately not taken |
|---|---|---|
| **Spline** editor (your screenshot) | Workspace composition: viewport is the whole window, the outliner and inspector float at the sides, a compact tool column, dense labelled property rows | 3-D gizmos; neon gradients on objects (data colour stays document content) |
| **earth.nullschool.net** (live app, captured) | Immersive dark stage where data is the only bright thing; the hairline `Label │ value` instrument grammar (status ticker); plain-text options | Animated particles; the ultra-low-contrast tiny text |
| **Arc** (from documented knowledge — arc.net now shows only a shutdown notice for 22 Dec 2026, and the app can't run in this Linux sandbox) | Restrained translucency with a tinted material; panels separated from the content by a gap instead of hard borders | Theme-gradient personalisation; the oversized rounded inset frame |
| **Raycast** (your screenshot) | Compact 13 px type with muted secondary text; keycap chips; quiet section titles; one strong highlight per list | The large rounded command window and wallpaper blur |
| **Windows Aero** | Specular top-edge highlight, luminous borders on the active window, layered glass, tactile buttons, restrained blue/silver | Blurred glass behind persistent panels (measured cost, below), gloss gradients, title-bar glow animations |

## Measurements (headless Chromium, software rendering, WSL2, 1440×900 dark, production build; `perf-compare.json`)
Wheel-zoom frame time, median of 3 runs × 30 frames. The 33.3 ms median is this harness's two-frame floor.

| Scenario | Survey Sheet p95 | Meridian Glass p95 |
|---|---:|---:|
| Europe, 218 polygons / 14 k vertices | 33.6 ms | 33.8 ms |
| Europe + 55 query highlights | 33.7 ms | 36.2 ms |
| 2,000-polygon grid | 37.8 ms | 37.2 ms |

How it got there: the first version used real backdrop blur on every panel and cost **2.5–4×** (p95 100 ms on Europe; 130 ms at 2,000 features). Removing persistent blur brings it back to parity (33.6 ms). Blur only on the small bars still cost about 2× (66.8 ms), and a 6 px blur 2.5× (83.9 ms). So persistent panels use tinted translucency (86–88 % opaque) and frost is reserved for transient overlays (menus, dialogs, toasts). A glow filter on every query highlight also cost about +60 % and was removed; the glow stays only on the single selected feature. GPU-composited browsers will make blur cheaper, but this budget is set on the worst case.

## Usability and accessibility
- axe-core: 20 runs (dark/light × 1440/390 × empty, imported data, every dock panel, tray, export menu): **0 violations**. axe cannot fully judge contrast over translucent backgrounds; the 86–88 % opacity floor is what keeps text contrast independent of the map beneath.
- All 21 workflow checks in `scripts/verify-workspace-ui.mjs` still pass.
- Map area: full window (1440×900) instead of 1072×748, about 2× the pixels. Panels now cover part of the data, so **fit-to-sheet should respect the floating-panel insets** before rollout (Germany fits; Turkey sits under the dock in `aero-dark-1-imported.png`).
- Narrow (≤ 900 px) keeps the proven drawer layout and only takes the colours and materials.
- Fonts render as DejaVu Sans in this sandbox; the real look (system UI) needs a macOS/Windows check.

## Data
`europe-ne50m.geojson` is a **development fixture**: Natural Earth 1:50m Admin-0 countries v5.1.2 (public domain), split into one Polygon per part and filtered to the region by `prepare-fixture.mjs`. There is no clipping or simplification and no invented values. Russia's mainland polygon is excluded because it extends beyond the region. It is loaded through the real Import button.

## Screenshots (`shots/`)
`{sheet,aero}-{dark,light}-1-imported`, `-2-selected` (Germany, Edit panel, Objects tray), `-3-query` (pop_est ≥ 20 M), and `{sheet,aero}-dark-390`.

## Decisions needed
1. Adopt Meridian Glass, keep Survey Sheet, or iterate (for example dark-only Meridian, or Meridian materials on the existing docked layout).
2. If adopted: should Meridian be the default theme, or a third theme beside light/dark Survey Sheet?
3. Approve the follow-up work rollout needs: inset-aware fit, Sandbox world palette under the new skin, macOS/Windows type check.
