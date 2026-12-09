import {createRequire} from 'node:module';
const require=createRequire('/home/hassan_amir/Projects/atlasforge/package.json');
const {chromium}=require('@playwright/test');
const S='/tmp/claude-1000/-home-hassan-amir-Projects-atlasforge/3c14011c-6702-43a0-804f-4b55118b6a7a/scratchpad/';
const out='/home/hassan_amir/Projects/atlasforge/docs/ui-audit/before/';
const base='http://127.0.0.1:3100';
const b=await chromium.launch();
async function open(path,w=1440,h=900){const c=await b.newContext({viewport:{width:w,height:h}});const p=await c.newPage();p.on('dialog',d=>{console.log('  DIALOG:',d.type(),d.message().slice(0,100));d.accept()});await p.goto(base+path,{waitUntil:'networkidle'});await p.waitForTimeout(700);return p;}
const shot=(p,n)=>p.screenshot({path:out+n+'.png'});
const txt=async(p,sel)=>(await p.locator(sel).first().innerText().catch(()=>'')).replace(/\n+/g,' | ').slice(0,400);
let p=await open('/studio');
// blank dataset (empty state)
await p.getByRole('button',{name:'New blank dataset'}).click();await p.waitForTimeout(500);await shot(p,'19-studio-blank-dataset');
console.log('BLANK status:',await txt(p,'footer'),'| header:',await txt(p,'h1'));
console.log('BLANK map text:',await txt(p,'section[aria-label="Map workspace"]'));
// malformed imports
for(const [f,n] of [['malformed.json','20-import-error-linestring'],['notjson.json','21-import-error-notjson']]){
  const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:/^Import/}).first().click()]);await fc.setFiles(S+f);await p.waitForTimeout(600);await shot(p,n);
  console.log('IMPORT',f,'footer:',await txt(p,'footer'),'| QA tray:',await txt(p,'section[aria-label="Dataset inspection"]'));
}
await p.context().close();
// draw polygon flow
p=await open('/studio');
await p.getByRole('button',{name:/Edit$/}).first().click();await p.getByRole('button',{name:'Polygon'}).click();
const svg=await p.locator('svg[role=img]').boundingBox();
for(const [dx,dy] of [[.1,.1],[.2,.1],[.2,.2]])await p.mouse.click(svg.x+svg.width*dx,svg.y+svg.height*dy);
await p.waitForTimeout(300);await shot(p,'22-studio-drawing-polygon');
console.log('DRAW toolbar:',await txt(p,'[class*=mapToolbar]'));
await p.keyboard.press('Enter');await p.waitForTimeout(300);
console.log('AFTER DRAW footer:',await txt(p,'footer'),'| features meta:',await txt(p,'[class*=mapMeta]'));
// Escape behaviour: does it close the panel?
const before=await p.getByRole('button',{name:/panel/i}).first().innerText();await p.keyboard.press('Escape');await p.waitForTimeout(200);
console.log('ESC: panel toggle label before/after',before,'/',await p.getByRole('button',{name:/panel/i}).first().innerText());
await p.context().close();
// self-intersecting draw -> error
p=await open('/studio');
await p.getByRole('button',{name:/Edit$/}).first().click();await p.getByRole('button',{name:'Polygon'}).click();
const s2=await p.locator('svg[role=img]').boundingBox();
for(const [dx,dy] of [[.1,.1],[.3,.3],[.3,.1],[.1,.3]])await p.mouse.click(s2.x+s2.width*dx,s2.y+s2.height*dy);
await p.keyboard.press('Enter');await p.waitForTimeout(400);await shot(p,'23-studio-invalid-polygon-error');
console.log('BOWTIE footer:',await txt(p,'footer'),'| tray:',await txt(p,'section[aria-label="Dataset inspection"]'));
await p.context().close();
// History/cloud unauthenticated
p=await open('/studio');
await p.getByRole('button',{name:/History$/}).first().click();await p.getByRole('button',{name:/Open cloud history/}).click();await p.waitForTimeout(1200);await shot(p,'24-studio-cloud-history-guest');
console.log('CLOUD:',await txt(p,'section[aria-label="Dataset inspection"]'));
await p.context().close();
// sandbox generate world
p=await open('/sandbox');
await p.getByRole('button',{name:/Generate$/}).first().click();
let t=Date.now();await p.getByRole('button',{name:'Generate world'}).click();
await p.waitForTimeout(150);await shot(p,'25-sandbox-generating');
console.log('GEN progress text:',await txt(p,'[class*=sidebar]'));
await p.waitForFunction(()=>document.querySelectorAll('svg[role=img] [data-feature-id]').length>6,null,{timeout:60000}).catch(()=>console.log('gen timeout'));
console.log('sandbox generate ms',Date.now()-t);await p.waitForTimeout(500);await shot(p,'26-sandbox-generated-world');
console.log('after gen features:',await txt(p,'[class*=mapMeta]'),'footer',await txt(p,'footer'));
await p.getByRole('button',{name:/Describe a world|Generate from prompt/}).first().click().catch(()=>{});
await p.context().close();
await b.close();
