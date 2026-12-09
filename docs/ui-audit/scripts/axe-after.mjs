import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';
const require=createRequire('/home/hassan_amir/Projects/atlasforge/package.json');
const {chromium}=require('@playwright/test');
const S='/tmp/claude-1000/-home-hassan-amir-Projects-atlasforge/3c14011c-6702-43a0-804f-4b55118b6a7a/scratchpad/';
const axeSrc=readFileSync(S+'axe/node_modules/axe-core/axe.min.js','utf8');
const b=await chromium.launch();let bad=0,runs=0;
async function run(p,label){await p.evaluate(axeSrc);const v=await p.evaluate(async()=>{const r=await axe.run(document,{resultTypes:['violations']});return r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,t:v.nodes[0].target.join(' ').slice(0,80),s:(v.nodes[0].failureSummary||'').split('\n')[1]?.slice(0,120)}))});
 const serious=v.filter(x=>['serious','critical'].includes(x.impact));bad+=serious.length;runs++;if(v.length)console.log(label,JSON.stringify(v));}
for(const scheme of ['light','dark']){
 for(const [path,w,h] of [['/studio',1440,900],['/sandbox',1440,900],['/studio',390,844]]){
  const c=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme});const p=await c.newPage();await p.goto('http://127.0.0.1:3100'+path);await p.waitForSelector('main[data-storage-ready="true"]');await p.waitForTimeout(500);
  await run(p,`${path}@${w} ${scheme} default`);
  if(w===1440){for(const name of ['Generate','Edit','Validate','History']){await p.getByRole('button',{name:new RegExp('^'+name)}).first().click();await p.waitForTimeout(400);await run(p,`${path} ${scheme} ${name}`);}
   await p.getByRole('button',{name:'Advanced'}).click();await p.waitForTimeout(300);await p.getByRole('button',{name:/^Data/}).first().click();await p.getByRole('button',{name:/^(Objects|Attributes)/}).first().click().catch(()=>{});await p.waitForTimeout(400);await run(p,`${path} ${scheme} advanced+tray`);
   await p.getByRole('button',{name:'Export'}).click();await p.waitForTimeout(300);await run(p,`${path} ${scheme} export menu`);}
  await c.close();}}
console.log('axe runs',runs,'TOTAL serious/critical',bad);await b.close();
