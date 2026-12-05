import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
import {polygons,geojson} from './fixtures.mjs';
import {environment,summary,save} from './common.mjs';
const runs=Number(process.env.BENCH_RUNS??7),warmups=2;
assert.ok(Number.isInteger(runs)&&runs>=3&&runs<=30);
const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
const results=[];
async function measure(name,count,operation){
 for(let i=0;i<warmups;i++)operation();
 const samples=[];
 for(let i=0;i<runs;i++){
  global.gc?.();const before=process.memoryUsage(),start=performance.now();const value=operation();const ms=performance.now()-start,after=process.memoryUsage();
  samples.push({ms,heapUsedBefore:before.heapUsed,heapUsedAfter:after.heapUsed,rssBefore:before.rss,rssAfter:after.rss,processPeakRssBytes:process.resourceUsage().maxRSS*1024,bytes:typeof value==='string'?Buffer.byteLength(value):null});
 }
 const result={name,count,samples,summary:summary(samples.map(s=>s.ms))};results.push(result);console.log(`${name} ${count}: median ${result.summary.medianMs.toFixed(2)}ms`);
}
try{
 const {validateLegacyMapDocument}=await server.ssrLoadModule('/src/lib/map/serialization.ts');
 const {preflightDocumentLimits}=await server.ssrLoadModule('/src/lib/map/v2.ts');
 const {importGeoJSON,exportGeoJSON}=await server.ssrLoadModule('/src/lib/studio/geojson.ts');
 for(const count of [100,1000,10000]){
  const doc={version:1,name:'Fixed validation fixture',width:8192,height:8192,features:polygons(count)};
  await measure('schema-validation',count,()=>validateLegacyMapDocument(doc));
  if(count>2000)assert.throws(()=>preflightDocumentLimits(doc),/limit/);
 }
 for(const count of [100,1000]){
  const input=JSON.stringify(geojson(count));const doc=importGeoJSON(JSON.parse(input));
  const reference=createHash('sha256').update(JSON.stringify(exportGeoJSON(doc))).digest('hex');
  await measure('geojson-import',count,()=>importGeoJSON(JSON.parse(input)));
  await measure('geojson-export',count,()=>JSON.stringify(exportGeoJSON(doc)));
  assert.equal(createHash('sha256').update(JSON.stringify(exportGeoJSON(importGeoJSON(JSON.parse(input))))).digest('hex'),reference);
 }
 const metadata={environment:environment(),method:{runs,warmups,clock:'performance.now',gcOutsideTiming:!!global.gc,memory:'before/after process samples; maxRSS is process lifetime peak, not per-operation allocation',validation10000:'schema kernel only; interactive feature cap remains 2000',baseline:null,speedups:null},results};
 await save('kernels',metadata,results.flatMap(r=>r.samples.map((sample,run)=>({name:r.name,count:r.count,run,...sample,medianMs:r.summary.medianMs,p95Ms:r.summary.p95Ms}))));
}finally{await server.close();}
