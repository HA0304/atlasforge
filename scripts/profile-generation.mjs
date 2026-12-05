// Opt-in profiling: stage markers are injected by Vite into this process only.
// Production sources, public generation options and generated output are untouched.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { cpus, platform, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
}
const resolutions = option('resolutions', '256,512,1024').split(',').map(Number);
const seeds = option('seeds', '18452,90210,4294967295').split(',').map(Number);
const runs = Number(option('runs', '5'));
const warmups = Number(option('warmups', '1'));
const output = option('output', '/tmp/atlasforge-profile/results.json');
const baselinePath = option('baseline', null);
assert.ok(resolutions.every(value => [256, 512, 1024].includes(value)));
assert.ok(seeds.every(value => Number.isInteger(value) && value >= 0 && value <= 4294967295));
assert.ok(Number.isInteger(runs) && runs > 0 && Number.isInteger(warmups) && warmups >= 0);
await mkdir(dirname(output), { recursive: true });
const baseline = baselinePath ? JSON.parse(await readFile(baselinePath, 'utf8')) : null;
const digest = value => createHash('sha256').update(value).digest('hex');
const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
const summarize = values => ({ medianMs: percentile(values, 0.5), p95Ms: percentile(values, 0.95), maxMs: Math.max(...values) });
const stageNames = ['heightfield', 'landmass contours/components', 'country partition/contours', 'feature assembly', 'document validation/base64', 'SVG serialization'];
const sourceFiles = [
  'src/lib/generation/generateMap.ts', 'src/lib/generation/heightfield.ts',
  'src/lib/generation/partition.ts', 'src/lib/generation/coastlines.ts',
  'src/lib/generation/smoothing.ts', 'src/lib/geometry/polygons.ts',
  'src/lib/map/serialization.ts', 'src/lib/export/mapSvg.ts',
];
const sources = Object.fromEntries(await Promise.all(sourceFiles.map(async file => [file, digest(await readFile(file))])));
const server = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
  plugins: [{
    name: 'atlasforge-opt-in-stage-timing', enforce: 'pre',
    transform(source, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/lib/generation/generateMap.ts')) return;
      const insert = (needle, text) => {
        assert.equal(source.split(needle).length, 2, `Profiling marker changed: ${needle}`);
        source = source.replace(needle, text + needle);
      };
      source = source.replace('  const started = performance.now();', `  const started = performance.now();
  let __profileMark = started;
  const __profileStage = (name) => {
    const now = performance.now();
    globalThis.__atlasforgeStages[name] = now - __profileMark;
    __profileMark = now;
  };`);
      insert('  options.onProgress?.({ progress: 0.38', "  __profileStage('heightfield');\n");
      insert('  options.onProgress?.({ progress: 0.58', "  __profileStage('landmass contours/components');\n");
      insert('  islands.forEach(', "  __profileStage('country partition/contours');\n");
      insert('  const map = validateMapDocument(', "  __profileStage('feature assembly');\n");
      insert('  options.onProgress?.({ progress: 0.92', "  __profileStage('document validation/base64');\n");
      insert('  options.onProgress?.({ progress: 1,', "  __profileStage('SVG serialization');\n");
      return { code: source, map: null };
    },
  }],
});
try {
  const { generateGeography } = await server.ssrLoadModule('/src/lib/generation/generateMap.ts');
  const { validatePromptToMapSpec } = await server.ssrLoadModule('/src/lib/ai/mapSpec.ts');
  const specTemplate = JSON.parse(await readFile('examples/atlasforge-showcase-spec.json', 'utf8'));
  const results = [];
  for (const resolution of resolutions) for (const seed of seeds) {
    const spec = validatePromptToMapSpec({ ...specTemplate, seed, resolution });
    const reference = baseline?.results.find(row => row.resolution === resolution && row.seed === seed);
    if (baseline) assert.ok(reference, `Baseline missing ${resolution}/${seed}`);
    const samples = [];
    let hashes;
    for (let run = -warmups; run < runs; run += 1) {
      globalThis.__atlasforgeStages = {};
      const started = performance.now();
      const generated = generateGeography(spec, 1200, 800, { resolution });
      const totalMs = performance.now() - started;
      // Hashing, comparison and diagnostics are outside the timed interval.
      const current = { map: digest(JSON.stringify(generated.map)), svg: digest(generated.svg) };
      if (hashes) assert.deepEqual(current, hashes, 'Non-deterministic output');
      if (reference) assert.deepEqual(current, reference.hashes, 'Output changed relative to baseline');
      hashes = current;
      if (run >= 0) samples.push({ totalMs, stages: { ...globalThis.__atlasforgeStages } });
    }
    const summary = { total: summarize(samples.map(sample => sample.totalMs)),
      stages: Object.fromEntries(stageNames.map(stage => [stage, summarize(samples.map(sample => sample.stages[stage]))])) };
    results.push({ resolution, seed, spec, hashes, samples, summary });
    console.log(`${resolution} seed=${seed}: median=${summary.total.medianMs.toFixed(1)} ms p95=${summary.total.p95Ms.toFixed(1)} ms${reference ? ' output=identical' : ''}`);
  }
  const rankings = stageNames.map(stage => ({ stage,
    totalMs: results.reduce((sum, row) => sum + row.samples.reduce((n, sample) => n + sample.stages[stage], 0), 0) })).sort((a, b) => b.totalMs - a.totalMs);
  await writeFile(output, JSON.stringify({
    environment: { node: process.version, platform: platform(), kernel: release(), cpu: cpus()[0].model, logicalCpus: cpus().length, memoryBytes: totalmem() },
    method: { runs, warmups, resolutions, seeds, worldWidth: 1200, worldHeight: 800, timing: 'sequential Node/Vite SSR runs; opt-in six-stage instrumentation; hashing excluded; nearest-rank percentiles', baselinePath },
    sources, rankings, results,
  }, null, 2) + '\n');
  const csv=['resolution,seed,run,totalMs,'+stageNames.join(',')];
  for(const row of results)row.samples.forEach((sample,run)=>csv.push([row.resolution,row.seed,run,sample.totalMs,...stageNames.map(stage=>sample.stages[stage])].join(',')));
  await writeFile(output.replace(/\.json$/i,'.csv'),csv.join('\n')+'\n');
  console.log('Top stages: ' + rankings.slice(0, 3).map(row => row.stage).join(' > '));
} finally { delete globalThis.__atlasforgeStages; await server.close(); }
