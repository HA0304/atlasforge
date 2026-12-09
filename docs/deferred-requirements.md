# Requirement disposition ledger — December 5

This extends, never deletes, the December 4 disposition in `architecture-decisions.md`. Root IDs retain their meanings.

| Requirement | Disposition / reason |
|---|---|
| Fictional-editor-only scope; original local-only architecture | Superseded: Studio primary/Sandbox secondary, shared approved private Supabase infrastructure. Guest local editing retained. |
| Root ED/GEN/IO/REL/NFR P0s; settlements, layers, themes, stroke, blank map | Retained release obligations; not waived by the audit or this freeze. Missing items block claims of completion. |
| No GeoJSON conversion in ADR-02 | Superseded only at explicit Studio interchange boundary; native document-space coordinates and IDs remain. |
| General GeoJSON geometry and arbitrary CRS/projections | Deferred beyond bounded Polygon/CRS84 beta: renderer/model do not support safe general editing. Unsupported input explicitly errors. |
| Antimeridian/polar reprojection, georeferencing fictional maps, geodesic units, PostGIS | Deferred pending validated use cases and separate contracts. No fictional coordinate inference. |
| Natural-language spatial queries | Promoted: read-only select/count/validate AST. Buffers, joins, mutation, generated SQL/JS and arbitrary expressions deferred/prohibited. |
| Broad synthetic GIS | Beta deterministic valid polygon datasets; point/line distributions deferred with their geometry support. |
| Full visual geometry/raster diff, automatic merge, collaboration | Deferred; retain immutable commits, ID-based diff and working-copy restore. |
| Canvas/WebGL replacement, advanced hydrology and economic/climate simulation | Deferred as already approved; SVG/Worker preserved. |
| Prior oval-quality restriction | Separate completed work remains intact (`docs/generation-profile.md`, macro geography tests); no further generation redesign in this release task. |
| Whole UI rollout | Human approval received; shared Studio/Sandbox shell and mode refinements implemented locally. Hosted rollout still requires release checks and deployment approval. |
| Production provisioning, provider billing/limits, retention/deletion, region and backup ownership | Unresolved operator decisions; release gates, not invented defaults or deferred security. |

Original requirements remain in their source files. Release notes must list actual passing scope and explicit residual blockers; calendar pressure never converts an incomplete retained requirement into COMPLETE.
