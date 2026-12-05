import { describe, expect, it } from 'vitest';
import { importGeoJSON, exportGeoJSON } from './geojson';
import { editorView, mergeEditorView, migrateV1, validateV2 } from '../map/v2';
import { sampleMap } from '../map/sampleMap';
import { diffDocuments } from '../cloud/diff';

export const geographicFixture = {
  type: 'FeatureCollection', features: [{
    type: 'Feature', id: 7, properties: { name: 'Harbour district', population: 203, active: true, tags: ['coast'], notes: null },
    geometry: { type: 'Polygon', coordinates: [
      [[10, 20], [14, 20], [14, 24], [10, 24], [10, 20]],
      [[11, 21], [11, 22], [12, 22], [12, 21], [11, 21]],
    ] },
  }],
};
describe('bounded geographic interoperability', () => {
  it('preserves geographic coordinates, holes, typed identities and properties through native editing adapters', async () => {
    const doc = importGeoJSON(geographicFixture);
    expect(doc.features[0].id).toBe('geo:n:7');
    const view = editorView(doc);
    expect(await mergeEditorView(view, doc)).toEqual(doc);
    const output = exportGeoJSON(doc);
    expect(output).toEqual(geographicFixture);
    expect(importGeoJSON(output)).toEqual(doc);
    const changed = validateV2({ ...doc, dataset: { ...doc.dataset!, features: [{ ...doc.dataset!.features[0], properties: { population: 204 } }] } });
    expect(diffDocuments(doc, changed).metadataChanged).toContain('dataset');
  });
  it('distinguishes numeric/string IDs and stabilizes absent IDs', () => {
    const feature = geographicFixture.features[0];
    const doc = importGeoJSON({ type: 'FeatureCollection', features: [feature, { ...feature, id: '7' }, { ...feature, id: undefined, properties: null }] });
    expect(new Set(doc.features.map(f => f.id)).size).toBe(3);
    expect(importGeoJSON(exportGeoJSON(doc)).features.map(f => f.id)).toEqual(doc.features.map(f => f.id));
  });
  it('never exports fictional coordinates as geographic and preserves old imports', async () => {
    const doc = await migrateV1(sampleMap);
    expect(doc.dataset).toBeUndefined();
    expect(() => exportGeoJSON(doc)).toThrow(/Fictional/);
  });
  it('rejects unsupported CRS/geometries, unknown fields, bad closure and dangerous properties', () => {
    expect(() => importGeoJSON({ ...geographicFixture, crs: 'EPSG:4326' })).toThrow();
    for (const kind of ['Point', 'MultiPolygon', 'LineString', 'GeometryCollection']) {
      expect(() => importGeoJSON({ type: 'FeatureCollection', features: [{ ...geographicFixture.features[0], geometry: { type: kind, coordinates: [] } }] })).toThrow();
    }
    for (const coordinates of [
      [[[10, 20], [11, 21], [12, 20], [13, 20]]],
      [[[170, 0], [-170, 0], [170, 5], [170, 0]]],
      [[[10, 20, 3], [11, 21], [12, 20], [10, 20]]],
    ]) expect(() => importGeoJSON({ type: 'FeatureCollection', features: [{ ...geographicFixture.features[0], geometry: { type: 'Polygon', coordinates } }] })).toThrow();
    const properties = JSON.parse('{"__proto__":{"polluted":true}}');
    expect(() => importGeoJSON({ type: 'FeatureCollection', features: [{ ...geographicFixture.features[0], properties }] })).toThrow(/Unsafe/);
  });
  it('rejects orphan metadata and out-of-range edits; accepts empty collections', () => {
    const doc = importGeoJSON(geographicFixture);
    expect(() => validateV2({ ...doc, dataset: { ...doc.dataset!, features: [] } })).toThrow();
    expect(exportGeoJSON(importGeoJSON({ type: 'FeatureCollection', features: [] })).features).toEqual([]);
    const narrow = importGeoJSON({ type: 'FeatureCollection', features: [{ ...geographicFixture.features[0], geometry: { type: 'Polygon', coordinates: [[[179, 0], [180, 0], [180, 1], [179, 1], [179, 0]]] } }] });
    expect(() => validateV2({ ...narrow, features: narrow.features.map(f => f.kind === 'polygon' ? { ...f, points: f.points.map(p => ({ ...p, x: p.x + 200 })) } : f) })).toThrow(/Geographic/);
  });
});
