// Administrative release checks. Never print tokens, keys, documents or auth rows.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
const token=process.env.SUPABASE_ACCESS_TOKEN??(await readFile(homedir()+'/.supabase/access-token','utf8')).trim();
const ref=process.env.SUPABASE_PROJECT_REF??(await readFile('supabase/.temp/project-ref','utf8')).trim();
const literal=value=>"'"+value.replaceAll("'","''")+"'";
async function api(path,query){
 const response=await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`,{method:query?'POST':'GET',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},...(query?{body:JSON.stringify({query})}:{})});
 if(!response.ok)throw new Error(`Management ${path} returned ${response.status}; response content withheld.`);
 return response.json();
}
const query=sql=>api('/database/query',sql);
const applied=await query('select version from supabase_migrations.schema_migrations order by version');
const report={at:new Date().toISOString(),project:'existing-linked-project',appliedVersions:applied.map(row=>row.version),newMigrations:[],checks:[],limitations:['SQL role/claim checks are real hosted PostgreSQL tests; they do not substitute for an interactive GitHub OAuth session or independent concurrent clients.']};
if(process.argv.includes('--apply-pending')){
 const {readdir}=await import('node:fs/promises');
 for(const file of (await readdir('supabase/migrations')).filter(f=>/^\d+_.+\.sql$/.test(f)).sort()){
  const [version,...parts]=file.replace(/\.sql$/,'').split('_');
  if(report.appliedVersions.includes(version))continue;
  const sql=await readFile('supabase/migrations/'+file,'utf8');
  if(!file.endsWith('_ai_budget.sql'))throw new Error('Unreviewed pending migration; refusing automatic application.');
  const before=await query("select (select count(*) from public.maps)::int as maps,(select count(*) from public.map_revisions)::int as revisions,(select count(*) from public.map_assets)::int as assets");
  await mkdir('/tmp/atlasforge-release',{recursive:true});
  await writeFile('/tmp/atlasforge-release/pre-migration-counts.json',JSON.stringify(before,null,2),{mode:0o600});
  await query(`begin;set local statement_timeout='30s';select pg_advisory_xact_lock(840372032);${sql}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values(${literal(version)},${literal(parts.join('_'))},array[${literal(sql)}]::text[]);notify pgrst,'reload schema';commit;`);
  const after=await query("select (select count(*) from public.maps)::int as maps,(select count(*) from public.map_revisions)::int as revisions,(select count(*) from public.map_assets)::int as assets");
  if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Existing data counts changed; stop deployment.');
  report.newMigrations.push({version,file,sha256:createHash('sha256').update(sql).digest('hex'),existingDataCountsUnchanged:true});
  report.appliedVersions.push(version);
 }
}
const policies=await query("select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('maps','map_revisions','map_assets','map_operation_receipts','ai_requests') order by tablename");
if(policies.some(row=>!row.rowsecurity))throw new Error('RLS disabled on a protected table.');
report.checks.push({name:'protected-table RLS',passed:policies.length>=4,tables:policies});
const buckets=await query("select public,file_size_limit from storage.buckets where id='map-terrain'");
if(buckets.length!==1||buckets[0].public)throw new Error('Terrain bucket missing or public.');
report.checks.push({name:'private terrain bucket',passed:true});
if(process.argv.includes('--verify')){
 const proof=await query(`
 do $check$
 declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();m jsonb;r1 jsonb;r2 jsonb;asset jsonb;d jsonb;failed boolean;original_role text:=current_user;
 begin
  begin
   insert into auth.users(id) values(a),(b);
   d:='{"version":2,"name":"Transactional release check","width":1200,"height":800,"theme":"minimalist","layers":[{"id":"default","name":"Map","visible":true,"locked":false}],"features":[],"terrain":null,"generation":null}'::jsonb;
   perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
   m:=public.create_map(d,gen_random_uuid());
   if (select count(*) from public.maps where id=(m->>'mapId')::uuid)<>1 then raise exception 'OWN_READ_FAILED';end if;
   r1:=public.commit_map((m->>'mapId')::uuid,'1',null,d,'A',gen_random_uuid());
   r2:=public.commit_map((m->>'mapId')::uuid,'2',(r1->>'revisionId')::uuid,d||'{"name":"Changed"}'::jsonb,'B',gen_random_uuid());
   m:=public.restore_map((m->>'mapId')::uuid,(r1->>'revisionId')::uuid,'3',gen_random_uuid());
   if m->>'headRevisionId'<>r2->>'revisionId' or (select working_document->>'name' from public.maps where id=(m->>'mapId')::uuid)<>'Transactional release check' then raise exception 'RESTORE_HISTORY_FAILED';end if;
   failed:=false;begin perform public.save_map((m->>'mapId')::uuid,'1',d,gen_random_uuid());exception when others then if sqlerrm='VERSION_CONFLICT' then failed:=true;else raise;end if;end;
   if not failed then raise exception 'STALE_SAVE_ACCEPTED';end if;
   asset:=public.reserve_map_asset((m->>'mapId')::uuid,256,'height8-v1',repeat('a',64),65536,gen_random_uuid());
   insert into storage.objects(bucket_id,name) select 'map-terrain',storage_key from public.map_assets where id=(asset->>'assetId')::uuid;
   failed:=false;begin perform public.finalize_map_asset((m->>'mapId')::uuid,(asset->>'assetId')::uuid,repeat('0',64),gen_random_uuid());exception when others then if sqlerrm in ('INVALID_ATTESTATION','VERIFIER_UNAVAILABLE') then failed:=true;else raise;end if;end;
   if not failed then raise exception 'FORGED_FINALIZE_ACCEPTED';end if;
   perform set_config('request.jwt.claim.sub',b::text,true);
   if exists(select 1 from public.maps where id=(m->>'mapId')::uuid) or exists(select 1 from public.map_revisions where map_id=(m->>'mapId')::uuid) or exists(select 1 from public.map_assets where map_id=(m->>'mapId')::uuid) then raise exception 'CROSS_OWNER_READ';end if;
   if exists(select 1 from storage.objects where name like a::text||'/%') then raise exception 'CROSS_OWNER_STORAGE_READ';end if;
   failed:=false;begin perform public.save_map((m->>'mapId')::uuid,'4',d,gen_random_uuid());exception when others then if sqlerrm='NOT_FOUND' then failed:=true;else raise;end if;end;
   if not failed then raise exception 'CROSS_OWNER_WRITE';end if;
   failed:=false;begin update public.maps set working_document=d where id=(m->>'mapId')::uuid;exception when insufficient_privilege then failed:=true;end;
   if not failed then raise exception 'DIRECT_WRITE_ACCEPTED';end if;
   raise exception using errcode='AF001',message='ROLLBACK_TEST_FIXTURES';
  exception when sqlstate 'AF001' then null;
  end;
  perform set_config('atlasforge.release_check','passed',false);
 end $check$;
 select current_setting('atlasforge.release_check') as result;
 `);
 if(proof.at(-1)?.result!=='passed')throw new Error('Hosted verification did not return proof.');
 report.checks.push({name:'hosted SQL create/save/commit/restore, stale CAS, owner isolation, storage policy and forged finalize',passed:true,fixtures:'rolled back within PL/pgSQL subtransaction; no test users/maps/assets retained'});
}
const auth=await api('/config/auth');report.githubOAuthConfigured=!!(auth.external_github_enabled&&auth.external_github_client_id&&auth.external_github_secret);
await mkdir('benchmarks/results',{recursive:true});
await writeFile('benchmarks/results/hosted-security.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({appliedVersions:report.appliedVersions,newMigrations:report.newMigrations.map(m=>m.version),checks:report.checks.map(c=>({name:c.name,passed:c.passed})),githubOAuthConfigured:report.githubOAuthConfigured}));
