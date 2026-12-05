# Local persistence implementation

No hosted database was modified and nothing was deployed. The SQL was exercised
in embedded PostgreSQL by `src/lib/cloud/database.test.ts`; Storage tables and
Auth claims in that test harness model Supabase's database boundary. The hosted
OAuth, Storage HTTP service and multi-connection contention still require an
isolated configured Supabase environment for end-to-end verification.

Copy `.env.example` to an untracked `.env.local` and supply `APP_ORIGIN`,
`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and a random
`ASSET_VERIFICATION_SECRET` of at least 32 characters. No service-role credential
is used. Choose an isolated project/region and backup/retention policy before
applying the four migrations in filename order through reviewed Supabase
migration tooling. Do not apply the architecture starter's `0001_initial.sql`.
The migrations are additive and intended for the new schema; do not run them
over an existing incompatible `maps` table.

An administrator must provision the same verifier secret into
`app_private.secrets` under the name `asset_verification`, using a parameterized
administrative connection. Never include its value in a committed migration,
SQL history, browser environment, log or public RPC. Without it, terrain
finalization fails closed. Retention cleanup and account deletion remain
unconfigured; normal users cannot delete committed snapshots or terrain bytes.

Configure GitHub OAuth in Supabase Auth. GitHub's OAuth callback points to the
Supabase Auth callback; Supabase's redirect allowlist must include the app's
`APP_ORIGIN/auth/callback`. The app uses PKCE, verified user sessions and
session-bound CSRF. Setup references:
[Supabase SSR clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
and [GitHub sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-github).

The editor's **Cloud maps** panel provides explicit save/copy, open, named commit,
local-versus-commit diff and restore. Cloud writes are manual in this slice;
autosave remains local. Large terrain is uploaded/verified before a snapshot
references it. A failed upload leaves an incomplete cloud draft and the full
local document. JSON exports are self-contained v2; v1 JSON still imports.
Loaded v2 metadata travels with the existing editor through a renderer adapter,
so import/restore undo includes metadata without rebuilding the SVG editor.
The existing editor does not acquire new layer/theme/settlement authoring tools
from this persistence slice; those retained requirements are not claimed complete.

Run `npm run test -- --run src/lib/cloud src/lib/map/v2.test.ts` for targeted tests.
Use `node scripts/generate-seed-previews.mjs` for deterministic geography previews.
Never roll back to a v1-only writer after v2 saves; preserve original v1 backups
and use a v2-compatible reader. A migration rollback/recovery rehearsal and live
OAuth/Storage browser smoke tests remain blockers for a release claim.

The fourth migration, `202612050001_studio_dataset.sql`, adds validation for
optional CRS84 dataset metadata while retaining all original geometry, asset,
ownership and revision checks. Apply it after the three December 4 migrations.
Studio metadata/properties remain inside the same atomic v2 snapshots.
See `docs/beta-release.md` for complete release gates and paid-AI configuration.
