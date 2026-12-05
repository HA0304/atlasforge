import type { MapDocumentV2 } from '../map/v2';
export function canonical(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value!==null&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
  return JSON.stringify(value);
}
export function diffDocuments(from:MapDocumentV2,to:MapDocumentV2){
  const a=new Map(from.features.map(f=>[f.id,f])),b=new Map(to.features.map(f=>[f.id,f]));
  const added=[...b.keys()].filter(id=>!a.has(id)).sort();
  const removed=[...a.keys()].filter(id=>!b.has(id)).sort();
  const changed=[...b.keys()].filter(id=>a.has(id)&&canonical(a.get(id))!==canonical(b.get(id))).sort();
  const terrain=(d:MapDocumentV2)=>d.terrain?{resolution:d.terrain.resolution,preset:d.terrain.preset,seed:d.terrain.seed,seaLevel:d.terrain.seaLevel,sha256:d.terrain.data.sha256}:null;
  const metadataChanged=(['name','width','height','theme','layers','generation','dataset'] as const).filter(k=>canonical(from[k])!==canonical(to[k])) as string[];
  if(canonical(terrain(from))!==canonical(terrain(to)))metadataChanged.push('terrain');
  return {added,removed,changed,metadataChanged};
}
