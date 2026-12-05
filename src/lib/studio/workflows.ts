import type { MapDocumentV2 } from '../map/v2';
import { editorView } from '../map/v2';
import { validateSpatialGeometry } from '../geometry/spatialQa';
import { createSeededRandom } from '../generation/noise';
import { bounds, type Bounds } from './dataset';
import { importGeoJSON } from './geojson';

export function syntheticDataset(seed: number, count: number, extent: Bounds = [-10, 35, 10, 50]): MapDocumentV2 {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Number.isInteger(count) || count < 1 || count > 500) throw new Error('Expected uint32 seed and 1–500 polygons.');
  const box = bounds(extent), random = createSeededRandom(seed);
  const columns = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / columns);
  const dx = (box[2] - box[0]) / columns, dy = (box[3] - box[1]) / rows;
  if (dx > 180) throw new Error('Synthetic cells cannot cross the antimeridian.');
  return importGeoJSON({ type: 'FeatureCollection', features: Array.from({ length: count }, (_, i) => {
    const x = box[0] + (i % columns + 0.1 + random.next() * 0.15) * dx;
    const y = box[1] + (Math.floor(i / columns) + 0.1 + random.next() * 0.15) * dy;
    const width = dx * (0.4 + random.next() * 0.25), height = dy * (0.4 + random.next() * 0.25);
    return { type: 'Feature', id: `synthetic:${i}`, properties: { name: `District ${i + 1}`, category: ['residential', 'commercial', 'park'][i % 3], score: Math.floor(random.next() * 100), seed },
      geometry: { type: 'Polygon', coordinates: [[[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]]] } };
  }) }, `Synthetic districts · seed ${seed}`);
}

export function qaReport(doc: MapDocumentV2) {
  const diagnostics = validateSpatialGeometry(editorView(doc));
  return { version: 1 as const, document: doc.name, crs: doc.dataset?.crs ?? 'DOCUMENT_SPACE',
    featureCount: doc.features.length, diagnosticCount: diagnostics.length, diagnostics };
}
