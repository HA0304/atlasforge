# Reconciled architecture — December 5, 2026

Status: approved product decisions plus normative implementation contracts; **not an implementation or deployment claim**. Release target: **December 12, 2026**. This document resolves the root plans and nested architecture starter using the user's ten decisions of December 4. The audit remains historical evidence, not the current plan.

## Reading order and authority

1. This decision record and its requirement disposition below.
2. [Data model and migration](data-model-v2.md).
3. [Database, Storage and API contract](persistence-contract.md).
4. [Implementation sequence](implementation-plan.md) and [acceptance matrix](acceptance-tests.md).
5. Root `REQUIREMENTS.md` for requirements retained by this record, then historical architecture documents for context.

When older text contradicts these documents, use this record. Nothing in the historical documents is evidence of completion. The starter SQL remains a **non-authoritative, unexecuted draft**: it is neither a production migration nor the schema to install. A later implementation task must author reviewed migrations matching this contract.

## Decisions

| ID | Decision | Consequence |
|---|---|---|
| ADR-01 | Extend existing Next.js/TypeScript/React and native SVG editor. | Reuse `src/components/{MapEditor,MapViewport,MapFeature}.tsx`; no Canvas/WebGL rewrite or mandatory state framework. |
| ADR-02 | Keep document-space `{x,y}`, polygon rings/holes, and stable string feature IDs. | Native geometry stays unchanged; explicit Studio GeoJSON adapters are allowed; no feature-UUID conversion; dimensions remain in the document. Cloud resource UUIDs live outside feature geometry. |
| ADR-03 | Introduce `version: 2` with deterministic v1 migration. | Preserve current `version` discriminator; do not introduce a competing `schemaVersion` document field. New writers emit v2; readers accept v1/v2. |
| ADR-04 | Private Supabase PostgreSQL documents and immutable committed history. | Supabase Auth, ownership/RLS, optimistic concurrency and atomic revision RPCs are required. Local undo is independent. |
| ADR-05 | Store terrain bytes separately in private Supabase Storage. | Cloud snapshots reference immutable, verified assets; portable JSON embeds bytes. Retain existing 8-bit precision. |
| ADR-06 | Keep existing generation Web Worker. | Adapt its validated result at the document boundary; do not change terrain algorithms in this workstream. |
| ADR-07 | Retain current bounded undo/redo. | A gesture/import/regeneration/restore is one local history action. Autosave and commit create no undo action. |
| ADR-08 | Defer Canvas rewrite, collaboration, advanced hydrology, branching/merge. | Saved commits form one append-only chain; restore changes the working copy, not the head or existing commits. |
| ADR-09 | Separate generation-quality improvements, including oval issue. | No non-oval stop rule on persistence work. Existing invalid geometry remains a correctness blocker, not permission to redesign generation. |
| ADR-10 | Release December 12, 2026. | Supersedes AtlasForge's December 10 deadline and December 5 blanket freeze. Dependency gates, not calendar pressure, determine readiness. Other projects' portfolio dates are unchanged. |

## December 5 architecture freeze (supersedes conflicting earlier text)

The primary product is **Developer Studio**, with **World Sandbox** as a secondary workspace. `/studio` and `/sandbox` share native SVG, geometry validation, local undo, v2 migration and authenticated map persistence. `/` now redirects to Developer Studio; `/studio` and `/sandbox` use the shared approved shell. The user approved the representative screen and subsequent Simple/Advanced refinements. `/design-preview` remains a reference; browser captures alone never constitute approval.

- Studio beta deliberately supports 2D **Polygon FeatureCollections**, including valid holes, in RFC 7946 longitude/latitude. See [interoperability contract](geojson-contract.md). Points, lines, Multi*, GeometryCollections, reprojection, geodesic analysis and antimeridian crossing are explicit deferred requirements, with errors rather than silent conversion. This matches the proven polygon renderer instead of inventing unsupported editing behavior.
- Native v2 remains the canonical portable/cloud representation. Add only the optional, strictly validated `dataset` metadata described in the contract; old v2 and v1 remain readable. No fictional map becomes geographic without a separate explicit georeferencing feature (deferred).
- Existing Supabase tables, immutable asset protocol, ownership RLS, GitHub OAuth, CAS/idempotency and committed history remain authoritative. Additive validation migrations may extend the v2 envelope; never replace the working schema or run destructive production migrations.
- Queries are read-only versioned ASTs with deterministic allowlisted operators, validated results and explicit errors. The server model receives only the submitted question and bounded schema context, never documents/properties/coordinates. No generated SQL/JavaScript. Production provider access requires verified authentication and an explicitly configured external/shared rate-budget control; otherwise fail closed.
- UI interaction and tokens are normative in [editor UI](editor-ui.md). The human screenshot approval gate precedes broad layout replacement.
- Root P0 capabilities remain mandatory except explicit entries in [deferred ledger](deferred-requirements.md). December 12 is a target, never permission to waive integrity, security or visual approval.

Module boundaries: `src/lib/studio/` owns interchange, affine coordinate conversion, dataset QA/synthesis and query AST/evaluation; `src/lib/map/` owns native schema/migration; `src/lib/editor/` owns validated transactions/history; `src/components/` composes these through the existing renderer. Server-only provider/auth code stays in API/cloud boundaries. No new GIS state framework, renderer, ORM or PostGIS dependency is required for this bounded beta.

## State, rendering and persistence ownership

```text
Prompt -> existing server AI route -> validated PromptToMapSpec
                                      |
Settings --------------------------> existing Worker
                                      |
                          validated generation result -> v2 adapter
                                      |
UI gesture -> validated edit -> canonical MapDocument v2 -> existing SVG
                                  |             |
                         bounded local undo     local recovery / portable exports
                                  |
                 authenticated Next.js persistence routes
                                  |
                    user-scoped Supabase RPC/read calls
                                  |
               Postgres working snapshot + immutable revisions
                                  |
                    private verified terrain assets
```

Camera, selection, tool state, save transport state and undo stacks never enter canonical geometry or committed snapshots. React may hold the canonical document; a second store must not redefine it. Reuse existing validation/history helpers, extracting pure edit transactions from `MapEditor` incrementally. No wholesale command-bus rewrite is required.

The document's editable polygons remain authoritative artwork. Elevation is retained generation data; today's decorative SVG relief is not a heightfield renderer. Manual edits do not regenerate terrain or move descendants implicitly. Reject orphan-producing deletion unless an explicit atomic cascade is selected; preserve the existing document on rejected edits. Geography overlap/containment diagnostics stay distinct from structural serialization validity. Do not automatically repair/reseed maps during migration.

Regenerate is an explicit, confirmed replacement of current content, undoable once; preserving arbitrary manual edits during regeneration is deferred. Failed/cancelled workers cannot mutate the document. New worker output carries generator provenance; old output can be adapted without changing its geometry.

## Requirement disposition — no silent removals

All root `REQUIREMENTS.md` IDs remain active at their original priority **except the explicit overrides below**. In particular ED-01–13, GEN-01–10, IO-01–04, REL-01–04 and NFR-01–11 remain release obligations, including settlements, layers, themes and the AI path. Their incomplete state is a schedule risk; this record does not authorize dropping them. Existing SVG export (IO-05) must not regress though it remains P1. Existing P1/P2 items remain optional/deferred unless promoted here.

| Source requirement or assumption | Disposition and replacement |
|---|---|
| Root `AGENTS.md`, `ARCHITECTURE.md`, `PROJECT_SCOPE.md` §5 and `ROADMAP.md`: no database/accounts | **Superseded** by ADR-04/05. Guest editing still works without login; sign-in is required only for private cloud access. No public maps or profiles backend. |
| Root IO-01 and NFR-09: local autosave/privacy | **Extended**, not removed: guest/local recovery remains; cloud saves require explicit sign-in and save destination. Cloud documents go to Supabase, never implicitly to the AI provider. |
| Root requirements §E `schemaVersion`, starter version-1 model | **Superseded** by ADR-02/03 and exact v2 contract. Keep the public field `version`. |
| Root GEN-09 and existing import reset behavior | **Retained/corrected**: import into the open working map is one undoable edit. Opening another map starts a new undo stack. |
| Root GEO-01 naturalistic shapes; naturalistic milestone aesthetic/variation criteria; starter GEN-02/03 visual criteria | **Deferred to separate generation-quality task** under ADR-09. No oval fix or new visual baseline here. Determinism, parameter controls, editable geometry and valid serialization (root GEO-02–06) remain active; no aesthetic guarantee is inferred. |
| Starter normalized coordinates, GeoJSON geometry, UUID feature IDs | **Superseded** by ADR-02; no coordinate rescaling. |
| Starter Canvas terrain, hydrology preview, height16-v1, Zustand requirement | **Deferred** (rendering/hydrology); **superseded** (encoding/store mandate). Use SVG, `height8-v1`, existing React state. |
| Starter automatic terrain authority/manual override preservation | **Superseded for this release** by explicit replace-with-confirmation; lossless stored polygon edits remain mandatory. |
| Starter saved history and feature diff | **Promoted to P0**: named commits, paginated history, restore, ID-based added/removed/changed counts. No raster diff or merge. |
| Root December 10/December 5 dates; starter geography-first stop rule | **Superseded for AtlasForge** by ADR-09/10 and the gated December 12 plan. Exam dates remain an unresolved scheduling constraint. |
| Root full-world PNG; starter selected extent/dimensions PNG | **Root behavior retained**: full document bounds at documented dimensions, no editor overlays. Custom viewport export is deferred. |
| Starter GEO/GEN IDs overlapping root IDs | Use `STARTER-*` to cite historical starter tests; new acceptance IDs use `V2-*`, `DB-*`, `ASSET-*`, `REV-*`. Root IDs keep their original meaning. |

## Remaining decisions and blockers

These are explicitly unresolved; implementation defaults below must not be represented as completed verification:

- **RESOLVED-01 — Login provider:** the user selected **GitHub OAuth** during the implementation session. Redirect origins/provider credentials still require environment configuration; no hosted Auth settings have been changed.
- **OPEN-02 — Hosting and retention:** provision Supabase project/region and environments; confirm quota/budget, backup retention, account deletion policy and who operates recovery. Private-map access is mandatory regardless of provider choice.
- **OPEN-03 — Operational limits:** initial limits in the contracts are conservative engineering defaults, not measurements. Profile representative maps and all supported resolutions; approve changes before widening caps. No lossy migration to fit a cap.
- **OPEN-04 — Release scope capacity:** retained root P0s plus auth/assets/revisions are aggressive by December 12. Any further deferral (AI, themes, layers, settlements, diff) needs an explicit recorded tradeoff, not silent omission.
- **RESOLVED-05 — Historical red tests:** the four original failures were corrected; `docs/generation-profile.md` records 149 passing tests. This is historical evidence, not a fresh release check; current changes still require verification.
- **OPEN-06 — CI/deployment permission and evidence:** CI changes still require approval under `AGENTS.md`. Verify hosting, preview isolation, live provider budget enforcement and production smoke tests; none is established by documentation.
- **OPEN-07 — Calendar constraints:** exam freeze dates are not supplied. Dates in the plan are targets, not permission to work through a conflicting personal freeze.

December 5 release evidence supersedes stale operational statements above: the user approved CI/deployment and visual rollout; the existing healthy Sydney hosted Supabase project, GitHub provider configuration and five applied migrations were verified. Preview shares the existing project by user direction; isolation, backup entitlement/drill, retention/deletion and actual interactive OAuth remain outstanding. A native transactional PostgreSQL allowance replaces a mandatory external AI budget gateway. See `RELEASE_REPORT.md` for verified versus unverified gates and `beta-release.md` for operations; no architecture document alone establishes deployment readiness.

The schema and transaction semantics below are settled contracts for implementation, not items left open under these operational questions. Scope changes must update this record, the affected contract and acceptance matrix together.
