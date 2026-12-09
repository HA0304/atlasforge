import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
const require=createRequire('/home/hassan_amir/Projects/atlasforge/package.json');
const {chromium}=require('@playwright/test');
const axeSrc=readFileSync('/tmp/claude-1000/-home-hassan-amir-Projects-atlasforge/3c14011c-6702-43a0-804f-4b55118b6a7a/scratchpad/axe/node_modules/axe-core/axe.min.js','utf8');
const out='/home/hassan_amir/Projects/atlasforge/docs/ui-audit/before/';
const base='http://127.0.0.1:3100';
const b=await chromium.launch();
const logs=[];
async function open(path,w=1440,h=900,scheme='light'){const c=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme,hasTouch:w<500});const p=await c.newPage();p.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(`${path} ${m.type()}: ${m.text().slice(0,200)}`)});p.on('pageerror',e=>logs.push('pageerror: '+e.message));await p.goto(base+path,{waitUntil:'networkidle'});await p.waitForTimeout(800);return p;}
const shot=(p,n)=>p.screenshot({path:out+n+'.png'});
async function axe(p,label){await p.evaluate(axeSrc);const r=await p.evaluate(async()=>{const r=await axe.run(document,{resultTypes:['violations']});return r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,help:v.help,sample:v.nodes[0].target.join(' ').slice(0,80)}))});console.log('AXE',label,JSON.stringify(r,null,1));}
// a11y on key states
let p=await open('/studio');await axe(p,'studio-simple-light');
await p.getByRole('button',{name:/Switch to dark/}).click();await p.waitForTimeout(500);await axe(p,'studio-simple-dark');
await p.getByRole('button',{name:'Advanced'}).click();await p.getByRole('button',{name:/Edit$/}).first().click();await p.locator('svg [aria-label]').nth(3).click({force:true});await axe(p,'studio-advanced-dark-edit');
await p.context().close();
p=await open('/sandbox');await axe(p,'sandbox-light');await p.context().close();
// keyboard tab order
p=await open('/studio');
const order=[];for(let i=0;i<30;i++){await p.keyboard.press('Tab');order.push(await p.evaluate(()=>{const e=document.activeElement;return (e.getAttribute('aria-label')||e.innerText||e.tagName).trim().replace(/\n/g,' ').slice(0,25)+'<'+e.tagName+(e.closest('svg')?'/svg':'')+'>'}));}
console.log('TAB ORDER',order.join(' → '));
console.log('svg tabbables', await p.evaluate(()=>document.querySelectorAll('svg [tabindex]').length), 'svg role=button', await p.evaluate(()=>document.querySelectorAll('svg [role=button]').length));
await p.context().close();
// responsive
for(const [w,h,n] of [[1366,768,'12-studio-1366x768'],[900,800,'13-studio-900'],[390,844,'14-studio-390'],[390,844,'15-sandbox-390']]){
  p=await open(n.includes('sandbox')?'/sandbox':'/studio',w,h);await shot(p,n);
  const m=await p.evaluate(()=>({scrollW:document.documentElement.scrollWidth,vw:innerWidth,small:[...document.querySelectorAll('button,a,input,select')].filter(e=>e.offsetParent&&(e.getBoundingClientRect().height<44||e.getBoundingClientRect().width<44)).length,canvasW:Math.round(document.querySelector('svg')?.getBoundingClientRect().width||0),canvasH:Math.round(document.querySelector('svg')?.getBoundingClientRect().height||0)}));
  console.log('RESP',n,JSON.stringify(m));await p.context().close();
}
// mobile with drawer open
p=await open('/studio',390,844);await p.getByRole('button',{name:/Edit$/}).first().click();await p.waitForTimeout(300);await shot(p,'16-studio-390-drawer');await p.context().close();
console.log('LOGS',logs.join('\n'));
await b.close();
