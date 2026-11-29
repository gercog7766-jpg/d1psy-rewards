create or replace function public.rewards_stars_profile_styles(p_viewer text,p_logins text[]) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if coalesce(cardinality(p_logins),0)>25 or not exists(select 1 from public.rewards_users u where u.twitch_user_id=p_viewer and not coalesce(u.banned,false)) then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(jsonb_build_object('login',x.login,'equipment',x.equipment,'tier',x.tier)),'[]'::jsonb) into result from (
  select u.twitch_login login,t.tier,jsonb_strip_nulls(jsonb_build_object('frame',case when public.rewards_stars_cosmetic_allowed(t.tier,'frame',e.frame) then e.frame end,'background',case when public.rewards_stars_cosmetic_allowed(t.tier,'background',e.background) then e.background end,'badge',case when public.rewards_stars_cosmetic_allowed(t.tier,'badge',e.badge) then e.badge end,'title',case when public.rewards_stars_cosmetic_allowed(t.tier,'title',e.title) then e.title end)) equipment
  from public.rewards_users u left join public.rewards_stars_profile_equipment e on u.id=e.user_id cross join lateral (select public.rewards_stars_gift_tier(u.id) tier) t where u.twitch_login=any(p_logins) and not coalesce(u.banned,false) and t.tier<>'free'
 ) x;
 return result;
end $$;
revoke all on function public.rewards_stars_profile_styles(text,text[]) from public,anon,authenticated;
grant execute on function public.rewards_stars_profile_styles(text,text[]) to service_role;
notify pgrst,'reload schema';

