# Reproducible beta benchmarks

Measured December 5, 2026; raw samples, source fingerprints and environment metadata are in [`../benchmarks/results/`](../benchmarks/results/). Node 24.17.0, Linux/WSL2, Ryzen 7 5700U, 16 logical CPUs, 7.97 GB RAM. These are local measurements, not hosted throughput guarantees. No comparable before/after baseline was recorded in this release; **no speedup is claimed**.

## Generation

`npm run bench:generation`: one warmup and five sequential measured runs per fixed seed/resolution, 1200×800 world, instrumented generation plus SVG serialization. Hashing is outside timing; geometry/document/SVG hashes are retained. Nearest-rank p95 with five samples is the maximum; this is exploratory, not a confidence interval.

| Resolution | Seed 18452 median/p95 ms | Seed 90210 median/p95 ms | Seed 4294967295 median/p95 ms |
|---|---:|---:|---:|
| 256² | 319.7 / 397.3 | 312.2 / 323.1 | 319.0 / 342.7 |
| 512² | 786.6 / 877.9 | 933.0 / 937.1 | 887.6 / 891.4 |
| 1024² | 2926.0 / 2959.4 | 2951.8 / 3250.5 | 2722.6 / 2981.9 |

Aggregate stage ranking: heightfield (25,049.7 ms), country partition/contours (14,549.0 ms), document validation/base64 (11,074.1 ms), across all measured runs. These totals are profiling attribution, not per-map latency. Generation geometry was not changed in this release. Earlier `generation-profile.md` measurements use a different baseline and must not be combined into a new speedup claim.

## Validation and interchange

`npm run bench:kernels`: two warmups, seven measurements, fixed attributed rectangle fixtures, GC outside timed regions. Import includes JSON parsing and adapter validation; export includes serialization. Schema validation is distinct from spatial QA.

| Operation | Features | Median ms | p95 ms |
|---|---:|---:|---:|
| Schema validation | 100 | 0.63 | 0.79 |
| Schema validation | 1,000 | 4.17 | 4.71 |
| Schema validation | 10,000 | 29.87 | 32.64 |
| GeoJSON import | 100 | 7.84 | 8.17 |
| GeoJSON export | 100 | 3.11 | 4.64 |
| GeoJSON import | 1,000 | 53.15 | 65.79 |
| GeoJSON export | 1,000 | 25.51 | 27.04 |

The 10,000-feature result exercises the schema kernel only. The interactive document cap remains 2,000; oversized imports are rejected, not silently truncated. Raw JSON/CSV includes byte counts, before/after heap and RSS, and process-lifetime peak RSS. These samples do **not** measure per-operation peak allocation; GC and allocator retention prevent interpreting heap deltas as total allocated memory. Throughput can be calculated from recorded bytes/ms. Fixtures are simple rectangles, not a worst-case coastline or pairwise QA workload.

## Browser responsiveness

`npm run build && npm run test:browser` runs actual Chromium workflows against a production server. In environments blocking Turbopack worker ports, use `npm run build -- --webpack` and record that bundler. Captures cover both workspaces, both modes, both themes at 1440×1000, plus a narrow-screen drawer. `browser.json/.csv` records one warmup and three measured Worker generations at 256², seed 42, using a 10 ms main-thread timer. Timer gaps include rendering, migration and UI work; they are neither FPS nor pure Worker duration. Inspect maximum gaps as well as median/p95: Worker generation does not eliminate main-thread finalization stalls. No browser responsiveness release threshold has yet been approved.

Recorded Chromium 159/Webpack run: end-to-end generation workflow median **730.9 ms**, p95 **789.5 ms**; timer interval median **10.0 ms**, p95 **12.8 ms**, maximum **283.3 ms**. The maximum exposes a real finalization/render stall, not a smoothness guarantee. Only 256² browser responsiveness was measured; higher resolutions need separate browser qualification.

Hosted preview (`9dd5e4c`): workflow median **892.8 ms**, p95 **930.9 ms**; timer interval median **10.0 ms**, p95 **12.5 ms**, maximum **347.5 ms**. Separate raw `browser-preview.json/.csv` identifies the measured target. Fingerprints describe the runner checkout, not remote source; deployment commit is verified through Vercel metadata. No speedup comparison is valid across different bundlers/environments.

Public production (`4ad01e8`): workflow median **580.3 ms**, p95 **609.6 ms**; timer interval median **10.0 ms**, p95 **12.4 ms**, maximum **216.8 ms**. See `browser-production.json/.csv` with explicit deployed commit. This is another small-sample observation, not an optimization result or valid speedup baseline. Real JSON/GeoJSON/SVG/PNG export bytes and PNG dimensions are checked in the browser suite.

## AI correctness and cost

`npm run bench:ai` uses ten fixed public questions: six supported deterministic answers and four explicit unsupported/injection errors. The six deterministic AST oracles pass **6/6**. This is **not** measured model accuracy. The current live-provider result is `not_run` because the provider key is unavailable; latency, tokens and cost remain null, never synthetic zeros.

To measure Gemini, set the three `MAP_SPEC_PROVIDER_*` variables privately, and benchmark-only `AI_INPUT_PRICE_MICRO_PER_MILLION=100000`, `AI_OUTPUT_PRICE_MICRO_PER_MILLION=400000`. The harness uses one warmup plus three runs per question and refuses a conservative reservation above `AI_BENCH_MAX_COST_MICRO` (default 250,000 microUSD = $0.25). It records upstream usage, exact AST/oracle accuracy, latency and estimated paid-list cost; absent usage produces null cost. The harness exercises planning/evaluation, not authenticated HTTP rate limits.

Google's [Gemini pricing](https://aistudio.google.com/docs/pricing#gemini-2.5-flash-lite) lists standard text input $0.10/million and output $0.40/million tokens; verify before enabling billing. Prices are estimates, not an invoice. Runtime PostgreSQL allowance configuration is separate from benchmark environment variables. Runtime reserves up to 8,192 input and 1,200 output tokens per request, charges failures conservatively, and defaults disabled. Proposed release gate: run the live corpus, review every incorrect/unsupported response and approve an explicit accuracy/latency threshold before advertising AI readiness.
