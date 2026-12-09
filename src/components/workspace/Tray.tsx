'use client';
import { useWorkspace } from './WorkspaceContext';
import { Splitter } from './Splitter';
import { ObjectsTable } from './ObjectsTable';
import { Icon } from './icons';
import type { TrayTab } from './useWorkspaceController';
import ui from './ui.module.css';
import styles from './workspace.module.css';

function QaList() {
  const ws = useWorkspace();
  const { report } = ws;
  return <div style={{ overflow: 'auto', flex: '1 1 auto', minHeight: 0 }}>
    <div className={ui.row} style={{ padding: '8px 14px', borderBottom: '1px solid var(--rule)' }}>
      <span className={`${ui.state} ${report.diagnosticCount ? ui.warn : ui.ok}`}><Icon name={report.diagnosticCount ? 'warn' : 'check'} />{report.diagnosticCount ? `${report.diagnosticCount} diagnostics` : 'No diagnostics'}</span>
      <span className={ui.hint}>{report.featureCount} features · topology, bounds and parent checks · no geodesic measurements</span>
      <button className={ui.btn} style={{ marginLeft: 'auto' }} onClick={ws.downloadQaReport}>Download full QA report</button>
    </div>
    {report.diagnostics.length === 0
      ? <div className={ui.empty}><strong>Geometry checks passed</strong>Every feature passed the enabled checks. Edits are re-validated as you make them.</div>
      : report.diagnostics.map((d, i) => <button key={i} className={styles.diag} onClick={() => ws.selectFeature(d.featureId, { reveal: true })}>
        <Icon name="diamond" size={12} /><span className={ui.mono}>{d.code}</span><span className={ui.grow}>{d.message}</span><span className={`${ui.mono} ${ui.hint}`}>{d.featureId}</span>
      </button>)}
  </div>;
}

export function Tray() {
  const ws = useWorkspace();
  const { trayOpen, report, advanced } = ws;
  // Simple mode has a single, plain Objects list; QA diagnostics live in the Issues panel.
  const tabs: TrayTab[] = advanced ? ['Attributes', 'QA'] : ['Attributes'];
  const tray: TrayTab = advanced ? ws.tray : 'Attributes';
  const label = (tab: TrayTab) => tab === 'Attributes' && !advanced ? 'Objects' : tab;
  return <section className={styles.tray} data-float="bottom" aria-label="Dataset inspection" style={{ height: trayOpen ? ws.trayHeight : 36 }}>
    {trayOpen && <Splitter orientation="horizontal" label="Resize table" value={ws.trayHeight} min={120} max={() => Math.round(window.innerHeight * 0.6)} onChange={ws.setTrayHeight} />}
    <div className={styles.trayTabs}>
      <div role="tablist" aria-label="Inspection views" style={{ display: 'contents' }}>
      {tabs.map(tab => <button key={tab} role="tab" id={`tray-tab-${tab}`} aria-selected={trayOpen && tray === tab} aria-controls="details-tray" tabIndex={trayOpen && tray === tab || (!trayOpen && tab === tray) ? 0 : -1}
        onClick={() => { ws.setTray(tab); ws.setTrayOpen(true); }}
        onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const next = tabs[(tabs.indexOf(tab) + 1) % tabs.length]; ws.setTray(next); ws.setTrayOpen(true); document.getElementById(`tray-tab-${next}`)?.focus(); } }}>
        {label(tab)}{tab === 'QA' && <span className={`${ui.chip} `}>{report.diagnosticCount}</span>}
      </button>)}
      </div>
      <span className={ui.grow} />
      <button className={ui.iconBtn} aria-expanded={trayOpen} aria-controls="details-tray" aria-label={trayOpen ? 'Collapse table' : 'Expand table'} title={trayOpen ? 'Collapse table' : 'Expand table'} onClick={() => ws.setTrayOpen(!trayOpen)}><Icon name={trayOpen ? 'chevronDown' : 'chevronUp'} /></button>
    </div>
    <div id="details-tray" role="tabpanel" aria-labelledby={`tray-tab-${tray}`} className={styles.trayBody} hidden={!trayOpen} style={{ display: trayOpen ? 'flex' : undefined, flexDirection: 'column' }}>
      {tray === 'Attributes' && <ObjectsTable />}
      {tray === 'QA' && <QaList />}
    </div>
  </section>;
}
