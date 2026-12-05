'use client';
import { useEffect, useRef, useState } from 'react';
import { validatePromptToMapSpec, type PromptToMapSpec } from '@/lib/ai/mapSpec';
import { migrateV1, type MapDocumentV2 } from '@/lib/map/v2';
import { GEOGRAPHY_PRESETS, TERRAIN_RESOLUTIONS } from '@/lib/map/types';
import { TERRAIN_ALGORITHM_VERSION } from '@/lib/generation/heightfield';
import type { WorkerResponse } from '@/lib/generation/generation.worker';

interface Props {
  advanced: boolean;
  getDocument: () => MapDocumentV2;
  applyDocument: (doc: MapDocumentV2, message: string, replacement: boolean) => boolean;
  onStatus: (message: string) => void;
}
export function WorldGeneration({ advanced, getDocument, applyDocument, onStatus }: Props) {
  const [spec, setSpec] = useState<PromptToMapSpec>({ version: 1, seed: 42, continentCount: 3, landCoverage: .35, coastlineComplexity: 3, archipelagos: true, archipelagoDensity: .3, regions: 8, settlements: [], preset: 'continents', resolution: 256 });
  const [names, setNames] = useState(''), [places, setPlaces] = useState(''), [prompt, setPrompt] = useState('');
  const [progress, setProgress] = useState<{ progress: number; stage: string } | null>(null), [requesting, setRequesting] = useState(false);
  const workerRef = useRef<Worker | null>(null), serial = useRef(0), mounted = useRef(true);
  useEffect(() => {
    const generation = serial;
    mounted.current = true;
    return () => { mounted.current = false; generation.current++; workerRef.current?.terminate(); };
  }, []);
  function cancel() { serial.current++; workerRef.current?.terminate(); workerRef.current = null; setProgress(null); onStatus('Generation cancelled; current map preserved.'); }
  function generate(input: PromptToMapSpec) {
    if(!mounted.current)return;
    const checked = validatePromptToMapSpec(input);
    const original = getDocument();
    if (original.features.length && !window.confirm('Replace the current world? You can undo this generation.')) return;
    workerRef.current?.terminate();
    const requestId = ++serial.current;
    const worker = new Worker(new URL('../lib/generation/generation.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker; setProgress({ progress: 0, stage: 'Starting generation' });
    const finish = () => { worker.terminate(); if (workerRef.current === worker) { workerRef.current = null; setProgress(null); } };
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (response.requestId !== serial.current) return;
      if (response.type === 'progress') setProgress(response);
      else if (response.type === 'error') { finish(); onStatus(`Generation failed: ${response.message}`); }
      else {
        finish();
        void migrateV1(response.result.map).then(doc => {
          if (requestId !== serial.current || getDocument() !== original) { onStatus('Map changed during generation; newer edits preserved.'); return; }
          applyDocument({ ...doc, generation: { algorithmVersion: TERRAIN_ALGORITHM_VERSION, spec: { ...checked, preset: checked.preset ?? 'continents', resolution: checked.resolution ?? 256 } } }, 'Generated world · one undo action', true);
        }).catch(error => onStatus(error instanceof Error ? error.message : 'Generation failed.'));
      }
    };
    worker.onerror = () => { finish(); onStatus('Generation worker failed; current map preserved.'); };
    worker.postMessage({ type: 'generate', requestId, spec: checked, width: original.width, height: original.height, resolution: checked.resolution ?? 256 });
  }
  function formSpec() {
    return validatePromptToMapSpec({ ...spec, regionNames: names.split('\n').map(s => s.trim()).filter(Boolean), settlements: places.split('\n').filter(s => s.trim()).map(s => { const [name, kind = 'town'] = s.split('|'); return { name: name.trim(), kind: kind.trim() }; }) });
  }
  async function ask() {
    setRequesting(true);
    try {
      const auth = await fetch('/api/auth').then(r => r.json());
      if (!auth.csrfToken) throw new Error('Sign in from History to use AI. Procedural generation is available.');
      const response = await fetch('/api/generate-map', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': auth.csrfToken }, body: JSON.stringify({ prompt }) });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'AI is unavailable. Procedural generation is available.');
      if(mounted.current)generate(validatePromptToMapSpec(result.spec));
    } catch (error) { onStatus(error instanceof Error ? error.message : 'AI unavailable.'); }
    finally { if(mounted.current)setRequesting(false); }
  }
  function numeric(key: 'seed' | 'continentCount' | 'regions' | 'landCoverage' | 'coastlineComplexity' | 'archipelagoDensity', label: string, min: number, max: number, step = 1) {
    return <label>{label}<input type="number" value={spec[key]} min={min} max={max} step={step} onChange={e => setSpec({ ...spec, [key]: Number(e.target.value) })} /></label>;
  }
  return <>
    <h3>Procedural world</h3><p>Editable countries and terrain, generated in the existing Worker.</p>
    <label>Geography preset<select value={spec.preset} onChange={e => setSpec({ ...spec, preset: e.target.value as PromptToMapSpec['preset'] })}>{GEOGRAPHY_PRESETS.map(p => <option key={p} value={p}>{p.replaceAll('-', ' ')}</option>)}</select></label>
    {numeric('seed', 'Seed', 0, 4294967295)}{numeric('regions', 'Countries / regions', 1, 40)}
    {advanced && <>{numeric('continentCount', 'Continents', 1, 12)}{numeric('landCoverage', 'Land coverage', .1, .9, .01)}{numeric('coastlineComplexity', 'Coastline complexity', 1, 5)}{numeric('archipelagoDensity', 'Archipelago density', 0, 1, .05)}
      <label>Terrain resolution<select value={spec.resolution} onChange={e => setSpec({ ...spec, resolution: Number(e.target.value) as PromptToMapSpec['resolution'] })}>{TERRAIN_RESOLUTIONS.map(r => <option key={r} value={r}>{r} × {r}</option>)}</select></label>
      <label><input type="checkbox" checked={spec.archipelagos} onChange={e => setSpec({ ...spec, archipelagos: e.target.checked })} /> Include archipelagos</label>
      <label>Region names (one per line)<textarea value={names} onChange={e => setNames(e.target.value)} rows={2} /></label>
      <label>Settlements (name|town, city or port)<textarea value={places} onChange={e => setPlaces(e.target.value)} rows={2} /></label>
    </>}
    <button disabled={!!progress || requesting} onClick={() => { try { generate(formSpec()); } catch (error) { onStatus(error instanceof Error ? error.message : 'Invalid generation settings.'); } }}>Generate world</button>
    {progress && <><progress aria-label="Generation progress" value={progress.progress} max={1} /><p role="status">{progress.stage}</p><button onClick={cancel}>Cancel generation</button></>}
    <label>Describe a world<textarea value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={2000} rows={2} /></label>
    <button disabled={!!progress || requesting || !prompt.trim()} onClick={() => void ask()}>{requesting ? 'Requesting…' : 'Generate from prompt'}</button>
  </>;
}
