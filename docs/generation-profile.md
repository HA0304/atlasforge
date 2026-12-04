# Generation profile — December 4, 2026

## Workload and method

Profiled the current working tree, including the existing heightfield/Worker pipeline. This task does not commit unrelated pending generator or editor changes. The benchmark requires that pipeline; the historical fixed-120×80 generator in the older Git baseline is not this workload.

- Resolutions: 256², 512², 1024²; fixed seeds 18452, 90210, 4294967295.
- Identical showcase parameters: 1200×800 document, five continents, twenty regions, 28% land, coastline complexity 5, archipelago density 0.45; existing showcase names/settlements.
- One warm-up and five measured sequential runs per seed/resolution, separately before and after: 45 measured + 9 warm-up calls per implementation.
- Six exclusive stage boundaries injected by the opt-in Vite profiler; no instrumentation or API changes in production. Hashing and comparisons are outside the timed interval.
- Timings below are milliseconds. Resolution summaries are arithmetic means of the three per-seed medians. Each per-case p95 is nearest-rank over five samples, hence also the observed maximum.
- Node v24.17.0; AMD Ryzen 7 5700U with Radeon Graphics; 16 logical CPUs; WSL2 6.18.33.1-microsoft-standard-WSL2; 7.43 GiB available to the environment.

## End-to-end results

| Resolution | Before | After | Speedup |
|---|---:|---:|---:|
| 256² | 537.4 | 304.4 | 1.77× |
| 512² | 1684.3 | 878.9 | 1.92× |
| 1024² | 4996.7 | 2663.1 | 1.88× |

## Three most expensive original stages

Ranked by summed elapsed time across the same 45 measured calls; table entries are their per-call means. Stage ranking is specific to this balanced benchmark, not all possible maps.

| Original rank / stage | Before | After | Speedup |
|---|---:|---:|---:|
| 1. landmass contours/components | 566.80 | 117.50 | 4.82× |
| 2. country partition/contours | 548.68 | 295.64 | 1.86× |
| 3. document validation/base64 | 544.04 | 233.92 | 2.33× |

A separate nine-call Node CPU-sampling pilot attributed 42.4% of sampled time to `hasSelfIntersections`. This shared quadratic check dominates contour validation in the largest stage and is reused by country validation, document validation and display smoothing. Heightfield generation was deliberately untouched (538.50 → 541.06 ms mean); it is now the largest remaining stage. No second optimization was attempted.

## The one optimization

`src/lib/geometry/polygons.ts:hasSelfIntersections` now sorts a separate edge-bound array by minimum x, rejects disjoint x/y bounds conservatively using the existing epsilon, and invokes the unchanged segment-intersection predicate only for candidate pairs. Original cyclic-neighbor exclusions remain. Rings below 32 vertices and nonfinite/extreme coordinates retain the original exhaustive path. Vertices are never reordered, simplified, rounded or mutated. Worst-case candidate overlap can still be quadratic.

## Per-seed timings

| Resolution | Seed | Before median / p95 | After median / p95 | Speedup |
|---|---:|---:|---:|---:|
| 256² | 18452 | 436.0 / 509.4 | 290.7 / 348.3 | 1.50× |
| 256² | 90210 | 547.5 / 570.7 | 306.8 / 322.9 | 1.78× |
| 256² | 4294967295 | 628.9 / 663.6 | 315.7 / 320.7 | 1.99× |
| 512² | 18452 | 1328.1 / 1427.0 | 813.9 / 899.2 | 1.63× |
| 512² | 90210 | 1709.4 / 1727.2 | 920.7 / 925.4 | 1.86× |
| 512² | 4294967295 | 2015.5 / 2115.9 | 902.2 / 923.3 | 2.23× |
| 1024² | 18452 | 4518.6 / 4546.5 | 2700.7 / 2760.5 | 1.67× |
| 1024² | 90210 | 5307.1 / 5363.8 | 2714.2 / 2789.1 | 1.96× |
| 1024² | 4294967295 | 5164.3 / 5222.9 | 2574.5 / 2656.7 | 2.01× |

## Output and test verification

- Every after-run, including warm-up, matched the before-run SHA-256 of the complete serialized map and standalone SVG: all nine cases, 54 after-calls. Runtime timing fields are intentionally excluded. No fixture or generator-version update.
- 43 targeted tests passed, including the frozen exhaustive oracle, 640 seeded differential comparisons around the 32-vertex threshold, epsilon-scale inputs, endpoint contacts, collinear overlap, nonfinite/extreme values, immutability, generation determinism, exact country coverage and showcase fixtures.
- Full suite: 149 passed, 0 failed. ESLint and TypeScript passed. A clean snapshot of only the staged commit additionally passed 10/10 geometry tests, excluding all unrelated pending work.
- Production build: `npm run build -- --webpack` passed. Default `npm run build` is blocked by the environment: Turbopack cannot bind its internal worker port (`Operation not permitted`). No build configuration was changed.

Geometry-module SHA-256 before: `918619d6caff664a616cd7ebe89651af0a18d6fde4f3c0d802d877ad0936d5d0`.
Geometry-module SHA-256 after: `357964ba11e299a971602023d4dd7ac7d3c7bd89809b4168a331e956216dd949`. These identify the measured working-tree file, not a clean older Git checkout.

## Changed files

- `src/lib/geometry/polygons.ts`: the single candidate-pruning optimization.
- `src/lib/geometry/polygons.equivalence.test.ts`: exhaustive-reference regression coverage.
- `scripts/profile-generation.mjs`: opt-in stage timings, source fingerprints and output-equivalence checks.
- `docs/generation-profile.md`: this measurement record.
- `AGENTS.md`: remove the conflicting no-commit rule and clarify automatic verified commits/pushes and protection of unrelated branches. Only git/testing-policy hunks belong to this task.

## Reproduction and limits

```bash
# Run on the pre-optimization working tree:
node scripts/profile-generation.mjs --output /tmp/atlasforge-profile/before.json
# Run after the candidate-pruning change:
node scripts/profile-generation.mjs --baseline /tmp/atlasforge-profile/before.json --output /tmp/atlasforge-profile/after.json
npm run test -- --run src/lib/geometry/polygons.equivalence.test.ts src/lib/geometry/polygons.test.ts src/lib/geometry/spatialQa.test.ts src/lib/generation/geography.test.ts src/lib/generation/macroGeography.test.ts src/lib/generation/showcase.test.ts
```

Raw per-run timing samples, eight module fingerprints and hashes remain in `/tmp/atlasforge-profile/{before,after}.json`; diagnostic logs and the CPU profile are in that directory and are not committed build artifacts. The original pre-optimization geometry source is retained there as `polygons.before.ts`.

These are Node timings of the pure generator through SVG serialization, not browser FPS, Worker startup/message-transfer timings, UI responsiveness or hosted capacity. Profiling excludes PNG export, spatial-QA UI effects, v2 migration and persistence. No UI changes, deployment or unrelated optimizations. Earlier unrelated working-tree changes remain outside this commit.
