import { validateV2, preflightDocumentLimits, type MapDocumentV2, type FeatureV2 } from '../map/v2';
import { polygonSignedArea } from '../geometry/polygons';
import { bounds, jsonValue, object, toDocument, toGeographic, type Dataset } from './dataset';

function position(value: unknown): [number, number] {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(n => typeof n === 'number' && Number.isFinite(n)) ||
      value[0] < -180 || value[0] > 180 || value[1] < -90 || value[1] > 90) throw new Error('Expected 2D longitude,latitude in degrees.');
  return value as [number, number];
}
export function importGeoJSON(input: unknown, name = 'Imported dataset'): MapDocumentV2 {
  if (new TextEncoder().encode(JSON.stringify(input)).length > 4 * 1024 * 1024) throw new Error('GeoJSON exceeds 4 MiB.');
  const root = object(input, ['type', 'features']);
  if (root.type !== 'FeatureCollection' || !Array.isArray(root.features) || root.features.length > 2000) throw new Error('Expected bounded Polygon FeatureCollection.');
  let total = 0;
  const ids = new Set<string>();
  const rows = root.features.map((value, index) => {
    const f = object(value, ['type', 'id', 'properties', 'geometry']);
    if (f.type !== 'Feature') throw new Error(`features[${index}]: expected Feature.`);
    const sourceId = f.id === undefined ? `atlasforge:anonymous:${index}` : f.id;
    if (!((typeof sourceId === 'string' && sourceId.trim()) || (typeof sourceId === 'number' && Number.isSafeInteger(sourceId)))) throw new Error('Feature ID must be nonempty string or safe integer.');
    const id = `geo:${typeof sourceId === 'string' ? 's' : 'n'}:${sourceId}`;
    if (ids.has(id)) throw new Error('Duplicate feature ID.');
    ids.add(id);
    if (f.properties !== null && (!f.properties || typeof f.properties !== 'object' || Array.isArray(f.properties))) throw new Error('Feature properties must be object or null.');
    jsonValue(f.properties);
    const g = object(f.geometry, ['type', 'coordinates']);
    if (g.type !== 'Polygon' || !Array.isArray(g.coordinates) || !g.coordinates.length || g.coordinates.length > 101) throw new Error(`features[${index}]: unsupported geometry; beta requires Polygon.`);
    const rings = g.coordinates.map(value => {
      if (!Array.isArray(value) || value.length < 4 || value.length > 10001) throw new Error('Invalid closed polygon ring.');
      total += value.length - 1;
      if (total > 50000) throw new Error('GeoJSON exceeds vertex limit.');
      const coords = value.map(position);
      const first = coords[0], last = coords[coords.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) throw new Error('GeoJSON rings must explicitly close.');
      if (coords.some(([lon], i) => Math.abs(lon - coords[(i + 1) % coords.length][0]) > 180)) throw new Error('Antimeridian crossing is unsupported.');
      return coords.slice(0, -1);
    });
    return { id, sourceId: sourceId as string | number, properties: f.properties as Dataset['features'][number]['properties'], rings };
  });
  let west = 180, south = 90, east = -180, north = -90;
  for (const row of rows) for (const ring of row.rings) for (const [lon, lat] of ring) {
    west = Math.min(west, lon); east = Math.max(east, lon); south = Math.min(south, lat); north = Math.max(north, lat);
  }
  const extent = bounds(rows.length ? [west, south, east, north] : [-180, -90, 180, 90]);
  const features: FeatureV2[] = rows.map(row => ({
    kind: 'polygon', id: row.id, layerId: 'dataset', name: typeof row.properties?.name === 'string' && row.properties.name.trim() ? row.properties.name : String(row.sourceId),
    points: row.rings[0].map(([lon, lat]) => toDocument(lon, lat, extent)),
    ...(row.rings.length > 1 ? { holes: row.rings.slice(1).map(ring => ring.map(([lon, lat]) => toDocument(lon, lat, extent))) } : {}),
    fill: '#b7d8d3', stroke: '#26756b',
  }));
  const candidate = { version: 2, name, width: 1200, height: 800, theme: 'minimalist', layers: [{ id: 'dataset', name: 'Dataset', visible: true, locked: false }], features, terrain: null, generation: null,
    dataset: { version: 1, crs: 'OGC:CRS84', bounds: extent, features: rows.map(({ id, sourceId, properties }) => ({ id, sourceId, properties })) } };
  preflightDocumentLimits(candidate, true);
  return validateV2(candidate);
}
export function exportGeoJSON(input: MapDocumentV2) {
  const doc = validateV2(input);
  if (!doc.dataset) throw new Error('Fictional coordinates have no geographic CRS. Import a geographic dataset first.');
  const metadata = new Map(doc.dataset.features.map(item => [item.id, item]));
  const features = doc.features.map(feature => {
    if (feature.kind !== 'polygon') throw new Error('Unsupported native geometry.');
    const coordinates = [feature.points, ...(feature.holes ?? [])].map((ring, index) => {
      const coords = ring.map(point => toGeographic(point, doc.dataset!.bounds, doc.width, doc.height));
      const area = polygonSignedArea(coords.map(([x, y]) => ({ x, y })));
      if ((area > 0) !== (index === 0)) coords.reverse();
      // Floating point errors at the legal coordinate endpoints are clamped only
      // within the validator's 1e-9 tolerance, never rounded across the dataset.
      const bounded = coords.map(([lon, lat]) => [Math.max(-180, Math.min(180, lon)), Math.max(-90, Math.min(90, lat))]);
      return [...bounded, [...bounded[0]]];
    });
    const meta = metadata.get(feature.id)!;
    return { type: 'Feature' as const, id: meta.sourceId ?? meta.id, properties: meta.properties, geometry: { type: 'Polygon' as const, coordinates } };
  });
  return { type: 'FeatureCollection' as const, features };
}
