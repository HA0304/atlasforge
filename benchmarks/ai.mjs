import {existsSync} from 'node:fs';
import {readFile as read} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {geojson} from './fixtures.mjs';
import {environment,summary,save} from './common.mjs';
if(existsSync('.env.local'))process.loadEnvFile('.env.local');
const cases=JSON.parse(await read('benchmarks/ai-cases.json','utf8'));
const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
try{
 const {validateQuery,evaluateQuery}=await server.ssrLoadModule('/src/lib/studio/query.ts');
 const {importGeoJSON}=await server.ssrLoadModule('/src/lib/studio/geojson.ts');
 const {createMapSpecProvider}=await server.ssrLoadModule('/src/lib/ai/provider.ts');
 const {SPATIAL_QUERY_SYSTEM_PROMPT}=await server.ssrLoadModule('/src/lib/ai/queryPrompt.ts');
 const {canonical}=await server.ssrLoadModule('/src/lib/cloud/diff.ts');
 const doc=importGeoJSON(geojson(100));
 const deterministic=cases.filter(c=>!c.expected.error).map(c=>{
  const result=evaluateQuery(c.expected,doc);assert.equal(result.count,c.expectedCount,`Independent fixture oracle failed: ${c.id}`);
  return {id:c.id,expectedCount:c.expectedCount,actualCount:result.count,passed:true};
 });
 const configured=!!(process.env.MAP_SPEC_PROVIDER_URL&&process.env.MAP_SPEC_PROVIDER_KEY&&process.env.MAP_SPEC_PROVIDER_MODEL);
 const inputPrice=Number(process.env.AI_INPUT_PRICE_MICRO_PER_MILLION),outputPrice=Number(process.env.AI_OUTPUT_PRICE_MICRO_PER_MILLION);
 const runs=Number(process.env.AI_BENCH_RUNS??3),warmups=1,ceiling=Number(process.env.AI_BENCH_MAX_COST_MICRO??250000);
 const validPrices=Number.isSafeInteger(inputPrice)&&inputPrice>0&&Number.isSafeInteger(outputPrice)&&outputPrice>0;
 const reservedPerCall=validPrices?Math.ceil((8192*inputPrice+1200*outputPrice)/1000000):null;
 const allowed=configured&&validPrices&&Number.isInteger(runs)&&runs>=1&&runs<=10&&reservedPerCall*cases.length*(runs+warmups)<=ceiling;
 const samples=[];
 if(allowed){
  for(const item of cases)for(let run=-warmups;run<runs;run++){
   let usage;const provider=createMapSpecProvider({url:process.env.MAP_SPEC_PROVIDER_URL,apiKey:process.env.MAP_SPEC_PROVIDER_KEY,model:process.env.MAP_SPEC_PROVIDER_MODEL,systemPrompt:SPATIAL_QUERY_SYSTEM_PROMPT,onUsage:value=>{usage=value;}});
   const start=performance.now();let correct=false,error=null;
   try{
    const raw=await provider.generateSpec(item.question);
    if(item.expected.error)correct=canonical(raw)===canonical(item.expected);
    else{const ast=validateQuery(raw);correct=canonical(ast)===canonical(item.expected)&&evaluateQuery(ast,doc).count===item.expectedCount;}
   }catch{error='PROVIDER_OR_VALIDATION_FAILURE';}
   const ms=performance.now()-start;
   if(run>=0)samples.push({id:item.id,run,correct,ms,inputTokens:usage?.inputTokens??null,outputTokens:usage?.outputTokens??null,estimatedCostMicro:usage?Math.ceil((usage.inputTokens*inputPrice+usage.outputTokens*outputPrice)/1000000):null,error});
  }
 }
 const data={environment:environment(),fixture:'100 public deterministic attributed rectangles',deterministicAstOracle:deterministic,
  live:{status:allowed?'measured':'not_run',reason:allowed?null:!configured?'Provider URL/key/model unavailable':!validPrices?'Pricing unavailable':'Conservative benchmark cost ceiling exceeded',layer:'provider planning + deterministic evaluation; independent from authenticated HTTP workflow verification',runs,warmups,model:allowed?process.env.MAP_SPEC_PROVIDER_MODEL:null,accuracy:allowed?samples.filter(s=>s.correct).length/samples.length:null,latency:allowed?summary(samples.map(s=>s.ms)):null,estimatedCostMicro:allowed&&samples.every(s=>s.estimatedCostMicro!==null)?samples.reduce((n,s)=>n+s.estimatedCostMicro,0):null,reservationCeilingMicro:ceiling,samples}};
 await save('ai',data,samples.length?samples:[{status:'not_run',reason:data.live.reason,liveAccuracy:null,deterministicCasesPassed:deterministic.length}]);
 console.log(`Deterministic AST oracles: ${deterministic.length}/${deterministic.length}. Live AI: ${data.live.status}${data.live.reason?' ('+data.live.reason+')':''}`);
}finally{await server.close();}
