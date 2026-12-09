'use client';
import { Fragment } from 'react';
import { featureIsEditable } from '@/lib/map/layers';
import { useWorkspace } from './WorkspaceContext';
import { ColorField } from './ColorField';
import { featureLabel } from './featureBounds';
import { Icon } from './icons';
import ui from './ui.module.css';

const shortcuts: [string, string][] = [['V', 'Select'], ['H', 'Pan'], ['P', 'Polygon'], ['Space + drag', 'Pan from any tool'], ['Enter', 'Finish polygon'], ['Backspace', 'Remove last vertex'], ['Esc', 'Cancel drawing'], ['Ctrl/⌘ Z', 'Undo']];

export function EditPanel() {
  const ws = useWorkspace();
  const { selected, doc, view, advanced, drawing, tool } = ws;
  const editable = selected ? featureIsEditable(view, selected.id) : false;
  return <>
    {tool === 'draw' && <section className={ui.section} aria-label="Drawing">
      <h3 className={ui.sectionTitle}>Drawing polygon <span className={ui.count}>{drawing.length} vertices</span></h3>
      <div className={ui.stack}>
        <p className={ui.hint}>Click to add vertices inside the sheet. Click the first vertex, press Enter or double-click to close.</p>
        <div className={ui.row}>
          <button className={ui.btnPrimary} disabled={drawing.length < 3} onClick={ws.finishPolygon}>Finish polygon</button>
          <button className={ui.btn} disabled={!drawing.length} onClick={ws.removeLastVertex}>Remove last</button>
          <button className={ui.btn} onClick={ws.cancelInteraction}>Cancel</button>
        </div>
        {drawing.length < 3 && <p className={ui.hint}>A polygon needs at least 3 vertices.</p>}
      </div>
    </section>}
    {selected
      ? <section className={ui.section} aria-label="Selected feature">
        <h3 className={ui.sectionTitle}>{selected.kind} <span className={`${ui.chip}`}>{selected.kind === 'polygon' ? `${selected.points.length} vertices` : 'point'}</span></h3>
        <div className={ui.stack}>
          <label className={ui.field}><span>Name</span>
            <input className={ui.input} key={selected.id + featureLabel(selected)} defaultValue={featureLabel(selected)} disabled={!editable}
              onBlur={e => { const name = e.target.value; if (name !== featureLabel(selected)) ws.updateSelected(f => f.kind === 'label' ? { ...f, text: name } : { ...f, name }); }}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
          {advanced && <p className={`${ui.hint} ${ui.mono}`}>{selected.id}</p>}
          {selected.kind === 'polygon'
            ? <>
              <ColorField label="Fill" value={selected.fill} disabled={!editable} onCommit={v => ws.updateSelected(f => f.kind === 'polygon' ? { ...f, fill: v } : f)} />
              <ColorField label="Stroke" value={selected.stroke} disabled={!editable} onCommit={v => ws.updateSelected(f => f.kind === 'polygon' ? { ...f, stroke: v } : f)} />
            </>
            : <>
              <label className={ui.field}><span>{selected.kind === 'label' ? 'Font size' : 'Marker radius'}</span>
                <input className={`${ui.input} ${ui.mono}`} type="number" min={1} key={selected.id + (selected.kind === 'label' ? selected.fontSize : selected.radius)} defaultValue={selected.kind === 'label' ? selected.fontSize : selected.radius} disabled={!editable}
                  onBlur={e => ws.updateSelected(f => f.kind === 'label' ? { ...f, fontSize: Number(e.target.value) } : f.kind === 'settlement' ? { ...f, radius: Number(e.target.value) } : f)} /></label>
              <ColorField label="Colour" value={selected.color} disabled={!editable} onCommit={v => ws.updateSelected(f => f.kind === 'polygon' ? f : { ...f, color: v })} />
            </>}
          {selected.kind === 'settlement' && <label className={ui.field}><span>Settlement kind</span>
            <select className={ui.select} value={selected.settlementKind} onChange={e => ws.updateSelected(f => f.kind === 'settlement' ? { ...f, settlementKind: e.target.value as 'town' | 'city' | 'port' } : f)}><option value="town">Town</option><option value="city">City</option><option value="port">Port</option></select></label>}
          {advanced && <label className={ui.field}><span>Feature layer</span>
            <select className={ui.select} value={selected.layerId} disabled={!editable} onChange={e => ws.updateSelected(f => ({ ...f, layerId: e.target.value }))}>{doc.layers.map(layer => <option key={layer.id} value={layer.id} disabled={!layer.visible || layer.locked}>{layer.name}</option>)}</select></label>}
          {advanced && doc.dataset && <label className={ui.field}><span>Feature properties (JSON)</span>
            <textarea className={ui.textarea} rows={5} key={selected.id + JSON.stringify(doc.dataset.features.find(f => f.id === selected.id)?.properties)} defaultValue={JSON.stringify(doc.dataset.features.find(f => f.id === selected.id)?.properties, null, 2)}
              onBlur={e => { try { const properties: unknown = JSON.parse(e.target.value); ws.commit({ ...doc, dataset: { ...doc.dataset!, features: doc.dataset!.features.map(f => f.id === selected.id ? { ...f, properties: properties as typeof f.properties } : f) } }); } catch (failure) { ws.showError(failure); } }} /></label>}
          {!editable && <p className={ui.hint}>This feature is on a locked or hidden layer. Unlock or show the layer below to edit it.</p>}
          <div className={ui.row}>
            <button className={ui.btn} onClick={() => ws.revealFeature(selected.id)}><Icon name="fit" /> Zoom to feature</button>
            <button className={ui.btnDanger} disabled={!editable} onClick={() => ws.deleteFeature(selected.id)}><Icon name="trash" /> Delete</button>
          </div>
          <p className={ui.hint}>Drag to move, drag a vertex to reshape. Each gesture is one undo step.</p>
        </div>
      </section>
      : <section className={ui.section} aria-label="No selection">
        <h3 className={ui.sectionTitle}>Properties</h3>
        <p className={ui.hint}>Nothing selected. Click a feature on the map, press <kbd className={ui.kbd}>Tab</kbd> to move between features, or pick a row in Objects.</p>
      </section>}
    <section className={ui.section} aria-label="Keyboard shortcuts">
      <h3 className={ui.sectionTitle}>Shortcuts</h3>
      <dl className={ui.kv}>
        {shortcuts.map(([key, label]) => <Fragment key={key}><dt><kbd className={ui.kbd}>{key}</kbd></dt><dd style={{ fontFamily: 'var(--font-ui)' }}>{label}</dd></Fragment>)}
        {ws.workspace === 'sandbox' && <><dt><kbd className={ui.kbd}>T / S</kbd></dt><dd style={{ fontFamily: 'var(--font-ui)' }}>Label / settlement</dd></>}
      </dl>
    </section>
  </>;
}
