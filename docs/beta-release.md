# Beta release operations — December 12 target

Authoritative alongside `architecture-decisions.md`, `persistence-contract.md` and `acceptance-tests.md`. No hosted deployment or database mutation has been performed by this implementation session. The visual candidate at `/design-preview` requires human approval before rollout; `/` retains the working Sandbox editor.

## Local verification

Use the pinned `package-lock.json`: `npm ci`, then `npm run lint`, `npm run test`, `npm run build`. `npm run dev -- --hostname 127.0.0.1` serves the editor and `/design-preview`. Node 24 was used for current verification. Record failures rather than suppressing them. `npx next build --webpack` is an additional build check, not proof that the default Turbopack build or hosted CSS works. Browser regressions can run with `node scripts/verify-editor-preview.mjs` against a local Chromium CDP endpoint; configure `ATLASFORGE_CDP_URL`, `ATLASFORGE_PREVIEW_URL`, `ATLASFORGE_SCREENSHOTS` as needed. Generated browser images belong outside git.

## Isolated hosted preparation

1. Choose isolated preview and production Supabase projects/regions and confirm budgets, backups and operator ownership. Never point preview tests at production.
2. Review/apply migrations in order using approved administrative tooling: `202612040001_private_maps_v2.sql`, `202612040002_private_terrain_storage.sql`, `202612040003_transport_views.sql`, then additive `202612050001_studio_dataset.sql`. Do not apply architecture-starter SQL. Back up before applying; never rewrite applied migration history or drop existing data.
3. Set Vercel server-only variables from `.env.example`: exact HTTPS `APP_ORIGIN`, Supabase URL/publishable key and a random >=32-character asset verifier secret. Provision the same verifier secret in `app_private.secrets` via an administrator as documented in `supabase/README.md`; never expose it through a public RPC. No service-role key is required by application routes.
4. Configure GitHub OAuth in Supabase and exact callback allowlists for each isolated origin. Verify login, expired sessions, CSRF failures and logout/account-switch cache separation in a fresh browser.
5. For paid AI, configure `MAP_SPEC_PROVIDER_*` and an HTTPS `MAP_SPEC_BUDGET_URL`/server-only token. The shared service must atomically reserve per-account and global allowance, apply rate/billing caps and return `{allowed:true}` only after reservation. It receives user ID, random request ID and operation, never prompts/maps. With no service or allowance, AI fails closed; procedural generation and local structured queries remain usable. This service is an external operator prerequisite, not an implemented distributed limiter.
6. Verify two real accounts cannot list/read/mutate each other's maps, revisions or assets; direct REST/RPC and Storage attempts must fail. Test stale saves and concurrent commits across separate connections, retries, restore followed by commit, immutable asset overwrite denial, verifier failure, missing bytes and backup recovery. Embedded PostgreSQL tests do not replace these checks.
7. Run available checks from a clean feature-branch checkout, then preview-browser smoke for Studio interoperability, Sandbox Worker/country/terrain exports and approved responsive UI. Obtain explicit deployment approval under `AGENTS.md` before publishing. No automatic merge, force push or direct-main deployment.

## Recovery and unresolved release gates

Rollback application only to a v2/dataset-compatible reader; do not relabel schema versions or reverse/delete committed revisions. Failed asset uploads leave local data intact; do not delete pending/unused assets until a privileged cleanup policy scans working documents and all revisions. Account hard deletion/retention, quotas, budget gateway operation, backups/restore owner, hosted concurrency and actual OAuth/Storage behavior remain release gates. Retained root P0s and visual approval must be verified before claiming a feature-complete beta.
