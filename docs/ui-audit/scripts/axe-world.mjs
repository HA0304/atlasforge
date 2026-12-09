// axe-core sweep of World Studio and Developer Studio, Simple and Advanced, light and dark, desktop and phone.
// axe-core is not a repo dependency: set AXE_PATH to axe.min.js (npm i axe-core in a scratch dir). BASE defaults to http://127.0.0.1:3101.
import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';
const require=createRequire(new URL('../../../package.json',import.meta.url));
const {chromium}=require('@playwright/test');
const axeSrc=readFileSync(process.env.AXE_PATH,'utf8');const base=process.env.BASE??'http://127.0.0.1:3101';
const b=await chromium.launch();let runs=0,bad=0;
async function run(p,l){await p.evaluate(axeSrc);const v=await p.evaluate(async()=>(await axe.run(document,{resultTypes:['violations']})).violations.map(v=>({id:v.id,impact:v.impact,t:v.nodes[0].target.join(' ').slice(0,70)})));runs++;bad+=v.filter(x=>['serious','critical'].includes(x.impact)).length;if(v.length)console.log(l,JSON.stringify(v));}
for(const scheme of ['light','dark'])for(const path of ['/sandbox','/studio'])for(const [w,h] of [[1440,900],[390,844]]){
 const c=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme});const p=await c.newPage();await p.goto(base+path);await p.waitForSelector('main[data-storage-ready="true"]');await p.waitForTimeout(300);
 const tag=`${path} ${scheme}@${w}`;await run(p,tag+' simple');
 await p.locator('#map-canvas svg [data-feature-id]').first().focus();await p.keyboard.press('Enter');await p.waitForTimeout(300);await run(p,tag+' simple+properties');
 await p.getByRole('tab',{name:/^Objects/}).click();await p.waitForTimeout(250);await run(p,tag+' simple+objects');
 if(w===1440){await p.getByRole('button',{name:'Collapse sidebar'}).click();await run(p,tag+' rail collapsed');await p.getByRole('button',{name:'Expand sidebar'}).click();}
 await p.getByRole('button',{name:'Advanced'}).click();await p.waitForTimeout(300);await run(p,tag+' advanced');
 if(w===1440){for(const n of ['Generate','Validate','History']){await p.getByRole('button',{name:new RegExp('^'+n)}).first().click();await p.waitForTimeout(250);await run(p,`${tag} ${n}`);}
  await p.getByRole('button',{name:'Export'}).click();await p.waitForTimeout(200);await run(p,tag+' export menu');}
 await c.close();}
console.log('axe runs',runs,'serious/critical',bad);await b.close();
