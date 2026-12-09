'use client';
import { useSyncExternalStore } from 'react';
import { toGeographic } from '@/lib/studio/dataset';
import { screenToWorld } from '@/lib/geometry/transforms';
import { useWorkspace } from './WorkspaceContext';
import { featureLabel } from './featureBounds';
import styles from './workspace.module.css';

const signed = (value: number, digits: number) => (value < 0 ? '−' : '') + Math.abs(value).toFixed(digits);

/** Live readout. Subscribes to the viewport store so pointer movement re-renders only this component. */
export function StatusStrip() {
  const ws = useWorkspace();
  const { doc, selected } = ws;
  const state = useSyncExternalStore(ws.readout.subscribe, ws.readout.get, ws.readout.get);
  const box = doc.dataset?.bounds;
  const pointer = state.pointer;
  let coords = '—';
  if (pointer) coords = box ? (() => { const [lon, lat] = toGeographic(pointer, box, doc.width, doc.height); return `lon ${signed(lon, 4)}  lat ${signed(lat, 4)}`; })() : `x ${pointer.x.toFixed(1)}  y ${pointer.y.toFixed(1)}`;
  let extent = '';
  if (state.size.width > 0) {
    const a = screenToWorld({ x: 0, y: 0 }, state.viewport), b = screenToWorld({ x: state.size.width, y: state.size.height }, state.viewport);
    if (box) { const [lon1, lat1] = toGeographic(a, box, doc.width, doc.height), [lon2, lat2] = toGeographic(b, box, doc.width, doc.height); extent = `${Math.abs(lon2 - lon1).toFixed(2)}° × ${Math.abs(lat1 - lat2).toFixed(2)}°`; }
    else extent = `${Math.round(b.x - a.x)} × ${Math.round(b.y - a.y)} units`;
  }
  const saveState = ws.localSaved ? 'saved' : 'unsaved';
  return <footer className={styles.statusbar} data-float="bottom" aria-label="Status">
    {ws.advanced && <span className={`${styles.mono} ${styles.coord}`} aria-label="Cursor position" title={box ? 'Cursor position, CRS84 longitude/latitude' : 'Cursor position in document units'}>{coords}</span>}
    {ws.advanced && extent && <span className={`${styles.mono} ${styles.hideNarrow}`} title="Visible extent">view {extent}</span>}
    {ws.advanced && <span className={`${styles.item} ${styles.hideNarrow}`}>{box ? 'CRS84' : 'Document space'}</span>}
    <span className={`${styles.item} ${styles.hideNarrow}`}>{selected ? `Selected: ${featureLabel(selected)}` : 'No selection'}</span>
    <span className={styles.message} role="status">{ws.status}</span>
    <span className={styles.item}><span className={styles.dot} data-state={saveState} aria-hidden="true" />{ws.localSaved ? 'Saved locally' : 'Unsaved changes'}</span>
  </footer>;
}
