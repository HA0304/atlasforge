// No browser library required. Start Chromium with --remote-debugging-port=9222.
// Browser output is generated in /tmp, never committed.
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const endpoint = process.env.ATLASFORGE_CDP_URL ?? 'http://127.0.0.1:9222';
const app = process.env.ATLASFORGE_PREVIEW_URL ?? 'http://127.0.0.1:3000/design-preview';
const output = process.env.ATLASFORGE_SCREENSHOTS ?? '/tmp/atlasforge-approval';
await mkdir(output, { recursive: true });
const targets = await (await fetch(`${endpoint}/json/list`)).json();
const socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let serial = 0;
const waiting = new Map(), errors = [];
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  if (message.id) {
    const pending = waiting.get(message.id); waiting.delete(message.id);
    if (message.error) pending.reject(new Error(message.error.message)); else pending.resolve(message.result);
  }
};
function send(method, params = {}) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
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
  const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(`${output}/${name}.png`, Buffer.from(result.data, 'base64'));
}
try {
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: app });
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    ready = await evaluate("!!document.querySelector('[data-map-feature-shape]') && getComputedStyle(document.querySelector('main')).display==='flex' && Number(document.querySelector('svg[aria-label]').getAttribute('width'))>100 && Number(document.querySelector('svg[aria-label]').getAttribute('height'))>100");
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, 'Editor failed to mount'); await settle();
  assert.equal((await geometry()).length, 24);
  // Clear an old preference through the actual control before capturing.
  if (await evaluate("document.querySelector('main').dataset.theme==='dark'")) await clickText('Light theme');
  await screenshot('editor-desktop-light');
  const original = await geometry();
  const position = await evaluate("(() => { const r=document.querySelector('[data-map-feature-shape]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  const beforePan = await camera();
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...position, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: position.x + 45, y: position.y + 25, button: 'left', buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: position.x + 45, y: position.y + 25, button: 'left', buttons: 0, clickCount: 1 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }); await settle();
  assert.deepEqual(await geometry(), original, 'Space-pan changed geometry');
  assert.notDeepEqual(await camera(), beforePan, 'Space-pan failed to move camera');
  const beforeMiddle = await camera();
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...position, button: 'middle', buttons: 4, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: position.x - 30, y: position.y - 20, button: 'middle', buttons: 4 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: position.x - 30, y: position.y - 20, button: 'middle', buttons: 0, clickCount: 1 }); await settle();
  assert.deepEqual(await geometry(), original, 'Middle-pan changed geometry');
  assert.notDeepEqual(await camera(), beforeMiddle, 'Middle-pan failed to move camera');
  await clickText('Dark theme');
  assert.equal(await evaluate("localStorage.getItem('atlasforge-editor-theme')"), 'dark');
  await screenshot('editor-desktop-dark');
  await clickText('Light theme');
  await clickText('District 1');
  assert.ok(await evaluate("!!document.querySelector('tr[aria-selected=true]')"), 'Attribute selection is not linked');
  await clickText('Simple');
  await evaluate("[...document.querySelectorAll('textarea')].find(e=>e.value.includes('version')).value");
  await clickText('Run deterministic command');
  assert.ok(await evaluate("document.querySelector('[role=status]').textContent.includes('24 features')"));
  await clickText('Data');
  await clickText('Advanced');
  await clickText('Fit');
  await screenshot('editor-desktop-light');
  assert.deepEqual(errors, [], 'Browser raised runtime exceptions');
  console.log('PASS: 24 real SVG features; Space/middle pan preserve geometry; linked selection; local query; saved light/dark preference; no runtime exceptions.');
  console.log(`Screenshots: ${output}/editor-desktop-light.png and editor-desktop-dark.png`);
} finally { socket.close(); }
