import { importGeoJSON, exportGeoJSON } from '../studio/geojson';
import { describe, expect, it } from 'vitest';
import { addObject, blankDocument, initialDocument, interfacePreferences, validateEdit } from './workspace';
import { validateV2 } from '../map/v2';

describe('shared workspace contracts', () => {
  it('keeps geographic and fictional blank maps distinct', () => {
    expect(blankDocument('studio').dataset?.crs).toBe('OGC:CRS84');
    expect(blankDocument('sandbox').dataset).toBeUndefined();
    expect(initialDocument('sandbox').features.length).toBeGreaterThan(0);
  });
  it('preserves functional settlement/label editing and rejects geographic misuse', () => {
    const world = addObject(blankDocument('sandbox'), 'settlement', 'port', [{ x: 40, y: 60 }]);
    expect(validateV2(JSON.parse(JSON.stringify(world))).features[0]).toMatchObject({ kind: 'settlement', radius: 6 });
    expect(addObject(world, 'label', 'label', [{ x: 80, y: 90 }]).features).toHaveLength(2);
    expect(() => addObject(blankDocument('studio'), 'label', 'label', [{ x: 80, y: 90 }])).toThrow(/polygons/);
  });
  it('rejects locked edits and malformed drawing without mutating the source', () => {
    const doc = initialDocument('sandbox'); doc.layers[0].locked = true;
    expect(() => validateEdit(doc, { ...doc, features: [] })).toThrow(/locked/);
    expect(() => addObject(doc, 'polygon', 'new', [{ x: 1, y: 1 }])).toThrow();
    expect(doc.features.length).toBeGreaterThan(0);
    expect(validateEdit(doc, blankDocument('sandbox'), true).features).toEqual([]);
  });
  it('keeps newly drawn geographic feature IDs stable through interchange',()=>{
    const doc=addObject(blankDocument('studio'),'polygon','drawn',[{x:100,y:100},{x:200,y:100},{x:150,y:200}]);
    expect(importGeoJSON(exportGeoJSON(doc)).features.map(f=>f.id)).toEqual(doc.features.map(f=>f.id));
  });
  it('reads persistent interface preferences defensively without touching map content', () => {
    expect(interfacePreferences({ getItem: key => key.endsWith('mode') ? 'advanced' : 'dark' })).toEqual({ mode: 'advanced', theme: 'dark' });
    expect(interfacePreferences({ getItem: () => 'corrupt' })).toEqual({ mode: 'simple', theme: 'light' });
    expect(interfacePreferences({ getItem: () => { throw new Error('Denied'); } })).toEqual({ mode: 'simple', theme: 'light' });
  });
});
