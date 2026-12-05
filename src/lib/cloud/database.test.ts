import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHmac, randomUUID } from 'node:crypto';
import { migrateV1, validateV2 } from '../map/v2';
import { createEmptyMapDocument } from '../map/serialization';

const alice='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',bob='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
let db:PGlite;
const doc=await migrateV1(createEmptyMapDocument('Test',100,100));
async function user(id:string|null){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);await db.exec('set role authenticated');}
async function rpc(name:string,args:unknown[]):Promise<Record<string,string|null>>{
 const result=await db.query<{result:Record<string,string|null>}>(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as result`,args);
 return result.rows[0].result;
}
async function create(){return rpc('create_map',[doc,randomUUID()]);}

describe('PostgreSQL RLS and atomic revisions',()=>{
 beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;
  insert into auth.users values('${alice}'),('${bob}');
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;grant select,insert,update,delete on storage.objects to authenticated;`);
  await db.exec(readFileSync('supabase/migrations/202612040001_private_maps_v2.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/202612040002_private_terrain_storage.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/202612040003_transport_views.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/202612050001_studio_dataset.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/202612050002_ai_budget.sql','utf8'));
 },30000);
 afterAll(async()=>{await db?.close();});
 beforeEach(async()=>{
  await db.exec('reset role;truncate public.ai_requests,public.map_operation_receipts,public.map_revisions,public.map_assets,public.maps,storage.objects cascade;');
  await db.exec("update app_private.ai_limits set enabled=false,model='',input_price_micro_per_million=0,output_price_micro_per_million=0,global_daily_micro=1000000,user_daily_micro=250000,requests_per_minute=5");
  await user(alice);
 });
 it('enforces distributed AI rate and cost limits with private immutable reservations',async()=>{
  await expect(rpc('reserve_ai_request',[randomUUID(),'query'])).rejects.toThrow(/AI_DISABLED/);
  await db.exec("reset role;update app_private.ai_limits set enabled=true,model='test-model',input_price_micro_per_million=1000000,output_price_micro_per_million=2000000,requests_per_minute=2");
  await user(alice);
  await rpc('reserve_ai_request',[randomUUID(),'query']);await rpc('reserve_ai_request',[randomUUID(),'generate']);
  await expect(rpc('reserve_ai_request',[randomUUID(),'query'])).rejects.toThrow(/AI_RATE_LIMIT/);
  await expect(db.query('delete from public.ai_requests')).rejects.toThrow(/permission/);
  await user(bob);expect((await db.query('select * from public.ai_requests')).rows).toEqual([]);
  await db.exec('reset role;update app_private.ai_limits set global_daily_micro=1');await user(bob);
  await expect(rpc('reserve_ai_request',[randomUUID(),'query'])).rejects.toThrow(/AI_BUDGET_LIMIT/);
 });
 it('validates Studio metadata in direct RPCs and preserves it through commits/restores',async()=>{
  const {importGeoJSON}=await import('../studio/geojson');
  const studio=importGeoJSON({type:'FeatureCollection',features:[{type:'Feature',id:'district',properties:{population:12},geometry:{type:'Polygon',coordinates:[[[10,20],[14,20],[14,24],[10,24],[10,20]]]}}]});
  const map=await rpc('create_map',[studio,randomUUID()]);
  const a=await rpc('commit_map',[map.mapId,'1',null,studio,'Dataset',randomUUID()]);
  const invalids=[{...studio,dataset:{...studio.dataset!,features:[]}},
   {...studio,dataset:{...studio.dataset!,bounds:[-200,20,14,24]}},
   {...studio,dataset:{...studio.dataset!,features:[{...studio.dataset!.features[0],properties:JSON.parse('{"__proto__":{}}')}]}}];
  for(const invalid of invalids)await expect(rpc('save_map',[map.mapId,'2',invalid,randomUUID()])).rejects.toThrow(/INVALID_DATASET/);
  await rpc('restore_map',[map.mapId,a.revisionId,'2',randomUUID()]);
  const read=(await db.query<{working_document:unknown}>('select working_document from public.maps where id=$1',[map.mapId])).rows[0];
  expect(validateV2(read.working_document)).toEqual(studio);
 });
 it('denies anonymous RPCs and other owners, including direct table mutations',async()=>{
  const map=await create();
  await rpc('commit_map',[map.mapId,'1',null,doc,'A',randomUUID()]);
  await rpc('reserve_map_asset',[map.mapId,256,'height8-v1','a'.repeat(64),65536,randomUUID()]);
  await user(bob);
  for(const table of ['map_revisions','map_assets','map_operation_receipts'])expect((await db.query(`select * from public.${table}`)).rows).toHaveLength(0);
  expect((await db.query('select * from public.maps')).rows).toEqual([]);
  await expect(rpc('save_map',[map.mapId,'1',doc,randomUUID()])).rejects.toThrow(/NOT_FOUND/);
  await expect(db.query('update public.maps set working_document=$1 where id=$2',[doc,map.mapId])).rejects.toThrow(/permission/);
  await db.exec('reset role;set role anon');
  await expect(create()).rejects.toThrow(/permission/);
  await expect(db.query('select * from public.map_revisions')).rejects.toThrow(/permission/);
 });
 it('keeps commits immutable and restore separate from head/undo',async()=>{
  const map=await create();
  const a=await rpc('commit_map',[map.mapId,'1',null,doc,'A',randomUUID()]);
  const changed={...doc,name:'Changed'};
  const b=await rpc('commit_map',[map.mapId,'2',a.revisionId,changed,'B',randomUUID()]);
  const restored=await rpc('restore_map',[map.mapId,a.revisionId,'3',randomUUID()]);
  expect(restored.headRevisionId).toBe(b.revisionId);
  const row=(await db.query<{working_document:unknown}>('select working_document from public.maps where id=$1',[map.mapId])).rows[0];
  expect(validateV2(row.working_document)).toEqual(doc);
  const c=await rpc('commit_map',[map.mapId,'4',b.revisionId,doc,'C',randomUUID()]);
  const revisions=await db.query<{id:string;parent_revision_id:string|null;message:string}>('select id,parent_revision_id,message from public.map_revisions order by sequence');
  expect(revisions.rows.map(r=>r.message)).toEqual(['A','B','C']);
  expect(revisions.rows[2].id).toBe(c.revisionId);
  expect(revisions.rows[2].parent_revision_id).toBe(b.revisionId);
  await expect(db.query('delete from public.map_revisions where id=$1',[a.revisionId])).rejects.toThrow(/permission/);
  await db.exec('reset role');
  await expect(db.query('update public.map_revisions set message=$1 where id=$2',['rewritten',a.revisionId])).rejects.toThrow(/IMMUTABLE_HISTORY/);
 });
 it('deduplicates retry before CAS, rejects stale writes and reused request IDs',async()=>{
  const map=await create(),request=randomUUID();
  const a=await rpc('commit_map',[map.mapId,'1',null,doc,'A',request]);
  expect(await rpc('commit_map',[map.mapId,'1',null,doc,'A',request])).toEqual(a);
  await expect(rpc('commit_map',[map.mapId,'1',null,doc,'B',request])).rejects.toThrow(/IDEMPOTENCY_CONFLICT/);
  await expect(rpc('save_map',[map.mapId,'1',doc,randomUUID()])).rejects.toThrow(/VERSION_CONFLICT/);
  expect((await db.query('select * from public.map_revisions')).rows).toHaveLength(1);
 });
 it('rolls back revision insert and receipt when the head update fails',async()=>{
  const map=await create();
  await db.exec(`reset role;create function app_private.fail_update() returns trigger language plpgsql as $$begin raise exception 'INJECTED_FAILURE';end$$;
  create trigger injected before update on public.maps for each row execute function app_private.fail_update();`);
  await user(alice);
  await expect(rpc('commit_map',[map.mapId,'1',null,doc,'A',randomUUID()])).rejects.toThrow(/INJECTED_FAILURE/);
  expect((await db.query('select * from public.map_revisions')).rows).toHaveLength(0);
  const unchanged=(await db.query<{working_version:string;head_revision_id:string|null}>('select working_version,head_revision_id from public.map_documents')).rows[0];
  expect(unchanged).toEqual({working_version:'1',head_revision_id:null});
  expect((await db.query('select * from public.map_operation_receipts')).rows).toHaveLength(1);
  await db.exec('reset role;drop trigger injected on public.maps;drop function app_private.fail_update();');
 });
 it('transports versions/sequences as strings and keeps views subject to RLS',async()=>{
  await create();
  const rows=await db.query<{working_version:string}>('select working_version from public.map_documents');
  expect(rows.rows[0].working_version).toBe('1');await user(bob);
  expect((await db.query('select * from public.map_documents')).rows).toEqual([]);
 });
 it.each([null,'unknown'])('rejects a null/unknown layer reference (%s) through direct RPC',async layerId=>{
  const invalid={...doc,features:[{kind:'label',id:'bad',layerId,text:'Bad',position:{x:10,y:10},fontSize:20,color:'#000'}]};
  await expect(rpc('create_map',[invalid,randomUUID()])).rejects.toThrow(/INVALID_FEATURE_ID/);
 });
 it('rejects malformed geometry through direct RPC, not only HTTP' ,async()=>{
  const invalid={...doc,features:[{kind:'polygon',id:'bad',layerId:'default',name:'Bad',fill:'#fff',stroke:'#000',points:[{x:0,y:0},{x:50,y:50},{x:0,y:50},{x:50,y:0}]}]};
  await expect(rpc('create_map',[invalid,randomUUID()])).rejects.toThrow(/INVALID_POLYGON/);
  expect((await db.query('select * from public.maps')).rows).toHaveLength(0);
 });
 it('rejects cross-map revisions and head references',async()=>{
  const a=await create(),b=await create();
  const revision=await rpc('commit_map',[a.mapId,'1',null,doc,'A',randomUUID()]);
  await expect(rpc('restore_map',[b.mapId,revision.revisionId,'1',randomUUID()])).rejects.toThrow(/NOT_FOUND/);
  await expect(rpc('commit_map',[b.mapId,'1',revision.revisionId,doc,'B',randomUUID()])).rejects.toThrow(/HEAD_CONFLICT/);
 });
 it('requires a server HMAC attestation and restricts Storage to exact owned pending keys',async()=>{
  const map=await create();const hash='a'.repeat(64);
  const asset=await rpc('reserve_map_asset',[map.mapId,256,'height8-v1',hash,65536,randomUUID()]);
  const key=`${alice}/${map.mapId}/${asset.assetId}.height8`;
  await db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['map-terrain',key]);
  await user(bob);
  expect((await db.query('select * from storage.objects')).rows).toHaveLength(0);
  await expect(db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['map-terrain',key])).rejects.toThrow(/row-level security/);
  await user(alice);
  await expect(rpc('finalize_map_asset',[map.mapId,asset.assetId,'forged',randomUUID()])).rejects.toThrow(/VERIFIER_UNAVAILABLE/);
  const secret='test-only-verifier-secret-32-characters';
  await db.exec('reset role');
  await db.query('insert into app_private.secrets values($1,$2) on conflict(name) do update set value=excluded.value',['asset_verification',secret]);
  await user(alice);
  await expect(rpc('finalize_map_asset',[map.mapId,asset.assetId,'forged',randomUUID()])).rejects.toThrow(/INVALID_ATTESTATION/);
  const signature=createHmac('sha256',secret).update(`${asset.assetId}:${hash}:65536`).digest('hex');
  expect((await rpc('finalize_map_asset',[map.mapId,asset.assetId,signature,randomUUID()])).status).toBe('ready');
  await expect(db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['map-terrain',key])).rejects.toThrow(/row-level security/);
  const cloud={...doc,terrain:{resolution:256,preset:'continents',seed:1,seaLevel:128,data:{kind:'asset',encoding:'height8-v1',assetId:asset.assetId,sha256:hash,byteLength:65536}}};
  await rpc('save_map',[map.mapId,'1',cloud,randomUUID()]);
  const other=await create();
  await expect(rpc('save_map',[other.mapId,'1',cloud,randomUUID()])).rejects.toThrow(/INVALID_ASSET_REFERENCE/);
 });
});
