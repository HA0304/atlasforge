// Rendering cost of Survey Sheet vs Meridian Glass with identical data and interactions.
// Wheel zoom frames over the map (glass panels must re-blur what changes beneath them), 3 runs each, median of runs reported.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
const require=createRequire(new URL('../../../package.json',import.meta.url));
const {chromium}=require('@playwright/test');
const here=fileURLToPath(new URL('.',import.meta.url));
const base=process.env.BASE??'http://127.0.0.1:3101';
const tmp=mkdtempSync(join(tmpdir(),'af-perf-'));
const grid={type:'FeatureCollection',features:Array.from({length:2000},(_,i)=>{const x=-10+(i%50)*0.4,y=35+Math.floor(i/50)*0.3;return {type:'Feature',id:'p'+i,properties:{name:'Parcel '+i},geometry:{type:'Polygon',coordinates:[[[x,y],[x+0.3,y],[x+0.3,y+0.2],[x,y+0.2],[x,y]]]}};})};
writeFileSync(join(tmp,'grid2000.geojson'),JSON.stringify(grid));
const b=await chromium.launch();
async function wheel(p){return p.evaluate(async()=>{const svg=document.querySelector('#map-canvas svg');const r=svg.getBoundingClientRect();const frames=[];
 for(let i=0;i<30;i++){const t=performance.now();svg.parentElement.dispatchEvent(new WheelEvent('wheel',{deltaY:i%2?-120:120,clientX:r.x+r.width/2,clientY:r.y+r.height/2,bubbles:true,cancelable:true}));await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));frames.push(performance.now()-t);}
 frames.sort((a,b)=>a-b);return {median:+frames[15].toFixed(1),p95:+frames[28].toFixed(1)};});}
async function scenario(path,file,query){const c=await b.newContext({viewport:{width:1440,height:900},colorScheme:'dark'});const p=await c.newPage();await p.goto(base+path);await p.waitForSelector('main[data-storage-ready="true"]');
 const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:/^Import$/}).click()]);await fc.setFiles(file);
 await p.waitForFunction(()=>document.querySelectorAll('#map-canvas svg [data-feature-id]').length>200,null,{timeout:30000});await p.waitForTimeout(500);
 if(query){await p.getByRole('button',{name:/^Validate/}).first().click();await p.locator('select').nth(1).selectOption({label:'pop_est'});await p.locator('select').nth(2).selectOption({label:'≥'});await p.getByPlaceholder('value').fill('5000000');await p.getByRole('button',{name:'Run query'}).click();await p.waitForTimeout(400);}
 const w=await wheel(p);
 let t=performance.now();await p.getByRole('button',{name:/Hide panel/}).click();await p.waitForFunction(()=>document.getElementById('workspace-properties')?.hidden);await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const hide=+(performance.now()-t).toFixed(0);
 await c.close();return {...w,hidePanelMs:hide};}
const med=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
const res={environment:'headless Chromium (Playwright 1.65), software rendering, WSL2, 1440x900 dark, production build',results:{}};
for(const [skin,path] of [['sheet','/design-preview'],['aero','/design-preview/aero']])
 for(const [label,file,q] of [['europe-218',here+'europe-ne50m.geojson',false],['europe-218+query-highlight',here+'europe-ne50m.geojson',true],['grid-2000',join(tmp,'grid2000.geojson'),false]]){
  const runs=[];for(let i=0;i<3;i++)runs.push(await scenario(path,file,q));
  const r={wheelMedianMs:med(runs.map(x=>x.median)),wheelP95Ms:med(runs.map(x=>x.p95)),hidePanelMs:med(runs.map(x=>x.hidePanelMs))};
  res.results[`${skin}/${label}`]=r;console.log(skin,label,JSON.stringify(r));}
writeFileSync(here+'perf-compare.json',JSON.stringify(res,null,2));await b.close();
