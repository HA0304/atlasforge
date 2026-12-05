import { validateV2, type FeatureV2, type MapDocumentV2 } from '../map/v2';
import { sampleMap } from '../map/sampleMap';
import { importGeoJSON } from '../studio/geojson';
import { syntheticDataset } from '../studio/workflows';
import type { Point } from '../map/types';

export type Workspace = 'studio' | 'sandbox';
export type InterfaceMode = 'simple' | 'advanced';
export function initialDocument(workspace: Workspace): MapDocumentV2 {
  return workspace === 'studio' ? syntheticDataset(42, 24) : validateV2({
    ...sampleMap, version: 2, theme: 'minimalist', terrain: null, generation: null,
    layers: [{ id: 'default', name: 'Map', visible: true, locked: false }],
    features: sampleMap.features.map(f => ({ ...f, layerId: 'default' })),
  });
}
export function blankDocument(workspace: Workspace): MapDocumentV2 {
  return workspace === 'studio' ? importGeoJSON({ type: 'FeatureCollection', features: [] }, 'Untitled dataset') :
    { ...initialDocument('sandbox'), name: 'Untitled world', features: [] };
}
export const palettes = {
  minimalist: { fill: '#b7d8d3', stroke: '#26756b', color: '#243949' },
  political: { fill: '#b8c7ee', stroke: '#3c5595', color: '#26335a' },
  parchment: { fill: '#d9c7a3', stroke: '#6b5b45', color: '#544731' },
} as const;

export function editableLayer(doc: MapDocumentV2): string {
  const layer = doc.layers.find(l => l.visible && !l.locked);
  if (!layer) throw new Error('Show and unlock a layer before adding features.');
  return layer.id;
}
export function synchronizeDataset(doc: MapDocumentV2): MapDocumentV2 {
  if (!doc.dataset) return doc;
  const old = new Map(doc.dataset.features.map(f => [f.id, f]));
  return { ...doc, dataset: { ...doc.dataset, features: doc.features.map(f => old.get(f.id) ?? { id: f.id, sourceId: f.id.startsWith('geo:s:') ? f.id.slice(6) : f.id, properties: {} }) } };
}
export function validateEdit(current: MapDocumentV2, candidate: MapDocumentV2, replacement = false): MapDocumentV2 {
  const checked = validateV2(synchronizeDataset(candidate));
  if (!replacement) {
    const locked = new Set(current.layers.filter(l => l.locked || !l.visible).map(l => l.id));
    const next = new Map(checked.features.map(f => [f.id, f]));
    for (const f of current.features) if (locked.has(f.layerId) && JSON.stringify(f) !== JSON.stringify(next.get(f.id))) {
      throw new Error('Feature belongs to a locked or hidden layer.');
    }
    for (const f of checked.features) if(f.kind==='label'&&f.fontSize<=0&&JSON.stringify(f)!==JSON.stringify(current.features.find(old=>old.id===f.id))) throw new Error('New label edits require a positive font size.');
    for (const f of checked.features) if (!current.features.some(old => old.id === f.id) && !checked.layers.some(l => l.id === f.layerId && l.visible && !l.locked)) {
      throw new Error('New features require a visible unlocked layer.');
    }
  }
  return checked;
}
export function addObject(doc: MapDocumentV2, kind: 'polygon' | 'label' | 'settlement', id: string, points: Point[]): MapDocumentV2 {
  if (doc.dataset && kind !== 'polygon') throw new Error('Geographic datasets currently support polygons only.');
  if(doc.dataset)id=`geo:s:${id}`;
  const layerId = editableLayer(doc), palette = palettes[doc.theme];
  let feature: FeatureV2;
  if (kind === 'polygon') feature = { kind, id, layerId, name: `Polygon ${doc.features.length + 1}`, points, fill: palette.fill, stroke: palette.stroke };
  else {
    if (!points[0]) throw new Error('Choose a position inside the document.');
    feature = kind === 'label' ? { kind, id, layerId, text: 'New label', position: points[0], fontSize: 22, color: palette.color } :
      { kind, id, layerId, name: 'New settlement', position: points[0], radius: 6, settlementKind: 'town', color: palette.color };
  }
  return validateEdit(doc, { ...doc, features: [...doc.features, feature] });
}
export function interfacePreferences(storage: Pick<Storage, 'getItem'>): { mode: InterfaceMode; theme: 'light' | 'dark' } {
  try { return { mode: storage.getItem('atlasforge-editor-mode') === 'advanced' ? 'advanced' : 'simple', theme: storage.getItem('atlasforge-editor-theme') === 'dark' ? 'dark' : 'light' }; }
  catch { return { mode: 'simple', theme: 'light' }; }
}
