# AtlasForge release and architecture audit

December 5, 2026; beta target December 12. Source inspection of the working tree at `99b5e2f`, reusing `docs/repo-audit.md`, reconciled architecture documents and existing results. No tests/builds rerun. COMPLETE means implemented within the stated boundary, not deployed. Hosted configuration and browser behavior remain UNVERIFIED. Existing unrelated working-tree changes were preserved.

## A. Current architecture

```mermaid
flowchart TD
  Page[Next.js page] --> Editor[MapEditor: v1 editing view]
  Editor --> SVG[MapViewport and MapFeature: SVG]
  Editor <--> Undo[Local undo snapshots]
  Editor <--> Adapter[v2 validation and migration adapter]
  Adapter <--> Local[Namespaced browser recovery]
  Adapter --> Export[Portable JSON / SVG / PNG]
  Editor --> Worker[Generation Worker]
  Worker --> Terrain[Heightfield / masks / partition / contours]
  Terrain --> Editor
  Editor --> AI[generate-map API: validated prompt specification]
  AI --> Provider[Configured external model]
  Editor <--> Cloud[CloudMaps UI / authenticated API]
  Cloud --> Auth[Supabase GitHub OAuth]
  Cloud --> RPC[PostgreSQL RLS and atomic RPCs]
  Cloud --> Storage[Private terrain Storage]
```

Evidence: `src/app/page.tsx:Home`, `src/components/MapEditor.tsx`, `src/lib/map/v2.ts:editorView/mergeEditorView`, `src/lib/generation/generation.worker.ts`, `src/components/CloudMaps.tsx`. Supabase nodes describe implemented boundaries; hosted operation is unverified.

## B. Feature inventory

| Capability | Status and evidence |
|---|---|
| Developer Studio | MISSING: only the editor entry exists in `src/app/page.tsx`; no separate developer workspace. |
| GeoJSON and coordinates | MISSING: `src/lib/map/types.ts`, `src/lib/map/v2.ts` support document-space polygons/labels/settlements, not geographic CRS, LineString/Multi* or arbitrary feature properties. |
| Geometry validation | COMPLETE for native document constraints: `src/lib/map/v2.ts:validateV2`, `src/lib/geometry/polygons.ts`. PARTIAL GIS QA: `src/lib/geometry/spatialQa.ts:validateSpatialGeometry` checks bounds, parent relationships and country overlap; containment relies on vertices and is insufficient for edges crossing concave boundaries. |
| Synthetic data / QA reports | PARTIAL: seeded world generation in `src/lib/generation/generateMap.ts:generateGeography`; general point/line/attribute datasets missing. `MapEditor.tsx` shows only three QA diagnostics, without report export or linked selection. |
| Generation | COMPLETE bounded deterministic Worker pipeline: `heightfield.ts:generateHeightfield`, `partition.ts:partitionLandComponent`, `coastlines.ts:extractCompleteMaskPolygons`, under `src/lib/generation/`. |
| Sandbox editing | PARTIAL: polygons, labels, pan/zoom, local undo and import work through `MapEditor.tsx` and `src/lib/editor/transactions.ts`; dedicated settlement, layer and theme authoring missing. |
| Terrain / countries / simulation | PARTIAL: heightfields and country partitioning implemented. `src/lib/generation/terrain.ts:createTerrainRelief` draws decorative relief rather than elevation-based rendering. Climate, economic/time simulation and advanced hydrology MISSING. |
| Exports / recovery | COMPLETE native JSON, SVG and PNG paths: `MapEditor.tsx:exportMap/exportPng`, `src/lib/export/mapSvg.ts`, `src/lib/persistence/mapStorage.ts`. GeoJSON export MISSING. |
| AI | PARTIAL prompt-to-spec: `src/app/api/generate-map/route.ts:POST`, `src/lib/ai/mapSpec.ts:validatePromptToMapSpec`; provider credentials/availability UNVERIFIED. Spatial queries MISSING. |
| Revisions | PARTIAL: save/commit/diff/restore implemented in `src/lib/cloud/client.ts`, `src/lib/cloud/diff.ts:diffDocuments`, `CloudMaps.tsx`; diff is counts/metadata, list UI stops at 100 despite API cursors. |
| Backend / release | PARTIAL implementation, UNVERIFIED hosted integration: `supabase/README.md`, `src/lib/cloud/database.test.ts`, `src/lib/cloud/http.test.ts`. |
| Modes / accessibility | MISSING Studio/Sandbox and Simple/Advanced modes; PARTIAL keyboard support in `MapEditor.tsx`, without keyboard-focusable SVG features in `MapFeature.tsx`. |

## C. Keep / Refactor / Replace

| Decision | Evidence and reason |
|---|---|
| Keep SVG, Worker, deterministic geometry, IDs and local undo | `MapViewport.tsx`, `MapFeature.tsx` under `src/components/`; `src/lib/generation/generation.worker.ts`, `src/lib/editor/history.ts`. Working foundations; no Canvas rewrite needed. |
| Keep native v1 migration and immutable revisions | `src/lib/map/v2.ts:migrateV1`, `supabase/migrations/202612040001_private_maps_v2.sql`; preserve existing imports and committed snapshots. |
| Refactor editor orchestration and adapters | `src/components/MapEditor.tsx` combines generation, cloud, exports, editing and panels. `v2.ts:editorView/mergeEditorView` preserve v2 metadata around a v1 editing model, diverging from the canonical-v2 design. |
| Refactor rendering semantics | `MapViewport.tsx` and `src/lib/export/mapSvg.ts` render polygon/label groups without applying v2 layer visibility/order/lock semantics consistently. Stored schema features are not complete user features. |
| Replace floating-panel composition | `MapEditor.tsx` and `CloudMaps.tsx` independently position tool, generation, properties, QA and cloud panels; retain their working controls inside a coherent workspace. |

## D. Ranked gaps and deployment blockers

**P0 — reproducibility:** `git status` shows backend, Worker, migrations and finalized contracts untracked or modified beyond HEAD; GitHub/main cannot reproduce this audit. Establish a reviewed, verified release baseline before deployment.

**P0 — backend release proof:** migrations implement ownership RLS, revoked direct writes, immutable history, row-locked version/head comparison and idempotency receipts (`supabase/migrations/202612040001_private_maps_v2.sql`). Storage adds owner-only pending uploads and verified immutable assets (`202612040002_private_terrain_storage.sql`); transport views preserve bigint precision (`202612040003_transport_views.sql`). Hosted migrations, OAuth callbacks, real Storage policies, concurrent clients and recovery remain unverified (`supabase/README.md`).

**P0 — developer-product contract:** approve the bounded GeoJSON/CRS beta and implement round-trip interoperability; current strict document coordinates cannot represent geographic data directly (`docs/data-model-v2.md`, `src/lib/map/v2.ts`).

**P1 — security/operations:** authenticated map APIs enforce origin, session CSRF, validation and payload limits (`src/lib/cloud/server.ts`, `src/app/api/maps/[[...path]]/route.ts`). No shared AI rate/budget enforcement exists (`src/app/api/generate-map/route.ts`); production exposure needs a limit or disabled endpoint. Per-account quotas, abandoned asset cleanup, retention and account deletion remain undefined (`supabase/README.md`).

**P1 — workflow completeness:** layers, settlements, structured QA, attributes and accessible navigation remain incomplete. Existing P0 requirements must be explicitly re-scoped, not silently discarded (`REQUIREMENTS.md`, `docs/architecture-decisions.md`).

**P1 — release automation:** `vitest.config.ts` uses Node tests; `src/lib/cloud/database.test.ts` exercises embedded PostgreSQL with simulated Auth/Storage tables, while `http.test.ts` mocks the SDK. These cannot prove hosted integration or browser accessibility. No `.github/workflows/` was found. The recorded webpack fallback build does not establish the default production build or deployed behavior (`docs/generation-profile.md`, `next.config.ts`).

**P2:** sophisticated spatial operators, advanced simulation and cartographic polish. Collaboration, merge, Canvas replacement and advanced hydrology remain explicitly deferred (`docs/architecture-decisions.md`).

## E. Practical editor overhaul

`MapViewport.tsx` pans only in Pan mode; navigation repeatedly interrupts selection. Keep Select primary; add temporary Space-drag/middle-button pan, cursor-centered zoom and touch/keyboard equivalents. Preserve object dragging and coordinate transforms.

Use a map-first shared shell with Studio/Sandbox navigation, project/save/export header, and labeled category rail: blue Navigate, cyan Data, violet Generate, amber QA, green History. Color supplements text/icons. Dock contextual Properties and Layers at right; place linked Attributes/QA/History in a collapsible bottom tray. Reuse `MapViewport`, `MapFeature`, existing controls and history logic.

Simple mode exposes essentials; Advanced reveals CRS, generation parameters and detailed validation without changing document meaning. Replace competing fixed-width overlays (`MapEditor.tsx`, `CloudMaps.tsx`) with responsive drawers, one active on narrow screens. Add keyboard feature navigation, focus management and accessible status announcements. Actual overlap, contrast and touch behavior require browser verification; source inspection alone cannot certify them.

## F. Architecture proposals and unresolved decisions

Retain the approved native Sandbox format. Add a separate dataset/coordinate boundary before importing geospatial features; decide CRS support, axis order, units, precision, extent mapping, property preservation and unsupported geometry behavior. Do not silently reinterpret world coordinates as longitude/latitude. Select projection/topology dependencies only after those decisions; no PostGIS or new renderer is presently justified by evidence.

Keep bounded JSONB snapshots for current maps. Spatial indexing/server queries require a separate decision if beta scope exceeds client-side datasets (`docs/persistence-contract.md`).

Natural-language queries are feasible through a strict command union and allowlisted deterministic operators: initially select/count/validate with explicit bounds and units. Validate commands and results, reject unsupported requests, and require preview before future mutations. Extend `src/lib/ai/mapSpec.ts` patterns; never execute model SQL or JavaScript.

Unresolved: revised beta scope, coordinate/dataset contract, hosted region/configuration, operational quotas/retention, and release gates. GitHub OAuth is already decided. Reconcile stale failure/dependency claims in `docs/architecture-decisions.md` and `docs/implementation-plan.md` with current results/packages; historical starter SQL is not authoritative.

## G. Dependency-ordered implementation batches

1. **Dec 5: release contract/baseline.** Resolve scope and coordinate decisions; acceptance: clean-checkout reproducibility and explicit deferred-requirement ledger.
2. **Dec 6: hosted persistence verification.** Acceptance: two-user isolation, actual OAuth/Storage, concurrent stale-save rejection, idempotent retries and rollback tests; confirm backups and required secrets without committing them.
3. **Dec 7–8: GeoJSON boundary.** Acceptance: agreed geometry/property/ID round trips, explicit CRS handling, malformed/unsupported input rejection and unchanged v1 imports.
4. **Dec 8–9: workspace and v2 semantics.** Acceptance: persistent navigation, contextual panels, layers honored in rendering/export/edit locks, keyboard and narrow-screen smoke tests.
5. **Dec 10: developer QA/synthetic workflow.** Acceptance: deterministic fixtures, concave/hole boundary regressions, complete downloadable diagnostics and linked feature selection. Structured AI queries follow only if core gates pass.
6. **Dec 11–12: freeze and release qualification.** Acceptance: full lint/tests/production build, hosted/browser smoke, measured rendering/API budgets, rollback rehearsal and explicit approval before deployment.

Seven days cannot credibly deliver broad GIS, AI and simulation parity. Gate a bounded beta; move unfinished requirements explicitly to the backlog.

## H. Available numerical evidence

Historical measured results from `docs/generation-profile.md` (December 4, three fixed seeds, five measured runs per seed/resolution):

| Resolution | Before → after | Speedup |
|---|---|---|
| 256² | 537.4 → 304.4 ms | 1.77× |
| 512² | 1684.3 → 878.9 ms | 1.92× |
| 1024² | 4996.7 → 2663.1 ms | 1.88× |

Original stage means: contours/components **566.80 ms**, country partition/contours **548.68 ms**, validation/base64 **544.04 ms**. Bounds pruning in `src/lib/geometry/polygons.ts` improved these to 117.50/295.64/233.92 ms; heightfield remains 541.06 ms. Nine document/SVG hash pairs matched; 149 tests, lint, TypeScript and webpack build passed then. These are Node generation measurements, not browser latency.

Five seed previews recorded zero spatial diagnostics (`examples/seed-previews/results.json`); `src/lib/generation/macroGeography.test.ts` uses ellipse-IoU regression thresholds, not a realism guarantee. Existing rendering still traverses all features; synchronous QA runs after changes (`MapViewport.tsx`, `MapEditor.tsx`). Browser FPS, hosted API latency and large-dataset capacity are unmeasured. Proposed 60 FPS and <300 ms non-AI API p95 targets remain unverified (`NON_FUNCTIONAL_REQUIREMENTS.md`); document limits are safety caps, not capacity benchmarks (`docs/data-model-v2.md`).

Current caps include 2 MiB cloud documents, 1 MiB terrain assets, 2,000 features and 50,000 vertices (`docs/data-model-v2.md`, `src/lib/map/v2.ts`). Full-grid country masks, main-thread topology validation/serialization, pairwise QA and SVG node count remain likely scaling limits (`src/lib/generation/partition.ts`, `src/lib/geometry/spatialQa.ts`, `src/components/MapViewport.tsx`). Their browser memory/latency cost is unmeasured.
