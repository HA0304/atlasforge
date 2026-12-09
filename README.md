# AtlasForge

AtlasForge is a geospatial developer toolkit with a secondary fictional-world
sandbox, built with Next.js, TypeScript, Tailwind CSS and native SVG rendering.
World Studio (`/sandbox`, the primary workspace) and Developer Studio (`/studio`) share editing,
history and private cloud persistence. Target beta: December 12, 2026.

Limited beta: **https://atlasforge-lac.vercel.app**. Live editor, export and security
smoke checks pass. AI remains disabled pending its provider key; backups/PITR and
an isolated recovery drill remain release gates. See the [release report](docs/RELEASE_REPORT.md).

## Development

```bash
npm ci
npm run dev
```

Use Node 24. Copy `.env.example` to ignored `.env.local` for optional cloud/AI
configuration; guest editing, generation and exports work without credentials.
Open [http://localhost:3000](http://localhost:3000). Production checks:

```bash
npm run lint
npm run test
npm run build
npx playwright install --with-deps chromium
npm run test:browser
npm run security:secrets
npm audit --omit=dev --audit-level=moderate
```

## Editor controls

- **Select / V**: select and drag polygons or labels; drag polygon vertex handles to reshape.
- **Pan / H**, **Space+drag** or **middle-button drag**: pan the canvas.
- **Polygon / P**: click points, click the first point, press Enter, or double-click to finish.
  Escape cancels and Backspace removes the last unfinished point.
- **Text / T**: enter label text, then click the map.
- **Undo / Redo**: use the toolbar or `Ctrl/Cmd+Z` and `Ctrl/Cmd+Y`.
- **Mouse wheel or trackpad**: zoom around the cursor.
- **Fit**: reset the viewport to the complete map.

Maps autosave to browser storage. Use the toolbar to import or export self-contained
v2 JSON; legacy v1 files remain importable. The **Cloud maps** panel adds GitHub
sign-in, explicit private save/open, named commits, diff and restore when configured. JSON, standalone SVG, and PNG artwork exports use
the current document; PNG dimensions match the map's world dimensions.

Choose **Generate world** to set a seed, continent and region counts, land
coverage, coastline complexity, archipelago density, and optional region names.
Procedural generation works offline. Prompt generation is an optional,
server-side provider integration; without provider configuration it reports
that AI is unavailable and leaves procedural generation available.

## Generation provider setup

Set these variables only in the server environment (never with a `NEXT_PUBLIC_`
prefix):

```text
MAP_SPEC_PROVIDER_URL=https://generativelanguage.googleapis.com/v1beta/openai/
MAP_SPEC_PROVIDER_KEY=<configure privately in your server environment>
MAP_SPEC_PROVIDER_MODEL=gemini-2.5-flash-lite
```

The endpoint should implement an OpenAI-compatible chat-completions request.
The server validates the returned versioned specification; model output is
never executed. The API applies request/response size bounds and an 8-second
timeout. Gemini's base URL expands to `chat/completions`; existing compatible
full endpoints remain supported. No OpenRouter is required. Provider keys are
server-only. The native PostgreSQL allowance migration defaults disabled: an
operator configures the matching model/prices and enables it after approving
billing limits. It atomically reserves daily account/global allowance and
enforces five requests/minute/account. Optional legacy external budget gateway
support remains available. AI failures never display mock results.

## Architecture contract (December 4, 2026)

Native v2, private Supabase documents/terrain assets and immutable revisions
retain SVG, document-space geometry, string IDs, the Worker and local undo.
Hosted SQL isolation checks pass; interactive OAuth and deployed workflows need
separate verification. See [release evidence](docs/RELEASE_REPORT.md) and
[deployment/recovery](docs/beta-release.md) for current status.

- [Decisions, requirement dispositions and blockers](docs/architecture-decisions.md)
- [Exact v2 schema and v1 migration](docs/data-model-v2.md)
- [Database, RLS, Storage and API contracts](docs/persistence-contract.md)
- [Dependency-ordered implementation plan](docs/implementation-plan.md)
- [Acceptance tests](docs/acceptance-tests.md)
- [Historical repository audit](docs/repo-audit.md)

Generation-quality changes (including the oval issue) are a separate task. Existing requirements are retained unless explicitly marked superseded/deferred in the decision record.

## Current implementation structure

- `src/lib/map/types.ts` defines the versioned document schema.
- `src/lib/map/serialization.ts` validates, loads, and saves map JSON.
- `src/lib/map/features.ts` contains pure world-coordinate feature movement.
- `src/lib/geometry/` contains pure screen/world and viewport mathematics.
- `src/lib/generation/` contains deterministic noise, land masks, country
  partitions, coast extraction, and guarded display smoothing.
- `src/lib/geometry/spatialQa.ts` reports structured geometry and hierarchy
  diagnostics for generated or edited features.
- `src/lib/export/mapSvg.ts` serializes artwork-only SVG used by SVG and PNG
  downloads.
- `src/components/MapViewport.tsx` renders the SVG and owns viewport interaction.
- `src/components/EditorWorkspace.tsx` owns shared workspace state and tools;
  `MapEditor.tsx` remains a retained legacy module.

Geometry remains in fixed world coordinates. Pointer movement is converted from
screen pixels to world units by dividing by the current viewport scale, so
objects keep their shape and move consistently at every zoom level.

Polygon edits reject duplicate vertices, zero-area polygons, and
self-intersections. A completed polygon move or vertex drag creates one undo
history entry; cancelled drags do not.

Generated continents and countries are ordinary editable polygons with
optional geographic entity/parent metadata. Polygon holes are represented as
inner rings and remain editable through their own vertex handles.

Simple/Advanced and light/dark preferences persist locally. Advanced reveals CRS,
attributes, validation reporting, layers and export settings. Collapse side panels
to expand the map; open the bottom tray for attributes, QA or history.

Studio imports/exports 2D Polygon FeatureCollections in RFC 7946 longitude/latitude
(CRS84, degrees). Native fictional coordinates never acquire a geographic CRS
implicitly. Multi-geometries, geodesic analysis, reprojection, collaboration and
merge remain deferred. Interactive documents are bounded to 2,000 features;
10,000-feature benchmarks measure the schema kernel, not editor support.

Deploy using the existing linked Vercel/Supabase projects; do not create replacements.
Configure server variables in `.env.example`, apply reviewed additive migrations,
verify a preview, then deploy production. See [release operations](docs/beta-release.md).

```bash
npm run smoke:production -- --url https://YOUR-VERIFIED-DOMAIN --require-cloud
```

[Benchmark methods and measurements](docs/BENCHMARKS.md) include reproducible
commands and raw JSON/CSV. [Release evidence](docs/RELEASE_REPORT.md) records
security checks and limitations. Anonymous smoke tests do not establish
authenticated persistence or live model readiness.
