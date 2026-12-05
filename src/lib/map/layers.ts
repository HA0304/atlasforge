import type { MapDocument, MapFeature } from './types';

export function featureIsEditable(map: MapDocument, id: string): boolean {
  if (!map.sourceV2) return true;
  const feature = map.sourceV2.features.find(item => item.id === id);
  if (!feature) return map.sourceV2.layers.some(layer => layer.visible && !layer.locked);
  const layer = map.sourceV2.layers.find(item => item.id === feature.layerId);
  return !!layer && layer.visible && !layer.locked;
}

export function visibleFeatures(map: MapDocument): MapFeature[] {
  if (!map.sourceV2) return map.features;
  const source = new Map(map.sourceV2.features.map(feature => [feature.id, feature]));
  const destination = map.sourceV2.layers.find(layer => layer.visible && !layer.locked)?.id;
  const layers = new Map(map.sourceV2.layers.map((layer, index) => [layer.id, { ...layer, index }]));
  return map.features.filter(feature => {
    const original = source.get(feature.id);
    return layers.get(original?.layerId ?? destination ?? "")?.visible;
  }).sort((a, b) => (layers.get(source.get(a.id)?.layerId ?? destination ?? '')?.index ?? 0) -
    (layers.get(source.get(b.id)?.layerId ?? destination ?? '')?.index ?? 0));
}
