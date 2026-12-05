**Historical audit:** Findings and test results below describe the pre-reconciliation working tree. The [December 4 decisions](architecture-decisions.md) now approve v2/Supabase and supersede the audit’s conditional scope/calendar recommendations. This audit remains evidence; it is not the current implementation plan.

# AtlasForge repository audit — December 4, 2026

Scope: current working tree, including pre-existing uncommitted/untracked work. Application files were unchanged. Read root `AGENTS.md`, all existing `docs/*.md`, root planning documents, and the nested proposal before inspecting implementation.

Path shorthand below: **S** = `src/`; **P** = `atlasforge_architecture_starter/atlasforge_architecture_starter/`.

## 1. Current implementation

- **Stack:** `package.json` pins Next 16.4.6, React/React DOM 19.3.0; TypeScript strict mode (`tsconfig.json`), Tailwind/Turbopack (`next.config.ts`), ESLint and Vitest. `S/app/page.tsx:Home` opens `S/lib/map/sampleMap.ts:sampleMap`, not a blank document.
- **Editor:** `S/components/MapEditor.tsx` implements `finishDrawing`, `addLabel`, `updateSelected`, `deleteSelected`, polygon/hole vertex editing, generation and undo/redo. `S/lib/editor/history.ts` bounds snapshots to 50. `S/components/MapViewport.tsx` owns pan, cursor zoom, pointer capture and direct SVG drag previews; `S/lib/geometry/transforms.ts:screenToWorld/zoomAtPoint` keep camera separate from fixed world geometry. Browser behavior remains unverified.
- **Model/import:** `S/lib/map/types.ts:MapDocument` uses `version: 1`, dimensions, polygons/holes, labels and optional terrain. `S/lib/map/serialization.ts:validateMapDocument/parseMapDocument` reject malformed JSON, unsupported versions, duplicate IDs, invalid topology/bounds and missing geographic parents; empty documents are supported.
- **Generation:** `S/components/MapEditor.tsx:generateMap` starts `S/lib/generation/generation.worker.ts`; `generateGeography` in `S/lib/generation/generateMap.ts` calls heightfield generation, connected components, country partitions, contours, labels and document validation. `S/lib/generation/heightfield.ts:generateHeightfield` combines seeded weighted sites, warped noise and coverage thresholding; saves base64 Uint8 elevations at 256/512/1024 resolution. `S/lib/generation/partition.ts` provides flood fill and farthest-seed partitioning.
- **Rendering/export:** `S/components/MapFeature.tsx:MapFeature/CoastlineOutline/TerrainRelief` render SVG vectors, guarded smoothing and decorative mountains. Relief derives from polygon IDs/geometry (`S/lib/generation/terrain.ts:createTerrainRelief`), not elevation. `S/lib/export/mapSvg.ts:serializeMapToSvg` exports artwork; `MapEditor:exportPng` rasterizes it at document dimensions.
- **Persistence/API:** `S/lib/persistence/mapStorage.ts:loadMapFromStorage/saveMapToStorage` use one localStorage key; JSON downloads provide portability. `S/app/api/generate-map/route.ts:POST` accepts only a prompt. `S/lib/ai/provider.ts:createMapSpecProvider` uses server environment credentials, 4-KiB request/32-KiB response bounds and an eight-second provider timeout; `S/lib/ai/mapSpec.ts:validatePromptToMapSpec` strictly validates specifications.
- **Verification:** `npm run lint` passed. `npm run test` failed: **98/102 passed**. `S/lib/generation/geography.test.ts` fails fixture equality, multipart country naming (`Aster 1/2` versus `Aster`), and spatial QA in the major-continent test; `S/lib/generation/showcase.test.ts` fails artifact equality. Geometry/history/storage/provider/export tests exist. `vitest.config.ts` uses Node; no browser interaction suite. Build was deliberately not run to avoid generated repository writes. No `.github/workflows/` exists; Vercel production, credentials and deployment status are **unverified** (`DEPLOYMENT.md`, `README.md`).

## 2. Architecture mismatches

`AGENTS.md`, `ARCHITECTURE.md`, `PROJECT_SCOPE.md` and `ROADMAP.md` require local persistence, no database and December 10 release/freeze December 5. **P**`docs/architecture.md`, `data-model.md` and `release-plan.md` instead propose Supabase, Canvas terrain, normalized coordinates, commands and saved revisions by December 12. The proposal is explicitly a draft; this audit does not authorize that scope change.

Compared with **P**`docs/data-model.md`, `S/lib/map/types.ts` lacks document UUID/timestamps, generator version/full parameters, layers, source/override flags, GeoJSON-shaped geometry and asset checksums. Existing feature IDs are strings; coordinates span document width/height. Both incompatible contracts claim version 1: silently switching would corrupt compatibility. Uint8/base64 terrain differs from proposed `height16-v1` assets.

The worker exists, but Canvas terrain/hydrology do not (`S/components/MapViewport.tsx`). Regeneration replaces edits without override handling (`MapEditor:generateMap`). `MapEditor:importMap` resets history, conflicting with root `REQUIREMENTS.md:GEN-09`. Settlement requests become jittered labels; no settlement entity, layers/reordering, themes, stroke inspector or blank-map action exists (`MapEditor`, `types.ts`; root ED-01/08/09/11). `heightfield.ts:makeLandmasses/createPlateSites` still seeds sites within elliptical envelopes; satisfying the proposal's non-oval visual criterion is **unverified**, not demonstrated by algorithm names.

`docs/GEOGRAPHY.md` and `docs/PERFORMANCE.md` describe 192×128 synchronous generation; source now uses square heightfields/workers. Existing timings cannot establish current performance.

## 3. Keep / Refactor / Replace

| Decision | Modules and evidence |
|---|---|
| Keep | `S/lib/geometry/{transforms,viewport,polygons}.ts`, `S/lib/editor/history.ts`, `S/lib/ai/{mapSpec,provider}.ts`: pure math/history or bounded provider boundary with tests. |
| Refactor | `S/components/{MapEditor,MapViewport,MapFeature}.tsx`: preserve working SVG/tools; extract validated actions and shared rendering rules. `S/lib/map/serialization.ts`: retain validation, add bounded/versioned adapters. |
| Refactor | `S/lib/generation/{heightfield,generateMap,partition,coastlines}.ts`, worker and `S/lib/geometry/spatialQa.ts`: retain deterministic stages; fix failing invariants and profile. |
| Replace conditionally | Single-slot storage orchestration in `MapEditor` with a persistence adapter only after cloud approval; retain `mapStorage.ts` for recovery. Replace duplicated export styling (`mapSvg.ts`) with shared artwork primitives; no wholesale renderer rewrite justified. |

## 4. PostgreSQL migration

No database/auth adapter exists (`package.json`, `S/lib/persistence/mapStorage.ts`). **P**`supabase/migrations/0001_initial.sql` proposes `maps` (owner/working JSON/head), `map_revisions` (immutable snapshots/parent), `map_assets` (storage metadata); geometry remains JSONB, not separate feature tables.

Proposed boundaries: authenticated map load/save with expected-version conflict checks; transactional commit RPC inserting revision/updating head; revision list/restore into working copy; authorized asset upload/download. Keep prompt generation separate. These interfaces/RPCs are absent; SQL itself flags missing transaction and size enforcement.

Migration needs: back up localStorage/JSON, explicitly import into an authenticated owner's map, preserve feature IDs, assign map UUID, convert coordinates only through reversible adapters, version the schema, retain dimensions/styles/holes, migrate elevation bytes with checksum verification. Full generator parameters cannot be recovered from current terrain metadata (`types.ts`, `generateMap.ts`). Never infer immutable revisions from transient undo snapshots.

SQL risks: parent revision FK is not scoped to the same map; owner/map consistency relies on insert policies rather than relational constraints; JSONB checks enforce only object shape; no optimistic concurrency, timestamp maintenance, Storage bucket/RLS, asset-reference integrity or migration recovery procedure. Test cross-user denial, cross-map parents, atomic rollback and concurrent saves before exposure. Revisions lack client update/delete policies, but privileged roles and map deletion cascades can still remove them. Never expose service-role credentials.

## 5. Missing dependencies

`package.json` has no Supabase or browser-test packages. If cloud scope is approved: install `@supabase/supabase-js` for Auth/data/Storage, `@supabase/ssr` if using cookie-backed Next sessions, and Supabase CLI development tooling for migrations/types/local RLS tests. Add `@playwright/test` plus browser binaries for pointer/export/auth acceptance tests. PostgreSQL service provisioning is separate. Native Worker/Canvas need no package; existing validators/history need no mandatory Zod, Zustand, ORM, PostGIS or MapLint dependency (**P**`docs/architecture.md`).

## 6. Ten consequential debts, ranked

1. **High:** Generated spatial QA fails; fixture changes alone cannot fix correctness (`geography.test.ts`).
2. **High:** `MapEditor:deleteSelected` can orphan countries; serializer then rejects saving/exporting.
3. **High:** `MapViewport:handleCanvasClick` accepts outside-world points; drawing/label commits lack whole-document validation.
4. **High:** Anonymous paid-provider endpoint lacks enforced rate/budget protection (`route.ts:POST`).
5. **High:** Competing version-1 contracts and release scopes threaten migration integrity (section 2).
6. **High:** Proposed cloud security/atomicity incomplete; persistence absent (section 4).
7. **High:** Unbounded imports/dimensions/vertices amplify quadratic topology checks and PNG allocations (`serialization.ts`, `polygons.ts`, `MapEditor:exportPng`).
8. **Medium:** Main-thread autosave revalidates/serializes every change; deferred spatial QA remains quadratic (`MapEditor` effects, `spatialQa.ts`).
9. **Medium:** History refs mutate inside React state updaters; replay purity is unsafe (`MapEditor:commitMap/updateMap`).
10. **Medium:** No browser/CI release gate; stale showcase/performance evidence obscures regressions (`vitest.config.ts`, `docs/DEMO.md`, `docs/PERFORMANCE.md`).

## 7. Independently testable sequence through December 12

Conditional schedule; each task ends with its stated check:

- **Dec 4:** Resolve conflicting scope/contracts (section 2); approve one acceptance checklist.
- **Dec 5:** Fix generator QA/naming; review five seed images, then update justified fixtures (`geography.test.ts`, `showcase.test.ts`).
- **Dec 6:** Validate edit/delete/import transactions; test orphan prevention, bounds and undo (`MapEditor`, `serialization.ts`).
- **Dec 7:** If approved, add reversible document adapter; test old/new JSON/terrain round-trips (`types.ts`, **P**`data-model.md`).
- **Dec 8:** Harden SQL/auth/Storage; test two-user isolation and payload limits (**P** migration).
- **Dec 9:** Integrate private save/reload/conflict handling; verify fresh-session reconstruction (`mapStorage.ts` boundary).
- **Dec 10:** Commit/list/restore/diff RPC and UI; verify immutable snapshots and transaction rollback (**P** release plan).
- **Dec 11:** Browser drag/cancel/PNG and offline recovery tests; profile 256/512/1024 workloads (`MapViewport`, `exportPng`).
- **Dec 12:** Clean-checkout lint/tests/build, approved CI, deployment smoke test, three demo maps; freeze/release only passing scope (`DEPLOYMENT.md`, **P** acceptance tests).

## 8. Risks

This conditional cloud schedule conflicts with the approved December 5 freeze and is aggressive; defer revisions/Canvas/hydrology before claiming completion (**P** release plan; `ROADMAP.md`). Likely bottlenecks: per-cell site scans (`heightfield.ts`), full-grid country masks/scans (`partition.ts`, `generateMap.ts`), SVG node counts and topology validation. Worker isolation does not eliminate main-thread serialization/render costs. Uint8 quantization can prevent exact land-mask reconstruction near thresholds (`generateHeightfield`); checksum/round-trip testing must precede asset migration. Browser responsiveness, visual quality, live provider behavior and hosted RLS remain **unverified**.
