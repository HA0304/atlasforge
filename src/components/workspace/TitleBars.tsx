'use client';
import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from './WorkspaceContext';
import { Icon, Mark } from './icons';
import ui from './ui.module.css';
import styles from './workspace.module.css';

function ExportMenu() {
  const ws = useWorkspace();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);
  useEffect(() => { if (open) root.current?.querySelector<HTMLElement>('button[data-first]')?.focus(); }, [open]);
  const run = (action: () => void) => { setOpen(false); action(); };
  const geographic = !!ws.doc.dataset;
  return <div className={styles.menuAnchor} ref={root}>
    <button ref={trigger} className={ui.btnPrimary} aria-haspopup="true" aria-expanded={open} aria-controls="export-menu" aria-label="Export" onClick={() => setOpen(!open)}><Icon name="export" /> <span className={styles.btnLabel}>Export</span> <Icon name="chevronDown" size={14} /></button>
    {open && <div id="export-menu" className={ui.menu} role="group" aria-label="Export formats">
      <div className={ui.menuLabel}>Data</div>
      <button data-first className={ui.menuItem} disabled={!geographic} onClick={() => run(ws.exportGeographic)}><span>GeoJSON <span className={ui.menuNote}>.geojson · CRS84</span></span></button>
      {!geographic && <div className={`${ui.menuNote} ${ui.menuLabel}`}>GeoJSON needs a geographic dataset; fictional maps have no CRS.</div>}
      <button className={ui.menuItem} onClick={() => run(ws.exportJson)}><span>AtlasForge JSON <span className={ui.menuNote}>.json · v2</span></span></button>
      <div className={ui.menuRule} />
      <div className={ui.menuLabel}>Artwork (no editor controls)</div>
      <button className={ui.menuItem} onClick={() => run(ws.exportSvg)}><span>SVG <span className={ui.menuNote}>.svg · vector</span></span></button>
      <div className={ui.menuItem} role="group" aria-label="PNG export">
        <span>PNG <span className={ui.menuNote}>.png</span></span>
        <span className={ui.row}>
          <select className={ui.select} style={{ width: 'auto', minHeight: 24 }} aria-label="PNG scale" value={ws.exportScale} onChange={e => ws.setExportScale(Number(e.target.value))}>
            <option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option>
          </select>
          <button className={ui.btn} style={{ minHeight: 24 }} onClick={() => run(() => void ws.exportPng())}>Download</button>
        </span>
      </div>
    </div>}
  </div>;
}

export function TitleBars() {
  const ws = useWorkspace();
  const { doc, workspace, theme } = ws;
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  return <>
    <header className={styles.bar1} data-float="top">
      <a href="/studio" className={styles.brand} aria-label="AtlasForge home"><Mark /> <span>AtlasForge</span></a>
      <nav aria-label="Workspaces" className={styles.workspaces}>
        <a href="/sandbox" aria-current={workspace === 'sandbox' ? 'page' : undefined}>World<span className={styles.long}> Studio</span></a>
        <a href="/studio" aria-current={workspace === 'studio' ? 'page' : undefined}>Developer<span className={styles.long}> Studio</span></a>
      </nav>
      <span className={styles.spacer} />
      <div className={styles.segment} role="group" aria-label="Interface mode">
        {(['simple', 'advanced'] as const).map(mode => <button key={mode} aria-pressed={ws.interfaceMode === mode} onClick={() => ws.setMode(mode)}>{mode === 'simple' ? 'Simple' : 'Advanced'}</button>)}
      </div>
      <button className={`${ui.iconBtn} ${styles.wideOnly}`} aria-label="Cloud maps and history" title="Cloud maps and history" onClick={() => ws.openCategory('History')}><Icon name="cloud" /></button>
      <button className={ui.iconBtn} aria-label={`Switch to ${nextTheme} theme`} title={`Switch to ${nextTheme} theme`} onClick={() => ws.setTheme(nextTheme)}><Icon name={theme === 'light' ? 'moon' : 'sun'} /></button>
    </header>
    <div className={styles.bar2} data-float="top" role="group" aria-label="Document">
      <div className={styles.title}>
        <input key={doc.name} className={styles.titleInput} aria-label="Document name" defaultValue={doc.name}
          onBlur={e => { const value = e.target.value.trim(); if (value && value !== doc.name) ws.commit({ ...doc, name: value }); else e.target.value = doc.name; }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = doc.name; e.currentTarget.blur(); } }} />
      </div>
      <div className={styles.meta}>
        {ws.advanced && <span className={`${ui.chip} ${doc.dataset ? ui.chipAccent : ''}`} title={doc.dataset ? 'Coordinate reference system' : 'Fictional document coordinates'}>{doc.dataset ? 'CRS84 · lon, lat' : `Document ${doc.width}×${doc.height}`}</span>}
        <span className={`${ui.chip} ${styles.optional}`}>{doc.features.length} {ws.advanced ? 'features' : 'objects'}</span>
        {ws.queryResult && ws.queryResult.op !== 'validate' && <span className={`${ui.chip} ${ui.chipFlag}`}>Query: {ws.queryResult.count} matches</span>}
      </div>
      <div className={styles.actions}>
        <button className={ui.iconBtn} aria-label="Undo" title="Undo (Ctrl/⌘ Z)" disabled={!ws.history.past.length} onClick={ws.undo}><Icon name="undo" /></button>
        <button className={ui.iconBtn} aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)" disabled={!ws.history.future.length} onClick={ws.redo}><Icon name="redo" /></button>
        <span className={styles.divider} aria-hidden="true" />
        <button className={ui.btn} aria-label="Import" onClick={() => ws.openImport()}><Icon name="import" /> <span className={styles.btnLabel}>Import</span></button>
        <ExportMenu />
        <span className={styles.divider} aria-hidden="true" />
        <button className={ui.iconBtn} aria-label={ws.dockVisible ? 'Hide panel' : 'Show panel'} title={ws.dockVisible ? 'Hide panel' : 'Show panel'} aria-controls="workspace-properties" aria-expanded={ws.dockVisible} onClick={ws.toggleDock}><Icon name="panel" /></button>
      </div>
    </div>
  </>;
}
