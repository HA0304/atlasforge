'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MapViewport } from './MapViewport';
import { CloudMaps } from './CloudMaps';
import { createHistory, pushHistory, undoHistory, redoHistory, type HistoryState } from '@/lib/editor/history';
import { editorView, preflightDocumentLimits, enforceDocumentLimits, migrateV1, validateV2, verifyInlineTerrain, type MapDocumentV2 } from '@/lib/map/v2';
import { parseMapDocument } from '@/lib/map/serialization';
import { moveFeature } from '@/lib/map/features';
import { featureIsEditable } from '@/lib/map/layers';
import { updatePolygonRingVertex } from '@/lib/geometry/polygons';
import { importGeoJSON, exportGeoJSON } from '@/lib/studio/geojson';
import { qaReport, syntheticDataset } from '@/lib/studio/workflows';
import { evaluateQuery, validateQuery, type QueryResult } from '@/lib/studio/query';
import { serializeMapToSvg } from '@/lib/export/mapSvg';
import styles from './StudioPreview.module.css';

const categories = ['Data', 'Generate', 'Edit', 'Validate', 'History'] as const;
type Category = typeof categories[number];
type Tray = 'Attributes' | 'QA' | 'History';

export function StudioPreview() {
  const [history, setHistory] = useState(() => createHistory(syntheticDataset(42, 24)));
  const historyRef = useRef(history);
  const doc = history.present;
  const view = useMemo(() => editorView(doc), [doc]);
  const report = useMemo(() => qaReport(doc), [doc]);
  const [category, setCategory] = useState<Category>('Data');
  const [tray, setTray] = useState<Tray>('Attributes');
  const [trayOpen, setTrayOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = doc.features.find(f => f.id === selectedId);
  const [theme, setTheme] = useState('light');
  const [advanced, setAdvanced] = useState(false);
  const [seed, setSeed] = useState(42), [count, setCount] = useState(24);
  const [question, setQuestion] = useState('Count all features');
  const [command, setCommand] = useState('{"version":1,"op":"count"}');
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [status, setStatus] = useState('Local working copy · not saved to cloud');
  const [busy, setBusy] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const ownerRef = useRef<string | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { setTheme(localStorage.getItem('atlasforge-editor-theme') === 'dark' ? 'dark' : 'light'); } catch { /* Editing works without preference storage. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' ||
          (event.target as HTMLElement | null)?.closest('input,textarea,select,[contenteditable=true]')) return;
      event.preventDefault();
      const next = event.shiftKey ? redoHistory(historyRef.current) : undoHistory(historyRef.current);
      historyRef.current = next; setHistory(next); setQueryResult(null); setStatus('Updated local undo history');
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  function publish(next: HistoryState<MapDocumentV2>) {
    historyRef.current = next; setHistory(next); setQueryResult(null);
  }
  function commit(candidate: MapDocumentV2, message = 'Updated local working copy') {
    try {
      const checked = validateV2(candidate); enforceDocumentLimits(checked, true);
      publish(pushHistory(historyRef.current, checked)); setStatus(message);
      return true;
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Edit rejected; map preserved.'); return false; }
  }
  function download(value: unknown, filename: string, type = 'application/json') {
    const blob = new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type });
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
        raw && typeof raw === 'object' && 'version' in raw && raw.version === 2 ? validateV2(raw) : await migrateV1(parseMapDocument(text));
      if (candidate.terrain?.data.kind === 'asset') throw new Error('Portable import needs inline terrain bytes; open cloud maps from History.');
      await verifyInlineTerrain(candidate);
      if (historyRef.current.present !== original) throw new Error('Map changed during import. Retry to preserve your newer edits.');
      if (commit(candidate, 'Imported as one undoable action')) setSelectedId(null);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Import failed.'); }
  }
  function exportGeographic() {
    try { download(exportGeoJSON(historyRef.current.present), 'dataset.geojson'); setStatus('GeoJSON downloaded · CRS84 longitude, latitude'); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Export failed.'); }
  }
  function selectFeature(id: string) { setSelectedId(id); setCategory('Edit'); }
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
  const rows = queryResult ? doc.features.filter(f => queryResult.ids.includes(f.id)) : doc.features;

  return <main className={styles.root} data-theme={theme}>
    <header className={styles.header}>
      <div className={styles.brand}><span className={styles.mark}>A</span><strong>AtlasForge</strong><span className={styles.divider} /></div>
      <nav aria-label="Workspaces" className={styles.workspaces}><span aria-current="page">Developer Studio</span><a href="/" target="_blank" rel="noreferrer">World Sandbox ↗</a></nav>
      <span className={styles.preview}>Visual direction preview</span>
      <button onClick={() => { const next = theme === 'light' ? 'dark' : 'light'; setTheme(next); try { localStorage.setItem('atlasforge-editor-theme', next); } catch { setStatus('Theme applied; preference storage unavailable.'); } }} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}>{theme === 'light' ? 'Dark' : 'Light'} theme</button>
    </header>
    <div className={styles.project}>
      <div><h1>{doc.name}</h1><span>{doc.dataset ? 'Geographic dataset · CRS84 · degrees' : 'Fictional map · document units'}</span></div>
      <div className={styles.actions}>
        <button disabled={!history.past.length} onClick={() => { publish(undoHistory(historyRef.current)); setStatus('Undo · local working copy'); }}>Undo</button>
        <button disabled={!history.future.length} onClick={() => { publish(redoHistory(historyRef.current)); setStatus('Redo · local working copy'); }}>Redo</button>
        <button onClick={() => importRef.current?.click()}>Import</button>
        <button onClick={() => download(doc, 'map.json')}>Native JSON</button>
        <button className={styles.primary} disabled={!doc.dataset} onClick={exportGeographic}>Export GeoJSON</button>
      </div>
    </div>
    <div className={styles.workspace}>
      <nav className={styles.rail} aria-label="Editor categories">{categories.map((item, i) => <button key={item} data-category={item} aria-pressed={category === item} onClick={() => { setCategory(item); if (item === 'Validate') { setTray('QA'); setTrayOpen(true); } if (item === 'History') { setTray('History'); setTrayOpen(true); } }}><span className={styles.categoryMark}>{['D', 'G', 'E', 'V', 'H'][i]}</span>{item}</button>)}<div className={styles.railFoot}>BETA<br />PREVIEW</div></nav>
      <section className={styles.mapArea} aria-label="Map workspace">
        <div className={styles.mapToolbar}><span className={styles.toolActive}>Select & edit</span><span>Space + drag to pan</span><span className={styles.subtle}>Scroll to zoom</span></div>
        <div className={styles.canvas}>
          <MapViewport map={view} appearance={doc.dataset ? 'studio' : 'sandbox'} mode="select" selectedFeatureId={selectedId ?? undefined}
            invalidFeatureIds={new Set(report.diagnostics.map(d => d.featureId))}
            onSelectFeature={id => setSelectedId(id)} onCanvasClick={() => setSelectedId(null)}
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
        <div className={styles.mapMeta}><span className={styles.dot} />{doc.features.length} features<span>SVG · local rendering</span><span>{doc.dataset?.crs ?? 'DOCUMENT_SPACE'}</span></div>
        <section className={styles.tray} aria-label="Dataset inspection">
          <div className={styles.trayTabs}>{(['Attributes', 'QA', 'History'] as const).map(tab => <button key={tab} aria-pressed={trayOpen && tray === tab} onClick={() => { setTray(tab); setTrayOpen(true); }}>{tab}{tab === 'QA' ? <span>{report.diagnosticCount}</span> : null}</button>)}<button className={styles.collapse} aria-expanded={trayOpen} onClick={() => setTrayOpen(!trayOpen)}>{trayOpen ? 'Collapse' : 'Expand'}</button></div>
          {trayOpen && <div className={styles.trayBody}>
            {tray === 'Attributes' && <table><thead><tr><th>Feature</th><th>Geometry</th><th>Category</th><th>Score</th><th>Identity</th></tr></thead><tbody>{rows.map(feature => {
              const meta = doc.dataset?.features.find(item => item.id === feature.id);
              return <tr key={feature.id} aria-selected={selectedId === feature.id}><td><button onClick={() => selectFeature(feature.id)}>{feature.kind === 'label' ? feature.text : feature.name}</button></td><td>{feature.kind}</td><td>{String(meta?.properties?.category ?? '—')}</td><td>{String(meta?.properties?.score ?? '—')}</td><td className={styles.mono}>{feature.id}</td></tr>;
            })}</tbody></table>}
            {tray === 'QA' && <div className={styles.qa}><strong>{report.diagnosticCount ? `${report.diagnosticCount} diagnostics` : 'Geometry checks passed'}</strong><p>Native topology, document bounds and geographic parent checks. No geodesic measurements.</p><button onClick={() => download(report, 'qa-report.json')}>Download full QA report</button>{report.diagnostics.map((d, i) => <button key={i} onClick={() => selectFeature(d.featureId)}>{d.code}: {d.message} · {d.featureId}</button>)}</div>}
            <div hidden={tray !== 'History'} className={styles.cloud}><CloudMaps embedded getDocument={async () => historyRef.current.present} getEditToken={() => historyRef.current.present} applyDocument={(candidate, mode, owner) => {
              const checked = validateV2(candidate); ownerRef.current = owner ?? null;
              if (mode === 'restore') commit(checked, 'Restored working copy; committed history preserved'); else { publish(createHistory(checked)); setStatus('Opened map; local undo reset'); }
              setSelectedId(null);
            }} /></div>
          </div>}
        </section>
      </section>
      <aside className={styles.sidebar} aria-label="Contextual properties and layers">
        <div className={styles.sideHeading}><h2>{category === 'Edit' && selected ? 'Properties' : category}</h2><button aria-pressed={advanced} onClick={() => setAdvanced(!advanced)}>{advanced ? 'Advanced' : 'Simple'}</button></div>
        {category === 'Data' && <section className={styles.panel}><h3>Dataset</h3><p>Validated polygon data, ready for your development workflow.</p><dl><dt>Coordinate system</dt><dd>{doc.dataset ? 'OGC:CRS84' : 'Document space'}</dd><dt>Axis order</dt><dd>{doc.dataset ? 'Longitude, latitude' : 'x right, y down'}</dd><dt>Geometry</dt><dd>Polygons & holes</dd></dl><button onClick={() => importRef.current?.click()}>Import GeoJSON or native JSON</button><p className={styles.hint}>2D Polygon collections · no implicit CRS conversion</p></section>}
        {category === 'Generate' && <section className={styles.panel}><h3>Synthetic districts</h3><p>Seeded, attributed polygons. Repeatable inputs, repeatable data.</p><label>Seed<input type="number" value={seed} min={0} max={4294967295} onChange={e => setSeed(Number(e.target.value))} /></label><label>Feature count<input type="number" value={count} min={1} max={500} onChange={e => setCount(Number(e.target.value))} /></label><button onClick={() => { try { if (window.confirm('Replace this working copy? You can undo this generation.')) { commit(syntheticDataset(seed, count), 'Generated deterministic synthetic dataset'); setSelectedId(null); } } catch (e) { setStatus(e instanceof Error ? e.message : 'Generation failed.'); } }}>Generate dataset</button><a href="/" target="_blank" rel="noreferrer">Open procedural World Sandbox ↗</a></section>}
        {category === 'Edit' && <section className={styles.panel}>{selected ? <><h3>{selected.kind === 'label' ? selected.text : selected.name}</h3><label>Name<input key={selected.id + (selected.kind === 'label' ? selected.text : selected.name)} defaultValue={selected.kind === 'label' ? selected.text : selected.name} disabled={!featureIsEditable(view, selected.id)} onBlur={e => {
          const name = e.target.value; commit({ ...doc, features: doc.features.map(f => f.id !== selected.id ? f : f.kind === 'label' ? { ...f, text: name } : { ...f, name }) });
        }} /></label><p className={styles.mono}>{selected.id}</p><p>Drag to move. Select a vertex to reshape. Undo keeps each gesture together.</p><button disabled={!featureIsEditable(view, selected.id)} onClick={() => {
          const features = doc.features.filter(f => f.id !== selected.id);
          if (commit({ ...doc, features, ...(doc.dataset ? { dataset: { ...doc.dataset, features: doc.dataset.features.filter(f => f.id !== selected.id) } } : {}) })) setSelectedId(null);
        }}>Delete feature</button></> : <><h3>Select a feature</h3><p>Choose geometry on the map or a row in Attributes to inspect it.</p></>}</section>}
        {category === 'Validate' && <section className={styles.panel}><h3>Spatial QA</h3><p>{report.featureCount} features checked · {report.diagnosticCount} diagnostics</p><button onClick={() => { setTray('QA'); setTrayOpen(true); }}>Inspect QA results</button><button onClick={() => download(report, 'qa-report.json')}>Download JSON report</button></section>}
        {category === 'History' && <section className={styles.panel}><h3>Working copy & commits</h3><p>Undo is local. Cloud commits are immutable. Restore never rewrites saved history.</p><button onClick={() => { setTray('History'); setTrayOpen(true); }}>Open cloud history</button><button onClick={() => download(serializeMapToSvg(view), 'map.svg', 'image/svg+xml')}>Export artwork SVG</button></section>}
        <section className={styles.panel}><h3>Layers <span>{doc.layers.length}</span></h3>{doc.layers.map((layer, index) => <div key={layer.id} className={styles.layer}><span className={styles.swatch} /><strong>{layer.name}</strong><label><input type="checkbox" checked={layer.visible} onChange={e => commit({ ...doc, layers: doc.layers.map(l => l.id === layer.id ? { ...l, visible: e.target.checked } : l) })} />Visible</label>{advanced && <><label><input type="checkbox" checked={layer.locked} onChange={e => commit({ ...doc, layers: doc.layers.map(l => l.id === layer.id ? { ...l, locked: e.target.checked } : l) })} />Locked</label><button disabled={!index} onClick={() => { const layers = [...doc.layers]; [layers[index - 1], layers[index]] = [layers[index], layers[index - 1]]; commit({ ...doc, layers }); }}>Move down</button></>}</div>)}</section>
        <section className={styles.panel}><h3>Ask your dataset</h3><p>Read-only spatial commands. Your map stays in the browser.</p><label>Question<input value={question} maxLength={2000} onChange={e => setQuestion(e.target.value)} /></label><button disabled={busy || !doc.dataset} onClick={() => void ask()}>{busy ? 'Planning…' : 'Plan & run query'}</button>{advanced && <><label>Structured command<textarea value={command} onChange={e => setCommand(e.target.value)} rows={3} /></label><button disabled={!doc.dataset} onClick={() => { try { execute(JSON.parse(command)); } catch { setStatus('Invalid command JSON.'); } }}>Run deterministic command</button></>}{queryResult && <p>{queryResult.count} matching features</p>}</section>
      </aside>
    </div>
    <footer className={styles.footer}><span role="status">{status}</span><span>Design candidate · awaiting human approval</span></footer>
    <input ref={importRef} type="file" accept=".json,.geojson,application/json,application/geo+json" hidden onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
  </main>;
}
