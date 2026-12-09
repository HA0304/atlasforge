'use client';
import { useWorkspace } from './WorkspaceContext';
import ui from './ui.module.css';
import { Icon } from './icons';

const fixed = (value: number) => (Math.round(value * 1e5) / 1e5).toString();

export function DataPanel() {
  const ws = useWorkspace();
  const { doc, workspace, advanced } = ws;
  const studio = workspace === 'studio';
  return <>
    {!ws.onboardingDismissed && <section className={ui.section} aria-label="Getting started">
      <h3 className={ui.sectionTitle}>Getting started <button className={ui.link} onClick={ws.dismissOnboarding}>Dismiss</button></h3>
      <ol className={ui.steps} style={{ margin: 0 }}>
        {studio
          ? (advanced
            ? <><li>Import a GeoJSON file — or drop it on the map.</li><li>Check <strong>Validate</strong> and the Objects table.</li><li>Use <strong>Export</strong> to download GeoJSON.</li></>
            : <><li>Import a GeoJSON file — or drop it on the map.</li><li>Click a feature to edit it.</li><li>Use <strong>Export</strong> to download your map.</li></>)
          : <><li>Generate a world, or open the sample.</li><li>Click a region to rename and recolour it.</li><li>Use <strong>Export</strong> for PNG, SVG or JSON.</li></>}
      </ol>
    </section>}
    <section className={ui.section} aria-label={studio ? 'Dataset' : 'World document'}>
      <h3 className={ui.sectionTitle}>{studio ? 'Dataset' : 'World document'}</h3>
      <dl className={ui.kv}>
        <dt>{advanced ? 'Features' : 'Objects'}</dt><dd>{doc.features.length}</dd>
        {advanced && <>
          <dt>Coordinates</dt><dd>{doc.dataset ? 'OGC:CRS84' : 'Document space'}</dd>
          <dt>Axis order</dt><dd>{doc.dataset ? 'Longitude, latitude' : 'x right, y down'}</dd>
          <dt>Geometry</dt><dd>{doc.dataset ? 'Polygons & holes' : 'Polygons, labels, markers'}</dd>
          <dt>{doc.dataset ? 'Bounds' : 'Size'}</dt><dd>{doc.dataset ? `${fixed(doc.dataset.bounds[0])}, ${fixed(doc.dataset.bounds[1])} → ${fixed(doc.dataset.bounds[2])}, ${fixed(doc.dataset.bounds[3])}` : `${doc.width} × ${doc.height}`}</dd>
        </>}
      </dl>
    </section>
    <section className={ui.section} aria-label="Document actions">
      <div className={ui.stack}>
        <button className={`${ui.btn} ${ui.block}`} onClick={() => ws.openImport()}><Icon name="import" /> Import GeoJSON or native JSON</button>
        {advanced && <p className={ui.hint}>2D Polygon collections · no implicit CRS conversion. Drop files on the map to import.</p>}
        {!studio && <button className={`${ui.btn} ${ui.block}`} onClick={() => void ws.openSample()}><Icon name="data" /> Open sample world</button>}
        <button className={`${ui.btn} ${ui.block}`} onClick={() => void ws.newBlank()}>New blank {studio ? 'dataset' : 'world'}</button>
        {ws.recoveryAvailable && <button className={`${ui.btn} ${ui.block}`} onClick={ws.downloadRecovery}>Download original recovery</button>}
      </div>
    </section>
  </>;
}
