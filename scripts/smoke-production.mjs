import assert from 'node:assert/strict';
const index=process.argv.indexOf('--url'),url=index>=0?process.argv[index+1]:process.env.PRODUCTION_URL;
if(!url||!/^https?:\/\//.test(url))throw new Error('Use --url https://your-deployment.vercel.app');
const base=new URL(url).origin,requireCloud=process.argv.includes('--require-cloud');
const results=[];
async function check(path,init,allowed){
 const start=performance.now(),response=await fetch(base+path,{...init,signal:AbortSignal.timeout(20000)});
 assert.ok(allowed.includes(response.status),`${path}: unexpected HTTP ${response.status}`);
 results.push({path,status:response.status,ms:Math.round(performance.now()-start)});return response;
}
for(const path of ['/studio','/sandbox']){
 const response=await check(path,undefined,[200]);const html=await response.text();
 assert.ok(html.includes('Interface mode')&&html.includes('Map workspace'),`${path}: editor shell missing`);
}
const health=await (await check('/api/health',undefined,[200])).json();
assert.equal(health.capabilities.localEditor,true);
if(requireCloud)assert.equal(health.capabilities.cloudConfigured,true,'Cloud variables not configured');
await check('/api/maps',undefined,requireCloud?[401]:[401,503]);
await check('/api/auth',{method:'POST',headers:{origin:'https://invalid.example','content-type':'application/json'},body:'{}'},requireCloud?[403]:[403,503]);
await check('/api/spatial-query',{method:'POST',headers:{'content-type':'application/json'},body:'{"question":"x","sql":"invalid"}'},[400]);
console.log(JSON.stringify({origin:base,status:'passed',requireCloud,checks:results,limitations:['No OAuth user session supplied; authenticated save/history must be checked separately.']},null,2));
