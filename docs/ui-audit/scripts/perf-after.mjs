import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
const require=createRequire('/home/hassan_amir/Projects/atlasforge/package.json');
const {chromium}=require('@playwright/test');
const S='/tmp/claude-1000/-home-hassan-amir-Projects-atlasforge/3c14011c-6702-43a0-804f-4b55118b6a7a/scratchpad/';
const out='/home/hassan_amir/Projects/atlasforge/docs/ui-audit/after/';
const base='http://127.0.0.1:3100';
const b=await chromium.launch();
const c=await b.newContext({viewport:{width:1440,height:900}});const p=await c.newPage();
p.on('dialog',d=>d.accept());
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(base+'/studio',{waitUntil:'load'});await p.waitForSelector('main[data-storage-ready="true"]');await p.waitForTimeout(800);
async function measure(label){
  const m=await p.evaluate(async()=>{
    const svg=document.querySelector('#map-canvas svg');const r=svg.getBoundingClientRect();
    const feats=svg.querySelectorAll('[data-feature-id]').length;const svgNodes=svg.querySelectorAll('*').length;
    const frames=[];let muts=0;const mo=new MutationObserver(l=>muts+=l.length);mo.observe(svg,{subtree:true,attributes:true,childList:true});
    for(let i=0;i<20;i++){const t=performance.now();svg.parentElement.dispatchEvent(new WheelEvent('wheel',{deltaY:i%2?-120:120,clientX:r.x+r.width/2,clientY:r.y+r.height/2,bubbles:true,cancelable:true}));await new Promise(res=>requestAnimationFrame(()=>res()));frames.push(performance.now()-t);}
    mo.disconnect();frames.sort((a,b)=>a-b);
    return {features:feats,domNodes:document.querySelectorAll('*').length,svgNodes,wheelMedianMs:+frames[10].toFixed(1),wheelP95Ms:+frames[18].toFixed(1),mutationsPer20Wheels:muts};
  });
  console.log(label,JSON.stringify(m));return m;
}
const res={};
// 500 via generator
await p.getByRole('button',{name:/Generate$/}).first().click();
await p.getByLabel(/Feature count/).fill('500');
let t=Date.now();await p.getByRole('button',{name:'Generate dataset'}).click();await p.getByRole('alertdialog').getByRole('button').last().click();
await p.waitForFunction(()=>document.querySelectorAll('#map-canvas svg [data-feature-id]').length>=500);
console.log('generate 500 ms',Date.now()-t);await p.waitForTimeout(400);
res.n500=await measure('500');await p.screenshot({path:out+'17-studio-500-features-after.png'});
// 2000 via import
await p.getByRole('button',{name:/Data$/}).first().click();
t=Date.now();
const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:/^Import$/}).first().click()]);
await fc.setFiles(S+'parcels2000.geojson');
await p.waitForFunction(()=>document.querySelectorAll('#map-canvas svg [data-feature-id]').length>=2000,null,{timeout:60000}).catch(()=>console.log('2000 import not rendered'));
console.log('import 2000 ms',Date.now()-t);await p.waitForTimeout(600);
res.n2000=await measure('2000');await p.screenshot({path:out+'18b-studio-2000-features-after.png'});
// drag with 2000
const loc=p.locator('#map-canvas svg [data-feature-id]').nth(1000);const box=await loc.boundingBox();
t=Date.now();await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();for(let i=1;i<=20;i++)await p.mouse.move(box.x+box.width/2+i*3,box.y+box.height/2+i*2);const tDrag=Date.now()-t;await p.mouse.up();await p.waitForTimeout(100);console.log('drag 20 moves ms',tDrag,'total incl commit',Date.now()-t);
// tray open w/ 2000 rows
t=Date.now();await p.getByRole('tab',{name:/^Objects|^Attributes/}).first().click();await p.waitForTimeout(100);console.log('open Objects tray (2000 rows) ms',Date.now()-t,'rows',await p.locator('section[aria-label="Dataset inspection"] tbody tr').count());
// panel toggle
t=Date.now();await p.getByRole('button',{name:/Hide panel/}).click();await p.waitForTimeout(50);console.log('hide panel ms',Date.now()-t);
// QA
console.log('errors',errs);
writeFileSync(out+'../perf-after.json',JSON.stringify(res,null,2));
await b.close();
