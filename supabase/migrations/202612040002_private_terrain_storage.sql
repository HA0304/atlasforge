begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('map-terrain','map-terrain',false,1048576,array['application/octet-stream']);
create policy terrain_owner_insert on storage.objects for insert to authenticated with check(
 bucket_id='map-terrain' and exists(select 1 from public.map_assets a join public.maps m on m.id=a.map_id
 where a.storage_key=name and a.status='pending' and m.owner_id=(select auth.uid()))
);
create policy terrain_owner_read on storage.objects for select to authenticated using(
 bucket_id='map-terrain' and exists(select 1 from public.map_assets a join public.maps m on m.id=a.map_id
 where a.storage_key=name and m.owner_id=(select auth.uid()))
);
-- No UPDATE/DELETE policy: ready bytes and historical assets cannot be overwritten.
commit;
