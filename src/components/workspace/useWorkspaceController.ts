'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createHistory, pushHistory, undoHistory, redoHistory, type HistoryState } from '@/lib/editor/history';
import { editorView, preflightDocumentLimits, enforceDocumentLimits, verifyInlineTerrain, type FeatureV2, type MapDocumentV2 } from '@/lib/map/v2';
import { moveFeature } from '@/lib/map/features';
import { featureIsEditable } from '@/lib/map/layers';
import { updatePolygonRingVertex } from '@/lib/geometry/polygons';
import { importGeoJSON, exportGeoJSON } from '@/lib/studio/geojson';
import { qaReport, syntheticDataset } from '@/lib/studio/workflows';
import { evaluateQuery, validateQuery, type QueryResult } from '@/lib/studio/query';
import { serializeMapToSvg } from '@/lib/export/mapSvg';
import { addObject, blankDocument, initialDocument, interfacePreferences, validateEdit, type Workspace, type InterfaceMode } from '@/lib/editor/workspace';
import { workspaceStorageKey, parsePortable } from '@/lib/persistence/portable';
import { renderPng } from '@/lib/export/png';
import type { Point } from '@/lib/map/types';
import type { ViewportController } from '../MapViewport';
import { useConfirm } from './confirm';
import { featureBounds } from './featureBounds';
import { humanizeError, type HumanError } from './errors';
import { createReadout } from './readout';
import { useCapabilities } from './useCapabilities';
import { useStable } from './useStable';

export const categories = ['Data', 'Generate', 'Edit', 'Validate', 'History'] as const;
export type Category = typeof categories[number];
export type TrayTab = 'Attributes' | 'QA' | 'History';
export type Tool = 'select' | 'pan' | 'draw' | 'text' | 'settlement';
export type Theme = 'light' | 'dark';
export interface Toast { id: number; message: string; undo?: () => void }

const NARROW_QUERY = '(max-width:900px)';
const DOCK = { min: 264, max: 520, initial: 304 };
const TRAY = { min: 120, initial: 224 };

function readNumber(key: string, fallback: number): number {
  try { const value = Number(localStorage.getItem(key)); return Number.isFinite(value) && value > 0 ? value : fallback; } catch { return fallback; }
}
function writeValue(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* Preferences never block editing. */ } }

export function useWorkspaceController(workspace: Workspace, preview: boolean) {
  const confirm = useConfirm();
  const capabilities = useCapabilities();
  const [history, setHistory] = useState(() => createHistory(initialDocument(workspace)));
  const historyRef = useRef(history);
  const doc = history.present;
  const view = useMemo(() => editorView(doc), [doc]);
  const deferredDoc = useDeferredValue(doc);
  const fullReport = useMemo(() => qaReport(deferredDoc), [deferredDoc]);

  // --- chrome state -------------------------------------------------------------------------
  const [category, setCategory] = useState<Category>('Data');
  const [tray, setTray] = useState<TrayTab>('Attributes');
  const [trayOpen, setTrayOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [railCollapsed, setRailCollapsedState] = useState(false);
  // Simple mode shows object properties contextually; this remembers which selection the user dismissed them for.
  const [propsClosedFor, setPropsClosedFor] = useState<string | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [dockWidth, setDockWidthState] = useState(DOCK.initial);
  const [trayHeight, setTrayHeightState] = useState(TRAY.initial);
  const [theme, setThemeState] = useState<Theme>('light');
  const [interfaceMode, setInterfaceMode] = useState<InterfaceMode>('simple');
  const advanced = interfaceMode === 'advanced';
  const advancedRef = useRef(advanced);
  useEffect(() => { advancedRef.current = advanced; });
  const [onboardingDismissed, setOnboardingDismissed] = useState(true);

  // --- editing state ------------------------------------------------------------------------
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(() => doc.features.find(f => f.id === selectedId), [doc, selectedId]);
  const [tool, setToolState] = useState<Tool>('select');
  const [drawing, setDrawing] = useState<Point[]>([]);
  const [boundsCheck, setBoundsCheck] = useState(true), [relationshipCheck, setRelationshipCheck] = useState(true);
  const [exportScale, setExportScale] = useState(1);
  const [seed, setSeed] = useState(42), [count, setCount] = useState(24);
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [queryBusy, setQueryBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // --- persistence / notices -------------------------------------------------------------------
  const [storageReady, setStorageReady] = useState(false);
  const invalidRecoveryRef = useRef(false);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [localSaved, setLocalSaved] = useState(false);
  const ownerRef = useRef<string | null>(null);
  const [status, setStatus] = useState('Local working copy · not saved to cloud');
  const [toast, setToast] = useState<Toast | null>(null);
  const [error, setError] = useState<HumanError | null>(null);
  const toastSerial = useRef(0);
  const importRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<ViewportController | null>(null);
  const [readout] = useState(createReadout);
  // Refs stay private to the hook; consumers get plain callbacks so render code never touches `.current`.
  const setImportInput = useCallback((el: HTMLInputElement | null) => { importRef.current = el; }, []);
  const openImport = useCallback(() => importRef.current?.click(), []);
  const attachViewport = useCallback((controller: ViewportController | null) => { viewportRef.current = controller; }, []);
  const viewport = useMemo(() => ({ zoomIn: () => viewportRef.current?.zoomIn(), zoomOut: () => viewportRef.current?.zoomOut(), fit: () => viewportRef.current?.fit() }), []);
  const getDocument = useCallback(() => historyRef.current.present, []);
  const getOwner = useCallback(() => ownerRef.current, []);
  const setOwner = useCallback((owner: string | null) => { ownerRef.current = owner; }, []);

  const report = useMemo(() => {
    const diagnostics = fullReport.diagnostics.filter(d => (boundsCheck || d.code !== 'OUT_OF_BOUNDS') &&
      (relationshipCheck || !['CHILD_OUTSIDE_PARENT', 'MISSING_PARENT', 'OVERLAPPING_COUNTRIES'].includes(d.code)));
    return { ...fullReport, diagnostics, diagnosticCount: diagnostics.length, configuration: { bounds: boundsCheck, relationships: relationshipCheck } };
  }, [fullReport, boundsCheck, relationshipCheck]);
  const invalidIds = useMemo(() => new Set(report.diagnostics.map(d => d.featureId)), [report]);
  const highlightedIds = useMemo(() => new Set(queryResult && queryResult.op !== 'validate' ? queryResult.ids : []), [queryResult]);

  // --- preferences & recovery on mount --------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const original = historyRef.current.present;
    const frame = requestAnimationFrame(() => {
      try {
        const preferences = interfacePreferences(localStorage);
        setInterfaceMode(preferences.mode);
        const stored = localStorage.getItem('atlasforge-editor-theme');
        setThemeState(stored === 'dark' || stored === 'light' ? stored : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        setOnboardingDismissed(localStorage.getItem('atlasforge-onboarding-dismissed') === '1');
        setRailCollapsedState(localStorage.getItem('atlasforge-rail-collapsed') === '1');
        setDockWidthState(Math.min(DOCK.max, Math.max(DOCK.min, readNumber('atlasforge-dock-width', DOCK.initial))));
        setTrayHeightState(Math.max(TRAY.min, readNumber('atlasforge-tray-height', TRAY.initial)));
      } catch { setOnboardingDismissed(false); /* Preferences never block editing. */ }
      const media = window.matchMedia(NARROW_QUERY);
      setNarrow(media.matches);
      if (media.matches) setPanelOpen(false);
      void (async () => {
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(workspaceStorageKey(workspace));
          if (saved) {
            const restored = await parsePortable(saved);
            if (!cancelled && historyRef.current.present === original) {
              const next = createHistory(restored); historyRef.current = next; setHistory(next); setStatus('Restored local working copy'); setLocalSaved(true);
            }
          }
        } catch (failure) {
          if (cancelled) return;
          invalidRecoveryRef.current = true; setRecoveryAvailable(true);
          if (saved) try { localStorage.setItem(workspaceStorageKey(workspace) + ':recovery', saved); } catch { /* Preserve original in place. */ }
          setStatus(failure instanceof Error ? `Local recovery: ${failure.message}` : 'Local storage unavailable.');
        }
        if (!cancelled) setStorageReady(true);
      })();
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [workspace]);

  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  // Autosave off the interaction path (idle callback when available).
  useEffect(() => {
    if (!storageReady || invalidRecoveryRef.current || preview) return;
    const key = workspaceStorageKey(workspace, ownerRef.current);
    let idle: number | undefined;
    const timer = window.setTimeout(() => {
      const write = () => {
        try { localStorage.setItem(key, JSON.stringify(doc)); setLocalSaved(true); }
        catch { setLocalSaved(false); setStatus('Browser autosave failed. Export JSON to preserve your edits.'); }
      };
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(write, { timeout: 1500 }); else write();
    }, 300);
    return () => { window.clearTimeout(timer); if (idle !== undefined && 'cancelIdleCallback' in window) window.cancelIdleCallback(idle); };
  }, [doc, storageReady, workspace, preview]);

  useEffect(() => {
    const persist = () => { if (storageReady && !invalidRecoveryRef.current && !preview) try { localStorage.setItem(workspaceStorageKey(workspace, ownerRef.current), JSON.stringify(historyRef.current.present)); } catch { /* The visible autosave warning and JSON export remain available. */ } };
    window.addEventListener('pagehide', persist); return () => window.removeEventListener('pagehide', persist);
  }, [storageReady, workspace, preview]);

  // Toasts auto-dismiss.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(current => current?.id === toast.id ? null : current), toast.undo ? 7000 : 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // --- preference setters ---------------------------------------------------------------------
  const setMode = useCallback((mode: InterfaceMode) => {
    setInterfaceMode(mode);
    try { localStorage.setItem('atlasforge-editor-mode', mode); } catch { setStatus('Mode applied; preference could not be saved.'); }
  }, []);
  const setRailCollapsed = useCallback((value: boolean) => { setRailCollapsedState(value); writeValue('atlasforge-rail-collapsed', value ? '1' : '0'); }, []);
  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try { localStorage.setItem('atlasforge-editor-theme', next); } catch { setStatus('Theme applied; preference storage unavailable.'); }
  }, []);
  const setDockWidth = useCallback((value: number, persist = true) => {
    const next = Math.min(DOCK.max, Math.max(DOCK.min, Math.round(value)));
    setDockWidthState(next); if (persist) writeValue('atlasforge-dock-width', String(next));
  }, []);
  const setTrayHeight = useCallback((value: number, persist = true) => {
    const next = Math.max(TRAY.min, Math.round(value));
    setTrayHeightState(next); if (persist) writeValue('atlasforge-tray-height', String(next));
  }, []);
  const dismissOnboarding = useCallback(() => { setOnboardingDismissed(true); writeValue('atlasforge-onboarding-dismissed', '1'); }, []);

  // --- notices -----------------------------------------------------------------------------------
  const showError = useCallback((failure: unknown, featureId?: string) => {
    const message = failure instanceof Error ? failure.message : 'Operation failed; current map preserved.';
    const human = humanizeError(message);
    setError({ ...human, featureId }); setStatus(human.summary);
  }, []);
  const clearError = useCallback(() => setError(null), []);
  const notify = useCallback((message: string) => setStatus(message), []);
  const succeed = useCallback((message: string, undo?: () => void) => {
    setStatus(message); setToast({ id: ++toastSerial.current, message, undo });
  }, []);

  // --- history & commits ---------------------------------------------------------------------------
  const publish = useCallback((next: HistoryState<MapDocumentV2>) => {
    historyRef.current = next; setHistory(next); setQueryResult(null); setDrawing([]); setError(null); setLocalSaved(false);
  }, []);
  const undo = useCallback(() => { publish(undoHistory(historyRef.current)); setToast(null); setStatus('Undo · local working copy'); }, [publish]);
  const redo = useCallback(() => { publish(redoHistory(historyRef.current)); setToast(null); setStatus('Redo · local working copy'); }, [publish]);
  const commit = useCallback((candidate: MapDocumentV2, message?: string, replacement = false): boolean => {
    try {
      const checked = validateEdit(historyRef.current.present, candidate, replacement); enforceDocumentLimits(checked, true);
      // The original unreadable recovery copy is preserved under the ':recovery' key before it is ever replaced.
      invalidRecoveryRef.current = false; setRecoveryAvailable(false);
      publish(pushHistory(historyRef.current, checked));
      if (message) succeed(message, undo); else setStatus('Updated local working copy');
      return true;
    } catch (failure) { showError(failure); return false; }
  }, [publish, showError, succeed, undo]);

  // --- downloads -----------------------------------------------------------------------------------
  const download = useCallback((value: unknown, filename: string, type = 'application/json') => {
    const blob = value instanceof Blob ? value : new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);
  const exportJson = useCallback(() => { download(historyRef.current.present, 'map.json'); setStatus('Native JSON downloaded'); }, [download]);
  const exportSvg = useCallback(() => { download(serializeMapToSvg(editorView(historyRef.current.present)), 'map.svg', 'image/svg+xml'); setStatus('SVG downloaded without editor controls'); }, [download]);
  const exportGeographic = useCallback(() => {
    try { download(exportGeoJSON(historyRef.current.present), 'dataset.geojson'); setStatus('GeoJSON downloaded · CRS84 longitude, latitude'); }
    catch (failure) { showError(failure); }
  }, [download, showError]);
  const exportPng = useCallback(async () => {
    try { download(await renderPng(editorView(historyRef.current.present), exportScale), 'map.png', 'image/png'); setStatus('PNG downloaded without editor controls'); }
    catch (failure) { showError(failure); }
  }, [download, exportScale, showError]);
  const downloadQaReport = useCallback(() => download({ ...report, allDiagnostics: fullReport.diagnostics }, 'qa-report.json'), [download, report, fullReport]);
  const downloadRecovery = useCallback(() => {
    try { download(localStorage.getItem(workspaceStorageKey(workspace) + ':recovery') ?? localStorage.getItem(workspaceStorageKey(workspace)) ?? '', 'recovery-original.json'); }
    catch { showError(new Error('Local recovery is unavailable.')); }
  }, [download, workspace, showError]);

  // --- selection & viewport ---------------------------------------------------------------------------
  const revealFeature = useCallback((id: string) => {
    const feature = historyRef.current.present.features.find(f => f.id === id);
    if (feature) viewportRef.current?.reveal(featureBounds(feature));
  }, []);
  const selectFeature = useCallback((id: string | null, options: { reveal?: boolean } = {}) => {
    setSelectedId(id);
    if (id) { if (advancedRef.current) setCategory('Edit'); if (options.reveal) revealFeature(id); }
  }, [revealFeature]);

  // --- imports ---------------------------------------------------------------------------------------------
  const importFile = useCallback(async (file?: File) => {
    if (!file) return;
    const original = historyRef.current.present;
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('Import exceeds 4 MiB.');
      const text = await file.text(); let raw: unknown;
      try { raw = JSON.parse(text); } catch (failure) { throw failure instanceof Error ? failure : new Error('is not valid JSON'); }
      preflightDocumentLimits(raw, true);
      const candidate = raw && typeof raw === 'object' && 'type' in raw ? importGeoJSON(raw, file.name.replace(/\.[^.]+$/, '')) : await parsePortable(text);
      if (candidate.terrain?.data.kind === 'asset') throw new Error('Portable import needs inline terrain bytes; open cloud maps from History.');
      await verifyInlineTerrain(candidate);
      if (historyRef.current.present !== original) throw new Error('Map changed during import. Retry to preserve your newer edits.');
      if (commit(candidate, `Imported ${file.name} · one undoable action`, true)) setSelectedId(null);
    } catch (failure) { showError(failure); }
  }, [commit, showError]);

  // --- queries -----------------------------------------------------------------------------------------------------
  const runQuery = useCallback((input: unknown) => {
    try {
      const result = evaluateQuery(input, historyRef.current.present); setQueryResult(result);
      setTrayOpen(true); setTray('Attributes');
      setStatus(`${result.count} features · ${result.op === 'validate' ? 'validation completed' : 'bounding-box overlap semantics'}`);
      return result;
    } catch (failure) { showError(failure); return null; }
  }, [showError]);
  const clearQuery = useCallback(() => setQueryResult(null), []);
  const askQuery = useCallback(async (question: string) => {
    const original = historyRef.current.present;
    setQueryBusy(true);
    try {
      const sessionResponse = await fetch('/api/auth'), session = await sessionResponse.json();
      if (!sessionResponse.ok || !session.csrfToken) throw new Error('Sign in from History before using AI queries. Structured queries work offline.');
      const response = await fetch('/api/spatial-query', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': session.csrfToken }, body: JSON.stringify({ question }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Query planner unavailable.');
      if (historyRef.current.present !== original) throw new Error('Map changed while planning; run the query again.');
      const ast = validateQuery(result.command); runQuery(ast); return ast;
    } catch (failure) { showError(failure); return null; }
    finally { setQueryBusy(false); }
  }, [runQuery, showError]);

  // --- drawing & placement ----------------------------------------------------------------------------------------------
  const setTool = useCallback((value: Tool) => {
    setToolState(value); setDrawing([]); if (value !== 'select') setSelectedId(null);
  }, []);
  const drawingRef = useRef<Point[]>([]);
  useEffect(() => { drawingRef.current = drawing; }, [drawing]);
  const finishPolygon = useCallback(() => {
    const points = drawingRef.current;
    if (points.length < 3) { setStatus('A polygon needs at least 3 vertices.'); return; }
    try { if (commit(addObject(historyRef.current.present, 'polygon', crypto.randomUUID(), points), 'Created polygon')) { setDrawing([]); setToolState('select'); } }
    catch (failure) { showError(failure); }
  }, [commit, showError]);
  const cancelInteraction = useCallback(() => { setDrawing([]); setToolState('select'); }, []);
  const removeLastVertex = useCallback(() => setDrawing(points => points.slice(0, -1)), []);
  const placeAt = useCallback((point: Point) => {
    if (tool === 'draw') setDrawing(current => [...current, point]);
    else if (tool === 'text' || tool === 'settlement') {
      const id = crypto.randomUUID();
      try { if (commit(addObject(historyRef.current.present, tool === 'text' ? 'label' : 'settlement', id, [point]))) { selectFeature(id); setToolState('select'); } }
      catch (failure) { showError(failure); }
    } else setSelectedId(null);
  }, [tool, commit, selectFeature, showError]);
  const rejectedPoint = useCallback(() => setStatus('That point is outside the document bounds and was ignored.'), []);

  const updateSelected = useCallback((updater: (feature: FeatureV2) => FeatureV2) => {
    const current = historyRef.current.present;
    if (selectedId) commit({ ...current, features: current.features.map(f => f.id === selectedId ? updater(f) : f) });
  }, [commit, selectedId]);
  const deleteFeature = useCallback((id: string) => {
    const current = historyRef.current.present;
    if (!featureIsEditable(editorView(current), id)) { setStatus('That feature is on a locked or hidden layer.'); return; }
    const features = current.features.filter(f => f.id !== id);
    if (commit({ ...current, features, ...(current.dataset ? { dataset: { ...current.dataset, features: current.dataset.features.filter(f => f.id !== id) } } : {}) }, 'Deleted feature')) setSelectedId(null);
  }, [commit]);

  // --- map callbacks with stable identity (MapViewport is memoised) --------------------------------------------------------
  const onSelectFeature = useStable((id: string | null) => { setSelectedId(id); if (id && advanced) setCategory('Edit'); });
  const onMoveFeature = useStable((id: string, delta: Point) => {
    const current = historyRef.current.present;
    if (!featureIsEditable(editorView(current), id)) return;
    commit({ ...current, features: current.features.map(f => f.id !== id ? f : f.kind === 'settlement' ? { ...f, position: { x: f.position.x + delta.x, y: f.position.y + delta.y } } : { ...moveFeature(f, delta), layerId: f.layerId }) });
  });
  const onMoveVertex = useStable((id: string, index: number, point: Point, ringIndex: number) => {
    const current = historyRef.current.present;
    if (!featureIsEditable(editorView(current), id)) return;
    const feature = current.features.find(f => f.id === id);
    if (feature?.kind !== 'polygon') return;
    const updated = updatePolygonRingVertex(feature.points, feature.holes ?? [], ringIndex, index, point);
    if (updated) commit({ ...current, features: current.features.map(f => f.id === id ? { ...feature, ...updated } : f) });
  });
  const onCanvasClick = useStable((point: Point) => placeAt(point));
  const onFinishDrawing = useStable(() => finishPolygon());
  const onCancelInteraction = useStable(() => cancelInteraction());
  const onRejectedPoint = useStable(() => rejectedPoint());
  const onDeleteFeature = useStable((id: string) => deleteFeature(id));

  // --- destructive workflows, behind non-blocking confirmation ----------------------------------------------------------------
  const newBlank = useCallback(async () => {
    const ok = await confirm({ title: `Create a blank ${workspace === 'studio' ? 'dataset' : 'world'}?`, body: 'The current working copy is replaced. You can undo this action.', confirmLabel: 'Create blank' });
    if (ok && commit(blankDocument(workspace), 'Created blank document · undo to restore', true)) setSelectedId(null);
  }, [commit, confirm, workspace]);
  const generateSynthetic = useCallback(async () => {
    try {
      const candidate = syntheticDataset(seed, count);
      const ok = await confirm({ title: 'Replace this working copy?', body: `Generates ${count} seeded polygons (seed ${seed}). You can undo this generation.`, confirmLabel: 'Generate' });
      if (ok && commit(candidate, 'Generated deterministic synthetic dataset · undo to restore', true)) setSelectedId(null);
    } catch (failure) { showError(failure); }
  }, [commit, confirm, count, seed, showError]);
  const openSample = useCallback(async () => {
    try {
      const ok = historyRef.current.present.features.length === 0 || await confirm({ title: 'Open the sample world?', body: 'Replaces the current working copy with the checked-in showcase world. You can undo this.', confirmLabel: 'Open sample' });
      if (!ok) return;
      setStatus('Loading sample world…');
      const sample = (await import('../../../examples/atlasforge-showcase.json')).default;
      const candidate = await parsePortable(JSON.stringify(sample));
      if (commit(candidate, 'Opened sample world · undo to restore', true)) setSelectedId(null);
    } catch (failure) { showError(failure); }
  }, [commit, confirm, showError]);

  // --- keyboard contract ---------------------------------------------------------------------------------------------------------
  const onKey = useStable((event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    const typing = !!target?.closest('input,textarea,select,[contenteditable=true]');
    const interactive = !!target?.closest('button,a,summary,[role=button]');
    if (event.key === 'Escape') {
      if (typing) return;
      if (drawingRef.current.length || tool !== 'select') { setDrawing([]); setToolState('select'); return; }
      if (narrow && panelOpen) setPanelOpen(false);
      return;
    }
    if (typing || event.altKey) return;
    if (!event.ctrlKey && !event.metaKey) {
      if (tool === 'draw' && drawingRef.current.length) {
        if (event.key === 'Enter' && !interactive) { event.preventDefault(); finishPolygon(); return; }
        if (event.key === 'Backspace') { event.preventDefault(); removeLastVertex(); return; }
      }
      const shortcuts: Record<string, Tool> = { v: 'select', h: 'pan', p: 'draw', ...(workspace === 'sandbox' ? { t: 'text' as const, s: 'settlement' as const } : {}) };
      const next = shortcuts[event.key.toLowerCase()];
      if (next) { event.preventDefault(); setTool(next); }
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
    else if (key === 'y') { event.preventDefault(); redo(); }
  });
  useEffect(() => {
    const handler = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onKey]);

  const rows = useMemo(() => queryResult && queryResult.op !== 'validate' ? doc.features.filter(f => queryResult.ids.includes(f.id)) : doc.features, [doc, queryResult]);
  const propertyKeys = useMemo(() => [...new Set(doc.dataset?.features.flatMap(f => Object.keys(f.properties ?? {})) ?? [])], [doc]);

  // --- progressive disclosure: which dock content is visible --------------------------------------------------------------------
  // Simple mode: object properties appear by themselves when something is selected or a polygon is being drawn (desktop),
  // and the rail offers only what a world-builder needs. Advanced mode keeps the full rail and a manual Edit category.
  const contextual = !advanced && (selected !== undefined || tool === 'draw');
  const contextKey = selected ? selected.id : 'draw';
  const showProperties = contextual && !narrow && propsClosedFor !== contextKey;
  const visibleCategories = useMemo<readonly Category[]>(() => advanced ? categories : categories.filter(c =>
    c === 'Data' || c === 'Generate' || c === 'History' || (c === 'Validate' && report.diagnosticCount > 0) || (c === 'Edit' && narrow && contextual)), [advanced, narrow, contextual, report.diagnosticCount]);
  const activeCategory: Category = showProperties ? 'Edit' : visibleCategories.includes(category) ? category : 'Data';
  const dockVisible = showProperties || panelOpen;
  const openCategory = useCallback((next: Category) => { setCategory(next); setPanelOpen(true); setPropsClosedFor(contextKey); }, [contextKey]);
  const closeDock = useCallback(() => { setPropsClosedFor(contextKey); setPanelOpen(false); }, [contextKey]);
  const toggleDock = useCallback(() => { if (dockVisible) closeDock(); else { setPropsClosedFor(null); setPanelOpen(true); } }, [dockVisible, closeDock]);

  return {
    workspace, preview, capabilities,
    history, getDocument, doc, view, report, fullReport, invalidIds, highlightedIds, rows, propertyKeys,
    category, setCategory, activeCategory, visibleCategories, showProperties, dockVisible, openCategory, closeDock, toggleDock, railCollapsed, setRailCollapsed, tray, setTray, trayOpen, setTrayOpen, panelOpen, setPanelOpen, narrow,
    dockWidth, setDockWidth, trayHeight, setTrayHeight,
    theme, setTheme, interfaceMode, advanced, setMode,
    onboardingDismissed, dismissOnboarding,
    selectedId, selected, selectFeature, revealFeature, tool, setTool, drawing, boundsCheck, setBoundsCheck, relationshipCheck, setRelationshipCheck,
    exportScale, setExportScale, seed, setSeed, count, setCount,
    queryResult, runQuery, clearQuery, askQuery, queryBusy, dragOver, setDragOver,
    storageReady, recoveryAvailable, localSaved, getOwner, setOwner, status, notify, succeed, toast, setToast, error, clearError, showError,
    setImportInput, openImport, attachViewport, viewport, readout,
    publish, commit, undo, redo, download,
    exportJson, exportSvg, exportGeographic, exportPng, downloadQaReport, downloadRecovery, importFile,
    finishPolygon, cancelInteraction, removeLastVertex, updateSelected, deleteFeature,
    newBlank, generateSynthetic, openSample,
    mapCallbacks: { onSelectFeature, onMoveFeature, onMoveVertex, onCanvasClick, onFinishDrawing, onCancelInteraction, onRejectedPoint, onDeleteFeature },
  };
}
export type Controller = ReturnType<typeof useWorkspaceController>;
