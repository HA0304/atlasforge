# Production beta release evidence — December 5, 2026

## Decision: deployed limited beta; NO-GO for unrestricted production readiness

**Live application: https://atlasforge-lac.vercel.app.** Production deployment `dpl_siqD6WTrChBE7MtPpUshtrcKR5cN` is READY, built from verified commit `4ad01e8aa8e588ec10eefa55b4e87ff6afcedfe6` in `syd1`. Later feature-branch commits contain additional verification/evidence. Non-AI deployment was explicitly authorized independently of the provider key. Public HTTP and browser checks pass; missing live AI, recovery and independently authenticated production evidence prevent a blanket production-ready claim.

## Implemented

Shared `/studio` and `/sandbox` editor (`EditorWorkspace.tsx`), persistent Simple/Advanced and light/dark modes, contextual/collapsible panels, linked attributes/QA, native editing/undo, local recovery, v1/v2 import, Polygon GeoJSON adapters, stable IDs/properties, synthetic datasets, deterministic Worker generation, settlements, palettes and JSON/GeoJSON/SVG/PNG exports. Developer datasets use a neutral background. Approved layout is retained with subtle toolbar surface highlights.

Existing private Supabase persistence and immutable revisions remain intact. The additive `202612050002_ai_budget.sql` provides transactional cross-instance reservation, per-account rate limits and daily user/global cost ceilings; disabled by default. Structured workflow telemetry uses an allowlist and excludes prompts, documents, credentials and identities. Gemini's OpenAI-compatible base URL is supported without another SDK; typed spatial commands include bounded attribute filters and envelope queries. No model-generated SQL or JavaScript executes.

## Verification

- Vitest: **188 tests, 34 files passed**; ESLint passes without warnings after generation cleanup adjustment.
- Production Webpack build and TypeScript pass. Default Turbopack build is blocked locally by OS worker-port permission, including an escalated attempt; hosted default build remains a release gate.
- Real Chromium production-server suite passed both workspaces/modes/themes, editing/undo, drawing, text/settlements, generation, tray/panel behavior, malformed-import recovery and keyboard focus. Genuine screenshots: [`screenshots/`](screenshots/). Screenshot capture waits for theme transitions; captures are evidence, not new approval.
- `npm audit --omit=dev --audit-level=moderate`: **zero vulnerabilities**. Seven moderate development dependency advisories were previously reported; no blanket upgrades performed.
- Secret scan passed **210 tracked/unignored files** at the recorded checkpoint; rerun after release documentation is staged.
- Hosted SQL verification: all five migrations applied, RLS on five protected tables, private terrain bucket, create/save/commit/restore, stale version rejection, owner isolation, direct-write denial and forged asset finalization rejection. Existing data counts unchanged. All test fixtures rolled back. Raw evidence: [`../benchmarks/results/hosted-security.json`](../benchmarks/results/hosted-security.json).
- GitHub Actions [release workflow for `9dd5e4c`](https://github.com/HA0304/atlasforge/actions/runs/47516704576) passed, including the default production build, browser checks, tests and security checks. This resolves the hosted/default-bundler uncertainty for that commit; subsequent changes require their own checks.
- Preview `https://atlasforge-r8qfgnxs0-hassan-amir1.vercel.app` (`9dd5e4c`) is READY. Protected live HTTP smoke and real Chromium workflows pass; genuine captures are in `screenshots/preview/`, measurements in `browser-preview.json/.csv`. User response to the requested OAuth/save/history/export check: **“seems fine”**. This is a manual report, not an independently recorded authenticated test.
- GitHub OAuth initialization uses real SDK PKCE with exact trusted callback URLs. Server-only cookies now explicitly use HttpOnly, SameSite=Lax and Secure over HTTPS; two targeted regressions exercise production and preview origins.
- Final auth preview (`352dbb9`) passed real JSON/GeoJSON/SVG/PNG byte/dimension checks and browser workflows; raw `auth-preview-smoke.json` and `browser-auth-preview.json/.csv` distinguish it from earlier evidence.
- **Production:** both editor routes return 200, health reports cloud configured/AI unavailable, anonymous maps return 401, foreign-origin auth returns 403, own-origin GitHub PKCE returns 200 with protected cookies, malformed query commands return 400. Real Chromium passed editing/undo, Worker generation, local recovery, modes/themes, panels and actual exports. Raw `production-smoke.json`, `browser-production.json/.csv`; genuine images in `screenshots/production/`. These checks use fresh guest browser contexts, not a production OAuth user.
- Supabase backup metadata inspection returned **zero listed backups and PITR disabled** (`backup-status.json`). No backup contents were read and no restore was attempted. Recovery is a concrete open gate, not merely missing documentation.
- Latest-commit GitHub Actions reinspection was blocked by public API rate limiting (HTTP 403, remaining 0); the earlier linked success is verified. Local final tests/build/lint and final hosted build/browser results are recorded separately.
- Vercel unexpectedly made its first feature-branch Git deployment (`0026177`) production despite configured production branch `main`. It reached READY before cancellation; later release commits deployed as previews. The initial production assignment is not a verified release. No main push, merge or destructive rollback occurred.
- Benchmark measurements and limitations: [`BENCHMARKS.md`](BENCHMARKS.md). Deterministic query oracles **6/6**; live AI unmeasured. No speedup claim.

## Remaining gates and limitations

1. Establish an encrypted database **and Storage** backup schedule, recovery owner/retention and a successful isolated restore drill. Current backup metadata lists zero backups/PITR disabled; do not rely on revision history as disaster recovery.
2. Independently recorded authenticated HTTP save/reload/commit/diff/restore/export remains unverified beyond the user's manual preview report. SQL claims tests do not substitute. Verify private terrain bytes through actual Storage transport and two independently authenticated clients. Cross-connection concurrency and backup restore remain unverified.
3. `MAP_SPEC_PROVIDER_KEY` absent from Vercel. URL/model and disabled private allowance model/prices are configured for Gemini 2.5 Flash-Lite. Supply the key through Vercel's secure environment settings, review billing, enable the native allowance and redeploy; then run the live corpus and authenticated AI security checks. No live AI readiness claim.
4. Preview and production currently share the user-selected hosted Supabase project. Do not run destructive tests or fixtures against retained data. Separate preview isolation, retention/account deletion policy, recovery owner and backup entitlement need operator decisions.
5. Polygon-only 2D CRS84 interchange; no implicit fictional georeferencing, Multi* editing, geodesic analysis, collaboration or merge. Bbox queries mean envelope overlap, not exact intersection. 2,000-feature interactive cap remains. SVG and main-thread finalization limit large-data responsiveness.

## Verified measurement CV bullets

- Built reproducible generation profiling across **9 seed/resolution cases**, recording **45 measured runs** and deterministic output hashes; 1024² median pipeline latency ranged **2.72–2.95 seconds** on the recorded workstation.
- Implemented a bounded geospatial workflow validated by **188 passing tests across 34 files**, with **1,000-polygon GeoJSON import/export medians of 53.15/25.51 ms** on fixed fixtures.
- Verified hosted ownership and revision boundaries across **5 RLS-protected tables** and private terrain policies using rolled-back SQL fixtures; deterministic spatial-query oracle corpus passed **6/6** cases. Interactive OAuth and live-model accuracy are excluded from this claim.
