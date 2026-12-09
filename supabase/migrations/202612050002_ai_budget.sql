-- Additive, disabled-by-default AI allowance. Existing documents/history stay intact.
create table app_private.ai_limits (
 singleton boolean primary key default true check(singleton), enabled boolean not null default false,
 model text not null default '', input_price_micro_per_million bigint not null default 0 check(input_price_micro_per_million>=0),
 output_price_micro_per_million bigint not null default 0 check(output_price_micro_per_million>=0),
 global_daily_micro bigint not null default 1000000 check(global_daily_micro>0),
 user_daily_micro bigint not null default 250000 check(user_daily_micro>0),
 requests_per_minute integer not null default 5 check(requests_per_minute between 1 and 60),
 check(not enabled or (length(model)>0 and input_price_micro_per_million>0 and output_price_micro_per_million>0))
);
insert into app_private.ai_limits(singleton) values(true);
revoke all on app_private.ai_limits from public,anon,authenticated;
create table public.ai_requests (
 id uuid primary key, owner_id uuid not null references auth.users(id) on delete restrict,
 operation text not null check(operation in ('query','generate')),
 reserved_micro bigint not null check(reserved_micro>0), model text not null,
 created_at timestamptz not null default now()
);
create index ai_requests_owner_time on public.ai_requests(owner_id,created_at desc);
create index ai_requests_time on public.ai_requests(created_at desc);
alter table public.ai_requests enable row level security;
revoke all on public.ai_requests from public,anon,authenticated;
grant select on public.ai_requests to authenticated;
create policy ai_requests_owner on public.ai_requests for select to authenticated using(owner_id=auth.uid());
create trigger ai_requests_immutable before update or delete on public.ai_requests for each row execute function app_private.immutable_row();
create function public.reserve_ai_request(request_id uuid,operation text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();limits app_private.ai_limits%rowtype;cost bigint;
begin
 if uid is null then raise exception 'UNAUTHENTICATED';end if;
 if operation is null or operation not in ('query','generate') or request_id is null then raise exception 'INVALID_AI_REQUEST';end if;
 -- One transaction lock protects global and per-account limits across instances.
 perform pg_catalog.pg_advisory_xact_lock(840372031);
 select * into limits from app_private.ai_limits where singleton;
 if not found or not limits.enabled then raise exception 'AI_DISABLED';end if;
 if exists(select 1 from public.ai_requests where id=request_id) then raise exception 'AI_REQUEST_REUSED';end if;
 if (select count(*) from public.ai_requests where owner_id=uid and created_at>now()-interval '1 minute')>=limits.requests_per_minute then raise exception 'AI_RATE_LIMIT';end if;
 -- Input bound covers the 4096-byte question/body plus the fixed system schema.
 cost:=greatest(1,ceil((8192::numeric*limits.input_price_micro_per_million+1200::numeric*limits.output_price_micro_per_million)/1000000));
 if (select coalesce(sum(reserved_micro),0) from public.ai_requests where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')+cost>limits.global_daily_micro or
    (select coalesce(sum(reserved_micro),0) from public.ai_requests where owner_id=uid and created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')+cost>limits.user_daily_micro then raise exception 'AI_BUDGET_LIMIT';end if;
 insert into public.ai_requests(id,owner_id,operation,reserved_micro,model) values(request_id,uid,operation,cost,limits.model);
 return jsonb_build_object('requestId',request_id,'model',limits.model,'maxOutputTokens',1200,'reservedMicro',cost,'inputPriceMicroPerMillion',limits.input_price_micro_per_million,'outputPriceMicroPerMillion',limits.output_price_micro_per_million);
end $$;
revoke all on function public.reserve_ai_request(uuid,text) from public,anon;
grant execute on function public.reserve_ai_request(uuid,text) to authenticated;
