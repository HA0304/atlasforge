import assert from 'node:assert/strict';
const index=process.argv.indexOf('--url'),url=index>=0?process.argv[index+1]:process.env.PRODUCTION_URL;
if(!url||!/^https?:\/\//.test(url))throw new Error('Use --url https://your-deployment.vercel.app');
const base=new URL(url).origin,requireCloud=process.argv.includes('--require-cloud');
const results=[];
async function check(path,init,allowed){
 const headers=new Headers(init?.headers);
 if(process.env.VERCEL_AUTOMATION_BYPASS_SECRET)headers.set('x-vercel-protection-bypass',process.env.VERCEL_AUTOMATION_BYPASS_SECRET);
 const start=performance.now(),response=await fetch(base+path,{...init,headers,signal:AbortSignal.timeout(20000)});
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
if(requireCloud){
 const response=await check('/api/auth',{method:'POST',headers:{origin:base}},[200]);
 const authorize=new URL((await response.json()).url);
 assert.equal(authorize.pathname,'/auth/v1/authorize');
 assert.equal(authorize.searchParams.get('provider'),'github');
 assert.equal(authorize.searchParams.get('redirect_to'),base+'/auth/callback');
 assert.equal(authorize.searchParams.get('code_challenge_method'),'s256');
 const cookies=response.headers.getSetCookie();
 assert.ok(cookies.length>0,'OAuth PKCE cookie missing');
 if(base.startsWith('https://'))assert.ok(cookies.every(c=>/HttpOnly/i.test(c)&&/Secure/i.test(c)&&/SameSite=Lax/i.test(c)),'OAuth cookie protection missing');
}
await check('/api/spatial-query',{method:'POST',headers:{'content-type':'application/json'},body:'{"question":"x","sql":"invalid"}'},[400]);
console.log(JSON.stringify({origin:base,status:'passed',requireCloud,checks:results,limitations:['No OAuth user session supplied; authenticated save/history must be checked separately.']},null,2));
