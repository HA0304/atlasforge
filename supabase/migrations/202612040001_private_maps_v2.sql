-- Forward-only additive schema. Do not apply to a populated database without backup.
-- Never run the architecture starter's incompatible 0001_initial.sql first.
begin;
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

create table public.maps (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 schema_version integer not null default 2 check(schema_version=2), working_document jsonb not null,
 working_version bigint not null default 1 check(working_version>=1), head_revision_id uuid,
 revision_count bigint not null default 0 check(revision_count>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.map_revisions (
 id uuid primary key default gen_random_uuid(), map_id uuid not null references public.maps(id) on delete restrict,
 sequence bigint not null check(sequence>=1), parent_revision_id uuid, message text not null check(length(btrim(message)) between 1 and 200),
 snapshot jsonb not null, created_at timestamptz not null default now(), unique(map_id,id),unique(map_id,sequence),
 foreign key(map_id,parent_revision_id) references public.map_revisions(map_id,id) on delete restrict
);
alter table public.maps add foreign key(id,head_revision_id) references public.map_revisions(map_id,id) deferrable initially deferred;
create table public.map_assets (
 id uuid primary key default gen_random_uuid(),map_id uuid not null references public.maps(id) on delete restrict,
 status text not null default 'pending' check(status in ('pending','ready')), storage_key text not null unique,
 encoding text not null check(encoding='height8-v1'), resolution integer not null check(resolution in (256,512,1024)),
 sha256 text not null check(sha256~'^[a-f0-9]{64}$'), byte_length bigint not null check(byte_length=resolution*resolution and byte_length<=1048576),
 media_type text not null default 'application/octet-stream' check(media_type='application/octet-stream'),
 created_at timestamptz not null default now(),ready_at timestamptz,
 unique(map_id,id),check((status='ready')=(ready_at is not null))
);
create table public.map_operation_receipts (
 owner_id uuid not null references auth.users(id) on delete restrict,request_id uuid not null,
 map_id uuid not null references public.maps(id) on delete restrict,operation text not null,
 request_hash text not null check(request_hash~'^[a-f0-9]{64}$'),http_status integer not null check(http_status in (200,201)),
 result jsonb not null,created_at timestamptz not null default now(),primary key(owner_id,request_id)
);
create table app_private.secrets (name text primary key,value text not null);
revoke all on app_private.secrets from public,anon,authenticated;
create index maps_owner_updated_idx on public.maps(owner_id,updated_at desc,id desc);
create index assets_map_status_idx on public.map_assets(map_id,status);
create index receipts_map_created_idx on public.map_operation_receipts(map_id,created_at);
alter table public.maps enable row level security;
alter table public.map_revisions enable row level security;
alter table public.map_assets enable row level security;
alter table public.map_operation_receipts enable row level security;
revoke all on public.maps,public.map_revisions,public.map_assets,public.map_operation_receipts from public,anon,authenticated;
grant select on public.maps,public.map_revisions,public.map_assets,public.map_operation_receipts to authenticated;
create policy maps_owner_read on public.maps for select to authenticated using(owner_id=(select auth.uid()));
create policy revisions_owner_read on public.map_revisions for select to authenticated using(exists(select 1 from public.maps m where m.id=map_id and m.owner_id=(select auth.uid())));
create policy assets_owner_read on public.map_assets for select to authenticated using(exists(select 1 from public.maps m where m.id=map_id and m.owner_id=(select auth.uid())));
create policy receipts_owner_read on public.map_operation_receipts for select to authenticated using(owner_id=(select auth.uid()) and exists(select 1 from public.maps m where m.id=map_id and m.owner_id=(select auth.uid())));

create function app_private.keys_match(v jsonb,required text[],optional text[] default '{}') returns boolean
 language sql immutable set search_path='' as $$
 select jsonb_typeof(v)='object' and v ?& required and not exists(select 1 from jsonb_object_keys(v) k where not(k=any(required||optional)))
$$;
create function app_private.text_ok(v jsonb) returns boolean language sql immutable set search_path='' as $$
 select jsonb_typeof(v)='string' and length(btrim(v#>>'{}'))>0 and octet_length(v#>>'{}')<=16384
$$;
create function app_private.orient(a jsonb,b jsonb,c jsonb) returns double precision language sql immutable set search_path='' as $$
 select ((b->>'x')::float8-(a->>'x')::float8)*((c->>'y')::float8-(a->>'y')::float8)-((b->>'y')::float8-(a->>'y')::float8)*((c->>'x')::float8-(a->>'x')::float8)
$$;
create function app_private.on_segment(a jsonb,b jsonb,p jsonb) returns boolean language sql immutable set search_path='' as $$
 select abs(app_private.orient(a,b,p))<=1e-8 and (p->>'x')::float8 between least((a->>'x')::float8,(b->>'x')::float8)-1e-8 and greatest((a->>'x')::float8,(b->>'x')::float8)+1e-8 and (p->>'y')::float8 between least((a->>'y')::float8,(b->>'y')::float8)-1e-8 and greatest((a->>'y')::float8,(b->>'y')::float8)+1e-8
$$;
create function app_private.intersects(a jsonb,b jsonb,c jsonb,d jsonb) returns boolean language sql immutable set search_path='' as $$
 select app_private.on_segment(a,b,c) or app_private.on_segment(a,b,d) or app_private.on_segment(c,d,a) or app_private.on_segment(c,d,b) or
 ((app_private.orient(a,b,c)>0)<>(app_private.orient(a,b,d)>0) and (app_private.orient(c,d,a)>0)<>(app_private.orient(c,d,b)>0))
$$;
create function app_private.point_ok(p jsonb,w float8,h float8) returns boolean language sql immutable set search_path='' as $$
 select app_private.keys_match(p,array['x','y']) and jsonb_typeof(p->'x')='number' and jsonb_typeof(p->'y')='number' and
 (p->>'x')::float8 between 0 and w and (p->>'y')::float8 between 0 and h
$$;
create function app_private.ring_ok(r jsonb,w float8,h float8) returns boolean language plpgsql immutable set search_path='' as $$
 declare n integer;i integer;j integer;p jsonb;area float8:=0;
 begin
 if jsonb_typeof(r) is distinct from 'array' then return false;end if;
 n:=jsonb_array_length(r);if n<3 or n>10000 then return false;end if;
 if (select count(distinct value) from jsonb_array_elements(r))<>n then return false;end if;
 for i in 0..n-1 loop
 p:=r->i;if app_private.point_ok(p,w,h) is not true then return false;end if;
 area:=area+(p->>'x')::float8*(r->((i+1)%n)->>'y')::float8-(p->>'y')::float8*(r->((i+1)%n)->>'x')::float8;
 end loop;
 if abs(area/2)<=1e-8 then return false;end if;
 for i in 0..n-1 loop for j in i+1..n-1 loop
 if j<>i and j<>(i+1)%n and (j+1)%n<>i and app_private.intersects(r->i,r->((i+1)%n),r->j,r->((j+1)%n)) then return false;end if;
 end loop;end loop;return true;
 end $$;
create function app_private.inside(p jsonb,r jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare i integer;j integer:=jsonb_array_length(r)-1;a jsonb;b jsonb;result boolean:=false;x float8:=(p->>'x')::float8;y float8:=(p->>'y')::float8;
 begin
 for i in 0..jsonb_array_length(r)-1 loop
 a:=r->i;b:=r->j;
 if app_private.on_segment(a,b,p) then return true;end if;
 if (((a->>'y')::float8>y)<>((b->>'y')::float8>y)) then
 if x<((b->>'x')::float8-(a->>'x')::float8)*(y-(a->>'y')::float8)/((b->>'y')::float8-(a->>'y')::float8)+(a->>'x')::float8 then result:=not result;end if;
 end if;j:=i;
 end loop;return result;
 end $$;
create function app_private.rings_intersect(a jsonb,b jsonb) returns boolean language plpgsql immutable set search_path='' as $$
 declare i integer;j integer;
 begin
 for i in 0..jsonb_array_length(a)-1 loop for j in 0..jsonb_array_length(b)-1 loop
 if app_private.intersects(a->i,a->((i+1)%jsonb_array_length(a)),b->j,b->((j+1)%jsonb_array_length(b))) then return true;end if;
 end loop;end loop;return false;
 end $$;

create function app_private.assert_spec(s jsonb) returns void language plpgsql immutable set search_path='' as $$
 declare key text;v numeric;place jsonb;names text[]:='{}';name text;
 begin
 if app_private.keys_match(s,array['version','seed','continentCount','landCoverage','coastlineComplexity','archipelagos','regions','settlements','preset','resolution'],array['archipelagoDensity','regionNames','namingStyle','geographicStyle']) is not true then raise exception 'INVALID_SPEC_FIELDS';end if;
 foreach key in array array['version','seed','continentCount','landCoverage','coastlineComplexity','regions','resolution'] loop
 if jsonb_typeof(s->key) is distinct from 'number' then raise exception 'INVALID_SPEC_NUMBER';end if;
 v:=(s->>key)::numeric;
 if key<>'landCoverage' and v<>trunc(v) then raise exception 'INVALID_SPEC_INTEGER';end if;
 end loop;
 if s->'version'<>'1'::jsonb or (s->>'seed')::numeric not between 0 and 4294967295 or (s->>'continentCount')::integer not between 1 and 12 or (s->>'landCoverage')::numeric not between 0.1 and 0.9 or (s->>'coastlineComplexity')::integer not between 1 and 5 or (s->>'regions')::integer not between 1 and 40 or (s->>'resolution')::integer not in (256,512,1024) or (s->>'preset' in ('continents','large-island','archipelago','inland-sea','fractured-continents')) is not true or jsonb_typeof(s->'archipelagos') is distinct from 'boolean' or jsonb_typeof(s->'settlements') is distinct from 'array' or jsonb_array_length(s->'settlements')>100 then raise exception 'INVALID_SPEC_VALUE';end if;
 for place in select value from jsonb_array_elements(s->'settlements') loop
 if app_private.keys_match(place,array['name','kind']) is not true or app_private.text_ok(place->'name') is not true or length(place->>'name')>80 or (place->>'kind' in ('town','city','port')) is not true then raise exception 'INVALID_SPEC_SETTLEMENT';end if;
 name:=btrim(place->>'name');if name=any(names) then raise exception 'DUPLICATE_SPEC_NAME';end if;names:=array_append(names,name);
 end loop;
 if s ? 'archipelagoDensity' then
 if jsonb_typeof(s->'archipelagoDensity') is distinct from 'number' or (s->>'archipelagoDensity')::numeric not between 0 and 1 then raise exception 'INVALID_SPEC_DENSITY';end if;end if;
 if s ? 'regionNames' then
 if jsonb_typeof(s->'regionNames') is distinct from 'array' or jsonb_array_length(s->'regionNames')>(s->>'regions')::integer then raise exception 'INVALID_REGION_NAMES';end if;
 names:='{}';for place in select value from jsonb_array_elements(s->'regionNames') loop
 if app_private.text_ok(place) is not true or length(place#>>'{}')>80 then raise exception 'INVALID_REGION_NAME';end if;
 name:=btrim(place#>>'{}');if name=any(names) then raise exception 'DUPLICATE_REGION_NAME';end if;names:=array_append(names,name);end loop;end if;
 foreach key in array array['namingStyle','geographicStyle'] loop
 if s ? key then if app_private.text_ok(s->key) is not true or length(s->>key)>80 then raise exception 'INVALID_SPEC_STYLE';end if;end if;end loop;
 end $$;

create function app_private.assert_document(d jsonb,map_uuid uuid) returns void language plpgsql set search_path='' as $$
 declare f jsonb;l jsonb;g jsonb;t jsonb;r jsonb;hole jsonb;other jsonb;ids text[]:='{}';layers text[]:='{}';w float8;h float8;vertices integer:=0; asset public.map_assets%rowtype;
 begin
 if octet_length(d::text)>2097152 or app_private.keys_match(d,array['version','name','width','height','theme','layers','features','terrain','generation']) is not true or d->'version' is distinct from '2'::jsonb or app_private.text_ok(d->'name') is not true or (d->>'theme' in ('minimalist','political','parchment')) is not true then raise exception 'INVALID_DOCUMENT';end if;
 if jsonb_typeof(d->'width') is distinct from 'number' or jsonb_typeof(d->'height') is distinct from 'number' then raise exception 'INVALID_DIMENSIONS';end if;
 w:=(d->>'width')::float8;h:=(d->>'height')::float8;
 if w<=0 or h<=0 or w>8192 or h>8192 or jsonb_typeof(d->'layers') is distinct from 'array' or jsonb_typeof(d->'features') is distinct from 'array' or jsonb_array_length(d->'layers') not between 1 and 200 or jsonb_array_length(d->'features')>2000 then raise exception 'DOCUMENT_LIMIT';end if;
 for l in select value from jsonb_array_elements(d->'layers') loop
 if app_private.keys_match(l,array['id','name','visible','locked']) is not true or app_private.text_ok(l->'id') is not true or app_private.text_ok(l->'name') is not true or jsonb_typeof(l->'visible') is distinct from 'boolean' or jsonb_typeof(l->'locked') is distinct from 'boolean' or l->>'id'=any(layers) then raise exception 'INVALID_LAYER';end if;
 layers:=array_append(layers,l->>'id');end loop;
 for f in select value from jsonb_array_elements(d->'features') loop
 if app_private.text_ok(f->'id') is not true or f->>'id'=any(ids) or app_private.text_ok(f->'layerId') is not true or (f->>'layerId'=any(layers)) is not true then raise exception 'INVALID_FEATURE_ID';end if;
 ids:=array_append(ids,f->>'id');
 if f->>'kind'='polygon' then
 if app_private.keys_match(f,array['kind','id','layerId','name','points','fill','stroke'],array['holes','geography']) is not true or app_private.text_ok(f->'name') is not true or app_private.text_ok(f->'fill') is not true or app_private.text_ok(f->'stroke') is not true or app_private.ring_ok(f->'points',w,h) is not true then raise exception 'INVALID_POLYGON';end if;
 vertices:=vertices+jsonb_array_length(f->'points');
 if f ? 'holes' then
 if jsonb_typeof(f->'holes') is distinct from 'array' or jsonb_array_length(f->'holes')>100 or (select count(distinct value) from jsonb_array_elements(f->'holes'))<>jsonb_array_length(f->'holes') then raise exception 'INVALID_HOLES';end if;
 for hole in select value from jsonb_array_elements(f->'holes') loop
 vertices:=vertices+jsonb_array_length(hole);
 if app_private.ring_ok(hole,w,h) is not true or app_private.rings_intersect(f->'points',hole) or not app_private.inside(hole->0,f->'points') then raise exception 'INVALID_HOLE';end if;
 for other in select value from jsonb_array_elements(f->'holes') where value<>hole loop
 if app_private.rings_intersect(hole,other) or app_private.inside(hole->0,other) then raise exception 'OVERLAPPING_HOLES';end if;
 end loop;end loop;end if;
 if f ? 'geography' then
 g:=f->'geography';
 if app_private.keys_match(g,array['entityId','role'],array['parentId','coastlineComplexity']) is not true or app_private.text_ok(g->'entityId') is not true or (g->>'role' in ('continent','island','country')) is not true then raise exception 'INVALID_GEOGRAPHY';end if;
 if g ? 'parentId' and app_private.text_ok(g->'parentId') is not true then raise exception 'INVALID_PARENT_ID';end if;
 if g ? 'coastlineComplexity' and (jsonb_typeof(g->'coastlineComplexity') is distinct from 'number' or not((g->>'coastlineComplexity')::numeric between 1 and 5 and (g->>'coastlineComplexity')::numeric=trunc((g->>'coastlineComplexity')::numeric))) then raise exception 'INVALID_COMPLEXITY';end if;
 if g->>'role'='country' and not(g ? 'parentId') then raise exception 'MISSING_PARENT';end if;
 if g ? 'parentId' and not exists(select 1 from jsonb_array_elements(d->'features') p where p->>'id'=g->>'parentId' and p->>'kind'='polygon' and (g->>'role'='continent' or p->'geography'->>'role'='continent')) then raise exception 'MISSING_PARENT';end if;
 end if;
 elsif f->>'kind'='label' then
 if app_private.keys_match(f,array['kind','id','layerId','text','position','fontSize','color']) is not true or app_private.text_ok(f->'text') is not true or app_private.text_ok(f->'color') is not true or jsonb_typeof(f->'fontSize') is distinct from 'number' or abs((f->>'fontSize')::numeric)>1.7976931348623157e308 or app_private.point_ok(f->'position',w,h) is not true then raise exception 'INVALID_LABEL';end if;
 elsif f->>'kind'='settlement' then
 if app_private.keys_match(f,array['kind','id','layerId','name','position','settlementKind','radius','color']) is not true or app_private.text_ok(f->'name') is not true or app_private.text_ok(f->'color') is not true or app_private.point_ok(f->'position',w,h) is not true or (f->>'settlementKind' in ('town','city','port')) is not true or jsonb_typeof(f->'radius') is distinct from 'number' or (f->>'radius')::numeric<=0 or (f->>'radius')::numeric>1.7976931348623157e308 then raise exception 'INVALID_SETTLEMENT';end if;
 else raise exception 'UNKNOWN_FEATURE';end if;
 if vertices>50000 then raise exception 'VERTEX_LIMIT';end if;
 end loop;
 t:=d->'terrain';
 if t<>'null'::jsonb then
 if app_private.keys_match(t,array['resolution','preset','seed','seaLevel','data']) is not true or (t->>'preset' in ('continents','large-island','archipelago','inland-sea','fractured-continents')) is not true or jsonb_typeof(t->'resolution') is distinct from 'number' or (t->>'resolution')::numeric not in (256,512,1024) or jsonb_typeof(t->'seed') is distinct from 'number' or jsonb_typeof(t->'seaLevel') is distinct from 'number' or (t->>'seed')::numeric not between 0 and 4294967295 or (t->>'seed')::numeric<>trunc((t->>'seed')::numeric) or (t->>'seaLevel')::numeric not between 0 and 255 or (t->>'seaLevel')::numeric<>trunc((t->>'seaLevel')::numeric) then raise exception 'INVALID_TERRAIN';end if;
 r:=t->'data';
 if app_private.keys_match(r,array['kind','encoding','assetId','sha256','byteLength']) is not true or r->>'kind' is distinct from 'asset' or r->>'encoding' is distinct from 'height8-v1' or jsonb_typeof(r->'assetId') is distinct from 'string' or jsonb_typeof(r->'sha256') is distinct from 'string' or jsonb_typeof(r->'byteLength') is distinct from 'number' or (r->>'byteLength')::numeric<>((t->>'resolution')::numeric)^2 then raise exception 'UNVERIFIED_TERRAIN';end if;
 select * into asset from public.map_assets where id=(r->>'assetId')::uuid and map_id=map_uuid and status='ready';
 if not found or asset.resolution<>(t->>'resolution')::integer or asset.sha256<>r->>'sha256' or asset.byte_length<>(r->>'byteLength')::bigint then raise exception 'INVALID_ASSET_REFERENCE';end if;
 end if;
 g:=d->'generation';
 if g<>'null'::jsonb then
 if app_private.keys_match(g,array['algorithmVersion','spec']) is not true or app_private.text_ok(g->'algorithmVersion') is not true then raise exception 'INVALID_GENERATION';end if;
 perform app_private.assert_spec(g->'spec');
 end if;
 end $$;

create function app_private.immutable_row() returns trigger language plpgsql set search_path='' as $$begin raise exception 'IMMUTABLE_HISTORY';end$$;
create trigger revisions_immutable before update or delete on public.map_revisions for each row execute function app_private.immutable_row();
create trigger receipts_immutable before update or delete on public.map_operation_receipts for each row execute function app_private.immutable_row();

-- Standard HMAC-SHA256 using core PostgreSQL sha256; no extension/ORM required.
create function app_private.hmac256(message text,secret text) returns text language plpgsql immutable set search_path='' as $$
 declare key_bytes bytea:=convert_to(secret,'UTF8');inner_pad bytea:=decode(repeat('00',64),'hex');outer_pad bytea:=inner_pad;i integer;b integer;
 begin
 if octet_length(key_bytes)>64 then key_bytes:=sha256(key_bytes);end if;
 for i in 0..63 loop b:=case when i<octet_length(key_bytes) then get_byte(key_bytes,i) else 0 end;
 inner_pad:=set_byte(inner_pad,i,b # 54);outer_pad:=set_byte(outer_pad,i,b # 92);end loop;
 return encode(sha256(outer_pad||sha256(inner_pad||convert_to(message,'UTF8'))),'hex');end$$;

create function app_private.mutate(op text,p jsonb,request_uuid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid:=auth.uid();mid uuid;row public.maps%rowtype;rev public.map_revisions%rowtype;receipt public.map_operation_receipts%rowtype;
 hash text;result jsonb;aid uuid;asset public.map_assets%rowtype;secret text;expected text;new_revision uuid;doc jsonb;
 begin
 if uid is null then raise exception 'UNAUTHENTICATED';end if;
 if request_uuid is null then raise exception 'REQUEST_ID_REQUIRED';end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('operation',op,'payload',p)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended(uid::text||request_uuid::text,0));
 select * into receipt from public.map_operation_receipts where owner_id=uid and request_id=request_uuid;
 if found then if receipt.request_hash<>hash then raise exception 'IDEMPOTENCY_CONFLICT';end if;return receipt.result;end if;
 mid:=(p->>'mapId')::uuid;
 if op='create' then
 mid:=gen_random_uuid();doc:=p->'document';
 if doc->'terrain' is distinct from 'null'::jsonb then raise exception 'UPLOAD_TERRAIN_AFTER_CREATE';end if;
 perform app_private.assert_document(doc,mid);
 insert into public.maps(id,owner_id,working_document) values(mid,uid,doc) returning * into row;
 else
 select * into row from public.maps where id=mid and owner_id=uid for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if op in ('save','commit','restore') and row.working_version::text is distinct from p->>'expectedVersion' then raise exception 'VERSION_CONFLICT' using detail=jsonb_build_object('currentVersion',row.working_version::text,'currentHeadRevisionId',row.head_revision_id)::text;end if;
 if op in ('save','commit') then
 doc:=p->'document';perform app_private.assert_document(doc,mid);
 if op='commit' then
 if row.head_revision_id::text is distinct from p->>'expectedHeadRevisionId' then raise exception 'HEAD_CONFLICT';end if;
 if length(btrim(p->>'message')) not between 1 and 200 or p->>'message' is null then raise exception 'INVALID_MESSAGE';end if;
 new_revision:=gen_random_uuid();
 insert into public.map_revisions(id,map_id,sequence,parent_revision_id,message,snapshot) values(new_revision,mid,row.revision_count+1,row.head_revision_id,btrim(p->>'message'),doc);
 row.head_revision_id:=new_revision;row.revision_count:=row.revision_count+1;
 end if;
 elsif op='restore' then
 select * into rev from public.map_revisions where map_id=mid and id=(p->>'revisionId')::uuid;
 if not found then raise exception 'NOT_FOUND';end if;doc:=rev.snapshot;perform app_private.assert_document(doc,mid);
 elsif op='reserve-asset' then
 aid:=gen_random_uuid();
 insert into public.map_assets(id,map_id,storage_key,encoding,resolution,sha256,byte_length) values(aid,mid,uid::text||'/'||mid::text||'/'||aid::text||'.height8',p->>'encoding',(p->>'resolution')::integer,p->>'sha256',(p->>'byteLength')::bigint);
 result:=jsonb_build_object('assetId',aid,'status','pending');
 elsif op='finalize-asset' then
 select * into asset from public.map_assets where map_id=mid and id=(p->>'assetId')::uuid for update;
 if not found then raise exception 'NOT_FOUND';end if;
 select value into secret from app_private.secrets where name='asset_verification';
 if secret is null or length(secret)<32 then raise exception 'VERIFIER_UNAVAILABLE';end if;
 expected:=app_private.hmac256(asset.id::text||':'||asset.sha256||':'||asset.byte_length::text,secret);
 if p->>'attestation' is distinct from expected then raise exception 'INVALID_ATTESTATION';end if;
 update public.map_assets set status='ready',ready_at=coalesce(ready_at,now()) where id=asset.id;
 result:=jsonb_build_object('assetId',asset.id,'status','ready');
 else raise exception 'UNKNOWN_OPERATION';end if;
 if op in ('save','commit','restore') then
 update public.maps set working_document=doc,working_version=working_version+1,head_revision_id=row.head_revision_id,revision_count=row.revision_count,updated_at=now() where id=mid returning * into row;
 end if;
 end if;
 if result is null then
 result:=jsonb_build_object('mapId',mid,'workingVersion',row.working_version::text,'headRevisionId',row.head_revision_id);
 if new_revision is not null then result:=result||jsonb_build_object('revisionId',new_revision);end if;
 end if;
 insert into public.map_operation_receipts(owner_id,request_id,map_id,operation,request_hash,http_status,result) values(uid,request_uuid,mid,op,hash,case when op in ('create','commit','reserve-asset') then 201 else 200 end,result);
 return result;
 end $$;

create function public.create_map(document jsonb,request_id uuid) returns jsonb language sql security definer set search_path='' as $$select app_private.mutate('create',jsonb_build_object('document',document),request_id)$$;
create function public.save_map(map_id uuid,expected_version text,document jsonb,request_id uuid) returns jsonb language sql security definer set search_path='' as $$select app_private.mutate('save',jsonb_build_object('mapId',map_id,'expectedVersion',expected_version,'document',document),request_id)$$;
create function public.commit_map(map_id uuid,expected_version text,expected_head uuid,document jsonb,message text,request_id uuid) returns jsonb language sql security definer set search_path='' as $$select app_private.mutate('commit',jsonb_build_object('mapId',map_id,'expectedVersion',expected_version,'expectedHeadRevisionId',expected_head,'document',document,'message',message),request_id)$$;
create function public.restore_map(map_id uuid,revision_id uuid,expected_version text,request_id uuid) returns jsonb language sql security definer set search_path='' as $$select app_private.mutate('restore',jsonb_build_object('mapId',map_id,'revisionId',revision_id,'expectedVersion',expected_version),request_id)$$;
create function public.reserve_map_asset(map_id uuid,resolution integer,encoding text,sha256 text,byte_length bigint,request_id uuid) returns jsonb language sql security definer set search_path='' as $$select app_private.mutate('reserve-asset',jsonb_build_object('mapId',map_id,'resolution',resolution,'encoding',encoding,'sha256',sha256,'byteLength',byte_length),request_id)$$;
create function public.finalize_map_asset(map_id uuid,asset_id uuid,attestation text,request_id uuid) returns jsonb language sql security definer set search_path='' as $$select app_private.mutate('finalize-asset',jsonb_build_object('mapId',map_id,'assetId',asset_id,'attestation',attestation),request_id)$$;
revoke all on all functions in schema app_private from public,anon,authenticated;
revoke all on function public.create_map(jsonb,uuid),public.save_map(uuid,text,jsonb,uuid),public.commit_map(uuid,text,uuid,jsonb,text,uuid),public.restore_map(uuid,uuid,text,uuid),public.reserve_map_asset(uuid,integer,text,text,bigint,uuid),public.finalize_map_asset(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.create_map(jsonb,uuid),public.save_map(uuid,text,jsonb,uuid),public.commit_map(uuid,text,uuid,jsonb,text,uuid),public.restore_map(uuid,uuid,text,uuid),public.reserve_map_asset(uuid,integer,text,text,bigint,uuid),public.finalize_map_asset(uuid,uuid,text,uuid) to authenticated;
commit;
