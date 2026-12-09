import {createRequire} from 'node:module';
const require=createRequire('/home/hassan_amir/Projects/atlasforge/package.json');
const {chromium}=require('@playwright/test');
const out='/home/hassan_amir/Projects/atlasforge/docs/ui-audit/before/';
const base='http://127.0.0.1:3100';
const b=await chromium.launch();
const logs=[];
async function open(path,w=1440,h=900,scheme='light'){const c=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme});const p=await c.newPage();p.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(`${path} ${m.type()}: ${m.text().slice(0,200)}`)});p.on('pageerror',e=>logs.push('pageerror: '+e.message));await p.goto(base+path,{waitUntil:'networkidle'});await p.waitForTimeout(800);return p;}
const side=p=>p.locator('aside, [class*=sidebar]').first().innerText().catch(()=>'(none)');
const shot=(p,n)=>p.screenshot({path:out+n+'.png'});
// STUDIO flows
let p=await open('/studio');
for(const [cat,n] of [['Generate','02-studio-generate'],['Edit','03-studio-edit-empty'],['Validate','04-studio-validate'],['History','05-studio-history']]){
  await p.getByRole('button',{name:new RegExp(cat+'$')}).first().click();await p.waitForTimeout(400);await shot(p,n);
  console.log('=== STUDIO',cat,'\n',(await side(p)).replace(/\n+/g,' | ').slice(0,700));
}
// select a feature
await p.getByRole('button',{name:/Data$/}).first().click();
await p.locator('svg [aria-label]').nth(3).click({force:true}).catch(e=>console.log('click fail',e.message.slice(0,80)));
await p.waitForTimeout(400);await shot(p,'06-studio-feature-selected');
console.log('=== STUDIO selected\n',(await side(p)).replace(/\n+/g,' | ').slice(0,900));
await p.context().close();
p=await open('/studio');
await p.getByRole('button',{name:'Objects'}).click();await p.waitForTimeout(300);await shot(p,'07-studio-tray-objects');
console.log('=== TRAY objects\n',(await p.locator('section[aria-label="Dataset inspection"]').innerText()).replace(/\n+/g,' | ').slice(0,500));
await p.getByRole('button',{name:'Advanced'}).click();await p.waitForTimeout(400);await shot(p,'08-studio-advanced-objects');
await p.getByRole('button',{name:/Edit$/}).first().click();await p.locator('svg [aria-label]').nth(3).click({force:true});await p.waitForTimeout(300);await shot(p,'08b-studio-advanced-edit');
console.log('=== STUDIO adv edit\n',(await side(p)).replace(/\n+/g,' | ').slice(0,1500));
await p.getByRole('button',{name:/Data$/}).first().click();await p.waitForTimeout(300);await shot(p,'08c-studio-advanced-data');
console.log('=== STUDIO adv data\n',(await side(p)).replace(/\n+/g,' | ').slice(0,1500));
await p.context().close();
// dark
p=await open('/studio',1440,900);
await p.getByRole('button',{name:/Switch to dark/}).click();await p.waitForTimeout(600);await shot(p,'09-studio-dark');
await p.context().close();
// SANDBOX
p=await open('/sandbox');await shot(p,'10-sandbox-default');
console.log('=== SANDBOX\n',(await side(p)).replace(/\n+/g,' | ').slice(0,700));
await p.getByRole('button',{name:/Generate$/}).first().click();await p.waitForTimeout(400);await shot(p,'11-sandbox-generate-panel');
console.log('=== SANDBOX gen\n',(await side(p)).replace(/\n+/g,' | ').slice(0,1200));
await p.context().close();
console.log('LOGS',logs.join('\n'));
await b.close();
