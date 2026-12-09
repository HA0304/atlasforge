'use client';
import { useWorkspace } from './WorkspaceContext';
import { Icon } from './icons';
import ui from './ui.module.css';
import styles from './workspace.module.css';

/** Error banner anchored to the map; plain-language summary first, raw validator text on demand. */
export function ErrorBanner() {
  const ws = useWorkspace();
  const { error } = ws;
  if (!error) return null;
  return <div className={styles.alert} role="alert">
    <Icon name="warn" />
    <div className={ui.grow}>
      <div>{error.summary}</div>
      {error.detail !== error.summary && <details><summary>Details</summary><code>{error.detail}</code></details>}
    </div>
    {error.featureId && <button className={ui.btn} onClick={() => { ws.selectFeature(error.featureId!, { reveal: true }); }}>Show on map</button>}
    <button className={ui.iconBtn} aria-label="Dismiss error" onClick={ws.clearError}><Icon name="close" /></button>
  </div>;
}

export function ToastView() {
  const { toast, setToast } = useWorkspace();
  if (!toast) return null;
  return <div className={styles.toast} role="group" aria-label="Notification">
    <span>{toast.message}</span>
    {toast.undo && <button className={ui.btn} onClick={() => { toast.undo?.(); setToast(null); }}>Undo</button>}
    <button className={ui.iconBtn} aria-label="Dismiss notification" onClick={() => setToast(null)}><Icon name="close" /></button>
  </div>;
}

/** Shown over an empty sheet; every action is a real workflow. */
export function EmptyState() {
  const ws = useWorkspace();
  if (ws.doc.features.length > 0 || ws.tool === 'draw') return null;
  const studio = ws.workspace === 'studio';
  return <div className={styles.emptyState}>
    <div className={styles.emptyCard}>
      <h2>{studio ? 'No features in this dataset' : 'This world is empty'}</h2>
      <p>{studio ? 'Import polygons, generate a seeded sample, or draw one by hand.' : 'Generate a world, open the sample, import a map, or draw a region.'}</p>
      <div className={ui.stack}>
        <button className={ui.btnPrimary} onClick={() => ws.openImport()}><Icon name="import" /> Import GeoJSON or JSON</button>
        {studio
          ? <button className={ui.btn} onClick={() => { ws.setCategory('Generate'); ws.setPanelOpen(true); }}><Icon name="generate" /> Generate sample dataset…</button>
          : <>
            <button className={ui.btn} onClick={() => { ws.setCategory('Generate'); ws.setPanelOpen(true); }}><Icon name="generate" /> Generate a world…</button>
            <button className={ui.btn} onClick={() => void ws.openSample()}><Icon name="data" /> Open sample world</button>
          </>}
        <button className={ui.btn} onClick={() => ws.setTool('draw')}><Icon name="polygon" /> Draw a polygon</button>
      </div>
    </div>
  </div>;
}
