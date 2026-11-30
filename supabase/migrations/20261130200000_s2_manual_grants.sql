-- Manual premium access is separate from real Stars payments.
create table public.rewards_s2_manual_grants(
 actor text not null, season text not null references public.rewards_stars_seasons(season),
 granted_by text not null, created_at timestamptz not null default now(), primary key(actor,season)
);
alter table public.rewards_s2_manual_grants enable row level security;
revoke all on public.rewards_s2_manual_grants from public,anon,authenticated;
grant select,insert on public.rewards_s2_manual_grants to service_role;
create function public.rewards_s2_manual_grant(p_admin text,p_login text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare target text; s public.rewards_stars_seasons; added integer;
begin
 if not exists(select 1 from public.rewards_admins a join public.rewards_users u on u.twitch_user_id=a.twitch_user_id where a.twitch_user_id=p_admin and not coalesce(u.banned,false)) then raise exception 'admin_required';end if;
 if p_login is null or p_login !~ '^[A-Za-z0-9_]{1,25}$' then raise exception 'invalid_request';end if;
 select twitch_user_id into strict target from public.rewards_users where lower(twitch_login)=lower(p_login) and not coalesce(banned,false) for update;
 select ss.* into strict s from public.rewards_stars_seasons ss join public.rewards_s2_live_config c on c.season=ss.season where c.enabled and ss.ends_at>clock_timestamp() and public.rewards_s2_live_ready(ss.season);
 insert into public.rewards_s2_manual_grants(actor,season,granted_by) values(target,s.season,p_admin) on conflict(actor,season) do nothing;
 get diagnostics added=row_count;
 return jsonb_build_object('ok',true,'season',s.season,'until',s.ends_at,'alreadyGranted',added=0);
end $$;
revoke all on function public.rewards_s2_manual_grant(text,text) from public,anon,authenticated;
grant execute on function public.rewards_s2_manual_grant(text,text) to service_role;
create or replace function public.rewards_stars_entitlements(p_actor text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare o record; lite_until timestamptz; plus_until timestamptz; stamp timestamptz:=statement_timestamp(); tier text:='free'; passes jsonb:='[]'::jsonb;
begin
 if p_actor is null or length(p_actor) not between 1 and 128 then raise exception 'invalid_actor';end if;
 for o in select product,paid_at,days,season,season_ends_at from public.rewards_stars_pilot_orders where actor=p_actor and state='paid' order by paid_at,id loop
  if o.product='lite' then lite_until:=greatest(o.paid_at,lite_until)+make_interval(secs=>o.days*86400);
  elsif o.product='plus' then plus_until:=greatest(o.paid_at,plus_until)+make_interval(secs=>o.days*86400);
  elsif o.product='battlePass' and o.season_ends_at>stamp then passes:=passes||jsonb_build_array(jsonb_build_object('season',o.season,'until',o.season_ends_at));end if;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('season',x.season,'until',x.until_at)),'[]'::jsonb) into passes
 from (select distinct on (v.season) v.season,v.until_at from (
 select e->>'season' as season,(e->>'until')::timestamptz as until_at from jsonb_array_elements(passes) e
 union all select g.season,s.ends_at from public.rewards_s2_manual_grants g join public.rewards_stars_seasons s on s.season=g.season where g.actor=p_actor and s.ends_at>stamp
 ) v order by v.season,v.until_at desc) x;
 select greatest(lite_until,max(g.expires_at) filter(where g.tier='lite')),greatest(plus_until,max(g.expires_at) filter(where g.tier='plus')) into lite_until,plus_until from public.rewards_membership_manual_grants g where g.actor=p_actor;
 if plus_until>stamp then tier:='plus';elsif lite_until>stamp then tier:='lite';end if;
 return jsonb_build_object('tier',tier,'expiresAt',case tier when 'plus' then plus_until when 'lite' then lite_until else null end,
  'liteUntil',lite_until,'plusUntil',plus_until,'battlePasses',passes,'limits',jsonb_build_object('coins',case tier when 'plus' then 200 when 'lite' then 100 else 20 end,'skins',case tier when 'plus' then 300 when 'lite' then 150 else 30 end),
  'features',jsonb_build_object('profile',tier<>'free','animatedFrame',tier='plus','expandedStatistics',tier='plus','clanAppearance',tier='plus'));
end $$;
revoke all on function public.rewards_stars_entitlements(text) from public,anon,authenticated;
grant execute on function public.rewards_stars_entitlements(text) to service_role;

do $migration$
declare d text; a text := $s$if not found then raise exception 'premium_required';end if;$s$;
begin
 d:=pg_get_functiondef('public.rewards_s2_live_claim(text,text,text,integer)'::regprocedure);
 if strpos(d,a)=0 then raise exception 'unexpected_claim_definition';end if;
 d:=replace(d,a,$s$if not found and not exists(select 1 from public.rewards_s2_manual_grants g where g.actor=p_actor and g.season=p_season) then raise exception 'premium_required';end if;$s$);
 execute d;
end $migration$;
notify pgrst,'reload schema';
