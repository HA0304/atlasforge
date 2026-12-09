# Beta implementation checkpoint — December 5, 2026

**Superseded checkpoint:** the sections below describe the earlier representative-screen stage. The user subsequently approved the UI and release work. Current implemented modules, 188-test suite, hosted SQL verification, screenshots, benchmark results and remaining live gates are tracked in [RELEASE_REPORT.md](RELEASE_REPORT.md). This older checkpoint is retained as historical evidence, not a current blocker list or deployment claim.

## Implemented and preserved

- Architecture freeze: `architecture-decisions.md`, `data-model-v2.md`, `persistence-contract.md`, `geojson-contract.md`, `editor-ui.md`, `implementation-plan.md`, `acceptance-tests.md`, `deferred-requirements.md`.
- Native v1/v2, stable geometry/IDs, SVG, existing deterministic Worker generation, terrain, exports, local undo and Supabase Auth/PostgreSQL/Storage are retained. The source batch includes the necessary pre-existing editor/generation/cloud implementation dependencies, rather than publishing isolated adapters that cannot run from a clean checkout. Generation geometry was not changed in this task.
- Integrity: hidden layers excluded from artwork, layer composition honored, locked features protected, new unsaved features remain visible, and new features require an editable destination layer. Initial viewport fit is safe under React updater replay. Country QA detects concave-boundary excursions and coverage of excluded parent holes.
- Studio modules: strict bounded Polygon GeoJSON import/export, explicit CRS84 transform, typed identities and JSON properties, optional v2 dataset metadata, SQL validation through an additive migration, deterministic attributed synthetic polygons, complete QA JSON and typed read-only queries. Existing map/revision list UI gains pagination.
- AI routes: verified session, origin/CSRF and shared-budget allowance required before a paid provider call. Query planning sends only the question and command schema; execution/result validation stay deterministic and local. No SQL/JavaScript execution or dataset upload.
- Representative `/design-preview` uses real application components and services: SVG editing, local undo, import/export, attributes selection, QA report download, synthetic generation, layers and existing cloud-history controls. It is an isolated visual candidate, not the approved application-wide design.
- Build pipeline: documented Tailwind PostCSS adapter replaces the Turbopack-only loader. CSS-module class mappings and production Tailwind utilities are preserved across bundlers. No new client UI/GIS library was added.

## Verification

Current full suite: **170 tests passed across 27 files**. ESLint and production build/TypeScript passed. Production CSS was checked for layout utilities and editor module styles. An additional webpack build passed before the shared CSS pipeline replacement; the current default Turbopack production build is the release-relevant result. Earlier worker-port and missing-utility failures were resolved by the CSS pipeline change, not suppressed checks.

Browser checks exercise 24 actual SVG features, Space/middle-button pan without geometry mutation, linked attribute selection, local query execution, saved light/dark preference and runtime exceptions. Captures are 1440×1000 under `/tmp/atlasforge-approval/`, outside git. The screenshots are evidence only: **human approval has not been received**.

`npm audit --omit=dev` reports zero production advisories. Package installation still reports seven moderate development-tool advisories; no blanket audit fix or unrelated package upgrades were attempted.

## Remaining gates

1. Human visual approval before consistent rollout, dedicated `/studio` and `/sandbox` shell integration, responsive drawers and full keyboard/accessibility qualification. The preview does not claim mobile completion; its narrow-screen sidebar is not the final drawer interaction.
2. Retained root P0s still need closure/verification, including blank-map, dedicated settlement authoring, artwork themes and stroke controls. The current UI preview is not proof these old requirements are complete.
3. Real isolated Supabase project/region, OAuth callbacks, verifier secret provisioning, hosted two-user RLS/Storage tests, concurrent-client atomicity, quotas, retention/account deletion, backups and recovery ownership. Local PostgreSQL and mocked SDK tests do not establish hosted readiness.
4. Operator-provided shared AI budget gateway and provider credentials. Without them AI remains disabled safely; local structured commands and procedural generation work.
5. Full approved-UI release smoke and explicit deployment approval. Nothing has been deployed or migrated in a hosted environment. See `beta-release.md` for release and recovery instructions.
