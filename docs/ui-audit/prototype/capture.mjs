// Captures the visual-identity comparison: Survey Sheet (/design-preview) vs Meridian Glass (/design-preview/aero).
// Real components, real import of the Natural Earth fixture through the Import button. Usage: BASE=http://127.0.0.1:3101 node capture.mjs
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../../package.json',import.meta.url));
const {chromium}=require('@playwright/test');
const here=fileURLToPath(new URL('.',import.meta.url));
const base=process.env.BASE??'http://127.0.0.1:3101';
const b=await chromium.launch();const logs=[];
async function open(path,scheme,w=1440,h=900){const c=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme});const p=await c.newPage();
 p.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(`${path} ${m.text().slice(0,160)}`)});p.on('pageerror',e=>logs.push('pageerror '+e.message));
 await p.goto(base+path);await p.waitForSelector('main[data-storage-ready="true"]');
 const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:/^Import$/}).click()]);await fc.setFiles(here+'europe-ne50m.geojson');
 await p.waitForFunction(()=>document.querySelectorAll('#map-canvas svg [data-feature-id]').length>200);await p.waitForTimeout(600);return p;}
for(const [skin,path] of [['sheet','/design-preview'],['aero','/design-preview/aero']]) for(const scheme of ['dark','light']){
 let p=await open(path,scheme);
 await p.getByRole('button',{name:'Dismiss'}).click().catch(()=>{});
 await p.screenshot({path:`${here}shots/${skin}-${scheme}-1-imported.png`});
 await p.getByRole('tab',{name:/^Objects/}).click();await p.getByLabel('Filter features').fill('Germany');await p.waitForTimeout(250);
 await p.locator('section[aria-label="Dataset inspection"] tbody tr button').first().click();await p.waitForTimeout(500);
 await p.getByRole('button',{name:/^Edit/}).first().click();await p.waitForTimeout(400);
 await p.screenshot({path:`${here}shots/${skin}-${scheme}-2-selected.png`});
 await p.getByRole('button',{name:/^Validate/}).first().click();
 await p.locator('select').nth(1).selectOption({label:'pop_est'});await p.locator('select').nth(2).selectOption({label:'≥'});
 await p.getByPlaceholder('value').fill('20000000');await p.getByRole('button',{name:'Run query'}).click();await p.waitForTimeout(500);
 await p.screenshot({path:`${here}shots/${skin}-${scheme}-3-query.png`});
 await p.context().close();
}
for(const [skin,path] of [['sheet','/design-preview'],['aero','/design-preview/aero']]){const p=await open(path,'dark',390,844);await p.screenshot({path:`${here}shots/${skin}-dark-390.png`});await p.context().close();}
console.log('LOGS',JSON.stringify(logs));await b.close();
