'use client';
import { useMemo } from 'react';
import { palettes } from '@/lib/editor/workspace';
import type { MapDocumentV2 } from '@/lib/map/v2';
import { useWorkspace } from './WorkspaceContext';
import { Icon } from './icons';
import ui from './ui.module.css';
import styles from './workspace.module.css';

/** The layers spine: present in every dock category. Lock/order/add/theme are Advanced. */
export function LayersSection() {
  const ws = useWorkspace();
  const { doc, advanced, commit } = ws;
  const counts = useMemo(() => { const map = new Map<string, number>(); for (const f of doc.features) map.set(f.layerId, (map.get(f.layerId) ?? 0) + 1); return map; }, [doc.features]);
  const set = (id: string, patch: Partial<MapDocumentV2['layers'][number]>) => commit({ ...doc, layers: doc.layers.map(l => l.id === id ? { ...l, ...patch } : l) });
  const move = (index: number, to: number) => { const layers = [...doc.layers]; [layers[index], layers[to]] = [layers[to], layers[index]]; commit({ ...doc, layers }); };
  return <section className={ui.section} aria-label="Layers">
    <h3 className={ui.sectionTitle}>Layers <span className={ui.count}>{doc.layers.length}</span></h3>
    <div className={ui.stack}>
      {doc.layers.map((layer, index) => <div key={layer.id} className={styles.layerRow} data-layer-id={layer.id}>
        <button className={`${ui.iconBtn} ${ui.iconBtnSm}`} aria-pressed={layer.visible} aria-label={`${layer.visible ? 'Hide' : 'Show'} layer ${layer.name}`} title={layer.visible ? 'Hide layer' : 'Show layer'} onClick={() => set(layer.id, { visible: !layer.visible })}><Icon name={layer.visible ? 'eye' : 'eyeOff'} /></button>
        {advanced
          ? <input className={`${ui.input} ${ui.grow}`} aria-label={`Layer name ${index + 1}`} key={layer.id + layer.name} defaultValue={layer.name} onBlur={e => { if (e.target.value && e.target.value !== layer.name) set(layer.id, { name: e.target.value }); }} />
          : <span className={styles.name}>{layer.name}</span>}
        <span className={`${ui.mono} ${ui.hint}`} title="Features on this layer">{counts.get(layer.id) ?? 0}</span>
        {advanced && <>
          <button className={`${ui.iconBtn} ${ui.iconBtnSm}`} aria-pressed={layer.locked} aria-label={`${layer.locked ? 'Unlock' : 'Lock'} layer ${layer.name}`} title={layer.locked ? 'Unlock layer' : 'Lock layer'} onClick={() => set(layer.id, { locked: !layer.locked })}><Icon name={layer.locked ? 'lock' : 'unlock'} /></button>
          <button className={`${ui.iconBtn} ${ui.iconBtnSm}`} aria-label={`Move layer ${layer.name} down`} title="Move down (draw earlier)" disabled={!index} onClick={() => move(index, index - 1)}><Icon name="chevronDown" /></button>
          <button className={`${ui.iconBtn} ${ui.iconBtnSm}`} aria-label={`Move layer ${layer.name} up`} title="Move up (draw later)" disabled={index === doc.layers.length - 1} onClick={() => move(index, index + 1)}><Icon name="chevronUp" /></button>
        </>}
      </div>)}
      {advanced && <>
        <button className={ui.btn} onClick={() => commit({ ...doc, layers: [...doc.layers, { id: crypto.randomUUID(), name: `Layer ${doc.layers.length + 1}`, visible: true, locked: false }] })}>Add layer</button>
        <label className={ui.field}><span>Artwork theme</span>
          <select className={ui.select} value={doc.theme} onChange={e => commit({ ...doc, theme: e.target.value as MapDocumentV2['theme'] })}>{Object.keys(palettes).map(theme => <option key={theme} value={theme}>{theme}</option>)}</select></label>
        <button className={ui.btn} onClick={() => { const palette = palettes[doc.theme]; commit({ ...doc, features: doc.features.map(f => f.kind === 'polygon' ? { ...f, fill: palette.fill, stroke: palette.stroke } : { ...f, color: palette.color }) }, 'Applied artwork palette as one undoable action'); }}>Apply palette to artwork</button>
      </>}
    </div>
  </section>;
}
