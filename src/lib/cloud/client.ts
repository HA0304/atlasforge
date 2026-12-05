import {decodeTerrain,encodeTerrain,terrainHash,validateV2,verifyInlineTerrain,type MapDocumentV2} from '../map/v2';
export function mergePage<T extends {id:string}>(previous:T[],incoming:T[],append:boolean):T[]{
 const items=append?[...previous]:[];
 const ids=new Set(items.map(item=>item.id));
 for(const item of incoming)if(!ids.has(item.id)){items.push(item);ids.add(item.id);}
 return items;
}
export function accountChanged(previousOwner:string|null,nextUser:string|null):boolean {
 // Session expiration is not an account switch and must never erase edits.
 return previousOwner!==null && nextUser!==null && previousOwner!==nextUser;
}
export interface MapMeta {id:string;workingVersion:string;headRevisionId:string|null;revisionCount:string;createdAt:string;updatedAt:string;name?:string}
export interface Mutation {mapId:string;workingVersion:string;headRevisionId:string|null;revisionId?:string}
export interface Revision {id:string;sequence:string;parentRevisionId:string|null;message:string;createdAt:string}
export class CloudClientError extends Error {constructor(readonly status:number,readonly code:string,message:string){super(message);}}
export async function cloudRequest<T>(path:string,method='GET',body?:unknown,csrf?:string):Promise<T>{
 const headers:Record<string,string>={};if(csrf)headers['x-csrf-token']=csrf;
 if(body!==undefined)headers['content-type']='application/json';
 const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers,body:body===undefined?undefined:JSON.stringify(body)});
 const value=await response.json();
 if(!response.ok)throw new CloudClientError(response.status,value.error?.code??'CLOUD_FAILURE',value.error?.message??'Cloud operation failed.');
 return value as T;
}
export async function hydrateTerrain(doc:MapDocumentV2,mapId:string):Promise<MapDocumentV2>{
 if(doc.terrain?.data.kind!=='asset'){await verifyInlineTerrain(doc);return doc;}
 const terrain=doc.terrain,data=terrain.data;
 if(data.kind!=='asset')return doc;
 const response=await fetch(`/api/maps/${mapId}/assets/${data.assetId}/content`,{credentials:'same-origin',cache:'no-store'});
 if(!response.ok)throw new Error('Unable to load terrain. Current map was preserved.');
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(bytes.length!==data.byteLength||await terrainHash(bytes)!==data.sha256)throw new Error('Terrain checksum mismatch.');
 return validateV2({...doc,terrain:{...terrain,data:{kind:'inline',encoding:'height8-v1',elevations:encodeTerrain(bytes),sha256:data.sha256}}});
}
export async function externalizeTerrain(doc:MapDocumentV2,mapId:string,csrf:string):Promise<MapDocumentV2>{
 await verifyInlineTerrain(doc);
 if(doc.terrain?.data.kind!=='inline')return doc;
 const terrain=doc.terrain,data=terrain.data;
 if(data.kind!=='inline')return doc;
 const bytes=decodeTerrain(data.elevations,terrain.resolution);
 const reservation=await cloudRequest<{assetId:string}>(`/api/maps/${mapId}/assets`,'POST',{requestId:crypto.randomUUID(),resolution:terrain.resolution,encoding:'height8-v1',sha256:data.sha256,byteLength:bytes.length},csrf);
 const uploaded=await fetch(`/api/maps/${mapId}/assets/${reservation.assetId}/content`,{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/octet-stream','x-csrf-token':csrf},body:new Uint8Array(bytes)});
 if(!uploaded.ok)throw new Error('Terrain upload failed. Local document remains available.');
 await cloudRequest(`/api/maps/${mapId}/assets/${reservation.assetId}/finalize`,'POST',{requestId:crypto.randomUUID()},csrf);
 return validateV2({...doc,terrain:{...terrain,data:{kind:'asset',encoding:'height8-v1',assetId:reservation.assetId,byteLength:bytes.length,sha256:data.sha256}}});
}
