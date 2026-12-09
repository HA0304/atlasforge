"use client";
import {useEffect,useRef,useState} from 'react';
import {useConfirm} from './workspace/confirm';
import ui from './workspace/ui.module.css';
import {accountChanged,mergePage,cloudRequest,externalizeTerrain,hydrateTerrain,type MapMeta,type Mutation,type Revision} from '@/lib/cloud/client';
import {createEmptyMapDocument} from '@/lib/map/serialization';
import {canonical,diffDocuments} from '@/lib/cloud/diff';
import {validateV2,migrateV1,type MapDocumentV2} from '@/lib/map/v2';

interface Props {
 embedded?:boolean;
 getDocument:()=>Promise<MapDocumentV2>;
 applyDocument:(doc:MapDocumentV2,mode:'open'|'restore',owner?:string|null,clearCache?:boolean)=>void;
 // Protect asynchronous load/restore against intervening local edits.
 getEditToken:()=>unknown;
}
export function CloudMaps({getDocument,applyDocument,getEditToken,embedded=false}:Props){
 const confirm=useConfirm();
 const [open,setOpen]=useState(embedded),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[csrf,setCsrf]=useState<string|null>(null),[user,setUser]=useState<string|null>(null);
 const [maps,setMaps]=useState<MapMeta[]>([]),[active,setActive]=useState<MapMeta|null>(null),[revisions,setRevisions]=useState<Revision[]>([]),[message,setMessage]=useState('');
 const [mapCursor,setMapCursor]=useState<string|null>(null),[revisionCursor,setRevisionCursor]=useState<string|null>(null);
 const activeRef=useRef<MapMeta|null>(null),busyRef=useRef(false);
 const identityRef=useRef<string|null>(null);
 const pendingRef=useRef<{key:string;id:string}|null>(null);
 const terrainRef=useRef<{mapId:string;hash:string;terrain:MapDocumentV2['terrain']}|null>(null);
 useEffect(()=>{if(embedded){void run(async()=>{await session();setLoaded(true);});}// eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 function selectActive(value:MapMeta|null){activeRef.current=value;setActive(value);}
 async function run(action:()=>Promise<void>){
  if(busyRef.current)return;busyRef.current=true;setBusy(true);
  try{await action();}catch(error){setStatus(error instanceof Error?error.message:'Cloud operation failed.');}
  finally{busyRef.current=false;setBusy(false);}
 }
 async function list(cursor?:string){
  const result=await cloudRequest<{items:MapMeta[];nextCursor:string|null}>(`/api/maps?limit=100${cursor?'&cursor='+encodeURIComponent(cursor):''}`);
  setMaps(previous=>mergePage(previous,result.items,!!cursor));setMapCursor(result.nextCursor);
 }
 async function session(){
  const result=await cloudRequest<{user:{id:string;label:string}|null;csrfToken:string|null}>('/api/auth');
  if(accountChanged(identityRef.current,result.user?.id??null)){selectActive(null);terrainRef.current=null;pendingRef.current=null;setRevisions([]);applyDocument(await migrateV1(createEmptyMapDocument()),'open',null);}
  if(result.user)identityRef.current=result.user.id;
  setUser(result.user?.id??null);setCsrf(result.csrfToken);
  if(result.user)await list();else {setMaps([]);setStatus(identityRef.current?'Session expired. Your private working map is retained locally; sign in again or export JSON.':'Guest editing stays local. Sign in with GitHub to save private maps.');}
 }
 async function history(id:string,cursor?:string){
  const result=await cloudRequest<{items:Revision[];nextCursor:string|null}>(`/api/maps/${id}/revisions?limit=100${cursor?'&cursor='+encodeURIComponent(cursor):''}`);
  setRevisions(previous=>mergePage(previous,result.items,!!cursor));setRevisionCursor(result.nextCursor);
 }
 async function load(id:string){
  if(!(await confirm({title:'Open this cloud map?',body:'The working copy is replaced and local undo history resets. Export any unsaved local work first.',confirmLabel:'Open map'})))return;
  const token=getEditToken();
  const result=await cloudRequest<{map:MapMeta;document:MapDocumentV2}>(`/api/maps/${id}`);
  const doc=await hydrateTerrain(validateV2(result.document),id);
  if(getEditToken()!==token)throw new Error('Local edits changed during loading. Open was cancelled.');
  applyDocument(doc,'open',user);selectActive(result.map);pendingRef.current=null;
  terrainRef.current=result.document.terrain?{mapId:id,hash:result.document.terrain.data.sha256,terrain:result.document.terrain}:null;
  await history(id);setStatus('Loaded private map. Undo history starts with this document.');
 }
 async function save(commit=false,copy=false){
  if(!csrf)throw new Error('Refresh cloud status and sign in first.');
  const local=await getDocument();let current=copy?null:activeRef.current;
  if(!current){
   const key='create:'+canonical({...local,terrain:null});
   if(pendingRef.current?.key!==key)pendingRef.current={key,id:crypto.randomUUID()};
   const created=await cloudRequest<Mutation>('/api/maps','POST',{document:{...local,terrain:null},requestId:pendingRef.current.id},csrf);
   current={id:created.mapId,workingVersion:created.workingVersion,headRevisionId:created.headRevisionId,revisionCount:'0',createdAt:'',updatedAt:''};
   selectActive(current);pendingRef.current=null;setStatus('Created cloud draft; terrain/save is still pending.');
  }
  let document=local;
  if(local.terrain&&terrainRef.current?.mapId===current.id&&terrainRef.current.hash===local.terrain.data.sha256)document={...local,terrain:{...local.terrain,data:terrainRef.current.terrain!.data}};
  else {
   document=await externalizeTerrain(local,current.id,csrf);
   if(document.terrain)terrainRef.current={mapId:current.id,hash:document.terrain.data.sha256,terrain:document.terrain};
  }
  const payload={expectedVersion:current.workingVersion,document,...(commit?{expectedHeadRevisionId:current.headRevisionId,message:message.trim()}: {})};
  const key=(commit?'commit:':'save:')+current.id+canonical(payload);
  if(pendingRef.current?.key!==key)pendingRef.current={key,id:crypto.randomUUID()};
  const result=await cloudRequest<Mutation>(`/api/maps/${current.id}${commit?'/revisions':''}`,commit?'POST':'PUT',{...payload,requestId:pendingRef.current.id},csrf);
  pendingRef.current=null;selectActive({...current,workingVersion:result.workingVersion,headRevisionId:result.headRevisionId});
  await list();if(commit)await history(current.id);
  setStatus(commit?'Committed the captured document. Local undo history was preserved.':'Saved the captured document to cloud. Later edits still need saving.');
 }
 async function restore(revision:Revision){
  const current=activeRef.current;if(!current||!csrf)return;
  if(!(await confirm({title:'Restore this commit?',body:`Restore “${revision.message}” into the working map. Existing commits are retained and the restore is one undo step.`,confirmLabel:'Restore'})))return;
  const token=getEditToken();
  const payload={expectedVersion:current.workingVersion,revisionId:revision.id};
  const key='restore:'+current.id+canonical(payload);
  if(pendingRef.current?.key!==key)pendingRef.current={key,id:crypto.randomUUID()};
  const result=await cloudRequest<Mutation>(`/api/maps/${current.id}/restore`,'POST',{...payload,requestId:pendingRef.current.id},csrf);
  pendingRef.current=null;selectActive({...current,workingVersion:result.workingVersion,headRevisionId:result.headRevisionId});
  const loaded=await cloudRequest<{map:MapMeta;document:MapDocumentV2}>(`/api/maps/${current.id}`);
  if(loaded.map.workingVersion!==result.workingVersion)throw new Error('Remote map changed after restore. Export local work and reload to inspect it.');
  const doc=await hydrateTerrain(validateV2(loaded.document),current.id);
  if(getEditToken()!==token)throw new Error('Remote restore succeeded; newer local edits were preserved. Reload explicitly to inspect the restored map.');
  applyDocument(doc,'restore',user);
  terrainRef.current=loaded.document.terrain?{mapId:current.id,hash:loaded.document.terrain.data.sha256,terrain:loaded.document.terrain}:null;
  setStatus('Restored working copy as one undo action. Committed history is unchanged.');
 }
 async function diff(revision:Revision){
  if(!activeRef.current)return;
  const result=await cloudRequest<{document:MapDocumentV2}>(`/api/maps/${activeRef.current.id}/revisions/${revision.id}`);
  const local=await getDocument();const changes=diffDocuments(validateV2(result.document),local);
  setStatus(`Unsaved local diff: ${changes.added.length} added, ${changes.removed.length} removed, ${changes.changed.length} changed. Metadata: ${changes.metadataChanged.join(', ')||'none'}.`);
 }
 return <div>
  {!embedded&&<button className={ui.btn} onClick={()=>{setOpen(!open);if(!open)void run(session);}}>Cloud maps</button>}
  {open?<section aria-label="Private cloud maps" className={ui.stack}>
   <p role="status" className={ui.hint} style={{overflowWrap:'anywhere'}}>{busy&&!loaded?'Loading cloud status…':status||'Cloud storage is optional. Local editing remains available.'}</p>
   <div className={ui.row}>
    {!user?<button disabled={busy} className={ui.btnPrimary} onClick={()=>void run(async()=>{const result=await cloudRequest<{url:string}>('/api/auth','POST',{});window.location.assign(result.url);})}>Sign in with GitHub</button>:
     <button disabled={busy} className={ui.btn} onClick={()=>void run(async()=>{
      if(!(await confirm({title:'Sign out?',body:'The open private map is cleared from the editor. Export private or unsaved work first.',confirmLabel:'Sign out',destructive:true})))return;
      await cloudRequest('/api/auth','DELETE',undefined,csrf??undefined);
      selectActive(null);terrainRef.current=null;pendingRef.current=null;setMaps([]);setRevisions([]);setUser(null);setCsrf(null);identityRef.current=null;
      applyDocument(await migrateV1(createEmptyMapDocument()),'open',null,true);setStatus('Signed out. Private map cleared from the editor.');
     })}>Sign out</button>}
    <button disabled={busy} className={ui.btn} onClick={()=>void run(session)}>Refresh status</button>
   </div>
   {user?<>
    <p className={ui.hint}>{active?`Map ${active.id.slice(0,8)} · version ${active.workingVersion}`:'No cloud map selected'}</p>
    <div className={ui.row}><button disabled={busy} className={ui.btn} onClick={()=>void run(()=>save())}>Save</button><button disabled={busy} className={ui.btn} onClick={()=>void run(()=>save(false,true))}>Save a copy</button></div>
    <label className={ui.field}><span>Commit message</span><input className={ui.input} value={message} maxLength={200} onChange={event=>setMessage(event.target.value)}/></label>
    <button disabled={busy||!message.trim()} className={ui.btn} onClick={()=>void run(()=>save(true))}>Commit snapshot</button>
    <h4 className={ui.sectionTitle}>Maps <span className={ui.count}>{maps.length}</span></h4>
    {maps.length===0&&!busy?<p className={ui.hint}>No saved maps yet. Save the working copy to create one.</p>:null}
    <ul style={{margin:0,padding:0,listStyle:'none'}}>{maps.map(map=><li key={map.id}><button disabled={busy} className={ui.rowButton} onClick={()=>void run(()=>load(map.id))}>Open {map.name??map.id}</button></li>)}</ul>
    {mapCursor?<button disabled={busy} className={ui.btn} onClick={()=>void run(()=>list(mapCursor))}>Load more maps</button>:null}
    <h4 className={ui.sectionTitle}>Commits <span className={ui.count}>{revisions.length}</span></h4>
    {active&&revisions.length===0&&!busy?<p className={ui.hint}>No commits yet. Commit a snapshot to create one.</p>:null}
    <ul style={{margin:0,padding:0,listStyle:'none'}} className={ui.stack}>{revisions.map(revision=><li key={revision.id}><div>{revision.sequence}. {revision.message}</div><div className={ui.row}><button disabled={busy} className={ui.btn} onClick={()=>void run(()=>diff(revision))}>Diff local</button><button disabled={busy} className={ui.btn} onClick={()=>void run(()=>restore(revision))}>Restore</button></div></li>)}</ul>
    {revisionCursor&&active?<button disabled={busy} className={ui.btn} onClick={()=>void run(()=>history(active.id,revisionCursor))}>Load more commits</button>:null}
   </>:null}
   {busy&&loaded?<p className={ui.hint} role="status">Cloud request in progress…</p>:null}
  </section>:null}
 </div>;
}
