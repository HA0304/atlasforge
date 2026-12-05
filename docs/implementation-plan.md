# Active implementation sequence — December 5–12

The ordered batches below supersede dates/status in the retained historical plan. No completed feature is inferred from a plan.

| Batch | Depends on | Verification / gate |
|---|---|---|
| Freeze | Source audit | Exact Studio, query, native data, UI and deferred contracts; identify operator blockers. |
| A Integrity/security | Freeze | Import/edit invariants, hidden/locked layers, account isolation and fail-closed paid APIs; targeted regression tests. |
| B Interoperability | A | Polygon GeoJSON round trips, IDs/properties, CRS/bounds/unsupported input failures; optional metadata persists through SQL commits/restores. |
| C Developer Studio | B | Deterministic synthetic polygons, downloadable QA, linked inspection, revision controls with pagination; native import/export remains intact. |
| D World Sandbox | A | Existing Worker/countries/terrain/export reachable; no changes to deterministic generation geometry. |
| E Spatial query | B/C | Strict read-only AST, deterministic evaluation, result validation, bounded authenticated server planner; invalid/unsupported/timeout errors preserve maps. |
| F UI approval | A–E services; preview may be built early | One real-component editor screen at `/design-preview`, 1440px browser screenshot, **STOP for human approval**. Only then implement shared shell, entry points, light/dark and responsive/accessibility rollout. |
| G Release | A–F and human approval | Full lint/test/build, clean-checkout reproducibility, actual two-user hosted OAuth/RLS/Storage/CAS smoke, backups/rollback, production provider gates and deployment instructions. Deployment requires explicit approval under AGENTS.md. |

Target freeze by December 11, release qualification December 12. Unfinished requirements remain in the explicit ledger. Commit/push only verified task-related batches to the current feature branch; never stage unrelated existing work or generated screenshots. Hosted credentials/permissions are operational blockers, not authorization to bypass checks.

## Historical December 4 plan (retained for traceability)

# Dependency-ordered implementation plan — December 12 target

Status: proposed execution plan under the [approved decisions](architecture-decisions.md). Nothing here has been implemented by this documentation task. Dates are targets in Asia/Karachi; pass a prerequisite before starting dependent work. Existing application changes/untracked files belong to the pre-existing working tree and must be preserved.

## Work packages

Each row is a bounded deliverable with an independently reviewable test. Split a row into smaller PRs rather than combining unrelated modules. No generation-quality algorithm, oval fix, Canvas rewrite, merge or collaboration work belongs in these tasks.

| Task / target | Depends on | Deliverable | Acceptance gate |
|---|---|---|---|
| T01 / Dec 4 | None | Confirm OPEN-01/02/04/07 with owner; capture current branch/tests/artifacts and compatibility fixtures. Triage the four audited failures without changing expected output blindly. | Record exact failing assertions and unchanged geometry checksums; no claim that prior lint/test results were rerun. |
| T02 / Dec 5 | T01 scope baseline | Add exact v2 types/validation, generation provenance adapter and deterministic v1 dispatcher in existing `src/lib/map/` boundaries. Keep the worker algorithm unchanged. | V2-01/02/03: v1 fixtures preserve geometry/IDs/holes/colors, v2 idempotence, errors preserve originals. |
| T03 / Dec 5 | T02 | Add portable terrain codec/checksum/hydration boundary; keep 8-bit data and SVG relief. Test caps before allocations. | ASSET-01 and V2-04: byte-exact 256/512/1024 round-trips; corrupt/missing bytes fail; oversized legacy map remains recoverable. |
| T04 / Dec 6 | T02 | Extract validated editor transactions; preserve history module; atomic import/delete/restore adapters, no orphaned country references. | EDIT-01/02/03: rejected edits unchanged; one gesture/import = one undo; generation undo works; save/history calls add none. |
| T05 / Dec 6 | T01 auth/provisioning choice | Add pinned Supabase/SSR tooling and session boundary; configure isolated local/test environments and redirects. No application code change is authorized by this plan alone beyond a later implementation assignment. | AUTH-01: guest editor works; sign-in/out and expired-session paths pass; foreign account never sees cached private work. |
| T06 / Dec 7 | T02, T05 | Author **new reviewed SQL migrations** for tables, validation helpers, immutable constraints, RLS/grants, receipts and atomic RPCs. Preserve starter migration as historical input; do not copy/execute it. Include forward recovery notes and generated query types. | DB-01/02/03, REV-01/02: two-user SQL/RPC tests, direct-write denial, rollback/retry/race tests, validator parity fixtures. |
| T07 / Dec 8 | T03, T06 | Implement private bucket policies, upload reservation, immutable upload, server verification/attestation and readiness RPC. Configure verifier secret separately. | ASSET-02/03/04: direct forged finalize fails; other owner denied; mismatch never ready; revisions retain referenced bytes after regeneration. |
| T08 / Dec 9 | T04–07 | Build map list/create/load/save APIs and persistence adapter, one request in flight, CAS, idempotency and account-scoped local recovery. First vertical slice uses known-valid manual geometry; generated geography is a later input to the same adapter. | DB-04/05 and RECOVERY-01: migrate guest JSON explicitly, save/load fresh session, terrain checksum stable, offline/conflict/quota retain edits. |
| T09 / Dec 10 | T08 | Commit/list/read/restore and shared feature-diff helper/UI. Confirm replacement/restore behavior and show server versus local save state. | REV-03/04/05: A→B→restore A→commit C leaves A/B immutable and C parent=B; local undo unaffected; diff reports exact IDs. |
| T10a / Dec 10 | T02, T04 | Close retained root editor gaps as separate tasks: blank map; settlement objects/controls; visibility/order/lock rendering; themes and stroke inspector. Do not rename/convert old labels into settlements. | Root ED-01/06/08/09/11, V2-05: migrate defaults without restyling; persist each new property; hidden layers omitted only from artwork, not JSON. |
| T10b / Dec 10 | T03, T04 | Preserve/export portable JSON, SVG and full-bounds PNG with terrain recovery and memory caps. | EXPORT-01/02: offline self-contained round-trip and visible PNG without editor chrome; missing terrain cannot yield a false successful JSON export. |
| T10c / Dec 10 | T05, independent provider configuration | Verify existing AI path and external request budget/rate control; keep Worker integration and procedural fallback. No geography redesign. | Root GEN-03–10/NFR-07–09: malformed/timeout/quota cases preserve document, only explicit prompt goes to provider, paid public endpoint has enforceable limits. |
| T11 / Dec 11 | T08–10 | Browser acceptance, accessibility/layout, representative profiling, clean-install lint/tests/build; CI changes only with explicit approval. Proposed feature freeze starts after these gates, not an unapproved December 5 blanket rule. | Full acceptance matrix, measured results, CI approval and preview evidence. Never suppress failing checks to meet date. |
| T12 / Dec 12 | T11, all retained P0s | Production auth/cloud save/commit/restore/export smoke test; three reproducible demo maps, screenshots, release notes/tag. Verify v2-compatible rollback and backup restoration. | Fresh user/session can complete journey; no secrets, cross-owner leakage, broken assets or unresolved correctness failures. Publish only verified capabilities. |

T10a is a collection of small independently tested tasks, not license for one large editor rewrite. Existing dependencies/structures should be reused. The dates have little slack; freeze/defer **additional** features only after an explicit requirement disposition update. Supabase provisioning/auth choice and the database validator are likely critical-path risks. A read-only documentation review does not authorize installing tooling, migrations, external writes, deployment or CI edits.

## Boundaries and reuse

- Keep `src/lib/geometry/*`, polygon shape and `src/lib/editor/history.ts`. Do not rescale data or make feature IDs UUID-only.
- Extend `src/lib/map/{types,serialization}.ts` through adapters; separate the file schema from cloud envelopes. Keep render/export consuming a validated loaded document.
- Adapt `src/lib/generation/generation.worker.ts` at its result boundary; do not replace generation with a server/database job.
- Put authenticated HTTP/DB/Storage transport behind a persistence interface; do not embed Supabase writes inside geometry or rendering functions. No backend framework/ORM beyond existing Next routes.
- Keep `src/lib/ai/provider.ts` server-only and its configuration names unchanged. Database errors must never trigger implicit AI requests.

## Gate policy and rollback

Write migration unit/contract fixtures first, then SQL ownership/concurrency tests, then the smallest cloud vertical slice, then revision/UI integration. Browser tests complement, rather than replace, pure geometry/history tests. Documentation changes require link/consistency review, not invented runtime test results.

Never edit the only local save in place before a verified v1 backup. Never regenerate terrain as a migration. A failed upload cannot publish a document reference; a failed commit cannot publish half a revision. Retain uploaded assets referenced by **any** revision. Keep database schema additions forward compatible during rollout; reader-first deployment and backups precede v2 writer enablement. Rolling back to the current v1-only app after v2 saves is unsafe.

If geography tests remain red, separate aesthetic quality from validity and stale fixtures. Aesthetic changes are deferred; invalid data, failing release checks or missing root P0s block a complete release. Report a partial milestone honestly; do not relabel it as shipped v1. Any further scope cut needs a decision entry referencing its original requirement ID.

## Dependencies to add later

Planned: `@supabase/supabase-js`, `@supabase/ssr`, Supabase CLI dev tooling; `@playwright/test` and browser binaries. Select compatible pinned versions in implementation after reading installed Next documentation and official integration guidance. No required Zod/Zustand/ORM/PostGIS/MapLint package. Retain native SVG/Worker/Canvas-for-PNG APIs. Auth service, project region, bucket, verifier secret, CI credentials, budget controls and deployment origins are provisioned capabilities, not npm packages.
