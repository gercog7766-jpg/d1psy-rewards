create table public.rewards_membership_manual_grants(
 id bigint generated always as identity primary key,
 actor text not null, granted_by text not null, tier text not null check(tier in ('lite','plus')),
 expires_at timestamptz not null, created_at timestamptz not null default now(), check(expires_at>created_at)
);
alter table public.rewards_membership_manual_grants enable row level security;
revoke all on public.rewards_membership_manual_grants from public,anon,authenticated;
grant select on public.rewards_membership_manual_grants to service_role;
create index on public.rewards_membership_manual_grants(actor,tier,expires_at);
create function public.rewards_membership_manual_grant(p_admin text,p_login text,p_tier text,p_until timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target text; rights jsonb;
begin
 if not exists(select 1 from public.rewards_admins a join public.rewards_users u on u.twitch_user_id=a.twitch_user_id where a.twitch_user_id=p_admin and not coalesce(u.banned,false)) then raise exception 'admin_required';end if;
 if p_tier is null or p_tier not in ('lite','plus') or p_until is null or not isfinite(p_until) or p_until<=clock_timestamp() or p_login is null or p_login !~ '^[A-Za-z0-9_]{1,25}$' then raise exception 'invalid_request';end if;
 select twitch_user_id into strict target from public.rewards_users where lower(twitch_login)=lower(p_login) and not coalesce(banned,false) for update;
 insert into public.rewards_membership_manual_grants(actor,granted_by,tier,expires_at) values(target,p_admin,p_tier,p_until);
 rights:=public.rewards_stars_entitlements(target);
 return rights;
end $$;
revoke all on function public.rewards_membership_manual_grant(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_membership_manual_grant(text,text,text,timestamptz) to service_role;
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
 select greatest(lite_until,max(g.expires_at) filter(where g.tier='lite')),greatest(plus_until,max(g.expires_at) filter(where g.tier='plus')) into lite_until,plus_until from public.rewards_membership_manual_grants g where g.actor=p_actor;
 if plus_until>stamp then tier:='plus';elsif lite_until>stamp then tier:='lite';end if;
 return jsonb_build_object('tier',tier,'expiresAt',case tier when 'plus' then plus_until when 'lite' then lite_until else null end,
  'liteUntil',lite_until,'plusUntil',plus_until,'battlePasses',passes,'limits',jsonb_build_object('coins',case tier when 'plus' then 200 when 'lite' then 100 else 20 end,'skins',case tier when 'plus' then 300 when 'lite' then 150 else 30 end),
  'features',jsonb_build_object('profile',tier<>'free','animatedFrame',tier='plus','expandedStatistics',tier='plus','clanAppearance',tier='plus'));
end $$;
revoke all on function public.rewards_stars_entitlements(text) from public,anon,authenticated;
grant execute on function public.rewards_stars_entitlements(text) to service_role;
notify pgrst,'reload schema';
