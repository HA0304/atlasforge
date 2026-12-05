begin;
create view public.map_documents with(security_invoker=true) as
 select id,working_version::text as working_version,head_revision_id,revision_count::text as revision_count,
 created_at,updated_at,working_document->>'name' as name,working_document from public.maps;
create view public.revision_documents with(security_invoker=true) as
 select id,map_id,sequence as sort_sequence,sequence::text as sequence,parent_revision_id,message,created_at,snapshot from public.map_revisions;
revoke all on public.map_documents,public.revision_documents from public,anon,authenticated;
grant select on public.map_documents,public.revision_documents to authenticated;
commit;
