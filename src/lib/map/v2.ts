import { validateDataset, type Dataset } from '../studio/dataset';
import { validateLegacyMapDocument } from './serialization';
import type { MapDocument as LegacyDocument, MapFeature, PolygonFeature, LabelFeature, TerrainLayer } from './types';
import { validatePromptToMapSpec, type PromptToMapSpec } from '../ai/mapSpec';

export type Layer = {id:string;name:string;visible:boolean;locked:boolean};
export type Settlement = {kind:'settlement';id:string;layerId:string;name:string;position:{x:number;y:number};settlementKind:'town'|'city'|'port';radius:number;color:string};
export type FeatureV2 = ((PolygonFeature|LabelFeature)&{layerId:string}) | Settlement;
export type TerrainV2 = Omit<TerrainLayer,'elevations'> & {data:
  {kind:'inline';encoding:'height8-v1';elevations:string;sha256:string} |
  {kind:'asset';encoding:'height8-v1';assetId:string;byteLength:number;sha256:string}};
export interface MapDocumentV2 {
  dataset?: Dataset;
  version:2; name:string;width:number;height:number;
  theme:'minimalist'|'political'|'parchment';layers:Layer[];features:FeatureV2[];
  terrain:TerrainV2|null;generation:{algorithmVersion:string;spec:PromptToMapSpec & {preset:TerrainLayer['preset'];resolution:TerrainLayer['resolution']}}|null;
}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH=/^[0-9a-f]{64}$/;
export function record(value:unknown,keys:readonly string[]):Record<string,unknown> {
  if(!value || typeof value!=='object' || Array.isArray(value))throw new Error('Expected an object.');
  const result=value as Record<string,unknown>;
  if(Object.keys(result).some(key=>!keys.includes(key)))throw new Error('Unknown document field.');
  return result;
}
function text(value:unknown):string { if(typeof value!=='string'||!value.trim())throw new Error('Expected nonempty string.');return value; }
export function decodeTerrain(elevations:string,resolution:number):Uint8Array {
  if(!/^[A-Za-z0-9+/]*={0,2}$/.test(elevations)||elevations.length%4)throw new Error('Malformed terrain base64.');
  const bytes=Uint8Array.from(atob(elevations),c=>c.charCodeAt(0));
  if(bytes.length!==resolution*resolution||encodeTerrain(bytes)!==elevations)throw new Error('Terrain byte length or padding mismatch.');
  return bytes;
}
export function encodeTerrain(bytes:Uint8Array):string {
  const chunks=[];
  for(let i=0;i<bytes.length;i+=32766)chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+32766))));
  return chunks.join('');
}
export async function terrainHash(bytes:Uint8Array):Promise<string> {
  const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes));
  return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export function validateV2(input:unknown):MapDocumentV2 {
  const v=record(input,['version','name','width','height','theme','layers','features','terrain','generation','dataset']);
  if(v.version!==2||!['minimalist','political','parchment'].includes(String(v.theme)))throw new Error('Unsupported document version/theme.');
  if(!Array.isArray(v.layers)||!v.layers.length||!Array.isArray(v.features))throw new Error('Invalid layers/features.');
  const layers=v.layers.map(value=>{
    const l=record(value,['id','name','visible','locked']);
    if(typeof l.visible!=='boolean'||typeof l.locked!=='boolean')throw new Error('Invalid layer flags.');
    return {id:text(l.id),name:text(l.name),visible:l.visible,locked:l.locked};
  });
  if(new Set(layers.map(l=>l.id)).size!==layers.length)throw new Error('Duplicate layer ID.');
  const existing=new Set(layers.map(l=>l.id));
  const ids=new Set<string>();
  const features=v.features.map(value=>{
    const f=record(value,['kind','id','layerId','name','points','holes','fill','stroke','geography','text','position','fontSize','color','settlementKind','radius']);
    const id=text(f.id),layerId=text(f.layerId);
    if(ids.has(id)||!existing.has(layerId))throw new Error('Duplicate feature ID or missing layer.');
    ids.add(id);
    if(f.kind==='settlement') {
      record(f,['kind','id','layerId','name','position','settlementKind','radius','color']);
      const point=record(f.position,['x','y']);
      if(typeof point.x!=='number'||!Number.isFinite(point.x)||typeof point.y!=='number'||!Number.isFinite(point.y)||point.x<0||point.y<0||point.x>Number(v.width)||point.y>Number(v.height)||typeof f.radius!=='number'||!Number.isFinite(f.radius)||f.radius<=0||!['town','city','port'].includes(String(f.settlementKind)))throw new Error('Invalid settlement.');
      return {kind:'settlement' as const,id,layerId,name:text(f.name),position:{x:point.x,y:point.y},settlementKind:f.settlementKind as Settlement['settlementKind'],radius:f.radius,color:text(f.color)};
    }
    record(f,f.kind==='polygon'?['kind','id','layerId','name','points','holes','fill','stroke','geography']:['kind','id','layerId','text','position','fontSize','color']);
    if(f.kind==='polygon'){
      for(const p of (Array.isArray(f.points)?f.points:[]))record(p,['x','y']);
      if(Array.isArray(f.holes))for(const ring of f.holes){if(Array.isArray(ring))for(const p of ring)record(p,['x','y']);}
      if(f.geography)record(f.geography,['entityId','role','parentId','coastlineComplexity']);
    } else if(f.position)record(f.position,['x','y']);
    return {...f,layerId} as FeatureV2;
  });
  const legacy=validateLegacyMapDocument({version:1,name:v.name,width:v.width,height:v.height,features:features.filter(f=>f.kind!=='settlement')});
  // Reuse legacy geometry validation, preserving layer identities and exact values.
  const checked=new Map(legacy.features.map(f=>[f.id,f]));
  const validatedFeatures=features.map(f=>f.kind==='settlement'?f:{...checked.get(f.id)!,layerId:f.layerId});
  let terrain:TerrainV2|null=null;
  if(v.terrain!==null){
    const t=record(v.terrain,['resolution','preset','seed','seaLevel','data']);
    const data=record(t.data,['kind','encoding','elevations','sha256','assetId','byteLength']);
    if(data.encoding!=='height8-v1'||typeof data.sha256!=='string'||!HASH.test(data.sha256))throw new Error('Invalid terrain encoding/checksum.');
    if(data.kind==='inline'){
      record(data,['kind','encoding','elevations','sha256']);
      if(typeof data.elevations!=='string')throw new Error('Missing terrain bytes.');
      // Legacy validator checks seed/preset/sea level/resolution as well.
      const checked=validateLegacyMapDocument({...legacy,terrain:{...t,elevations:data.elevations}}).terrain!;
      decodeTerrain(data.elevations,checked.resolution);
      terrain={resolution:checked.resolution,preset:checked.preset,seed:checked.seed,seaLevel:checked.seaLevel,data:data as TerrainV2['data']};
    } else if(data.kind==='asset'){
      record(data,['kind','encoding','assetId','byteLength','sha256']);
      if(typeof data.assetId!=='string'||!UUID.test(data.assetId)||!([256,512,1024].includes(Number(t.resolution)))||data.byteLength!==Number(t.resolution)**2)throw new Error('Invalid terrain reference.');
      const dummy=encodeTerrain(new Uint8Array(Number(t.resolution)**2));
      const checked=validateLegacyMapDocument({...legacy,terrain:{...t,elevations:dummy}}).terrain!;
      terrain={resolution:checked.resolution,preset:checked.preset,seed:checked.seed,seaLevel:checked.seaLevel,data:data as TerrainV2['data']};
    }else throw new Error('Invalid terrain data kind.');
  }
  let generation:MapDocumentV2['generation']=null;
  if(v.generation!==null){
    const g=record(v.generation,['algorithmVersion','spec']);
    const spec=validatePromptToMapSpec(g.spec);
    if(!spec.preset||!spec.resolution)throw new Error('Generation provenance must include effective preset/resolution.');
    generation={algorithmVersion:text(g.algorithmVersion),spec:spec as NonNullable<MapDocumentV2['generation']>['spec']};
  }
  const dataset = v.dataset === undefined ? undefined : validateDataset(v.dataset, validatedFeatures, legacy.width, legacy.height);
  if (dataset && (terrain !== null || generation !== null)) throw new Error('Dataset cannot carry fictional terrain/generation.');
  return {...(dataset ? {dataset} : {}),version:2,name:legacy.name,width:legacy.width,height:legacy.height,theme:v.theme as MapDocumentV2['theme'],layers,features:validatedFeatures,terrain,generation};
}
export async function migrateV1(input:LegacyDocument|MapDocumentV2):Promise<MapDocumentV2> {
  if(input.version===2){const doc=validateV2(input);await verifyInlineTerrain(doc);return doc;}
  const legacy=validateLegacyMapDocument(input);
  let terrain:TerrainV2|null=null;
  if(legacy.terrain){
    const {elevations,...meta}=legacy.terrain;
    const bytes=decodeTerrain(elevations,meta.resolution);
    terrain={...meta,data:{kind:'inline',encoding:'height8-v1',elevations:encodeTerrain(bytes),sha256:await terrainHash(bytes)}};
  }
  return validateV2({...legacy,version:2,theme:'minimalist',layers:[{id:'default',name:'Map',visible:true,locked:false}],features:legacy.features.map(f=>({...f,layerId:'default'})),terrain,generation:null});
}
export function preflightDocumentLimits(input:unknown,portable=false):void {
  if(new TextEncoder().encode(JSON.stringify(input)).length>(portable?4:2)*1024*1024)throw new Error('Document exceeds byte limit.');
  if(!input||typeof input!=='object'||Array.isArray(input))return;
  const doc=input as Record<string,unknown>;
  if(Number(doc.width)>8192||Number(doc.height)>8192||(Array.isArray(doc.features)&&doc.features.length>2000)||(Array.isArray(doc.layers)&&doc.layers.length>200))throw new Error('Document exceeds operating limits.');
  let vertices=0;
  if(Array.isArray(doc.features))for(const raw of doc.features){
    if(!raw||typeof raw!=='object')continue;
    const f=raw as Record<string,unknown>;
    if(Array.isArray(f.holes)&&f.holes.length>100)throw new Error('Too many holes.');
    for(const ring of [f.points,...(Array.isArray(f.holes)?f.holes:[])])if(Array.isArray(ring)){
      vertices+=ring.length;if(ring.length>10000)throw new Error('Ring exceeds vertex limit.');
    }
  }
  if(vertices>50000)throw new Error('Document exceeds vertex limit.');
  const work:Array<{value:unknown;path:string}>=[{value:input,path:''}];
  while(work.length){
    const {value,path}=work.pop()!;
    if(typeof value==='string'&&new TextEncoder().encode(value).length>16384 && path!=='terrain.elevations'&&path!=='terrain.data.elevations')throw new Error('String exceeds byte limit.');
    if(Array.isArray(value))for(let i=0;i<value.length;i+=1)work.push({value:value[i],path:`${path}[${i}]`});
    else if(value&&typeof value==='object')for(const [key,child]of Object.entries(value))work.push({value:child,path:path?`${path}.${key}`:key});
  }
}
export function enforceDocumentLimits(doc:MapDocumentV2,portable=false):void {
  preflightDocumentLimits(doc,portable);
  if(new TextEncoder().encode(JSON.stringify(doc)).length>(portable?4:2)*1024*1024)throw new Error('Document exceeds byte limit.');
  if(doc.width>8192||doc.height>8192||doc.features.length>2000||doc.layers.length>200)throw new Error('Document exceeds operating limits.');
  let vertices=0;
  for(const f of doc.features)if(f.kind==='polygon'){
    if((f.holes?.length??0)>100)throw new Error('Too many holes.');
    for(const ring of [f.points,...f.holes??[]]){vertices+=ring.length;if(ring.length>10000)throw new Error('Ring exceeds vertex limit.');}
  }
  if(vertices>50000)throw new Error('Document exceeds vertex limit.');
}
export async function verifyInlineTerrain(doc:MapDocumentV2):Promise<void> {
  if(doc.terrain?.data.kind==='inline' && await terrainHash(decodeTerrain(doc.terrain.data.elevations,doc.terrain.resolution))!==doc.terrain.data.sha256)throw new Error('Terrain checksum mismatch.');
}
// A deliberate renderer adapter; settlement objects are not reclassified on disk.
export function editorView(doc:MapDocumentV2):LegacyDocument {
  return {version:1,sourceV2:doc,name:doc.name,width:doc.width,height:doc.height,features:doc.features.map(f=>f.kind==='settlement'?{kind:'label',id:f.id,text:f.name,position:f.position,fontSize:f.radius*3,color:f.color}:f) as MapFeature[],
    ...(doc.terrain?.data.kind==='inline'?{terrain:{resolution:doc.terrain.resolution,preset:doc.terrain.preset,seed:doc.terrain.seed,seaLevel:doc.terrain.seaLevel,elevations:doc.terrain.data.elevations}}:{})};
}
export async function mergeEditorView(view:LegacyDocument,base:MapDocumentV2|null):Promise<MapDocumentV2>{
  if(base)await verifyInlineTerrain(base);
  const migrated=await migrateV1(view);
  if(!base)return migrated;
  const old=new Map(base.features.map(f=>[f.id,f]));
  const destinationLayer = base.layers.find(layer => layer.visible && !layer.locked);
  if (!destinationLayer && migrated.features.some(f => !old.has(f.id))) throw new Error('No visible unlocked layer accepts new features.');
  const dataset = base.dataset ? {...base.dataset, features: migrated.features.map(f =>
    base.dataset!.features.find(previous => previous.id === f.id) ?? {id:f.id,sourceId:f.id,properties:{}})} : undefined;
  return validateV2({...base,...(dataset ? {dataset} : {}),name:view.name,width:view.width,height:view.height,terrain:migrated.terrain,
    features:migrated.features.map(f=>{
      const previous=old.get(f.id);
      return previous?.kind==='settlement'&&f.kind==='label'?{...previous,name:f.text,position:f.position,color:f.color}:
        {...f,layerId:previous?.layerId??destinationLayer!.id};
    })});
}
