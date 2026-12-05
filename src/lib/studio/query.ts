import type { MapDocumentV2 } from '../map/v2';
import { validateV2 } from '../map/v2';
import { bounds, object, toGeographic, type Bounds } from './dataset';
import { qaReport } from './workflows';

export type Predicate={property:string;operator:'eq'|'gt'|'gte'|'lt'|'lte';value:string|number|boolean|null};
export type Query = { version: 1; op: 'select' | 'count'; bbox?: Bounds;where?:Predicate } | { version: 1; op: 'validate' };
export type QueryResult = { version: 1; op: Query['op']; ids: string[]; count: number; diagnostics: { code: string; featureId: string; message: string }[] };
export class QueryError extends Error {
  constructor(readonly code: 'INVALID_QUERY' | 'UNSUPPORTED_QUERY' | 'INVALID_RESULT', message: string) { super(message); }
}
export function validateQuery(input: unknown): Query {
  try {
    const q = object(input, ['version', 'op', 'bbox','where']);
    if (q.version !== 1) throw new Error('Expected query version 1.');
    if (!['select', 'count', 'validate'].includes(String(q.op))) throw new QueryError('UNSUPPORTED_QUERY', 'Only select, count and validate are supported; no measurements, buffers or mutations.');
    if (q.op === 'validate' && (q.bbox !== undefined||q.where!==undefined)) throw new Error('validate does not accept bbox.');
    let where:Predicate|undefined;
    if(q.where!==undefined){
      const p=object(q.where,['property','operator','value']);
      if(typeof p.property!=='string'||!p.property||p.property.length>200||['__proto__','constructor','prototype'].includes(p.property)||!['eq','gt','gte','lt','lte'].includes(String(p.operator))||
       !(p.value===null||typeof p.value==='boolean'||(typeof p.value==='string'&&p.value.length<=1000)||(typeof p.value==='number'&&Number.isFinite(p.value)))||
       (p.operator!=='eq'&&typeof p.value!=='number'))throw new Error('Invalid property predicate.');
      where=p as Predicate;
    }
    return { version: 1, op: q.op,...(where?{where}:{}), ...(q.bbox === undefined ? {} : { bbox: bounds(q.bbox) }) } as Query;
  } catch (error) {
    if (error instanceof QueryError) throw error;
    throw new QueryError('INVALID_QUERY', error instanceof Error ? error.message : 'Invalid query.');
  }
}
export function validateQueryResult(value: unknown, doc: MapDocumentV2, query: Query): QueryResult {
  try {
    const r = object(value, ['version', 'op', 'ids', 'count', 'diagnostics']);
    const known = new Set(doc.features.map(f => f.id));
    if (r.version !== 1 || r.op !== query.op || !Array.isArray(r.ids) || r.ids.some(id => typeof id !== 'string' || !known.has(id)) || new Set(r.ids).size !== r.ids.length || r.count !== r.ids.length || !Array.isArray(r.diagnostics) || r.diagnostics.length > 10000) throw new Error('Invalid result identity/count.');
    const diagnostics = r.diagnostics.map(value => {
      const d = object(value, ['code', 'featureId', 'message']);
      if (typeof d.code !== 'string' || !d.code || typeof d.featureId !== 'string' || !known.has(d.featureId) || typeof d.message !== 'string' || d.message.length > 1000) throw new Error('Invalid diagnostic.');
      return { code: d.code, featureId: d.featureId, message: d.message };
    });
    return { version: 1, op: query.op, ids: r.ids as string[], count: r.count as number, diagnostics };
  } catch (error) { throw new QueryError('INVALID_RESULT', error instanceof Error ? error.message : 'Invalid result.'); }
}
export function evaluateQuery(input: unknown, document: MapDocumentV2): QueryResult {
  const query = validateQuery(input), doc = validateV2(document);
  if (!doc.dataset) throw new QueryError('UNSUPPORTED_QUERY', 'Geographic queries require a CRS84 dataset; fictional coordinates are not geographic.');
  const predicate=query.op==='validate'?undefined:query.where;
  const metadata=new Map(doc.dataset.features.map(f=>[f.id,f.properties]));
  if(predicate&&!doc.dataset.features.some(f=>f.properties&&Object.hasOwn(f.properties,predicate.property)))throw new QueryError('INVALID_QUERY','Unknown property in query.');
  const ids = doc.features.filter(feature => {
    if(predicate){
      const value=metadata.get(feature.id)?.[predicate.property],target=predicate.value;
      if(predicate.operator==='eq'){if(value!==target)return false;}
      else if(typeof value!=='number'||typeof target!=='number'||!(predicate.operator==='gt'?value>target:predicate.operator==='gte'?value>=target:predicate.operator==='lt'?value<target:value<=target))return false;
    }
    if (query.op === 'validate' || !query.bbox || feature.kind !== 'polygon') return true;
    const positions = feature.points.map(point => toGeographic(point, doc.dataset!.bounds, doc.width, doc.height));
    const xs = positions.map(p => p[0]), ys = positions.map(p => p[1]);
    const [w, s, e, n] = query.bbox;
    return Math.max(...xs) >= w && Math.min(...xs) <= e && Math.max(...ys) >= s && Math.min(...ys) <= n;
  }).map(f => f.id);
  const diagnostics = query.op === 'validate' ? qaReport(doc).diagnostics.map(({ code, featureId, message }) => ({ code, featureId, message })) : [];
  return validateQueryResult({ version: 1, op: query.op, ids, count: ids.length, diagnostics }, doc, query);
}
