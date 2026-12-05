import { validateDataset } from '../studio/dataset';
import type { FeatureV2 } from '../map/v2';
import { featureIsEditable } from '../map/layers';
import { createHistory, pushHistory, type HistoryState } from './history';
import { serializeMapDocument, validateMapDocument } from '../map/serialization';
import type { MapDocument, Point } from '../map/types';

export function isPointInDocument(point: Point, map: Pick<MapDocument, 'width' | 'height'>): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.y >= 0 && point.x <= map.width && point.y <= map.height;
}

// Validate before touching either the document or history, including deletion/import.
export function commitDocument(
  current: MapDocument,
  candidate: MapDocument,
  history: HistoryState<MapDocument> = createHistory(current),
): HistoryState<MapDocument> {
  // Switching documents/import is explicitly confirmed by callers; in-place
  // edits cannot mutate features on locked or hidden layers.
  if (candidate.sourceV2 === current.sourceV2) {
    if (current.sourceV2 && candidate.features.some(f => !current.features.some(old => old.id === f.id)) &&
        !current.sourceV2.layers.some(layer => layer.visible && !layer.locked)) throw new Error('No visible unlocked layer accepts new features.');
    for (const feature of current.features) {
      if (!featureIsEditable(current, feature.id) &&
          JSON.stringify(feature) !== JSON.stringify(candidate.features.find(item => item.id === feature.id))) {
        throw new Error('Feature belongs to a locked or hidden layer.');
      }
    }
  }
  if (candidate.sourceV2?.dataset) {
    const metadata = candidate.sourceV2.dataset;
    validateDataset({...metadata, features: candidate.features.map(feature =>
      metadata.features.find(item => item.id === feature.id) ?? {id:feature.id,sourceId:feature.id,properties:{}})},
      candidate.features as FeatureV2[], candidate.width, candidate.height);
  }
  const checked = validateMapDocument(candidate);
  const validated = candidate.sourceV2 ? {...checked, sourceV2:candidate.sourceV2} : checked;
  return serializeMapDocument(current) === serializeMapDocument(validated) &&
    JSON.stringify(current.sourceV2) === JSON.stringify(validated.sourceV2)
    ? history
    : pushHistory(history, validated);
}
