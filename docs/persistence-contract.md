# PostgreSQL, Storage, revisions and API contract

Normative target for [ADR-04/05/07](architecture-decisions.md). The local implementation exists; hosted schema application remains unverified. The nested starter `supabase/migrations/0001_initial.sql` is superseded as a design, left unchanged, and must not be executed as the release schema. Reviewed implementation migrations reside in `supabase/migrations/`; no ORM or PostGIS is required.

## Trust boundary and authentication

Guest editing, local recovery and exports do not require an account. Private cloud operations use Supabase Auth via server-verified sessions and cookie-backed Next.js routes. The browser does not submit an owner ID. Routes use the requesting user's Supabase context, not a service-role key. Persistence is never routed through the model provider. Login provider is GitHub OAuth; auth/session semantics here do not depend on that choice.

Require TLS, same-origin mutations, an allowlisted `Origin` and session-bound CSRF token; do not enable wildcard credentialed CORS. Verify session identity server-side rather than trusting unsigned cookie contents. Missing/expired sessions return 401 without clearing unsaved edits. Foreign and absent resource IDs both return 404. Raw document/terrain validation errors must not disclose another owner's metadata. Keep raw documents, prompts, tokens and signed URLs out of logs. Use aggregate timings/error codes instead.

## Tables and constraints

UUID identifiers are cloud resources only. All timestamps are server-generated `timestamptz`, NOT NULL with a server default unless explicitly nullable. All other columns are NOT NULL unless marked NULL. JSON uses the exact v2 contract; there is no separate feature table. `version` inside artwork is unrelated to `working_version` below.

| Table | Columns and invariants |
|---|---|
| `public.maps` | `id uuid PK`, `owner_id uuid NOT NULL FK auth.users(id) ON DELETE RESTRICT`, `schema_version integer NOT NULL CHECK = 2`, `working_document jsonb NOT NULL`, `working_version bigint NOT NULL CHECK >= 1`, `head_revision_id uuid NULL`, `revision_count bigint NOT NULL DEFAULT 0 CHECK >= 0`, `created_at`, `updated_at`. Document must be a v2 object passing validation. Name is read from `working_document.name`; no duplicated mutable title. Owner/id/created_at are immutable. |
| `public.map_revisions` | `id uuid PK`, `map_id uuid NOT NULL FK maps(id) ON DELETE RESTRICT`, `sequence bigint NOT NULL CHECK >= 1`, `parent_revision_id uuid NULL`, `message text NOT NULL` (trimmed 1–200 Unicode code points), `snapshot jsonb NOT NULL`, `created_at`. Unique `(map_id,id)` and `(map_id,sequence)`; snapshot is validated v2 cloud document. |
| `public.map_assets` | `id uuid PK`, `map_id uuid NOT NULL FK maps(id) ON DELETE RESTRICT`, `status text NOT NULL CHECK IN ('pending','ready')`, `storage_key text NOT NULL UNIQUE`, `encoding text NOT NULL CHECK = 'height8-v1'`, `resolution integer CHECK IN (256,512,1024)`, `sha256 text NOT NULL` (64 lowercase hex), `byte_length bigint NOT NULL CHECK = resolution*resolution AND <= 1048576`, `media_type text NOT NULL CHECK = 'application/octet-stream'`, `created_at`, `ready_at NULL`. Unique `(map_id,id)`; ready requires ready_at. Content metadata/key/map become immutable once ready. |
| `public.map_operation_receipts` | `owner_id uuid FK auth.users(id) ON DELETE RESTRICT`, `request_id uuid`, `map_id uuid NOT NULL FK maps(id) ON DELETE RESTRICT`, `operation text` (`create`,`save`,`commit`,`restore`,`reserve-asset`,`finalize-asset`), `request_hash text` (64 lowercase hex), `http_status integer` (200 or 201), `result jsonb`, `created_at`; PK `(owner_id,request_id)`. Completed mutation receipts only; bounded result stores IDs/version/head, never a full document. Immutable; retained for the map's lifetime in this release. |

Revision parent FK is **composite** `(map_id,parent_revision_id) -> map_revisions(map_id,id)`. Head FK is `(id,head_revision_id) -> map_revisions(map_id,id)`, deferrable for transactional insertion. First revision has null parent; subsequent insertion must reference the existing head and use `revision_count+1`. This prevents cross-map parents, forks, cycles and mutable historical links. Creation timestamps alone do not determine history order.

No repeated `owner_id` in assets/revisions: ownership derives from `maps`, preventing owner/map drift. Receipt owner must match its map; creation RPC enforces this transactionally. Check `working_document->>'version' = '2'` as well as SQL schema_version; JSON object checks alone are insufficient. Enforce document limits, feature/layer/reference constraints and terrain-reference consistency in mutation validation. Ready assets referenced from working documents or snapshots must belong to that map and match resolution/checksum/byte length. A database validation trigger/helper enforces these rules, including geometry validity; use shared fixtures to test parity with TypeScript validators. Do not expose a write RPC that bypasses geometry checks simply because the HTTP route validates first.

Indexes: maps `(owner_id,updated_at DESC,id DESC)`; revisions unique `(map_id,sequence)`; assets `(map_id,status)`; receipt PK and `(map_id,created_at)`. JSONB spatial indexes and feature indexing are deferred until measured query needs exist.

## RLS, grants and privileged functions

Enable RLS on all four tables. Anonymous roles get no cloud table reads, writes or mutation function execution. Authenticated roles get SELECT only under the following predicates; direct INSERT/UPDATE/DELETE are revoked and have no permissive policies.

| Resource | Authenticated SELECT predicate |
|---|---|
| maps | `owner_id = auth.uid()` |
| revisions/assets | owning map exists with `maps.owner_id = auth.uid()` |
| receipts | `owner_id = auth.uid()` and owning map has the same owner |

Grant authenticated users EXECUTE only on the named, narrowly scoped RPCs below; revoke default PUBLIC/anon function execution. RPCs are `SECURITY DEFINER` with a fixed minimal search path, schema-qualified references, no dynamic SQL and explicit non-null `auth.uid()`/map-owner checks on **every invocation**. Definer execution may bypass table RLS: explicit authorization, validation and column restrictions are mandatory, not optional reliance on RLS. No caller-supplied owner, storage key, parent pointer or timestamps is accepted as authoritative. Grant no generic SQL/JSON patch/write helper. Trigger rejects revision UPDATE/DELETE even through ordinary mutation paths. Administrative maintenance is a separate privileged operational procedure; immutability is an application contract, not a claim that database administrators cannot alter data.

Direct authenticated REST/table write, cross-user RPC, forged map/asset references and direct Storage API tests are mandatory. RLS is never disabled to make tests pass. No service-role key ships to browser code or is needed for normal saves. Account/map hard deletion and retention cleanup are not release endpoints; OPEN-02 must define an explicit privileged procedure before enabling destructive account removal. `RESTRICT` prevents accidental history loss in the meantime.

## Atomic mutations and conflict handling

Every JSON mutation carries `requestId` UUID. Hash its operation, resource ID and normalized validated payload with stable sorted-key JSON (array order preserved); use SHA-256. Serialize concurrent requests for the same `(auth.uid(),requestId)` using a transaction-scoped lock. Check an existing receipt **before** stale-version checks: identical retries return the original result; reused IDs with a different payload return `IDEMPOTENCY_CONFLICT`. Insert receipt and state changes in the same transaction; rollback both on failure. Rate/quota checks still apply to authenticated retries. Reserve/finalize include idempotency as well.

Database `bigint` versions/sequences are decimal strings on the wire; never coerce them to JavaScript floating-point numbers. CAS uses both map owner and exact expected version. HTTP conflicts return current version/head, not an automatic overwrite or merge. One write in flight per map in the client; queue/coalesce later autosaves, ignore stale UI responses and update the base version only on acknowledgement. Edits made during a request remain dirty. A conflict pauses auto-upload and offers reload only after preserving/exporting local work, or saving an explicit separate copy. No last-write-wins fallback.

- **`create_map(document, request_id)`**: require terrain null for initial creation; insert validated v2 artwork, owner from session, version 1, head null/count 0, and receipt atomically. For terrain maps, keep the full local map dirty while creating an assetless cloud draft, upload/verify bytes, then save references. Show cloud draft/incomplete until that save succeeds; never claim terrain was saved in the first transaction.
- **`save_map(map_id, expected_version, document, request_id)`**: lock owned row; validate candidate and ready asset references; compare version; replace working snapshot, increment working_version once, update updated_at and receipt. Does not create a revision or change head/count. Rejected/stale writes mutate nothing.
- **`commit_map(map_id, expected_version, expected_head, document, message, request_id)`**: lock map, compare version **and** head (null compared safely), validate exact client snapshot and assets; insert revision with sequence=count+1 and parent=current head; update working snapshot/head/count/version/updated_at and receipt atomically. Commit includes the captured client document so an unsaved edit can be committed exactly once. Later local edits are not silently included. Failure after insert rolls back the revision and head together.
- **`restore_map(map_id, revision_id, expected_version, request_id)`**: lock map; require same-map revision and valid referenced assets; CAS; copy snapshot into working_document, increment version/time and receipt. Head/count and every historical snapshot remain unchanged. Next commit's parent is still the latest head, not the restored revision. Return the restored document from a subsequent version-consistent read; don't conflate a commit with a restore.
- **`reserve_map_asset(...)` / `finalize_map_asset(...)`**: authorize map ownership and enforce the immutable asset protocol below. They do not increment document working_version or create history.

Local undo/redo changes the working document and may subsequently autosave; it never inserts/deletes committed revisions or rewinds head. Successful restore becomes one local undo action when applied to the already-open map. Disable conflicting document mutations while restore response is being applied, or verify the captured local edit generation before applying; never erase intervening edits. Opening/reloading another map resets local undo as today. Commit success does not clear local undo.

Feature diff compares snapshots by stable feature ID: added/removed sets; changed means deep unequal feature value (key order ignored; ring/array order significant). Return document metadata changes separately (`name`, dimensions, theme, layers, generation, terrain checksum). Terrain diff is checksum/reference metadata only; no raster diff. Asset IDs remapped during copies do not imply changed terrain if checksum/resolution are identical.

## Storage lifecycle

Private bucket: `map-terrain`. Object key is exactly `{ownerUuid}/{mapUuid}/{assetUuid}.height8`. Server derives all components; enforce bucket size/media restrictions. Pending reservation exists before an upload. Storage INSERT policy requires the authenticated owner, matching map and pending asset/key; no client UPDATE/DELETE policy, no upsert. SELECT requires ownership and a matching pending/ready asset. Prefix matching alone is insufficient; test ownership against the asset/map row.

1. Reserve with resolution/checksum/byte length. Persist pending metadata via RPC, return asset ID.
2. Upload raw bytes once through the authenticated API route using user-scoped Storage credentials. Stream with an exact length cap; do not base64 the upload. Duplicate upload never overwrites existing bytes; resume by checking/finalizing the same reservation.
3. Finalize re-reads the stored object through owner-authorized access, computes SHA-256 and verifies length/encoding/resolution against reservation. Client checksum claims alone do not prove success. Only after verification may the finalize RPC mark ready. Since authenticated users can call RPCs directly, the transition must accept a verifier attestation unavailable to the browser (server-only signature bound to asset ID/hash/length) and validate it in the definer function; unverified direct finalize calls fail. Signing secret stays server/DB only, distinct from user JWTs, and is never returned.
4. Save/commit references only ready assets. Ready object bytes cannot be overwritten, moved or deleted by clients; any new terrain requires a new asset. A shared checksum does not authorize cross-map references; copies upload into their own map.
5. Database and Storage are not one transaction. Upload/finalize/save failure leaves the local full document and pending/unused asset intact, never a falsely complete save. Orphan collection is deferred to a reviewed privileged job after reference scanning working documents **and all revisions**; no eager deletion on undo or regeneration. Record orphan counts/storage budget (OPEN-02). Pending uploads have no automatic deletion until that policy is approved.

A finalize signing-key setup/rotation procedure is required operational work; it does not resolve OPEN-02 retention. Alternative implementation may use a dedicated server-only finalize role with equally narrow grants, but changing this attestation contract requires a recorded decision. Never let normal users mark arbitrary metadata ready.

## HTTP contracts (proposed Next.js routes)

All cloud requests require verified session. Unknown JSON keys are rejected. JSON request body cap is 2 MiB + 16 KiB envelope overhead; document itself is capped at 2 MiB. Asset PUT cap is 1 MiB. Apply [model operating limits](data-model-v2.md) before expensive validation. List `limit` defaults to 20, maximum 100. Cursor is opaque, validated and bound to the list filter/order, never raw SQL.

```ts
type MapMeta = {
  id: string; workingVersion: string; headRevisionId: string | null;
  revisionCount: string; createdAt: string; updatedAt: string;
};
type MapRead = { map: MapMeta; document: MapDocumentV2 };
type MutationResult = { mapId: string; workingVersion: string;
  headRevisionId: string | null; revisionId?: string };
type ApiError = { error: { code: string; message: string; path?: string;
  currentVersion?: string; currentHeadRevisionId?: string | null } };
```

| Route | Request → success |
|---|---|
| `POST /api/maps` | `{requestId,document}` (terrain null) → 201 `MutationResult` |
| `GET /api/maps?limit=&cursor=` | → 200 `{items:Array<MapMeta & {name:string}>,nextCursor:string|null}` sorted updated_at/id descending; no full documents |
| `GET /api/maps/:id` | → 200 `MapRead` (one consistent row read); cloud terrain contains references |
| `PUT /api/maps/:id` | `{requestId,expectedVersion,document}` → 200 `MutationResult` |
| `POST /api/maps/:id/revisions` | `{requestId,expectedVersion,expectedHeadRevisionId,document,message}` → 201 `MutationResult` including revisionId |
| `GET /api/maps/:id/revisions?limit=&cursor=` | → `{items:[{id,sequence,parentRevisionId,message,createdAt}],nextCursor}` sorted sequence descending; no snapshots in list |
| `GET /api/maps/:id/revisions/:revisionId` | → `{revision:{id,sequence,parentRevisionId,message,createdAt},document}` |
| `GET /api/maps/:id/diff?from=:revisionId&to=working` | → `{fromRevisionId,toWorkingVersion,added:string[],removed:string[],changed:string[],metadataChanged:string[]}`; read working state once. `to` may instead be a same-map revision UUID, returning `toRevisionId`. |
| `POST /api/maps/:id/restore` | `{requestId,expectedVersion,revisionId}` → 200 `MutationResult`; reload returned version before applying, retry on a newer version rather than calling it the restored snapshot |
| `POST /api/maps/:id/assets` | `{requestId,resolution,encoding,sha256,byteLength}` → 201 `{assetId,status:'pending'}` |
| `PUT /api/maps/:id/assets/:assetId/content` | raw octet-stream → 204, immutable upload; existing object → 409, then use finalize |
| `POST /api/maps/:id/assets/:assetId/finalize` | `{requestId}` → 200 `{assetId,status:'ready'}` after server verification; no attestation in public response |
| `GET /api/maps/:id/assets/:assetId/content` | → 200 verified bytes and checksum header, private/no-store; reject mismatch/missing asset |

JSON success statuses above apply to first execution; idempotent retry returns the original status/result. A completed PUT upload retry may return 409 (no data overwritten); document/commit retries remain idempotent. Revision-list cursors include the initial highest sequence plus the last emitted sequence, so concurrent new commits do not alter pagination through that captured range. Map-list pagination is a live view; a refreshed list may reorder updated maps. API pagination/mutation responses expose no owner/session credentials. `Cache-Control: private, no-store` applies to all cloud responses; no static shared caching of user data. No public share/delete/merge endpoint is included.

Error mapping: 400 malformed/unknown fields, 401 no session, 403 origin/CSRF rejected, 404 unavailable resource, 409 version/head/idempotency/asset-state conflict, 413 size limit, 422 semantic geometry/reference/checksum error, 429 enforced quota, 503 unavailable backend. Every rejection preserves current working data; offline save status must distinguish “saved locally” from “saved to cloud.” Export failures offer the retained original JSON; never claim success after a failed upload.

Existing `POST /api/generate-map` remains a separate prompt-only API with its current error contract. Its anonymous paid-provider rate/budget gap from the audit must be addressed before public enablement, not confused with Supabase auth or quietly marked fixed.

## Local recovery and deployment

December 5 implementation update: `beta-release.md` and `RELEASE_REPORT.md` record current hosted evidence and approvals. The existing hosted project is retained; preview currently shares it, so prior isolation requirements remain an unresolved risk rather than a claim of compliance. `202612050002_ai_budget.sql` supplies native transactional distributed rate/cost reservation, replacing the requirement for a separate budget service; optional legacy gateway compatibility remains. Never substitute process-local counters. GitHub OAuth, private Storage transport, concurrent-client and backup recovery checks still require separate evidence.

Retain `src/lib/persistence/mapStorage.ts` behind an adapter. Recovery envelopes include destination map ID/base version and inline v2 document, scoped separately for guest and each account. A recovered cloud copy never auto-overwrites a newer remote version. Do not silently upload existing guest storage on login. Keep the legacy key until verified migration/backup; warn on quota/security/storage failures and offer portable JSON. On sign-out, preserve/export unsaved private work before clearing account-scoped cached documents/assets; never display one account's map to another user.

Planned dependencies: `@supabase/supabase-js`, `@supabase/ssr`, Supabase CLI dev tooling and `@playwright/test` plus browser binaries. Install only in implementation tasks. Planned configuration: server `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (public capability, not admin authority), server-only `ASSET_VERIFICATION_SECRET`, Auth redirect/allowed-origin configuration; keep existing `MAP_SPEC_PROVIDER_*` names. Pin versions after checking installed Next guides and current official integration guidance. No normal route needs a service-role key. Preview deployments must use isolated Supabase environments; a Vercel rollback must keep a v2-compatible reader and never roll back destructively over committed v2 data.

## December 5 release/security amendments

Studio dataset metadata travels in the same v2 snapshot, RLS boundary and atomic commits; no new owner field, public table or separate mutable properties store. An additive migration must extend `app_private.assert_document` with the exact dataset validator and preserve every existing geometry/asset check. Compare SQL/TypeScript invalid fixtures, direct RPC rejection and rollback. Do not edit installed migration history to add the extension. Query evaluation is local/read-only; server query planning accepts bounded questions and emits a validated AST only. Provider routes must fail closed unless external/shared rate-budget enforcement is configured; process-local counters cannot be represented as distributed protection. `.env` files and secrets are never committed. Hosted region, quota/budget approval, backups, retention/deletion and verifier-key rotation remain operator decisions; do not invent credentials or mark them verified.
