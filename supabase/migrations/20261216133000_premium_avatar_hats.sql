-- A hat is subscription equipment, not a purchased or Battle Pass cosmetic.
create table if not exists public.rewards_premium_avatar_hats(
 user_id uuid primary key references public.rewards_users(id) on delete cascade,
 hat text not null check(hat in ('santa','antlers','elf')),
 updated_at timestamptz not null default now()
);
alter table public.rewards_premium_avatar_hats enable row level security;
revoke all on public.rewards_premium_avatar_hats from public,anon,authenticated;
grant select,insert,update,delete on public.rewards_premium_avatar_hats to service_role;

create or replace function public.rewards_premium_avatar_hat(p_actor text,p_action text,p_hat text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare u public.rewards_users; v_tier text; v_hat text;
begin
 select * into u from public.rewards_users x where x.twitch_user_id=p_actor and not coalesce(x.banned,false);
 if u.id is null then raise exception 'user_required'; end if;
 if p_action='save' then
  perform 1 from public.rewards_users x where x.id=u.id for update;
 end if;
 v_tier:=public.rewards_stars_gift_tier(u.id);
 if p_action='save' then
  if coalesce(v_tier,'free') not in ('lite','plus') then raise exception 'premium_required'; end if;
  if p_hat is not null and p_hat not in ('santa','antlers','elf') then raise exception 'invalid_hat'; end if;
  if p_hat is null then
   delete from public.rewards_premium_avatar_hats h where h.user_id=u.id;
  else
   insert into public.rewards_premium_avatar_hats(user_id,hat) values(u.id,p_hat)
   on conflict(user_id) do update set hat=excluded.hat,updated_at=now();
  end if;
 elsif p_action is distinct from 'state' then raise exception 'invalid_request';
 end if;
 if v_tier in ('lite','plus') then
  select h.hat into v_hat from public.rewards_premium_avatar_hats h where h.user_id=u.id;
 end if;
 return jsonb_build_object('tier',coalesce(v_tier,'free'),'hat',v_hat,'login',u.twitch_login,'avatar',u.twitch_avatar_url,'name',u.twitch_display_name);
end $$;

-- Login resolves identity even for identical/default Twitch photographs.
-- A photograph-only lookup is intentionally omitted if multiple users share it.
create or replace function public.rewards_premium_avatar_matches(p_urls text[],p_logins text[])
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('login',u.twitch_login,'url',u.twitch_avatar_url,'hat',h.hat,
   'uniqueUrl',u.twitch_avatar_url is not null and u.twitch_avatar_url<>'' and not exists(
      select 1 from public.rewards_users other where other.id<>u.id and other.twitch_avatar_url=u.twitch_avatar_url))), '[]'::jsonb)
 from public.rewards_premium_avatar_hats h join public.rewards_users u on u.id=h.user_id
 where coalesce(cardinality(p_urls),0)<=80 and coalesce(cardinality(p_logins),0)<=80
 and not coalesce(u.banned,false) and public.rewards_stars_gift_tier(u.id) in ('lite','plus')
 and (u.twitch_login=any(p_logins) or u.twitch_avatar_url=any(p_urls));
$$;

-- Recheck entitlement at image delivery, not merely when the client saves a choice.
create or replace function public.rewards_premium_avatar_render(p_login text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('login',u.twitch_login,'name',u.twitch_display_name,'avatar',u.twitch_avatar_url,
 'hat',case when public.rewards_stars_gift_tier(u.id) in ('lite','plus') then h.hat end)
 from public.rewards_users u left join public.rewards_premium_avatar_hats h on h.user_id=u.id
 where u.twitch_login=p_login and not coalesce(u.banned,false)
 limit 1
$$;
revoke all on function public.rewards_premium_avatar_hat(text,text,text) from public,anon,authenticated;
revoke all on function public.rewards_premium_avatar_matches(text[],text[]) from public,anon,authenticated;
revoke all on function public.rewards_premium_avatar_render(text) from public,anon,authenticated;
grant execute on function public.rewards_premium_avatar_hat(text,text,text),public.rewards_premium_avatar_matches(text[],text[]),public.rewards_premium_avatar_render(text) to service_role;
notify pgrst,'reload schema';
