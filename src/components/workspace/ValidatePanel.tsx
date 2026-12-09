'use client';
import { useWorkspace } from './WorkspaceContext';
import { QueryPanel } from './QueryPanel';
import { Icon } from './icons';
import ui from './ui.module.css';

export function ValidatePanel() {
  const ws = useWorkspace();
  const { report } = ws;
  if (!ws.advanced) return <section className={ui.section} aria-label="Map issues">
    <h3 className={ui.sectionTitle}>Map issues <span className={ui.count}>{report.diagnosticCount}</span></h3>
    {report.diagnostics.length === 0
      ? <p className={`${ui.state} ${ui.ok}`}><Icon name="check" /> No problems found.</p>
      : <div className={ui.stack}>
        <p className={ui.hint}>Choose an item to see it on the map.</p>
        {report.diagnostics.map((d, i) => <button key={i} className={ui.rowButton} onClick={() => ws.selectFeature(d.featureId, { reveal: true })}>{d.message}</button>)}
      </div>}
  </section>;
  return <>
    <section className={ui.section} aria-label="Spatial QA">
      <h3 className={ui.sectionTitle}>Spatial QA</h3>
      <div className={ui.stack}>
        <p className={`${ui.state} ${report.diagnosticCount ? ui.warn : ui.ok}`}>
          <Icon name={report.diagnosticCount ? 'warn' : 'check'} />
          {report.diagnosticCount ? `${report.diagnosticCount} diagnostics in ${report.featureCount} features` : `${report.featureCount} features checked · no diagnostics`}
        </p>
        {ws.advanced && <fieldset style={{ border: '1px solid var(--rule)', borderRadius: 6, padding: '8px 10px', margin: 0 }}>
          <legend className={ui.hint}>Validation configuration</legend>
          <label className={ui.check}><input type="checkbox" checked={ws.boundsCheck} onChange={e => ws.setBoundsCheck(e.target.checked)} /> Document bounds</label>
          <label className={ui.check}><input type="checkbox" checked={ws.relationshipCheck} onChange={e => ws.setRelationshipCheck(e.target.checked)} /> Country relationships</label>
          <p className={ui.hint}>Structural topology validation always runs.</p>
        </fieldset>}
        <div className={ui.row}>
          <button className={ui.btn} onClick={() => { ws.setTray('QA'); ws.setTrayOpen(true); }}>Inspect results</button>
          <button className={ui.btn} onClick={ws.downloadQaReport}>Download JSON report</button>
        </div>
        <p className={ui.hint}>Native topology, document bounds and parent checks. No geodesic measurements.</p>
      </div>
    </section>
    <QueryPanel />
  </>;
}
