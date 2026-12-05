-- Additive extension: retain the original document validator verbatim under a
-- private helper; replace its original OID so all existing RPCs gain these checks.
create function app_private.assert_native_document(d jsonb,map_uuid uuid) returns void language plpgsql set search_path='' as $$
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


create function app_private.json_properties_ok(v jsonb,depth integer default 0) returns boolean
language plpgsql immutable set search_path='' as $$
declare item jsonb; key text;
begin
 if depth>16 then return false; end if;
 if jsonb_typeof(v)='object' then
  for key,item in select * from jsonb_each(v) loop
   if key in ('__proto__','constructor','prototype') or octet_length(key)>16384 or not app_private.json_properties_ok(item,depth+1) then return false; end if;
  end loop;
 elsif jsonb_typeof(v)='array' then
  for item in select value from jsonb_array_elements(v) loop
   if not app_private.json_properties_ok(item,depth+1) then return false;end if;
  end loop;
 elsif jsonb_typeof(v)='string' then return octet_length(v#>>'{}')<=16384;
 elsif jsonb_typeof(v)='number' then return abs((v#>>'{}')::numeric)<=1.7976931348623157e308;
 elsif jsonb_typeof(v) not in ('null','boolean') then return false;
 end if;
 return true;
end $$;

create or replace function app_private.assert_document(d jsonb,map_uuid uuid) returns void
language plpgsql set search_path='' as $$
declare ds jsonb; m jsonb; f jsonb; r jsonb; p jsonb; b jsonb;
 ids text[]:='{}';sources text[]:='{}';sid text;w float8;h float8;s float8;west float8;south float8;east float8;north float8;lon float8;lat float8;first_lon float8;previous_lon float8;
begin
 if octet_length(d::text)>2097152 then raise exception 'DOCUMENT_LIMIT';end if;
 perform app_private.assert_native_document(d-'dataset',map_uuid);
 if not (d ? 'dataset') then return;end if;
 ds:=d->'dataset';b:=ds->'bounds';
 if app_private.keys_match(ds,array['version','crs','bounds','features']) is not true or ds->'version' is distinct from '1'::jsonb or ds->>'crs' is distinct from 'OGC:CRS84' or jsonb_typeof(b) is distinct from 'array' or jsonb_array_length(b)<>4 or jsonb_typeof(ds->'features') is distinct from 'array' or d->'terrain' is distinct from 'null'::jsonb or d->'generation' is distinct from 'null'::jsonb then raise exception 'INVALID_DATASET';end if;
 for p in select value from jsonb_array_elements(b) loop
  if jsonb_typeof(p) is distinct from 'number' or abs((p#>>'{}')::numeric)>180 then raise exception 'INVALID_DATASET_BOUNDS';end if;
 end loop;
 west:=(b->>0)::float8;south:=(b->>1)::float8;east:=(b->>2)::float8;north:=(b->>3)::float8;
 w:=(d->>'width')::float8;h:=(d->>'height')::float8;
 if west< -180 or east>180 or south< -90 or north>90 or west>=east or south>=north or w<=96 or h<=96 or jsonb_array_length(ds->'features')<>jsonb_array_length(d->'features') then raise exception 'INVALID_DATASET_BOUNDS';end if;
 s:=least((w-96)/(east-west),(h-96)/(north-south));
 for m in select value from jsonb_array_elements(ds->'features') loop
  if app_private.keys_match(m,array['id','sourceId','properties']) is not true or app_private.text_ok(m->'id') is not true or m->>'id'=any(ids) then raise exception 'INVALID_DATASET_ID';end if;
  if not (m->'sourceId'='null'::jsonb or (jsonb_typeof(m->'sourceId')='string' and app_private.text_ok(m->'sourceId')) or (jsonb_typeof(m->'sourceId')='number' and abs((m->>'sourceId')::numeric)<=9007199254740991 and trunc((m->>'sourceId')::numeric)=(m->>'sourceId')::numeric)) then raise exception 'INVALID_DATASET_ID';end if;
  sid:=case when m->'sourceId'='null'::jsonb then (m->'id')::text else (m->'sourceId')::text end;
  if sid=any(sources) then raise exception 'INVALID_DATASET_ID';end if;
  if jsonb_typeof(m->'properties') not in ('object','null') or app_private.json_properties_ok(m->'properties') is not true then raise exception 'INVALID_DATASET_PROPERTIES';end if;
  ids:=array_append(ids,m->>'id');sources:=array_append(sources,sid);
 end loop;
 for f in select value from jsonb_array_elements(d->'features') loop
  if f->>'kind' is distinct from 'polygon' or (f->>'id'=any(ids)) is not true then raise exception 'INVALID_DATASET_FEATURE';end if;
  for r in select value from jsonb_array_elements(jsonb_build_array(f->'points')||coalesce(f->'holes','[]'::jsonb)) loop
   previous_lon:=null;first_lon:=null;
   for p in select value from jsonb_array_elements(r) loop
    lon:=((p->>'x')::float8-48)/s+west;lat:=north-((p->>'y')::float8-48)/s;
    if lon< -180-1e-9 or lon>180+1e-9 or lat< -90-1e-9 or lat>90+1e-9 or abs(lon-previous_lon)>180 then raise exception 'INVALID_DATASET_COORDINATE';end if;
    if first_lon is null then first_lon:=lon;end if;previous_lon:=lon;
   end loop;
   if abs(previous_lon-first_lon)>180 then raise exception 'INVALID_DATASET_COORDINATE';end if;
  end loop;
 end loop;
end $$;
revoke all on function app_private.assert_native_document(jsonb,uuid),app_private.json_properties_ok(jsonb,integer) from public,anon,authenticated;
revoke all on function app_private.assert_document(jsonb,uuid) from public,anon,authenticated;
