import {environment,summary,save} from '../benchmarks/common.mjs';
// No browser library required. Start Chromium with --remote-debugging-port=9222.
// Release screenshots are captured from actual components after transitions settle.
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const endpoint = process.env.ATLASFORGE_CDP_URL ?? 'http://127.0.0.1:9222';
const origin = new URL(process.env.ATLASFORGE_PREVIEW_URL ?? 'http://127.0.0.1:3000').origin;
const output = process.env.ATLASFORGE_SCREENSHOTS ?? '/tmp/atlasforge-refinements';
await mkdir(output, { recursive: true });
const browser = await (await fetch(`${endpoint}/json/version`)).json();
const socket = new WebSocket(browser.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let pageSession;
let serial = 0;
const waiting = new Map(), errors = [];
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if(message.method==='Page.javascriptDialogOpening')void send('Page.handleJavaScriptDialog',{accept:true});
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  if (message.id) {
    const pending = waiting.get(message.id); waiting.delete(message.id);
    if (message.error) pending.reject(new Error(message.error.message)); else pending.resolve(message.result);
  }
};
function send(method, params = {}, root = false) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, ...(!root && pageSession ? {sessionId:pageSession} : {}) }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
async function settle() { await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'); }
async function clickText(text) {
  const found = await evaluate(`(() => { const button=[...document.querySelectorAll('button')].find(b=>b.dataset.category===${JSON.stringify(text)} || b.textContent.trim()===${JSON.stringify(text)});if(!button)return false;button.click();return true;})()`);
  assert.ok(found, `Missing ${text} button`); await settle();
}
const geometry = () => evaluate("[...document.querySelectorAll('[data-map-feature-shape]')].map(p=>p.getAttribute('d'))");
const camera = () => evaluate("[...document.querySelectorAll('svg g[transform]')].map(p=>p.getAttribute('transform'))");
async function screenshot(name) {
  await evaluate('Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished))');
  const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(`${output}/${name}.png`, Buffer.from(result.data, 'base64'));
}
let context;
const responsiveness=[];
async function waitFor(expression, message) {
  for(let attempt=0;attempt<100;attempt++) {
    if(await evaluate(expression))return;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error(message);
}
async function navigate(workspace) {
  await send('Page.navigate',{url:`${origin}/${workspace}`});
  await waitFor(`document.querySelector('main')?.dataset.workspace===${JSON.stringify(workspace)} && document.querySelector('main')?.dataset.storageReady==='true' && Number(document.querySelector('svg[aria-label]')?.getAttribute('width'))>100`,'Workspace did not hydrate');
  await settle();
}
async function mouse(type,x,y,button='left',buttons=0) {await send('Input.dispatchMouseEvent',{type,x,y,button,buttons,clickCount:type==='mouseMoved'?0:1});}
async function clickWorld(x,y) {
  const p=await evaluate(`(()=>{const m=document.querySelector('svg[aria-label] g[transform]').getScreenCTM();const p=new DOMPoint(${x},${y}).matrixTransform(m);return {x:p.x,y:p.y};})()`);
  await mouse('mousePressed',p.x,p.y,'left',1);await mouse('mouseReleased',p.x,p.y);await settle();
}
async function setTheme(theme) {
  if(await evaluate(`document.querySelector('main').dataset.theme!==${JSON.stringify(theme)}`))await clickText(theme==='light'?'Light theme':'Dark theme');
  assert.equal(await evaluate("document.querySelector('main').dataset.theme"),theme);
}
async function trayCollapsed() {
  if(await evaluate("document.querySelector('button[aria-expanded][aria-controls=details-tray]')?.getAttribute('aria-expanded')==='true'"))await clickText('Collapse');
}
try {
  context=(await send('Target.createBrowserContext',{},true)).browserContextId;
  const target=(await send('Target.createTarget',{url:'about:blank',browserContextId:context},true)).targetId;
  pageSession=(await send('Target.attachToTarget',{targetId:target,flatten:true},true)).sessionId;
  await send('Page.enable');await send('Runtime.enable');
  if(process.env.VERCEL_AUTOMATION_BYPASS_SECRET){
    await send('Network.enable');
    await send('Network.setExtraHTTPHeaders',{headers:{'x-vercel-protection-bypass':process.env.VERCEL_AUTOMATION_BYPASS_SECRET,'x-vercel-set-bypass-cookie':'true'}});
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  for(const workspace of ['studio','sandbox']) {
    await navigate(workspace);
    await clickText('Simple');
    assert.equal(await evaluate("document.querySelector('button[aria-controls=details-tray]').getAttribute('aria-expanded')"),'false','Tray must start collapsed');
    assert.ok(await evaluate("!document.querySelector('aside').textContent.includes('Coordinate system')"),'Simple mode leaked CRS settings');
    const original=await geometry();
    const beforeWidth=await evaluate("document.querySelector('[aria-label=\"Map workspace\"]').getBoundingClientRect().width");
    await clickText('Hide panel');
    assert.ok(await evaluate(`document.querySelector('[aria-label="Map workspace"]').getBoundingClientRect().width>${beforeWidth}+200`),'Collapsed panel did not expand map');
    assert.ok(await evaluate("document.querySelector('aside').hidden"),'Hidden panel remains accessible');
    await clickText('Show panel');
    for(const mode of ['simple','advanced']) {
      await clickText(mode==='simple'?'Simple':'Advanced');
      assert.equal(await evaluate("localStorage.getItem('atlasforge-editor-mode')"),mode);
      if(mode==='advanced') {
        assert.ok(await evaluate("document.querySelector('aside').textContent.includes('Coordinate system') && document.querySelector('aside').textContent.includes('Export settings')"),'Advanced settings missing');
        await clickText('Attributes');
        assert.ok(await evaluate("!!document.querySelector('table th:last-child') && document.querySelector('table th:last-child').textContent==='Identity'"));
      } else await trayCollapsed();
      for(const theme of ['light','dark']) {
        await setTheme(theme);
        await screenshot(`${workspace}-${mode}-${theme}`);
      }
    }
    await navigate(workspace);
    assert.equal(await evaluate("document.querySelector('main').dataset.mode"),'advanced','Mode failed to persist across reload');
    assert.equal(await evaluate("document.querySelector('main').dataset.theme"),'dark','Theme failed to persist across reload');
    assert.equal(await evaluate("document.querySelector('button[aria-controls=details-tray]').getAttribute('aria-expanded')"),'false','Reload did not collapse tray');
    assert.deepEqual(await geometry(),original,'Mode/theme/reload changed geometry');
    if(workspace==='studio') {
      assert.ok(await evaluate("!!document.querySelector('[data-map-background=neutral]')"));
      assert.ok(await evaluate("!document.querySelector('svg[aria-label] rect[fill=\"url(#atlas-ocean-current)\"]') && !document.querySelector('svg[aria-label] rect[fill=\"url(#map-grid)\"]')"),'Dataset has a decorative geographic background');
      await clickText('Run deterministic command');
      assert.ok(await evaluate("document.querySelector('[role=status]').textContent.includes('24 features')"));
      await clickText('District 1');
      assert.ok(await evaluate("!!document.querySelector('tr[aria-selected=true]')"));
      await clickText('Data');
    }
    // Observe actual blobs; preserve original object URLs, handlers and downloads.
    await evaluate(`(()=>{const original=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{window.__afDownload=(async()=>{if(blob.type==='image/png'){const image=await createImageBitmap(blob);const result={type:blob.type,width:image.width,height:image.height};image.close();return result;}return {type:blob.type,text:await blob.text()};})();return original(blob);};})()`);
    await clickText('Export JSON');
    const portable=JSON.parse((await evaluate('window.__afDownload')).text);
    assert.equal(portable.version,2,'Native download is not v2');
    assert.equal(portable.features.length,workspace==='studio'?24:6,'Native export lost features');
    assert.equal(new Set(portable.features.map(f=>f.id)).size,portable.features.length,'Export changed stable identities');
    if(workspace==='studio'){
      await clickText('Export GeoJSON');
      const collection=JSON.parse((await evaluate('window.__afDownload')).text);
      assert.equal(collection.type,'FeatureCollection');assert.equal(collection.features.length,24);
      assert.ok(collection.features.every(f=>f.geometry.type==='Polygon'&&f.properties.category),'GeoJSON lost geometry or properties');
    }
    await clickText('Download SVG');
    const svg=(await evaluate('window.__afDownload')).text;
    assert.ok(svg.includes('<svg')&&svg.includes('viewBox='),'SVG download is malformed');
    assert.ok(!svg.includes('data-vertex-handle'),'SVG leaked editing overlays');
    await clickText('Download PNG');
    await waitFor("document.querySelector('[role=status]').textContent.includes('PNG downloaded')",'PNG export did not finish');
    assert.deepEqual(await evaluate('window.__afDownload'),{type:'image/png',width:portable.width,height:portable.height},'PNG dimensions differ from document bounds');
    const position=await evaluate("(()=>{const r=document.querySelector('[data-map-feature-shape]').getBoundingClientRect();return {x:r.x+Math.min(15,r.width/2),y:r.y+Math.min(15,r.height/2)}})()");
    const beforePan=await camera();
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await mouse('mousePressed',position.x,position.y,'left',1);await mouse('mouseMoved',position.x+40,position.y+20,'left',1);await mouse('mouseReleased',position.x+40,position.y+20);
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});await settle();
    assert.deepEqual(await geometry(),original,'Space pan mutated geometry');assert.notDeepEqual(await camera(),beforePan,'Space pan failed');
    const beforeMiddle=await camera();
    await mouse('mousePressed',position.x,position.y,'middle',4);await mouse('mouseMoved',position.x-20,position.y-15,'middle',4);await mouse('mouseReleased',position.x-20,position.y-15,'middle');await settle();
    assert.deepEqual(await geometry(),original,'Middle pan mutated geometry');assert.notDeepEqual(await camera(),beforeMiddle,'Middle pan failed');
    await clickText('Fit');
    await clickText('Edit');await clickText('Polygon');
    await clickWorld(48,48);await clickWorld(140,48);await clickWorld(90,110);await clickText('Finish polygon');
    assert.equal((await geometry()).length,original.length+1,'Polygon tool failed');
    await clickText('Undo');assert.deepEqual(await geometry(),original,'Drawing undo failed');
    if(workspace==='sandbox') {
      await clickText('Text label');await clickWorld(55,55);
      assert.ok(await evaluate("document.querySelector('svg[aria-label]').textContent.includes('New label')"));
      await clickText('Undo');
      await clickText('Settlement');await clickWorld(55,55);
      assert.ok(await evaluate("!!document.querySelector('[data-settlement-kind=town]')"),'Native settlement marker is missing');
      await clickText('Undo');
      await clickText('Generate');
      assert.ok(await evaluate("document.querySelector('aside').textContent.includes('Coastline complexity') && document.querySelector('aside').textContent.includes('Region names')"),'Expert generator settings were removed');
      for(let run=-1;run<3;run++) {
        await evaluate("window.__afProbe={start:performance.now(),last:performance.now(),deltas:[]};window.__afProbe.timer=setInterval(()=>{const now=performance.now();window.__afProbe.deltas.push(now-window.__afProbe.last);window.__afProbe.last=now;},10)");
        await clickText('Generate world');
        await waitFor("document.querySelector('[role=status]').textContent.includes('Generated world')",'Worker generation did not complete');
        const sample=await evaluate("(()=>{clearInterval(window.__afProbe.timer);return {durationMs:performance.now()-window.__afProbe.start,deltas:window.__afProbe.deltas}})()");
        if(run>=0)responsiveness.push({run,resolution:256,seed:42,...sample});
        assert.ok((await geometry()).length>original.length,'Worker produced no editable world');
        await clickText('Undo');assert.deepEqual(await geometry(),original,'Generation was not one undo action');
      }
    }
    console.log(`PASS ${workspace}: persistent modes/themes, real JSON/SVG/PNG exports, tray, panels, navigation and editing/undo`);
  }
  // Invalid import must expose details and preserve geometry; use a real file input.
  await navigate('studio');const preserved=await geometry();
  await writeFile(`${output}/invalid.geojson`,JSON.stringify({type:'FeatureCollection',features:[{type:'Feature',properties:null,geometry:{type:'Point',coordinates:[0,0]}}]}));
  const documentNode=(await send('DOM.getDocument')).root.nodeId;
  const fileInput=(await send('DOM.querySelector',{nodeId:documentNode,selector:'input[type=file]'})).nodeId;
  await send('DOM.setFileInputFiles',{nodeId:fileInput,files:[`${output}/invalid.geojson`]});
  await waitFor("!!document.querySelector('[role=alert]')",'Import error was not exposed');
  assert.equal(await evaluate("document.querySelector('button[aria-controls=details-tray]').getAttribute('aria-expanded')"),'true','Relevant error did not open details');
  assert.deepEqual(await geometry(),preserved,'Invalid import replaced geometry');
  // Responsive drawers and keyboard access remain available rather than hidden.
  await navigate('sandbox');await clickText('Simple');await setTheme('light');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await navigate('sandbox');
  assert.ok(await evaluate("document.documentElement.scrollWidth<=390"),'Mobile page overflows horizontally');
  await clickText('Show panel');assert.ok(await evaluate("!document.querySelector('aside').hidden"));
  await clickText('Close');assert.ok(await evaluate("document.querySelector('aside').hidden"));
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  assert.ok(await evaluate("['BUTTON','A'].includes(document.activeElement.tagName) && getComputedStyle(document.activeElement).outlineStyle!=='none'"),'Keyboard focus is not visible');
  await screenshot('sandbox-mobile-simple-light');
  assert.deepEqual(errors,[],'Browser runtime exceptions');
  await save(process.env.ATLASFORGE_BENCHMARK_NAME??'browser',{environment:environment(),measuredTarget:origin,sourceProvenance:'Fingerprint describes the test runner checkout; remote deployment commit must be verified separately.',browser:await evaluate('navigator.userAgent'),method:{warmups:1,runs:3,resolution:256,seed:42,probe:'10ms main-thread timer during real Worker workflow; deltas include event-loop and UI overhead, not an FPS metric'},samples:responsiveness,workflowLatency:summary(responsiveness.map(r=>r.durationMs)),timerInterval:summary(responsiveness.flatMap(r=>r.deltas))},responsiveness.flatMap(r=>r.deltas.map((delta,interval)=>({run:r.run,resolution:r.resolution,seed:r.seed,workflowDurationMs:r.durationMs,interval,timerIntervalMs:delta}))));
  console.log('PASS invalid import/recovery visibility, responsive drawer, visible keyboard focus; eight desktop screenshots captured.');
  console.log(`Screenshots: ${output}`);
} finally {
  if(context)await send('Target.disposeBrowserContext',{browserContextId:context},true);
  socket.close();
}
