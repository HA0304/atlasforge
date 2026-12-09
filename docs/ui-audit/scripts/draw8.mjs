import {createRequire} from 'node:module';
const require=createRequire('/home/hassan_amir/Projects/atlasforge/package.json');
const {chromium}=require('@playwright/test');
const out='/home/hassan_amir/Projects/atlasforge/docs/ui-audit/before/';
const b=await chromium.launch();
const c=await b.newContext({viewport:{width:1440,height:900}});const p=await c.newPage();
await p.goto('http://127.0.0.1:3100/studio',{waitUntil:'networkidle'});await p.waitForTimeout(700);
const tb=()=>p.locator('[class*=mapToolbar]').first().innerText().then(s=>s.split('\n')[0]);
const foot=()=>p.locator('footer').innerText().then(s=>s.split('\n')[0]);
const meta=()=>p.locator('[class*=mapMeta]').first().innerText().then(s=>s.split('\n')[0]);
await p.getByRole('button',{name:/Edit$/}).first().click();await p.getByRole('button',{name:'Polygon',exact:true}).click();
for(const [x,y] of [[900,300],[980,300],[980,340],[900,340]]){await p.mouse.click(x,y);await p.waitForTimeout(200);}
console.log('valid draw:',await tb());await p.screenshot({path:out+'22-studio-drawing-polygon.png'});
console.log('focus:',await p.evaluate(()=>document.activeElement.tagName+'.'+(document.activeElement.getAttribute('aria-label')||'')));await p.getByRole('button',{name:'Finish polygon'}).click();await p.waitForTimeout(400);console.log('after Finish btn:',await meta(),'|',await foot());
await p.getByRole('button',{name:'Polygon',exact:true}).click();
for(const [x,y] of [[900,450],[980,500],[980,450],[900,500]]){await p.mouse.click(x,y);await p.waitForTimeout(200);}
await p.getByRole('button',{name:'Finish polygon'}).click();await p.waitForTimeout(500);await p.screenshot({path:out+'23-studio-invalid-polygon-error.png'});
console.log('bowtie:',await meta(),'|',await foot(),'| tray:',await p.locator('section[aria-label="Dataset inspection"]').innerText().then(s=>s.replace(/\n+/g,' | ').slice(0,250)));
await b.close();
