# Codex handoff — frontend ↔ backend

Status: 2026-12-09, branch `feat/ui-survey-sheet`. The frontend was reworked without changing any contract/backend file (`src/app/api/**`, `src/lib/{ai,cloud,generation,map,persistence,studio,observability}`, `src/lib/geometry`, `src/lib/export`, `src/lib/editor/{history,transactions}.ts`, `supabase/**`, `benchmarks/**`, `.github/**`). Nothing here was invented client-side to stand in for a missing backend feature.

## Integration instructions

1. Check out the branch, `npm ci`, then `npm run lint && npm run test && npm run build` (expected: 0 errors, 36 files / 196 tests, build OK).
2. Browser verification must use a production server, not `next dev` (recompile loop on this WSL checkout): `npm run build && npx next start -p 3100`, then `ATLASFORGE_BASE_URL=http://127.0.0.1:3100 node scripts/verify-workspace-ui.mjs`. Playwright Chromium needs `libnspr4`/`libnss3` (see `CLAUDE.md`).
3. UI entry points: `src/components/EditorWorkspace.tsx` (composition), `src/components/workspace/useWorkspaceController.ts` (all editor state; calls `commit`/`validateEdit`/`enforceDocumentLimits`/history exactly as before), `src/components/workspace/*` (panels), `src/components/MapViewport.tsx` (renderer; new optional props `highlightedFeatureIds`, `onController`, `readout`, `onRejectedPoint`, `onDeleteFeature`).
4. **If you change a contract the UI consumes** — `/api/health` (`aiConfigured`, `cloudConfigured` drive disabled-with-reason states), `/api/auth`, `/api/maps/*`, `/api/generate-map`, `/api/spatial-query`, `evaluateQuery`, `validateV2`/`validateEdit` error strings (matched by `src/components/workspace/errors.ts` → `humanizeError`), `createHistory/pushHistory` — run the UI verification script and `errors.test.ts`.
5. `scripts/verify-editor-preview.mjs` (CDP release script) still asserts the **pre-redesign DOM** and will fail; it was left untouched because it is release tooling you own. Replace it with, or port it to, `scripts/verify-workspace-ui.mjs`.
6. README/`docs/editor-ui.md` still describe the previous layout in places; the keyboard contract in `UI_PROGRESS.md` is current.

## Backend dependencies (requests — not implemented, not faked)

| # | Request | UI that benefits | Interim UI behaviour |
|---|---|---|---|
| 1 | Structured validation errors (`code`, `featureId`, `vertexIndex?`, `params`) from `validateV2`/`validateEdit`/GeoJSON import | Precise "Show on map", error banner | `humanizeError` maps known strings; raw message kept under *Details* |
| 2 | Centroid/bbox on QA diagnostics | Click-to-reveal in QA list | UI derives bounds from geometry it already holds |
| 3 | `/api/maps` list fields: `updatedAt`, feature count, preview | Cloud map list | Plain list by name/id |
| 4 | Revision diff carrying per-feature change ids/kind | Visual diff, unified timeline | Counts/metadata only ("Diff local") |
| 5 | Undo-entry labels in `history.ts` | Labelled history timeline | Only past/future counts shown |
| 6 | Dataset style persistence in the v2 schema | Attribute-driven styling + legend | Not built |
| 7 | Geodesic units/CRS-aware scale | Scale bar | None shown (deliberately no fake scale) |
| 8 | `RELEASE_REPORT.md`: default Turbopack build now passes locally | Documentation accuracy | — |
| 9 | Renderer budget: 2,000-feature wheel p95 is 51 ms vs 40 ms target (headless software render). Cause: `vector-effect: non-scaling-stroke`. Options: LOD/canvas for dense maps (architecture decision, "SVG retained" currently approved) | Smooth pan/zoom at the cap | Accepted gap, documented in `UI_PROGRESS.md` |

## Known gaps / not verified

Authenticated cloud flows, live AI prompt/planner calls, real touch devices, screen readers and macOS typography were not exercised. R22–R25 and R28–R30 are not built (`UI_PROGRESS.md`).
