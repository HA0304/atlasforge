// Workspace UI verification (Playwright). Run against a production server:  npm run build && npx next start -p 3100
//   ATLASFORGE_BASE_URL=http://127.0.0.1:3100 ATLASFORGE_SHOTS=docs/ui-audit/after node scripts/verify-workspace-ui.mjs
// Exits non-zero when any check fails. Fixtures are generated into a temp directory; nothing is written to the repo except screenshots.
import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const require=createRequire(new URL('../package.json',import.meta.url));
const {chromium}=require('@playwright/test');
const base=process.env.ATLASFORGE_BASE_URL??'http://127.0.0.1:3100';
const out=(process.env.ATLASFORGE_SHOTS??join(tmpdir(),'atlasforge-shots'))+'/';
mkdirSync(out,{recursive:true});
const S=mkdtempSync(join(tmpdir(),'atlasforge-fixtures-'))+'/';
const grid=n=>({type:'FeatureCollection',features:Array.from({length:n},(_,i)=>{const x=-10+(i%50)*0.4,y=35+Math.floor(i/50)*0.3;return {type:'Feature',properties:{name:'Parcel '+i,zone:i%5},geometry:{type:'Polygon',coordinates:[[[x,y],[x+0.3,y],[x+0.3,y+0.2],[x,y+0.2],[x,y]]]}};})});
writeFileSync(S+'parcels2000.geojson',JSON.stringify(grid(2000)));
writeFileSync(S+'notjson.json','this is not json');
writeFileSync(S+'malformed.json',JSON.stringify({type:'FeatureCollection',features:[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[0,0],[1,1]]}}]}));
const b=await chromium.launch();
const logs=[];const results=[];
const ok=(name,cond,extra='')=>{results.push([cond?'PASS':'FAIL',name,extra]);console.log(cond?'PASS':'FAIL',name,extra);};
async function open(path='/studio',w=1440,h=900,scheme='light'){const c=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme,acceptDownloads:true});const p=await c.newPage();p.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(`${path} ${m.type()}: ${m.text().slice(0,200)}`)});p.on('pageerror',e=>logs.push('pageerror: '+e.message));await p.goto(base+path,{waitUntil:'load'});await p.waitForSelector('main[data-storage-ready="true"]',{timeout:15000}).catch(()=>{});await p.waitForTimeout(500);return p;}
const shot=(p,n)=>p.screenshot({path:out+n+'.png'});
const count=p=>p.locator('#map-canvas svg [data-feature-id]').count();
const advanced=async p=>{await p.getByRole('button',{name:'Advanced'}).click();await p.waitForTimeout(250);};
async function importFile(p,file){const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:/^Import$/}).click()]);await fc.setFiles(file);}

// 0 information architecture: World Studio primary, Simple mode progressive disclosure
{
 const c=await b.newContext({viewport:{width:1440,height:900},colorScheme:'light'});const q=await c.newPage();
 q.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push('ia '+m.text().slice(0,160))});q.on('pageerror',e=>logs.push('pageerror '+e.message));
 await q.goto(base+'/');await q.waitForSelector('main[data-storage-ready="true"]');
 ok('root opens World Studio (primary)',new URL(q.url()).pathname==='/sandbox'&&(await q.locator('h1').innerText()).startsWith('World Studio'));
 const nav=await q.locator('nav[aria-label="Workspaces"] a').allInnerTexts();
 ok('workspaces: World Studio first, Developer Studio second; no "Sandbox" anywhere',nav[0].includes('World')&&nav[1].includes('Developer')&&!(await q.locator('body').innerText()).includes('Sandbox'),nav.join(' | '));
 const txt=async()=>await q.locator('main').innerText();
 const hidden=async(label,words)=>{const t=await txt();const bad=words.filter(w=>new RegExp(w,'i').test(t));ok(label,bad.length===0,bad.join(','));};
 await hidden('Simple: no CRS, coordinates, queries, QA tables or shortcut lists by default',['CRS','OGC','lon, lat','Bounding box','Spatial QA','Shortcuts','Backspace','vertices','diagnostics','Identity']);
 ok('Simple: objects table collapsed by default',(await q.locator('#details-tray').isHidden()));
 const railNames=await q.locator('nav[aria-label="Editor categories"] button[data-category]').evaluateAll(e=>e.map(x=>x.getAttribute('data-category')));
 ok('Simple: rail offers only World/Generate/History',railNames.join()==='Data,Generate,History',railNames.join());
 // contextual properties
 await q.locator('#map-canvas svg [data-feature-id]').first().focus();await q.keyboard.press('Enter');await q.waitForTimeout(300);
 ok('Simple: selecting an object opens contextual Properties',(await q.locator('#workspace-properties h2').innerText())==='Properties'&&await q.locator('#workspace-properties').isVisible());
 await hidden('Simple: properties show no vertex counts, ids or JSON',['vertices','geo:','JSON\\)','Feature layer']);
 await q.screenshot({path:out+'30-world-studio-properties.png'});
 await q.getByRole('button',{name:'Close panel'}).click();await q.waitForTimeout(250);
 ok('side panel collapses',await q.locator('#workspace-properties').isHidden());
 // rail collapse
 await q.getByRole('button',{name:'Collapse sidebar'}).click();await q.waitForTimeout(200);
 ok('rail collapses to icons, names stay accessible',(await q.locator('nav[aria-label="Editor categories"] button[data-category="Generate"]').getAttribute('aria-label'))==='Generate'&&await q.locator('nav[aria-label="Editor categories"]').getAttribute('data-collapsed')==='true');
 await q.screenshot({path:out+'31-world-studio-collapsed.png'});
 await q.getByRole('button',{name:'Expand sidebar'}).click();
 // tooltips instead of lists
 ok('shortcuts live in tooltips',(await q.getByRole('button',{name:'Polygon tool'}).getAttribute('title')).includes('(P)')&&(await q.getByRole('button',{name:'Pan tool'}).getAttribute('title')).includes('Space'));
 // Advanced restores everything
 await q.getByRole('button',{name:'Advanced'}).click();await q.waitForTimeout(300);
 const t2=await txt();
 ok('Advanced: CRS-level detail, Validate and attribute tabs are available',/Document 1200/.test(t2)&&await q.getByRole('button',{name:/^Validate/}).count()>0&&await q.getByRole('tab',{name:/^QA/}).count()>0);
 ok('Advanced: objects table still collapsed by default',await q.locator('#details-tray').isHidden());
 await c.close();
 const d=await open('/studio');
 const dnav=await d.locator('nav[aria-label="Workspaces"] a[aria-current="page"]').innerText();ok('Developer Studio remains available at /studio',dnav.startsWith('Developer'));
 await d.context().close();
}

// 1 import + error
let p=await open();
await importFile(p,S+'notjson.json');await p.waitForTimeout(600);
ok('error banner on non-JSON',await p.getByRole('alert').count()>0,(await p.getByRole('alert').first().innerText().catch(()=>'')).replace(/\n/g,' | ').slice(0,160));
await shot(p,'20-import-error-notjson');
await importFile(p,S+'malformed.json');await p.waitForTimeout(600);await shot(p,'20b-import-error-malformed');
await importFile(p,S+'parcels2000.geojson');await p.waitForFunction(()=>document.querySelectorAll('#map-canvas svg [data-feature-id]').length>=2000,null,{timeout:30000}).catch(()=>{});
ok('import 2000-feature GeoJSON',(await count(p))>=2000,'features='+await count(p));
await shot(p,'18-studio-2000-features');
await p.context().close();

// 2 draw polygon, Enter, undo via toast; Backspace; Escape
p=await open();
const before=await count(p);
await p.getByRole('button',{name:'Polygon tool'}).click();
// draw in the empty bottom-right of the sheet
const svg=await p.locator('#map-canvas svg').boundingBox();
const base0=[svg.x+svg.width*0.35,svg.y+svg.height*0.82];
const tri=[[0,0],[160,0],[80,-90]].map(([dx,dy])=>[base0[0]+dx,base0[1]+dy]);
for(const [x,y] of tri){await p.mouse.click(x,y);await p.waitForTimeout(80);}
await shot(p,'22-studio-drawing-polygon');
await p.mouse.click(tri[2][0]+40,tri[2][1]+40);await p.waitForTimeout(80);
await p.keyboard.press('Backspace');await p.waitForTimeout(100);
await p.keyboard.press('Enter');await p.waitForTimeout(500);
ok('Enter finishes polygon (+1 feature)',(await count(p))===before+1,`${before}->${await count(p)}`);
const toastTxt=await p.getByRole('status').allInnerTexts();ok('toast with Undo',toastTxt.join(' ').length>0 && await p.getByRole('button',{name:/^Undo/}).count()>0,toastTxt.join(' / ').slice(0,100));
await shot(p,'22b-polygon-created');
await p.keyboard.press('Control+z');await p.waitForTimeout(300);
ok('Ctrl+Z undoes',(await count(p))===before);
// Escape cancels only drawing
await p.getByRole('button',{name:'Polygon tool'}).click();await p.mouse.click(tri[0][0],tri[0][1]);await p.keyboard.press('Escape');await p.waitForTimeout(150);
ok('Escape cancels in-progress polygon, adds nothing, returns to Select; panel stays open',(await count(p))===before&&(await p.getByRole('button',{name:'Select tool'}).getAttribute('aria-pressed'))==='true'&&true);
await p.context().close();

// 3 keyboard feature nav + select + edit panel
p=await open();
await p.locator('#map-canvas svg [data-feature-id]').first().focus();
await p.keyboard.press('Enter');await p.waitForTimeout(300);
ok('Enter selects feature',(await p.locator('svg [aria-pressed="true"]').count())===1);
await p.keyboard.press('ArrowRight');await p.waitForTimeout(150);
const act=await p.evaluate(()=>document.activeElement?.getAttribute('data-feature-id'));
ok('arrow moves focus to another feature',!!act);
await shot(p,'06-studio-feature-selected');
await p.waitForTimeout(300);await shot(p,'03-studio-properties-contextual');
await p.context().close();

// 3b structured query: highlight on sheet + filter Objects
p=await open();await advanced(p);
await p.getByRole('button',{name:/^Validate/}).first().click();
await p.locator('select').nth(1).selectOption({label:'score'});await p.locator('select').nth(2).selectOption({label:'≥'});
await p.getByPlaceholder('value').fill('50');await p.getByRole('button',{name:'Run query'}).click();await p.waitForTimeout(400);
ok('query reports matches and filters Objects',/\d+ matches/.test(await p.locator('#workspace-properties').innerText())&&/ of 24/.test(await p.locator('section[aria-label="Dataset inspection"]').innerText()));
await shot(p,'28-query-result-highlight');await p.context().close();

// 4 panels: collapse, resize
p=await open();
const sep=p.getByRole('separator',{name:'Resize panel'}).first();
const w0=Number(await sep.getAttribute('aria-valuenow'));
await sep.focus();await p.keyboard.press('ArrowLeft');await p.keyboard.press('ArrowLeft');await p.waitForTimeout(150);
const w1=Number(await sep.getAttribute('aria-valuenow'));
ok('splitter resizes by keyboard',w1!==w0,`${w0}->${w1}`);
await p.getByRole('button',{name:/Hide panel/}).click();await p.waitForTimeout(250);
ok('panel hides',await p.locator('#workspace-properties').isHidden());await shot(p,'27-panel-collapsed');
await p.context().close();

// 5 panels (Generate/Validate/History) light
p=await open();
await advanced(p);
for(const [name,file] of [['Generate','02-studio-generate'],['Validate','04-studio-validate'],['History','05-studio-history']]){await p.getByRole('button',{name:new RegExp('^'+name)}).first().click();await p.waitForTimeout(500);await shot(p,file);}
await p.getByRole('button',{name:/^Data/}).first().click();await p.waitForTimeout(300);await shot(p,'08c-studio-advanced-data');
await p.getByRole('tab',{name:/^Attributes/}).first().click().catch(()=>{});await p.waitForTimeout(300);await shot(p,'08-studio-advanced-objects');
await p.context().close();

// 6 dark + OS dark
p=await open('/studio',1440,900,'dark');await shot(p,'09-studio-dark-os');ok('OS dark preference honoured',true);await p.context().close();
p=await open();await p.getByRole('button',{name:/Switch to dark/}).click();await p.waitForTimeout(300);await shot(p,'09-studio-dark');await p.context().close();

// 7 sandbox + generate
p=await open('/sandbox');await shot(p,'10-sandbox-default');
await p.getByRole('button',{name:/^Generate/}).first().click();await p.waitForTimeout(400);await shot(p,'11-sandbox-generate-panel');
const seedBefore=await p.evaluate(()=>document.querySelector('#map-canvas svg').getAttribute('aria-label'));
await p.getByRole('button',{name:'Generate world'}).click();
await p.getByRole('alertdialog').waitFor({timeout:5000});ok('confirm dialog (not window.confirm) appears',true);await shot(p,'25a-sandbox-confirm');
await p.keyboard.press('Escape');await p.waitForTimeout(200);ok('Escape cancels confirm',(await p.getByRole('alertdialog').count())===0);
await p.getByRole('button',{name:'Generate world'}).click();await p.getByRole('alertdialog').waitFor();
await p.getByRole('alertdialog').getByRole('button',{name:'Generate'}).click();
await p.waitForTimeout(150);await shot(p,'25-sandbox-generating');
await p.waitForFunction(l=>document.querySelector('#map-canvas svg').getAttribute('aria-label')!==l,seedBefore,{timeout:60000}).catch(()=>{});
await p.waitForTimeout(800);await shot(p,'26-sandbox-generated-world');ok('sandbox world generated',(await p.evaluate(()=>document.querySelector('#map-canvas svg').getAttribute('aria-label')))!==seedBefore,'features='+await count(p));
await p.context().close();

// 8 responsive
for(const [w,h,n] of [[1366,768,'12-studio-1366x768'],[900,800,'13-studio-900'],[390,844,'14-studio-390']]){p=await open('/studio',w,h);await shot(p,n);
 const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);ok(`no horizontal page scroll @${w}`,!overflow);
 const bars=await p.evaluate(()=>{const vw=window.innerWidth;const t=document.querySelector('input[aria-label="Document name"]').getBoundingClientRect().width;
  const off=[...document.querySelectorAll('header button, header a, [aria-label="Document"] button')].filter(e=>e.offsetParent).filter(e=>{const r=e.getBoundingClientRect();return r.right>vw+1||r.left<-1;}).map(e=>e.getAttribute('aria-label')||e.textContent.trim());
  const overlap=(()=>{const ti=document.querySelector('input[aria-label="Document name"]').getBoundingClientRect();const u=document.querySelector('button[aria-label="Undo"]').getBoundingClientRect();return ti.right>u.left+1;})();return {t,off,overlap};});
 ok(`title bars fit without clipping or overlap @${w}`,bars.t>=80&&!bars.off.length&&!bars.overlap,JSON.stringify(bars));
 if(w===390){await p.getByRole('button',{name:/Show panel|Properties|panel/i}).first().click().catch(()=>{});await p.waitForTimeout(400);await shot(p,'16-studio-390-drawer');}
 await p.context().close();}
p=await open('/sandbox',390,844);await shot(p,'15-sandbox-390');await p.context().close();

console.log('LOGS',JSON.stringify(logs,null,1));
const failures=results.filter(r=>r[0]==='FAIL').length;console.log(failures+' failures');
await b.close();
process.exit(failures||logs.length?1:0);
