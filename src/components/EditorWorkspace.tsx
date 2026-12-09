'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MapViewport } from './MapViewport';
import { WorldGeneration } from './WorldGeneration';
import { CloudMaps } from './CloudMaps';
import { createHistory, pushHistory, undoHistory, redoHistory, type HistoryState } from '@/lib/editor/history';
import { editorView, preflightDocumentLimits, enforceDocumentLimits, validateV2, verifyInlineTerrain, type MapDocumentV2 } from '@/lib/map/v2';
import { moveFeature } from '@/lib/map/features';
import { featureIsEditable } from '@/lib/map/layers';
import { updatePolygonRingVertex } from '@/lib/geometry/polygons';
import { importGeoJSON, exportGeoJSON } from '@/lib/studio/geojson';
import { qaReport, syntheticDataset } from '@/lib/studio/workflows';
import { evaluateQuery, validateQuery, type QueryResult } from '@/lib/studio/query';
import { serializeMapToSvg } from '@/lib/export/mapSvg';
import { addObject, blankDocument, initialDocument, interfacePreferences, palettes, validateEdit, type Workspace, type InterfaceMode } from '@/lib/editor/workspace';
import { workspaceStorageKey, parsePortable } from '@/lib/persistence/portable';
import { renderPng } from '@/lib/export/png';
import type { Point } from '@/lib/map/types';
import styles from './EditorWorkspace.module.css';

const categories = ['Data', 'Generate', 'Edit', 'Validate', 'History'] as const;
type Category = typeof categories[number];
type Tray = 'Attributes' | 'QA' | 'History';

export function EditorWorkspace({ workspace = 'studio', preview = false }: { workspace?: Workspace; preview?: boolean }) {
  const [history, setHistory] = useState(() => createHistory(initialDocument(workspace)));
  const historyRef = useRef(history);
  const doc = history.present;
  const view = useMemo(() => editorView(doc), [doc]);
  const fullReport = useMemo(() => qaReport(doc), [doc]);
  const [category, setCategory] = useState<Category>('Data');
  const [tray, setTray] = useState<Tray>('Attributes');
  const [trayOpen, setTrayOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = doc.features.find(f => f.id === selectedId);
  const [theme, setTheme] = useState('light');
  const [interfaceMode, setInterfaceMode] = useState<InterfaceMode>('simple');
  const advanced = interfaceMode === 'advanced';
  const [tool, setTool] = useState<'select'|'pan'|'draw'|'text'|'settlement'>('select');
  const [drawing, setDrawing] = useState<Point[]>([]);
  const [boundsCheck, setBoundsCheck] = useState(true), [relationshipCheck, setRelationshipCheck] = useState(true);
  const [exportScale, setExportScale] = useState(1);
  const [operationError, setOperationError] = useState<string|null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const invalidRecoveryRef = useRef(false);
  const [recoveryAvailable,setRecoveryAvailable]=useState(false);
  const [localSaved, setLocalSaved] = useState(false);
  const [seed, setSeed] = useState(42), [count, setCount] = useState(24);
  const [question, setQuestion] = useState('Count all features');
  const [command, setCommand] = useState('{"version":1,"op":"count"}');
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [status, setStatus] = useState('Local working copy · not saved to cloud');
  const [busy, setBusy] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const ownerRef = useRef<string | null>(null);

  const report = useMemo(() => {
    const diagnostics = fullReport.diagnostics.filter(d => (boundsCheck || d.code !== 'OUT_OF_BOUNDS') &&
      (relationshipCheck || !['CHILD_OUTSIDE_PARENT','MISSING_PARENT','OVERLAPPING_COUNTRIES'].includes(d.code)));
    return {...fullReport, diagnostics, diagnosticCount:diagnostics.length, configuration:{bounds:boundsCheck,relationships:relationshipCheck}};
  }, [fullReport,boundsCheck,relationshipCheck]);

  useEffect(() => {
    let cancelled = false;
    const original = historyRef.current.present;
    const frame = requestAnimationFrame(() => {
      try { const preferences=interfacePreferences(localStorage);setTheme(preferences.theme);setInterfaceMode(preferences.mode); } catch { /* Preferences never block editing. */ }
      if (window.matchMedia('(max-width:900px)').matches) setPanelOpen(false);
      void (async () => {
        let saved:string|null=null;
        try {
          saved=localStorage.getItem(workspaceStorageKey(workspace));
          if(saved) {
            const restored=await parsePortable(saved);
            if(!cancelled && historyRef.current.present===original) {
              const next=createHistory(restored);historyRef.current=next;setHistory(next);setStatus('Restored local working copy');setLocalSaved(true);
            }
          }
        } catch(error) {
          if(cancelled)return;
          invalidRecoveryRef.current=true;setRecoveryAvailable(true);
          if(saved)try{localStorage.setItem(workspaceStorageKey(workspace)+':recovery',saved);}catch{/* Preserve original in place. */}
          setStatus(error instanceof Error?`Local recovery: ${error.message}`:'Local storage unavailable.');
        }
        if(!cancelled)setStorageReady(true);
      })();
    });
    return () => {cancelled=true;cancelAnimationFrame(frame);};
  }, [workspace]);

  useEffect(() => {
    if(!storageReady||invalidRecoveryRef.current||preview)return;
    const key=workspaceStorageKey(workspace,ownerRef.current);
    const timer=setTimeout(()=>{
      try{localStorage.setItem(key,JSON.stringify(doc));setLocalSaved(true);}
      catch{setLocalSaved(false);setStatus('Browser autosave failed. Export JSON to preserve your edits.');}
    },300);
    return()=>clearTimeout(timer);
  },[doc,storageReady,workspace,preview]);

  useEffect(()=>{
    const persist=()=>{if(storageReady&&!invalidRecoveryRef.current&&!preview)try{localStorage.setItem(workspaceStorageKey(workspace,ownerRef.current),JSON.stringify(historyRef.current.present));}catch{/* The visible autosave warning and JSON export remain available. */}};
    window.addEventListener('pagehide',persist);return()=>window.removeEventListener('pagehide',persist);
  },[storageReady,workspace,preview]);

  useEffect(()=>{
    if(!report.diagnosticCount)return;
    const frame=requestAnimationFrame(()=>{setTray('QA');setTrayOpen(true);});
    return()=>cancelAnimationFrame(frame);
  },[report.diagnosticCount]);

  function setMode(mode:InterfaceMode) {
    setInterfaceMode(mode);
    try{localStorage.setItem('atlasforge-editor-mode',mode);}catch{setStatus('Mode applied; preference could not be saved.');}
  }
  function showError(error:unknown) {
    const message=error instanceof Error?error.message:'Operation failed; current map preserved.';
    setStatus(message);setOperationError(message);setTray('QA');setTrayOpen(true);
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const typing=(event.target as HTMLElement|null)?.closest('input,textarea,select,[contenteditable=true]');
      if(event.key==='Escape'&&!typing){setDrawing([]);setTool('select');setPanelOpen(false);return;}
      if(!typing&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
        const shortcuts:Record<string,typeof tool>={v:'select',h:'pan',p:'draw',...(workspace==='sandbox'?{t:'text' as const,s:'settlement' as const}:{})};
        if(shortcuts[event.key.toLowerCase()]){event.preventDefault();setTool(shortcuts[event.key.toLowerCase()]);return;}
      }
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' ||
          (event.target as HTMLElement | null)?.closest('input,textarea,select,[contenteditable=true]')) return;
      event.preventDefault();
      const next = event.shiftKey ? redoHistory(historyRef.current) : undoHistory(historyRef.current);
      historyRef.current = next; setHistory(next); setQueryResult(null); setStatus('Updated local undo history');
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [workspace]);

  function publish(next: HistoryState<MapDocumentV2>) {
    historyRef.current = next; setHistory(next); setQueryResult(null); setDrawing([]); setOperationError(null); setLocalSaved(false);
  }
  function commit(candidate: MapDocumentV2, message = 'Updated local working copy', replacement = false) {
    try {
      const checked = validateEdit(historyRef.current.present,candidate,replacement); enforceDocumentLimits(checked, true);
      if(invalidRecoveryRef.current&&!window.confirm('Replace browser recovery with this edit? Export the original recovery file first if needed.'))return false;
      invalidRecoveryRef.current=false;setRecoveryAvailable(false);publish(pushHistory(historyRef.current, checked)); setStatus(message);
      return true;
    } catch (error) { showError(error); return false; }
  }
  function download(value: unknown, filename: string, type = 'application/json') {
    const blob = value instanceof Blob ? value : new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importFile(file?: File) {
    if (!file) return;
    const original = historyRef.current.present;
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('Import exceeds 4 MiB.');
      const text = await file.text(), raw: unknown = JSON.parse(text);
      preflightDocumentLimits(raw, true);
      const candidate = raw && typeof raw === 'object' && 'type' in raw ? importGeoJSON(raw, file.name.replace(/\.[^.]+$/, '')) :
        await parsePortable(text);
      if (candidate.terrain?.data.kind === 'asset') throw new Error('Portable import needs inline terrain bytes; open cloud maps from History.');
      await verifyInlineTerrain(candidate);
      if (historyRef.current.present !== original) throw new Error('Map changed during import. Retry to preserve your newer edits.');
      if (commit(candidate, 'Imported as one undoable action', true)) setSelectedId(null);
    } catch (error) { showError(error); }
  }
  function exportGeographic() {
    try { download(exportGeoJSON(historyRef.current.present), 'dataset.geojson'); setStatus('GeoJSON downloaded · CRS84 longitude, latitude'); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Export failed.'); }
  }
  function selectFeature(id: string) { setSelectedId(id); setCategory('Edit'); setPanelOpen(true); }
  function execute(input: unknown) {
    try {
      const result = evaluateQuery(input, historyRef.current.present); setQueryResult(result);
      setTray('Attributes'); setTrayOpen(true); setStatus(`${result.count} features · ${result.op === 'validate' ? 'validation completed' : 'bounding-box overlap semantics'}`);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Query rejected.'); }
  }
  async function ask() {
    const original = historyRef.current.present;
    setBusy(true);
    try {
      const sessionResponse = await fetch('/api/auth'), session = await sessionResponse.json();
      if (!sessionResponse.ok || !session.csrfToken) throw new Error('Sign in from History before using AI queries. Structured commands work offline.');
      const response = await fetch('/api/spatial-query', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': session.csrfToken }, body: JSON.stringify({ question }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Query planner unavailable.');
      if (historyRef.current.present !== original) throw new Error('Map changed while planning; run the query again.');
      const ast = validateQuery(result.command); setCommand(JSON.stringify(ast)); execute(ast);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'AI request failed.'); }
    finally { setBusy(false); }
  }
  function finishDrawing() {
    try{if(commit(addObject(historyRef.current.present,'polygon',crypto.randomUUID(),drawing),'Created polygon')){setDrawing([]);setTool('select');}}catch(error){showError(error);}
  }
  function place(point:Point) {
    if(tool==='draw')setDrawing(current=>[...current,point]);
    else if(tool==='text'||tool==='settlement'){
      const id=crypto.randomUUID();
      try{if(commit(addObject(historyRef.current.present,tool==='text'?'label':'settlement',id,[point]))){selectFeature(id);setTool('select');}}catch(error){showError(error);}
    }else setSelectedId(null);
  }
  async function exportPng() {
    try {download(await renderPng(editorView(historyRef.current.present),exportScale),'map.png','image/png');setStatus('PNG downloaded without editor controls');}
    catch(error){showError(error);}
  }
  function updateSelected(updater:(feature:NonNullable<typeof selected>)=>NonNullable<typeof selected>){
    if(selected)commit({...doc,features:doc.features.map(f=>f.id===selected.id?updater(f):f)});
  }
  const propertyKeys=advanced?[...new Set(doc.dataset?.features.flatMap(f=>Object.keys(f.properties??{}))??[])]:[];
  const rows = queryResult ? doc.features.filter(f => queryResult.ids.includes(f.id)) : doc.features;

  return <main className={styles.root} data-theme={theme} data-mode={interfaceMode} data-workspace={workspace} data-panel-open={panelOpen} data-storage-ready={storageReady}>
    <header className={styles.header}>
      <div className={styles.brand}><span className={styles.mark}>A</span><strong>AtlasForge</strong><span className={styles.divider} /></div>
      <nav aria-label="Workspaces" className={styles.workspaces}><a href="/studio" aria-current={workspace==='studio'?'page':undefined}>Developer Studio</a><a href="/sandbox" aria-current={workspace==='sandbox'?'page':undefined}>World Sandbox</a></nav>
      <div className={styles.modeSwitch} role="group" aria-label="Interface mode">{(['simple','advanced'] as const).map(mode=><button key={mode} aria-pressed={interfaceMode===mode} onClick={()=>setMode(mode)}>{mode==='simple'?'Simple':'Advanced'}</button>)}</div>
      <span className={styles.preview}>{preview?"Design reference":"Beta workspace"}</span>
      <button onClick={() => { const next = theme === 'light' ? 'dark' : 'light'; setTheme(next); try { localStorage.setItem('atlasforge-editor-theme', next); } catch { setStatus('Theme applied; preference storage unavailable.'); } }} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}>{theme === 'light' ? 'Dark' : 'Light'} theme</button>
    </header>
    <div className={styles.project}>
      <div><h1>{doc.name}</h1><span>{doc.features.length} features · {doc.dataset ? 'Geographic dataset' : 'Fictional map'}{localSaved?' · Saved locally':''}</span></div>
      <div className={styles.actions}>
        <button disabled={!history.past.length} onClick={() => { publish(undoHistory(historyRef.current)); setStatus('Undo · local working copy'); }}>Undo</button>
        <button disabled={!history.future.length} onClick={() => { publish(redoHistory(historyRef.current)); setStatus('Redo · local working copy'); }}>Redo</button>
        <button onClick={() => importRef.current?.click()}>Import</button>
        <button onClick={() => download(doc, 'map.json')}>Export JSON</button>
        <button className={styles.primary} onClick={doc.dataset?exportGeographic:()=>void exportPng()}>{doc.dataset?'Export GeoJSON':'Export PNG'}</button>
      </div>
    </div>
    <div className={styles.workspace}>
      <nav className={styles.rail} aria-label="Editor categories">{categories.map((item, i) => <button key={item} data-category={item} aria-pressed={category === item} onClick={() => { setCategory(item);setPanelOpen(true); if (item === 'Validate') { setTray('QA'); setTrayOpen(true); } if (item === 'History') { setTray('History'); setTrayOpen(true); } }}><span className={styles.categoryMark}>{['D', 'G', 'E', 'V', 'H'][i]}</span>{item}</button>)}<div className={styles.railFoot}>BETA<br />PREVIEW</div></nav>
      <section className={styles.mapArea} aria-label="Map workspace">
        <div className={styles.mapToolbar}><span className={styles.toolActive}>{tool==='draw'?`Drawing · ${drawing.length} vertices`:tool==='select'?'Select & edit':tool==='text'?'Place label':tool==='settlement'?'Place settlement':'Pan'}</span><span>Space + drag to pan</span><button className={styles.panelToggle} aria-controls="workspace-properties" aria-expanded={panelOpen} onClick={()=>setPanelOpen(!panelOpen)}>{panelOpen?'Hide panel':'Show panel'}</button></div>
        <div className={styles.canvas}>
          <MapViewport map={view} appearance={workspace==='studio'||doc.dataset ? 'studio' : 'sandbox'} mode={tool==='settlement'?'text':tool} drawingPoints={drawing} onFinishDrawing={finishDrawing} onCancelInteraction={()=>{setDrawing([]);setTool('select');}} selectedFeatureId={selectedId ?? undefined}
            invalidFeatureIds={new Set(report.diagnostics.map(d => d.featureId))}
            onSelectFeature={id => {setSelectedId(id);if(id)setCategory('Edit');}} onCanvasClick={place}
            onMoveFeature={(id, delta) => {
              const current = historyRef.current.present;
              if (!featureIsEditable(editorView(current), id)) return;
              commit({ ...current, features: current.features.map(f => f.id !== id ? f : f.kind === 'settlement' ? { ...f, position: { x: f.position.x + delta.x, y: f.position.y + delta.y } } : { ...moveFeature(f, delta), layerId: f.layerId }) });
            }}
            onMoveVertex={(id, index, point, ringIndex) => {
              const current = historyRef.current.present;
              if (!featureIsEditable(editorView(current), id)) return;
              const feature = current.features.find(f => f.id === id);
              if (feature?.kind !== 'polygon') return;
              const updated = updatePolygonRingVertex(feature.points, feature.holes ?? [], ringIndex, index, point);
              if (updated) commit({ ...current, features: current.features.map(f => f.id === id ? { ...feature, ...updated } : f) });
            }} />
        </div>
        <div className={styles.mapMeta}><span className={styles.dot} />{doc.features.length} features<span>SVG · local rendering</span>{advanced&&<span>{doc.dataset?.crs ?? 'DOCUMENT_SPACE'}</span>}</div>
        <section className={styles.tray} aria-label="Dataset inspection">
          <div className={styles.trayTabs}>{(['Attributes', 'QA', 'History'] as const).map(tab => <button key={tab} aria-pressed={trayOpen && tray === tab} onClick={() => { setTray(tab); setTrayOpen(true); }}>{tab==='Attributes'&&!advanced?'Objects':tab}{tab === 'QA' ? <span>{report.diagnosticCount}</span> : null}</button>)}<button className={styles.collapse} aria-expanded={trayOpen} aria-controls="details-tray" onClick={() => setTrayOpen(!trayOpen)}>{trayOpen ? 'Collapse' : 'Expand'}</button></div>
          {<div id="details-tray" className={styles.trayBody} hidden={!trayOpen}>
            {tray === 'Attributes' && <table><thead><tr><th>Feature</th><th>Geometry</th>{propertyKeys.map(key=><th key={key}>{key}</th>)}{advanced&&<th>Identity</th>}</tr></thead><tbody>{rows.map(feature => {
              const meta = doc.dataset?.features.find(item => item.id === feature.id);
              return <tr key={feature.id} aria-selected={selectedId === feature.id}><td><button onClick={() => selectFeature(feature.id)}>{feature.kind === 'label' ? feature.text : feature.name}</button></td><td>{feature.kind}</td>{propertyKeys.map(key=><td key={key}>{typeof meta?.properties?.[key]==='object'?JSON.stringify(meta.properties[key]):String(meta?.properties?.[key]??'—')}</td>)}{advanced&&<td className={styles.mono}>{feature.id}</td>}</tr>;
            })}</tbody></table>}
            {tray === 'QA' && <div className={styles.qa}>{operationError&&<p role="alert">{operationError}</p>}<strong>{report.diagnosticCount ? `${report.diagnosticCount} diagnostics` : 'Geometry checks passed'}</strong><p>Native topology, document bounds and geographic parent checks. No geodesic measurements.</p><button onClick={() => download({...report,allDiagnostics:fullReport.diagnostics}, 'qa-report.json')}>Download full QA report</button>{report.diagnostics.map((d, i) => <button key={i} onClick={() => selectFeature(d.featureId)}>{d.code}: {d.message} · {d.featureId}</button>)}</div>}
            <div hidden={tray !== 'History'} className={styles.cloud}><CloudMaps embedded getDocument={async () => historyRef.current.present} getEditToken={() => historyRef.current.present} applyDocument={(candidate, mode, owner, clearCache) => {
              const checked = validateV2(candidate); if(ownerRef.current&&ownerRef.current!==owner&&clearCache)try{localStorage.removeItem(workspaceStorageKey(workspace,ownerRef.current));}catch{/* Never load private cache as guest. */}
              ownerRef.current = owner ?? null;
              if (mode === 'restore') commit(checked, 'Restored working copy; committed history preserved',true); else { publish(createHistory(checked)); setStatus('Opened map; local undo reset'); }
              setSelectedId(null);
            }} /></div>
          </div>}
        </section>
      </section>
      <aside id="workspace-properties" className={styles.sidebar} hidden={!panelOpen} aria-label="Contextual properties and layers">
        <div className={styles.sideHeading}><h2>{category === 'Edit' && selected ? 'Properties' : category}</h2><button onClick={()=>setPanelOpen(false)} aria-label="Close properties panel">Close</button></div>
        {category === 'Data' && <section className={styles.panel}><h3>{workspace==='studio'?'Dataset':'World document'}</h3><p>{workspace==='studio'?'Validated polygon data, ready for your development workflow.':'Edit fictional regions, labels and settlement markers.'}</p>{advanced&&<dl><dt>Coordinate system</dt><dd>{doc.dataset ? 'OGC:CRS84' : 'Document space'}</dd><dt>Axis order</dt><dd>{doc.dataset ? 'Longitude, latitude' : 'x right, y down'}</dd><dt>Geometry</dt><dd>{doc.dataset?'Polygons & holes':'Polygons, labels, markers'}</dd><dt>Bounds</dt><dd>{doc.dataset?.bounds.join(', ')??`${doc.width} × ${doc.height}`}</dd></dl>}<button onClick={() => importRef.current?.click()}>Import GeoJSON or native JSON</button>{advanced&&<p className={styles.hint}>2D Polygon collections · no implicit CRS conversion</p>}
          <button onClick={()=>{if(window.confirm('Create a blank document? You can undo this action.')){commit(blankDocument(workspace),'Created blank document',true);setSelectedId(null);}}}>New blank {workspace==='studio'?'dataset':'world'}</button>
          <label>Document name<input key={doc.name} defaultValue={doc.name} onBlur={e=>{if(e.target.value!==doc.name)commit({...doc,name:e.target.value});}} /></label>
          {advanced&&<><h3>Export settings</h3><label>PNG scale<select value={exportScale} onChange={e=>setExportScale(Number(e.target.value))}><option value={1}>1× · document dimensions</option><option value={2}>2×</option><option value={4}>4×</option></select></label><button onClick={()=>void exportPng()}>Download PNG</button><button onClick={()=>download(serializeMapToSvg(view),'map.svg','image/svg+xml')}>Download SVG</button><p>Full document bounds · visible layers · no editor controls</p></>}
          {recoveryAvailable&&<button onClick={()=>{try{download(localStorage.getItem(workspaceStorageKey(workspace)+':recovery')??localStorage.getItem(workspaceStorageKey(workspace))??'','recovery-original.json');}catch{showError(new Error('Local recovery is unavailable.'));}}}>Download original recovery</button>}</section>}
        {workspace==='sandbox' && <section className={styles.panel} hidden={category!=='Generate'}><WorldGeneration advanced={advanced} getDocument={()=>historyRef.current.present} applyDocument={commit} onStatus={setStatus}/></section>}
        {category === 'Generate' && workspace==='studio' && <section className={styles.panel}><h3>Synthetic districts</h3><p>Seeded, attributed polygons. Repeatable inputs, repeatable data.</p><label>Seed<input type="number" value={seed} min={0} max={4294967295} onChange={e => setSeed(Number(e.target.value))} /></label><label>Feature count<input type="number" value={count} min={1} max={500} onChange={e => setCount(Number(e.target.value))} /></label><button onClick={() => { try { if (window.confirm('Replace this working copy? You can undo this generation.')) { commit(syntheticDataset(seed, count), 'Generated deterministic synthetic dataset',true); setSelectedId(null); } } catch (e) { setStatus(e instanceof Error ? e.message : 'Generation failed.'); } }}>Generate dataset</button><a href="/sandbox">Open procedural World Sandbox</a></section>}
        {category === 'Edit' && <section className={styles.panel}>
          <h3>Editing tools</h3><div className={styles.editTools}>{(['select','pan','draw',...(workspace==='sandbox'&&!doc.dataset?['text','settlement']:[])] as typeof tool[]).map(value=><button key={value} aria-pressed={tool===value} onClick={()=>{setTool(value);setDrawing([]);if(value!=='select')setSelectedId(null);}}>{({select:'Select',pan:'Pan',draw:'Polygon',text:'Text label',settlement:'Settlement'})[value]}</button>)}</div>
          {tool==='draw'&&<><p>Click to add vertices; double-click or finish to close.</p><button disabled={drawing.length<3} onClick={finishDrawing}>Finish polygon</button><button onClick={()=>{setDrawing([]);setTool('select');}}>Cancel drawing</button></>}
          {selected ? <><h3>{selected.kind === 'label' ? selected.text : selected.name}</h3><label>Name<input key={selected.id + (selected.kind === 'label' ? selected.text : selected.name)} defaultValue={selected.kind === 'label' ? selected.text : selected.name} disabled={!featureIsEditable(view, selected.id)} onBlur={e => {
          const name = e.target.value; commit({ ...doc, features: doc.features.map(f => f.id !== selected.id ? f : f.kind === 'label' ? { ...f, text: name } : { ...f, name }) });
        }} /></label>{advanced&&<p className={styles.mono}>{selected.id}</p>}
        {selected.kind==='polygon'?<><label>Fill<input type="text" defaultValue={selected.fill} key={selected.id+selected.fill} onBlur={e=>updateSelected(f=>f.kind==='polygon'?{...f,fill:e.target.value}:f)} disabled={!featureIsEditable(view,selected.id)}/></label><label>Stroke<input type="text" defaultValue={selected.stroke} key={selected.id+selected.stroke} onBlur={e=>updateSelected(f=>f.kind==='polygon'?{...f,stroke:e.target.value}:f)} disabled={!featureIsEditable(view,selected.id)}/></label></>:<label>{selected.kind==='label'?'Font size':'Marker radius'}<input type="number" min={1} key={selected.id+(selected.kind==='label'?selected.fontSize:selected.radius)} defaultValue={selected.kind==='label'?selected.fontSize:selected.radius} onBlur={e=>updateSelected(f=>f.kind==='label'?{...f,fontSize:Number(e.target.value)}:f.kind==='settlement'?{...f,radius:Number(e.target.value)}:f)} disabled={!featureIsEditable(view,selected.id)}/></label>}
        {selected.kind!=='polygon'&&<label>Color<input defaultValue={selected.color} key={selected.id+selected.color} onBlur={e=>updateSelected(f=>f.kind==='polygon'?f:{...f,color:e.target.value})} disabled={!featureIsEditable(view,selected.id)}/></label>}
        {advanced&&<label>Feature layer<select value={selected.layerId} disabled={!featureIsEditable(view,selected.id)} onChange={e=>updateSelected(f=>({...f,layerId:e.target.value}))}>{doc.layers.map(layer=><option key={layer.id} value={layer.id} disabled={!layer.visible||layer.locked}>{layer.name}</option>)}</select></label>}
        {selected.kind==='settlement'&&<label>Settlement kind<select value={selected.settlementKind} onChange={e=>updateSelected(f=>f.kind==='settlement'?{...f,settlementKind:e.target.value as 'town'|'city'|'port'}:f)}><option value="town">Town</option><option value="city">City</option><option value="port">Port</option></select></label>}
        {advanced&&doc.dataset&&<label>Feature properties (JSON)<textarea key={selected.id+JSON.stringify(doc.dataset.features.find(f=>f.id===selected.id)?.properties)} defaultValue={JSON.stringify(doc.dataset.features.find(f=>f.id===selected.id)?.properties,null,2)} rows={4} onBlur={e=>{try{const properties:unknown=JSON.parse(e.target.value);commit({...doc,dataset:{...doc.dataset!,features:doc.dataset!.features.map(f=>f.id===selected.id?{...f,properties:properties as typeof f.properties}:f)}});}catch(error){showError(error);}}}/></label>}
        <p>Drag to move. Select a vertex to reshape. Undo keeps each gesture together.</p><button disabled={!featureIsEditable(view, selected.id)} onClick={() => {
          const features = doc.features.filter(f => f.id !== selected.id);
          if (commit({ ...doc, features, ...(doc.dataset ? { dataset: { ...doc.dataset, features: doc.dataset.features.filter(f => f.id !== selected.id) } } : {}) })) setSelectedId(null);
        }}>Delete feature</button></> : <><h3>Select a feature</h3><p>Choose geometry on the map or a row in Attributes to inspect it.</p></>}</section>}
        {category === 'Validate' && <section className={styles.panel}><h3>Spatial QA</h3>{advanced&&<fieldset><legend>Validation configuration</legend><label><input type="checkbox" checked={boundsCheck} onChange={e=>setBoundsCheck(e.target.checked)}/> Document bounds</label><label><input type="checkbox" checked={relationshipCheck} onChange={e=>setRelationshipCheck(e.target.checked)}/> Country relationships</label><p>Choose reported checks. Structural topology validation always runs.</p></fieldset>}<p>{report.featureCount} features checked · {report.diagnosticCount} diagnostics</p><button onClick={() => { setTray('QA'); setTrayOpen(true); }}>Inspect QA results</button><button onClick={() => download({...report,allDiagnostics:fullReport.diagnostics}, 'qa-report.json')}>Download JSON report</button></section>}
        {category === 'History' && <section className={styles.panel}><h3>Working copy & commits</h3><p>Undo is local. Cloud commits are immutable. Restore never rewrites saved history.</p><button onClick={() => { setTray('History'); setTrayOpen(true); }}>Open cloud history</button><button onClick={() => download(serializeMapToSvg(view), 'map.svg', 'image/svg+xml')}>Export artwork SVG</button></section>}
        {(advanced||category==='Edit')&&<section className={styles.panel}><h3>Layers <span>{doc.layers.length}</span></h3>{doc.layers.map((layer, index) => <div key={layer.id} className={styles.layer}><span className={styles.swatch} />{advanced?<input aria-label={`Layer name ${index+1}`} key={layer.id+layer.name} defaultValue={layer.name} onBlur={e=>commit({...doc,layers:doc.layers.map(l=>l.id===layer.id?{...l,name:e.target.value}:l)})}/>:<strong>{layer.name}</strong>}<label><input type="checkbox" checked={layer.visible} onChange={e => commit({ ...doc, layers: doc.layers.map(l => l.id === layer.id ? { ...l, visible: e.target.checked } : l) })} />Visible</label>{advanced && <><label><input type="checkbox" checked={layer.locked} onChange={e => commit({ ...doc, layers: doc.layers.map(l => l.id === layer.id ? { ...l, locked: e.target.checked } : l) })} />Locked</label><button disabled={!index} onClick={() => { const layers = [...doc.layers]; [layers[index - 1], layers[index]] = [layers[index], layers[index - 1]]; commit({ ...doc, layers }); }}>Move down</button><button disabled={index===doc.layers.length-1} onClick={()=>{const layers=[...doc.layers];[layers[index],layers[index+1]]=[layers[index+1],layers[index]];commit({...doc,layers});}}>Move up</button></>}</div>)}{advanced&&<><button onClick={()=>commit({...doc,layers:[...doc.layers,{id:crypto.randomUUID(),name:`Layer ${doc.layers.length+1}`,visible:true,locked:false}]})}>Add layer</button>
          <label>Artwork theme<select value={doc.theme} onChange={e=>commit({...doc,theme:e.target.value as MapDocumentV2['theme']})}>{Object.keys(palettes).map(theme=><option key={theme} value={theme}>{theme}</option>)}</select></label>
          <button onClick={()=>{const palette=palettes[doc.theme];commit({...doc,features:doc.features.map(f=>f.kind==='polygon'?{...f,fill:palette.fill,stroke:palette.stroke}:{...f,color:palette.color})},'Applied artwork palette as one undoable action');}}>Apply palette to artwork</button>
        </>}</section>}
        {advanced&&category==='Data'&&doc.dataset&&<section className={styles.panel}><h3>Ask your dataset</h3><p>Read-only spatial commands. Your map stays in the browser.</p><label>Question<input value={question} maxLength={2000} onChange={e => setQuestion(e.target.value)} /></label><button disabled={busy || !doc.dataset} onClick={() => void ask()}>{busy ? 'Planning…' : 'Plan & run query'}</button>{advanced && <><label>Structured command<textarea value={command} onChange={e => setCommand(e.target.value)} rows={3} /></label><button disabled={!doc.dataset} onClick={() => { try { execute(JSON.parse(command)); } catch { setStatus('Invalid command JSON.'); } }}>Run deterministic command</button></>}{queryResult && <p>{queryResult.count} matching features</p>}</section>}
      </aside>
    </div>
    <footer className={styles.footer}><span role="status">{status}</span><span>{interfaceMode==='simple'?'Simple':'Advanced'} · {workspace==='studio'?'Developer Studio':'World Sandbox'}</span></footer>
    <input ref={importRef} type="file" accept=".json,.geojson,application/json,application/geo+json" hidden onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
  </main>;
}
