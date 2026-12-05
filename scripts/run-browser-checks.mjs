import {spawn} from 'node:child_process';
import {open,mkdir} from 'node:fs/promises';
import {chromium} from '@playwright/test';
const port=Number(process.env.PORT??3000),base=process.env.ATLASFORGE_PREVIEW_URL??`http://127.0.0.1:${port}`;
let server,browser;
await mkdir('/tmp/atlasforge-release',{recursive:true});
const log=await open('/tmp/atlasforge-release/browser-server.log','w');
try{
 if(!process.env.ATLASFORGE_PREVIEW_URL){
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env:{...process.env,APP_ORIGIN:base},stdio:['ignore',log.fd,log.fd]});
 }
 let ready=false;
 for(let i=0;i<120;i++){try{ready=(await fetch(base+'/api/health',{headers:process.env.VERCEL_AUTOMATION_BYPASS_SECRET?{'x-vercel-protection-bypass':process.env.VERCEL_AUTOMATION_BYPASS_SECRET}:{}})).ok;}catch{/* Starting. */}if(ready)break;await new Promise(r=>setTimeout(r,250));}
 if(!ready)throw new Error('Production server did not become ready; inspect /tmp/atlasforge-release/browser-server.log');
 browser=await chromium.launch({headless:true,args:['--remote-debugging-port=9222']});
 const child=spawn(process.execPath,['scripts/verify-editor-preview.mjs'],{stdio:'inherit',env:{...process.env,ATLASFORGE_PREVIEW_URL:base,ATLASFORGE_CDP_URL:'http://127.0.0.1:9222',ATLASFORGE_SCREENSHOTS:process.env.ATLASFORGE_SCREENSHOTS??'docs/screenshots'}});
 const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});
 if(code!==0)throw new Error('Production browser suite failed.');
}finally{await browser?.close();server?.kill('SIGTERM');await log.close();}
