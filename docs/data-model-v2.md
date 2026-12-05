# MapDocument v2 and v1 migration contract

Normative design for [ADR-02/03/05](architecture-decisions.md); implemented with remaining UI gaps; current verification is recorded separately. Existing shapes come from `src/lib/map/types.ts`, `serialization.ts` and `ai/mapSpec.ts`. This contract preserves document-space values and string IDs. Resource identity, owner, timestamps, head revision and concurrency version live in a cloud envelope, not portable artwork.

## Exact types

All fields shown without `?` are required. Unknown keys are rejected in v2 at every object boundary. JSON contains no `undefined`, nonfinite numbers, dates, functions or typed arrays. Optional keys are omitted, not null. Native features have no generic properties bag. The optional Studio dataset envelope below stores interchange properties without changing native feature geometry.

```ts
type Point = { x: number; y: number };
type Preset = 'continents' | 'large-island' | 'archipelago'
  | 'inland-sea' | 'fractured-continents';
type Resolution = 256 | 512 | 1024;
type Layer = { id: string; name: string; visible: boolean; locked: boolean };
type Geography = {
  entityId: string;
  role: 'continent' | 'island' | 'country';
  parentId?: string;
  coastlineComplexity?: number;
};
type Polygon = {
  kind: 'polygon'; id: string; layerId: string; name: string;
  points: Point[]; holes?: Point[][]; fill: string; stroke: string;
  geography?: Geography;
};
type Label = {
  kind: 'label'; id: string; layerId: string; text: string;
  position: Point; fontSize: number; color: string;
};
type Settlement = {
  kind: 'settlement'; id: string; layerId: string; name: string;
  position: Point; settlementKind: 'town' | 'city' | 'port';
  radius: number; color: string;
};
type Terrain = {
  resolution: Resolution; preset: Preset; seed: number; seaLevel: number;
  data:
    | { kind: 'inline'; encoding: 'height8-v1'; elevations: string; sha256: string }
    | { kind: 'asset'; encoding: 'height8-v1'; assetId: string;
        byteLength: number; sha256: string };
};
type GenerationSpec = {
  version: 1; seed: number; continentCount: number; landCoverage: number;
  coastlineComplexity: number; archipelagos: boolean; regions: number;
  settlements: Array<{ name: string; kind: 'town' | 'city' | 'port' }>;
  archipelagoDensity?: number; regionNames?: string[];
  namingStyle?: string; geographicStyle?: string;
  preset: Preset; resolution: Resolution;
};
type MapDocumentV2 = {
  version: 2; name: string; width: number; height: number;
  theme: 'minimalist' | 'political' | 'parchment';
  layers: Layer[];
  features: Array<Polygon | Label | Settlement>;
  terrain: Terrain | null;
  generation: { algorithmVersion: string; spec: GenerationSpec } | null;
};
```

Layers are ordered bottom-to-top by array order. Feature order within each layer is the feature array's relative order. IDs are nonempty case-sensitive strings, unique within features or within layers respectively; features must reference an existing layer. Geographic entity IDs intentionally may repeat across multipart country features; `parentId` references a feature ID, never an entity ID. A layer lock affects edits, not geometry validation. Hidden features remain saved/exportable in JSON; artwork exports respect visibility. Theme selects palette defaults for new edits; selecting a theme does not overwrite explicit legacy colors unless performed as an explicit undoable restyle action.

Positions use inclusive `[0,width] × [0,height]`, origin top-left, x right/y down. Dimensions are finite positive numbers. Preserve all coordinate decimals; no rounding, ring closure point insertion, winding reversal, simplification or normalization. Polygon rings have at least three distinct finite vertices, nonzero area and no self-intersections. Holes must lie inside the outer ring without boundary intersections or mutual overlap. Preserve the existing polygon topology rules. Countries require a continent parent; referenced polygon parents must exist. Do not silently enforce stronger cross-country containment through migration; report existing spatial QA separately.

Names, IDs, text, colors and strokes are nonempty strings; preserve bytes/whitespace where accepted by the legacy validator. `fontSize` retains the legacy finite-number rule (including unusual nonpositive legacy values); new UI labels require a positive size. New settlement `radius` is finite and positive. Treat colors as untrusted CSS values, never unescaped markup; disallow external paint URLs when rendering/exporting untrusted documents without altering imported data silently.

Generation spec constraints match `validatePromptToMapSpec`: seed uint32, continents 1–12, coverage 0.1–0.9, complexity 1–5, regions 1–40, at most 100 unique settlement names of 1–80 characters, optional density 0–1, at most `regions` unique region names of 1–80 characters and styles 1–80 characters. New outputs record effective preset/resolution explicitly and an immutable algorithm release identifier. Assign an identifier to the current algorithm without changing it; changing output-affecting code later requires a new identifier. Same algorithm/spec yields the same artwork and terrain bytes, excluding transport metadata. A null generation means provenance is unknown, not that the terrain lacks a seed.

## Terrain bytes and portability

`height8-v1` is exactly `resolution²` unsigned 8-bit samples in row-major order, row 0 at top, no header or compression, media type `application/octet-stream`. SHA-256 is 64 lowercase hex characters over the **decoded raw bytes**; `byteLength = resolution²`. `seaLevel` is an integer 0–255, seed is uint32. Do not convert to height16/PNG or reconstruct bytes from polygons. The current floating threshold and quantization may make rethresholded bytes differ from original coastlines; preserve vectors independently.

Inline elevations use canonical standard padded base64. Asset references contain a UUID `assetId`, checksum and byte length; resolve only through the same owning map's ready asset row. Storage keys/URLs are not portable document fields. All cloud terrain, including small grids, is externalized for one persistence path. Portable JSON and local recovery use inline bytes; downloading a raw cloud snapshot containing references is not a self-contained export.

Hydrate and verify each asset before claiming a complete portable export or editable cloud load. Missing bytes/checksum failure leaves the current map unchanged and shows an asset error; never replace terrain with null. SVG/PNG remain local operations over the loaded working document; they do not require a database round trip and need not invent an elevation renderer. Terrain-only artwork policy stays the existing SVG behavior.

## Deterministic v1 → v2 migration

1. Parse into unknown and validate v1 using the existing semantic rules. Preserve the original JSON/localStorage value as recovery until migration succeeds. Unknown v1 fields already ignored by the legacy parser remain noncanonical; warn with their paths and retain the original file rather than claiming those fields were preserved.
2. Copy `name`, `width`, `height`, features, ring arrays, holes, colors, strings, font sizes and geographic references exactly. Add `layerId: 'default'` to every feature; add one layer `{id:'default',name:'Map',visible:true,locked:false}` and `theme:'minimalist'`. No existing feature ID is replaced by a UUID. Do not infer settlements from label IDs/text or labels from polygon names.
3. Missing terrain becomes `terrain:null`. Existing terrain copies resolution/preset/seed/seaLevel; decode base64, verify exact byte length, canonicalize base64, compute checksum and move bytes into `data.kind:'inline'`. Reject malformed decoding/padding even if the old regex accepted it; keep the original bytes and report an explicit compatibility error, never fabricate missing samples.
4. Set `generation:null`: v1 did not store the complete generation request or algorithm version. Do not infer unrecoverable counts/parameters from current geometry or claim reproducibility from seed alone.
5. Set `version:2`, validate the whole candidate and publish it atomically. Failure preserves active document, original storage and undo history. Migration is pure/deterministic over validated input (checksum computation may be asynchronous); it does not call a server, rerun generation, assign timestamps or create saved commits.
6. Applying the migration dispatcher to v2 validates and returns an equivalent v2 document; unsupported versions are rejected. Old application builds are not expected to read v2. Rollback must use backed-up v1 files or a compatible reader; never relabel v2 as v1.

Cloud import is a separate explicit authenticated operation: create a map UUID/envelope or replace the open map's working snapshot using its current concurrency version. Feature identity survives copy/import; asset IDs are remapped per destination map after verifying/reuploading identical bytes. Map UUID/owner never come from untrusted artwork JSON. Import into an open map is one undo action; opening a different cloud map resets local history. Restoring a revision copies its artwork into the same map, retaining all revision records.

## Schema validity versus operating limits

No cloud quota silently changes v1 data or the canonical schema. Initial API limits: 2 MiB UTF-8 compact cloud document, 4 MiB portable JSON input, 1 MiB per terrain asset, 2,000 features, 200 layers, 100 holes per polygon, 50,000 vertices total, 10,000 per ring, 16 KiB per string and document dimensions at most 8,192 each. PNG export additionally caps area at 16,777,216 pixels. These are initial unmeasured caps (OPEN-03), enforced before expensive work; fail with an explicit limit error and leave the original available for recovery. The 1024² raw terrain fits the asset cap exactly.

PNG pixel width/height are `max(1, ceil(width))` and `max(1, ceil(height))`; the SVG viewBox remains the exact document dimensions. Apply the pixel-area cap before allocation. Legacy documents outside these operating limits are not silently truncated or declared malformed. Offer original-file recovery/export and explain the unsupported workload; bounded interactive/cloud loading may be refused. Test boundary and oversized cases separately from semantic validation. No arbitrary unknown fields, raw prompts, owner/session credentials, camera or undo stack are persisted in v2.

## Optional Studio dataset envelope — December 5 extension

`MapDocumentV2.dataset?` is `{version:1, crs:'OGC:CRS84', bounds:[west,south,east,north], features:Array<{id:string,sourceId:string|number|null,properties:JsonObject|null}>}`. Bounds are finite valid longitude/latitude with west<east and south<north; each native dataset feature is a polygon, and metadata IDs match native features exactly (unique, no orphan/missing entries). Numeric source IDs are safe integers. `null` sourceId falls back to the native ID on export; imports assign deterministic anonymous source strings so reimport preserves native IDs. JSON properties are finite plain JSON, depth <=16, forbidden prototype keys rejected; existing document byte/string/vertex caps apply. Native geometry is document-space as always; dataset conversion alone supplies geographic meaning. Transform is defined in `geojson-contract.md`. No terrain or generation provenance is attached to imported datasets. Dataset edits retain properties and IDs, removals remove metadata, and new polygons receive generated IDs/empty properties. Native v1 migration never creates dataset metadata. Cloud SQL must validate the extension directly, including geographic bounds, not rely on HTTP validation.
