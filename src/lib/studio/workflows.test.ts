import { describe, expect, it } from 'vitest';
import { syntheticDataset, qaReport } from './workflows';
import { evaluateQuery, validateQuery, validateQueryResult } from './query';
import { exportGeoJSON, importGeoJSON } from './geojson';

describe('deterministic Studio workflows', () => {
  it('generates valid repeatable attributed polygons with distinct seeds', () => {
    const doc = syntheticDataset(42, 30);
    expect(syntheticDataset(42, 30)).toEqual(doc);
    expect(syntheticDataset(43, 30)).not.toEqual(doc);
    expect(qaReport(doc)).toMatchObject({ crs: 'OGC:CRS84', featureCount: 30, diagnosticCount: 0 });
    const roundtrip = importGeoJSON(exportGeoJSON(doc));
    expect(roundtrip.features.map(f => f.id)).toEqual(doc.features.map(f => f.id));
    expect(roundtrip.dataset?.features).toEqual(doc.dataset?.features);
  });
  it('evaluates bbox-overlap and count deterministically without mutating data', () => {
    const doc = syntheticDataset(42, 9);
    const before = JSON.stringify(doc);
    const result = evaluateQuery({ version: 1, op: 'select', bbox: [-10, 35, 0, 50] }, doc);
    expect(result.count).toBeGreaterThan(0);
    expect(result.count).toBeLessThan(9);
    expect(evaluateQuery({ version: 1, op: 'count' }, doc).count).toBe(9);
    expect(evaluateQuery({ version: 1, op: 'validate' }, doc).diagnostics).toEqual([]);
    expect(JSON.stringify(doc)).toBe(before);
  });
  it('rejects executable/unknown commands and forged evaluation results', () => {
    expect(() => validateQuery({ version: 1, op: 'sql', sql: 'DROP TABLE maps' })).toThrow();
    expect(() => validateQuery({ version: 1, op: 'buffer' })).toThrow(/Only select/);
    expect(() => validateQuery({ version: 1, op: 'validate', bbox: [0, 0, 1, 1] })).toThrow();
    const doc = syntheticDataset(42, 3);
    expect(() => validateQueryResult({ version: 1, op: 'count', ids: ['foreign'], count: 1, diagnostics: [] }, doc, { version: 1, op: 'count' })).toThrow();
  });
});

it('evaluates allowlisted property filters and rejects unknown properties/operators',()=>{
 const doc=syntheticDataset(42,12);
 const query={version:1,op:'count',where:{property:'category',operator:'eq',value:'park'}};
 expect(evaluateQuery(query,doc).count).toBe(4);
 const numeric=evaluateQuery({version:1,op:'select',where:{property:'score',operator:'gte',value:50}},doc);
 expect(numeric.ids).toEqual(doc.dataset!.features.filter(f=>Number(f.properties?.score)>=50).map(f=>f.id));
 expect(()=>evaluateQuery({...query,where:{property:'missing',operator:'eq',value:1}},doc)).toThrow(/Unknown property/);
 expect(()=>validateQuery({...query,where:{property:'score',operator:'eval',value:'javascript'}})).toThrow();
});
