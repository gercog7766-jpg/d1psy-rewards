-- Fix PL/pgSQL variable/column ambiguity for both paid tiers, preserving RPC grants.
create or replace function public.rewards_premium_upgrade_stats(p_actor text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare me uuid; tier text; stats_json jsonb;
begin
 select id into me from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false);
 if me is null then raise exception 'user_unavailable';end if;
 tier:=public.rewards_stars_gift_tier(me);
 if tier is null or tier not in('lite','plus') then raise exception 'premium_required';end if;
 if tier='lite' then return jsonb_build_object('tier',tier,'total',(select count(*) from public.rewards_upgrades a where a.user_id=me and a.result in('won','lost')));end if;
 select jsonb_build_object('tier',tier,'total',count(*),'won',count(*) filter(where a.result='won'),'lost',count(*) filter(where a.result='lost'),
 'bestValue',(select jsonb_build_object('coins',u.target_value_coins,'chanceBps',u.chance_bps,'createdAt',u.created_at) from public.rewards_upgrades u where u.user_id=me and u.result='won' and u.target_value_coins is not null order by u.target_value_coins desc,u.created_at desc limit 1),
 'bestChance',(select jsonb_build_object('coins',u.target_value_coins,'chanceBps',u.chance_bps,'createdAt',u.created_at) from public.rewards_upgrades u where u.user_id=me and u.result='won' and u.chance_bps is not null order by u.chance_bps asc,u.created_at desc limit 1))
 into stats_json from public.rewards_upgrades a where a.user_id=me and a.result in('won','lost');
 return stats_json;
end $$;
revoke all on function public.rewards_premium_upgrade_stats(text) from public,anon,authenticated;
grant execute on function public.rewards_premium_upgrade_stats(text) to service_role;
notify pgrst,'reload schema';
