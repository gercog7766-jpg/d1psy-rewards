-- Apply with psql -v ON_ERROR_STOP=1 -1 before deploying the application.
-- Preserve old STR codes, owner reuse within its own namespace, and all reward history.
lock table public.rewards_promo_codes, public.rewards_streamer_live_promos in share row exclusive mode;
do $$
begin
 if exists(select 1 from public.rewards_promo_codes o join public.rewards_streamer_live_promos p on upper(trim(o.code))=upper(trim(p.code))) then
  raise exception 'unified_promo_existing_collision';
 end if;
end$$;
create table if not exists public.rewards_promo_namespace(
 code text primary key,
 source text not null check(source in ('owner','partner'))
);
alter table public.rewards_promo_namespace enable row level security;
revoke all on public.rewards_promo_namespace from public,anon,authenticated;
grant select,insert,update on public.rewards_promo_namespace to service_role;
drop policy if exists promo_namespace_service_only on public.rewards_promo_namespace;
create policy promo_namespace_service_only on public.rewards_promo_namespace for all to service_role using (true) with check (true);
insert into public.rewards_promo_namespace(code,source)
 select distinct upper(trim(code)),'owner' from public.rewards_promo_codes
 union all select distinct upper(trim(code)),'partner' from public.rewards_streamer_live_promos
 on conflict(code) do nothing;
do $$
begin
 if exists(select 1 from public.rewards_promo_codes o join public.rewards_promo_namespace n on n.code=upper(trim(o.code)) where n.source<>'owner')
 or exists(select 1 from public.rewards_streamer_live_promos p join public.rewards_promo_namespace n on n.code=upper(trim(p.code)) where n.source<>'partner')
 then raise exception 'unified_promo_namespace_conflict';end if;
end$$;

alter table public.rewards_promo_codes drop constraint if exists owner_promo_namespace;
alter table public.rewards_streamer_live_promos drop constraint if exists rewards_streamer_live_promos_code_check;
alter table public.rewards_streamer_live_promos add constraint rewards_streamer_live_promos_code_check
 check(code ~ '^[A-Z0-9_-]{3,32}$' and code not like 'ADV26-%');

create or replace function public.rewards_claim_promo_namespace() returns trigger
language plpgsql security invoker set search_path='' as $$
declare src text; claimed text;
begin
 if tg_op='UPDATE' then
  if new.code is distinct from old.code then raise exception 'promo_code_immutable';end if;
  return new;
 end if;
 src:=case tg_table_name when 'rewards_promo_codes' then 'owner' when 'rewards_streamer_live_promos' then 'partner' end;
 if src is null then raise exception 'invalid_promo_source';end if;
 new.code:=upper(trim(new.code));
 if new.code is null or new.code !~ '^[A-Z0-9_-]{3,32}$' or new.code like 'ADV26-%' then raise exception 'invalid_request';end if;
 -- The primary key is the cross-table concurrency arbiter, including simultaneous inserts.
 insert into public.rewards_promo_namespace as n(code,source) values(new.code,src)
 on conflict(code) do update set source=excluded.source where n.source=excluded.source returning source into claimed;
 if not found then raise exception using errcode='23505',message='request_conflict';end if;
 return new;
end$$;
revoke all on function public.rewards_claim_promo_namespace() from public,anon,authenticated;
grant execute on function public.rewards_claim_promo_namespace() to service_role;
drop trigger if exists zz_claim_promo_namespace on public.rewards_promo_codes;
create trigger zz_claim_promo_namespace before insert or update of code on public.rewards_promo_codes
 for each row execute function public.rewards_claim_promo_namespace();
drop trigger if exists zz_claim_promo_namespace on public.rewards_streamer_live_promos;
create trigger zz_claim_promo_namespace before insert or update of code on public.rewards_streamer_live_promos
 for each row execute function public.rewards_claim_promo_namespace();

-- Patch only the validation pattern in the current production function; retain all wallet logic.
do $$
declare definition text; revised text;
begin
 definition:=pg_get_functiondef('public.rewards_streamer_live_api(text,text,jsonb)'::regprocedure);
 revised:=replace(definition,'^STR-[A-Z0-9_-]{3,24}$','^[A-Z0-9_-]{3,32}$');
 if revised=definition and position('^[A-Z0-9_-]{3,32}$' in definition)=0 then
  raise exception 'unexpected_streamer_promo_validation';
 end if;
 if revised<>definition then execute revised;end if;
end$$;
create or replace function public.rewards_is_streamer_promo(p_code text) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.rewards_streamer_live_promos where code=upper(trim(p_code)))
$$;
revoke all on function public.rewards_is_streamer_promo(text) from public,anon,authenticated;
grant execute on function public.rewards_is_streamer_promo(text) to service_role;
notify pgrst,'reload schema';
