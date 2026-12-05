import {measuredHandler} from '@/lib/observability/events';
import { createHmac } from 'node:crypto';
import {cloudContext,requireUser,requireMutation,boundedBody,json,cloudFailure,dbError,CloudError,type CloudContext} from '@/lib/cloud/server';
import {record,UUID,validateV2,enforceDocumentLimits,preflightDocumentLimits,terrainHash,type MapDocumentV2} from '@/lib/map/v2';
import {diffDocuments} from '@/lib/cloud/diff';
type Context={params:Promise<{path?:string[]}>};
function id(value:unknown):string{if(typeof value!=='string'||!UUID.test(value))throw new CloudError(400,'INVALID_ID','Expected UUID.');return value;}
function version(value:unknown):string{if(typeof value!=='string'||!(/^[1-9][0-9]{0,18}$/.test(value))||BigInt(value)>BigInt('9223372036854775807'))throw new CloudError(400,'INVALID_VERSION','Expected decimal version string.');return value;}
function meta(r:Record<string,unknown>){return {id:r.id,workingVersion:r.working_version,headRevisionId:r.head_revision_id,revisionCount:r.revision_count,createdAt:r.created_at,updatedAt:r.updated_at};}
async function row(c:CloudContext,mapId:string){
 const {data,error}=await c.client.from('map_documents').select('*').eq('id',mapId).maybeSingle();dbError(error);
 if(!data)throw new CloudError(404,'NOT_FOUND','Map not found.');return data as Record<string,unknown>;
}
async function revision(c:CloudContext,mapId:string,revisionId:string){
 const {data,error}=await c.client.from('revision_documents').select('id,sequence,parent_revision_id,message,created_at,snapshot').eq('map_id',mapId).eq('id',revisionId).maybeSingle();dbError(error);
 if(!data)throw new CloudError(404,'NOT_FOUND','Revision not found.');return data as Record<string,unknown>;
}
async function asset(c:CloudContext,mapId:string,assetId:string){
 const {data,error}=await c.client.from('map_assets').select('*').eq('map_id',mapId).eq('id',assetId).maybeSingle();dbError(error);
 if(!data)throw new CloudError(404,'NOT_FOUND','Asset not found.');return data as {id:string;storage_key:string;status:string;sha256:string;byte_length:number;resolution:number};
}
async function rpc(c:CloudContext,name:string,p:Record<string,unknown>){const {data,error}=await c.client.rpc(name,p);dbError(error);return data;}
function document(value:unknown):MapDocumentV2{
 let d:MapDocumentV2;try{preflightDocumentLimits(value);d=validateV2(value);enforceDocumentLimits(d);}catch(error){if(error instanceof Error&&/limit|exceeds|Too many/.test(error.message))throw new CloudError(413,'DOCUMENT_LIMIT','Document exceeds operating limits.');throw new CloudError(422,'INVALID_DOCUMENT','Document validation failed.');}
 if(d.terrain?.data.kind==='inline')throw new CloudError(422,'INLINE_TERRAIN','Upload and verify terrain before saving references.');return d;
}
function cursor(value:unknown):string{return Buffer.from(JSON.stringify(value)).toString('base64url');}
function readCursor(value:string|null):Record<string,unknown>|null{
 if(!value)return null;
 try{if(value.length>1000)throw new Error();return JSON.parse(Buffer.from(value,'base64url').toString());}catch{throw new CloudError(400,'INVALID_CURSOR','Invalid list cursor.');}
}
async function dispatch(request:Request,paths:string[],c:CloudContext):Promise<Response>{
 requireUser(c);
 const method=request.method;
 if(method!=='GET')requireMutation(request,c);
 const [mapId,section,item,operation]=paths;
 if(paths.length>4)throw new CloudError(404,'NOT_FOUND','Unknown map operation.');
 if(mapId)id(mapId);
 const url=new URL(request.url);
 if(method==='GET'){
  const limit=Number(url.searchParams.get('limit')??20);
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new CloudError(400,'INVALID_LIMIT','Limit must be 1–100.');
  const page=readCursor(url.searchParams.get('cursor'));
  if(!mapId){
   let query=c.client.from('map_documents').select('id,name,working_version,head_revision_id,revision_count,created_at,updated_at').order('updated_at',{ascending:false}).order('id',{ascending:false}).limit(limit+1);
   if(page){
    if(page.kind!=='maps'||typeof page.time!=='string'||!/^\d{4}-\d{2}-\d{2}T[0-9:.+-]+Z?$/.test(page.time))throw new CloudError(400,'INVALID_CURSOR','Invalid map cursor.');
    const last=id(page.id);query=query.or(`updated_at.lt.${page.time},and(updated_at.eq.${page.time},id.lt.${last})`);
   }
   const {data,error}=await query;dbError(error);const rows=(data??[]) as Record<string,unknown>[];const items=rows.slice(0,limit);const last=items.at(-1);
   return json(c,{items:items.map(r=>({...meta(r),name:r.name})),nextCursor:rows.length>limit&&last?cursor({kind:'maps',time:last.updated_at,id:last.id}):null});
  }
  if(!section){const r=await row(c,mapId);return json(c,{map:meta(r),document:validateV2(r.working_document)});}
  if(section==='revisions'){
   if(item){const r=await revision(c,mapId,id(item));return json(c,{revision:{id:r.id,sequence:r.sequence,parentRevisionId:r.parent_revision_id,message:r.message,createdAt:r.created_at},document:validateV2(r.snapshot)});}
   await row(c,mapId);
   let query=c.client.from('revision_documents').select('id,sequence,parent_revision_id,message,created_at').eq('map_id',mapId).order('sort_sequence',{ascending:false}).limit(limit+1);
   if(page){if(page.kind!=='revisions'||page.mapId!==mapId)throw new CloudError(400,'INVALID_CURSOR','Invalid revision cursor.');query=query.lte('sort_sequence',version(page.upper)).lt('sort_sequence',version(page.last));}
   const {data,error}=await query;dbError(error);const rows=(data??[]) as Record<string,unknown>[];const items=rows.slice(0,limit);const last=items.at(-1);
   return json(c,{items:items.map(r=>({id:r.id,sequence:r.sequence,parentRevisionId:r.parent_revision_id,message:r.message,createdAt:r.created_at})),nextCursor:rows.length>limit&&last?cursor({kind:'revisions',mapId,upper:page?.upper??rows[0].sequence,last:last.sequence}):null});
  }
  if(section==='diff'){
   const from=id(url.searchParams.get('from')),to=url.searchParams.get('to')??'working';
   const a=await revision(c,mapId,from);
   if(to==='working'){const b=await row(c,mapId);return json(c,{fromRevisionId:from,toWorkingVersion:b.working_version,...diffDocuments(validateV2(a.snapshot),validateV2(b.working_document))});}
   const b=await revision(c,mapId,id(to));return json(c,{fromRevisionId:from,toRevisionId:to,...diffDocuments(validateV2(a.snapshot),validateV2(b.snapshot))});
  }
  if(section==='assets'&&item&&operation==='content'){
   const a=await asset(c,mapId,id(item));if(a.status!=='ready')throw new CloudError(409,'ASSET_PENDING','Terrain is not verified.');
   const {data,error}=await c.client.storage.from('map-terrain').download(a.storage_key);if(error||!data)throw new CloudError(503,'ASSET_UNAVAILABLE','Terrain asset unavailable.');
   const bytes=new Uint8Array(await data.arrayBuffer());if(bytes.length!==a.byte_length||await terrainHash(bytes)!==a.sha256)throw new CloudError(422,'CHECKSUM_MISMATCH','Terrain bytes are corrupt.');
   c.headers.set('content-type','application/octet-stream');c.headers.set('x-checksum-sha256',a.sha256);return new Response(bytes,{headers:c.headers});
  }
 }
 if(method==='PUT'&&section==='assets'&&item&&operation==='content'){
  const a=await asset(c,mapId,id(item));if(a.status!=='pending')throw new CloudError(409,'ASSET_IMMUTABLE','Ready terrain cannot be overwritten.');
  const bytes=await boundedBody(request,1048576);
  if(bytes.length!==a.byte_length||await terrainHash(bytes)!==a.sha256)throw new CloudError(422,'CHECKSUM_MISMATCH','Upload does not match reservation.');
  const {error}=await c.client.storage.from('map-terrain').upload(a.storage_key,bytes,{contentType:'application/octet-stream',upsert:false});
  if(error)throw new CloudError(409,'ASSET_UPLOAD_CONFLICT','Upload failed or object already exists. Finalize an existing reservation or retry.');return new Response(null,{status:204,headers:c.headers});
 }
 if(method==='POST'||method==='PUT'){
  let raw:unknown;try{raw=JSON.parse(new TextDecoder().decode(await boundedBody(request,2097152+16384)));}catch(error){if(error instanceof CloudError)throw error;throw new CloudError(400,'INVALID_JSON','Expected JSON.');}
  const keys=!mapId?['requestId','document']:!section?['requestId','expectedVersion','document']:section==='revisions'?['requestId','expectedVersion','expectedHeadRevisionId','document','message']:section==='restore'?['requestId','expectedVersion','revisionId']:operation==='finalize'?['requestId']:['requestId','resolution','encoding','sha256','byteLength'];
  let p:Record<string,unknown>;try{p=record(raw,keys);}catch{throw new CloudError(400,'INVALID_FIELDS','Unknown request fields.');}
  const request_id=id(p.requestId);
  if(!mapId&&method==='POST')return json(c,await rpc(c,'create_map',{document:document(p.document),request_id}),201);
  if(mapId&&!section&&method==='PUT')return json(c,await rpc(c,'save_map',{map_id:mapId,expected_version:version(p.expectedVersion),document:document(p.document),request_id}));
  if(section==='revisions'&&!item&&method==='POST'){
   if(typeof p.message!=='string'||[...p.message.trim()].length<1||[...p.message.trim()].length>200)throw new CloudError(422,'INVALID_MESSAGE','Commit message must contain 1–200 characters.');
   return json(c,await rpc(c,'commit_map',{map_id:mapId,expected_version:version(p.expectedVersion),expected_head:p.expectedHeadRevisionId===null?null:id(p.expectedHeadRevisionId),document:document(p.document),message:p.message.trim(),request_id}),201);
  }
  if(section==='restore'&&!item&&method==='POST')return json(c,await rpc(c,'restore_map',{map_id:mapId,revision_id:id(p.revisionId),expected_version:version(p.expectedVersion),request_id}));
  if(section==='assets'&&!item&&method==='POST')return json(c,await rpc(c,'reserve_map_asset',{map_id:mapId,resolution:p.resolution,encoding:p.encoding,sha256:p.sha256,byte_length:p.byteLength,request_id}),201);
  if(section==='assets'&&item&&operation==='finalize'&&method==='POST'){
   const a=await asset(c,mapId,id(item));
   const {data,error}=await c.client.storage.from('map-terrain').download(a.storage_key);if(error||!data)throw new CloudError(503,'ASSET_UNAVAILABLE','Upload terrain before finalizing.');
   if(data.size>1048576)throw new CloudError(413,'ASSET_LIMIT','Terrain exceeds byte limit.');
   const bytes=new Uint8Array(await data.arrayBuffer());if(bytes.length!==a.byte_length||await terrainHash(bytes)!==a.sha256)throw new CloudError(422,'CHECKSUM_MISMATCH','Stored terrain failed verification.');
   const attestation=createHmac('sha256',c.config.secret).update(`${a.id}:${a.sha256}:${a.byte_length}`).digest('hex');
   return json(c,await rpc(c,'finalize_map_asset',{map_id:mapId,asset_id:a.id,attestation,request_id}));
  }
 }
 throw new CloudError(404,'NOT_FOUND','Unknown map operation.');
}
async function handle(request:Request,context:Context){let c;try{c=await cloudContext(request);return await dispatch(request,(await context.params).path??[],c);}catch(error){return cloudFailure(error,c?.headers);}}
export const GET=measuredHandler('cloud',handle);
export const POST=measuredHandler('cloud',handle);
export const PUT=measuredHandler('cloud',handle);
