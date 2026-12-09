'use client';
import { useWorkspace } from './WorkspaceContext';
import { Icon, type IconName } from './icons';
import type { Tool } from './useWorkspaceController';
import ui from './ui.module.css';
import styles from './workspace.module.css';

const toolDefs: { tool: Tool; label: string; key: string; icon: IconName; hint?: string; sandboxOnly?: boolean }[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: 'select' },
  { tool: 'pan', label: 'Pan', key: 'H', icon: 'pan', hint: 'or hold Space and drag' },
  { tool: 'draw', label: 'Polygon', key: 'P', icon: 'polygon', hint: 'Enter finishes · Backspace removes a point · Esc cancels' },
  { tool: 'text', label: 'Text label', key: 'T', icon: 'label', sandboxOnly: true },
  { tool: 'settlement', label: 'Settlement', key: 'S', icon: 'settlement', sandboxOnly: true },
];

export function ToolStrip() {
  const ws = useWorkspace();
  const sandboxTools = ws.workspace === 'sandbox' && !ws.doc.dataset;
  return <div className={styles.tools} data-float="left" role="toolbar" aria-label="Map tools" aria-orientation="vertical">
    {toolDefs.filter(t => !t.sandboxOnly || sandboxTools).map(t =>
      <button key={t.tool} className={ui.iconBtn} aria-pressed={ws.tool === t.tool} aria-label={`${t.label} tool`} aria-keyshortcuts={t.key} title={`${t.label} (${t.key})${t.hint ? ` — ${t.hint}` : ''}`} onClick={() => ws.setTool(t.tool)}>
        <Icon name={t.icon} />
      </button>)}
    <span className={styles.sep} role="separator" aria-hidden="true" />
    <button className={ui.iconBtn} aria-label="Zoom in" title="Zoom in" onClick={() => ws.viewport.zoomIn()}><Icon name="zoomIn" /></button>
    <button className={ui.iconBtn} aria-label="Zoom out" title="Zoom out" onClick={() => ws.viewport.zoomOut()}><Icon name="zoomOut" /></button>
    <button className={ui.iconBtn} aria-label="Fit to sheet" title="Fit to sheet" onClick={() => ws.viewport.fit()}><Icon name="fit" /></button>
  </div>;
}
