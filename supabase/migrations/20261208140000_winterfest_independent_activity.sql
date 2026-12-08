-- Winterfest activity is a separate, non-financial ledger. Copy already credited
-- festival activity once; future authenticated Twitch events do not depend on wallet settings.
-- Do not run during a busy deployment. This migration is transactional.
lock table public.rewards_live_economy_daily in share row exclusive mode;
create table public.rewards_winterfest_activity_daily(
 user_id uuid not null references public.rewards_users(id), day date not null, broadcaster text not null,
 seconds bigint not null default 0 check(seconds>=0), messages bigint not null default 0 check(messages>=0),
 primary key(user_id,day,broadcaster)
);
create table public.rewards_winterfest_activity_clock(
 id boolean primary key check(id), cutover timestamptz not null, observed_at timestamptz
);
insert into public.rewards_winterfest_activity_clock values(true,clock_timestamp(),null);
create table public.rewards_winterfest_activity_presence(
 user_id uuid not null references public.rewards_users(id),broadcaster text not null,
 primary key(user_id,broadcaster)
);
create table public.rewards_winterfest_activity_messages(
 broadcaster text not null,event_id text not null, primary key(broadcaster,event_id)
);
insert into public.rewards_winterfest_activity_daily(user_id,day,broadcaster,seconds,messages)
 select user_id,day,broadcaster,seconds,messages from public.rewards_live_economy_daily
 where day between '2026-12-07' and '2026-12-31';
do $$declare t text;begin
 foreach t in array array['rewards_winterfest_activity_daily','rewards_winterfest_activity_clock','rewards_winterfest_activity_presence','rewards_winterfest_activity_messages'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end$$;

create function public.rewards_winterfest_activity_channel(p_channel text) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from public.rewards_streamers s where s.is_primary and s.enabled and
 (s.twitch_broadcaster_id=p_channel or public.rewards_winterfest_partner_allowed(s.twitch_broadcaster_id,p_channel)))
$$;
create function public.rewards_winterfest_activity_add(p_user uuid,p_day date,p_channel text,p_seconds int,p_messages int) returns void
language sql set search_path='' as $$
 insert into public.rewards_winterfest_activity_daily(user_id,day,broadcaster,seconds,messages)
 select p_user,p_day,p_channel,p_seconds,p_messages where p_day between '2026-12-07' and '2026-12-31'
 and p_seconds between 0 and 300 and p_messages between 0 and 1
 on conflict(user_id,day,broadcaster) do update set seconds=rewards_winterfest_activity_daily.seconds+excluded.seconds,messages=rewards_winterfest_activity_daily.messages+excluded.messages
$$;
create function public.rewards_winterfest_activity_sample(p_at timestamptz,p_channels jsonb) returns void
language plpgsql set search_path='' as $$
declare s public.rewards_winterfest_activity_clock; item record; delta int; d date; a int;b int;
begin
 if p_at is null or p_at<'2026-12-06T21:00:00Z' or p_at>='2026-12-31T21:00:00Z' then return;end if;
 if abs(extract(epoch from p_at-clock_timestamp()))>90 or jsonb_typeof(p_channels) is distinct from 'array' or jsonb_array_length(p_channels)>200 then raise exception 'invalid_sample';end if;
 select * into s from public.rewards_winterfest_activity_clock where id for update;
 if p_at<s.cutover or (s.observed_at is not null and p_at<=s.observed_at) then return;end if;
 d:=(p_at at time zone 'Europe/Moscow')::date;
 delta:=case when s.observed_at is not null and p_at-s.observed_at<=interval '6 minutes' then least(300,greatest(0,round(extract(epoch from p_at-s.observed_at))::int)) else 0 end;
 a:=least(delta,greatest(0,floor(extract(epoch from p_at-(d::timestamp at time zone 'Europe/Moscow')))::int));b:=delta-a;
 -- Count only consecutive verified observations, once per viewer across all participating streams.
 for item in select distinct on(u.id) u.id,x->>'broadcaster' channel
 from jsonb_array_elements(p_channels) x cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x->'viewers')='array' then x->'viewers' else '[]'::jsonb end) v(value)
 join public.rewards_users u on u.twitch_user_id=v.value
 join public.rewards_winterfest_activity_presence p on p.user_id=u.id and p.broadcaster=x->>'broadcaster'
 where delta>0 and x->>'live'='true' and public.rewards_winterfest_activity_channel(x->>'broadcaster')
 and u.twitch_user_id<>x->>'broadcaster' and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
 and exists(select 1 from public.rewards_clan_chat_channels h where h.broadcaster=x->>'broadcaster' and h.authorized_at is not null and h.last_error is null)
 order by u.id,(exists(select 1 from public.rewards_streamers q where q.is_primary and q.enabled and q.twitch_broadcaster_id=x->>'broadcaster')) desc,x->>'broadcaster' loop
 if b>0 then perform public.rewards_winterfest_activity_add(item.id,d-1,item.channel,b,0);end if;
 if a>0 then perform public.rewards_winterfest_activity_add(item.id,d,item.channel,a,0);end if;
 end loop;
 delete from public.rewards_winterfest_activity_presence;
 insert into public.rewards_winterfest_activity_presence(user_id,broadcaster)
 select distinct u.id,x->>'broadcaster' from jsonb_array_elements(p_channels) x
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x->'viewers')='array' then x->'viewers' else '[]'::jsonb end) v(value)
 join public.rewards_users u on u.twitch_user_id=v.value
 where x->>'live'='true' and public.rewards_winterfest_activity_channel(x->>'broadcaster')
 and u.twitch_user_id<>x->>'broadcaster' and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
 and exists(select 1 from public.rewards_clan_chat_channels h where h.broadcaster=x->>'broadcaster' and h.authorized_at is not null and h.last_error is null)
 on conflict do nothing;
 update public.rewards_winterfest_activity_clock set observed_at=p_at where id;
end$$;
create function public.rewards_winterfest_activity_message(p_channel text,p_actor text,p_id text,p_at timestamptz) returns void
language plpgsql set search_path='' as $$
declare u uuid;
begin
 if p_id is null or length(p_id) not between 1 and 200 or p_at is null or p_at<'2026-12-06T21:00:00Z' or p_at>='2026-12-31T21:00:00Z'
 or abs(extract(epoch from p_at-clock_timestamp()))>600 or p_actor=p_channel
 or not public.rewards_winterfest_activity_channel(p_channel) then return;end if;
 if not exists(select 1 from public.rewards_winterfest_activity_clock where id and cutover<=p_at) then return;end if;
 if not exists(select 1 from public.rewards_live_economy_channels where broadcaster=p_channel and live and observed_at>clock_timestamp()-interval '6 minutes') then return;end if;
 if not exists(select 1 from public.rewards_clan_chat_channels where broadcaster=p_channel and authorized_at is not null and last_error is null) then return;end if;
 select id into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);if not found then return;end if;
 insert into public.rewards_winterfest_activity_messages values(p_channel,p_id) on conflict do nothing;if not found then return;end if;
 perform public.rewards_winterfest_activity_add(u,(p_at at time zone 'Europe/Moscow')::date,p_channel,0,1);
end$$;
-- Existing production entry points and financial logic remain unchanged.
-- The new receipts run only after successful existing processing; errors in
-- festival accounting must not roll back ordinary payouts.
alter function public.rewards_live_economy_sample(timestamptz,jsonb) rename to rewards_live_economy_sample_pre_winterfest;
alter function public.rewards_live_economy_message(text,text,text,timestamptz) rename to rewards_live_economy_message_pre_winterfest;
create function public.rewards_live_economy_sample(p_at timestamptz,p_channels jsonb) returns void language plpgsql set search_path='' as $$
begin
 perform public.rewards_live_economy_sample_pre_winterfest(p_at,p_channels);
 begin
 perform public.rewards_winterfest_activity_sample(p_at,p_channels);
 exception when others then raise warning 'winterfest_activity_sample_failed %',SQLSTATE;
 end;
end$$;
create function public.rewards_live_economy_message(p_channel text,p_actor text,p_id text,p_at timestamptz) returns void language plpgsql set search_path='' as $$
begin
 perform public.rewards_live_economy_message_pre_winterfest(p_channel,p_actor,p_id,p_at);
 begin
 perform public.rewards_winterfest_activity_message(p_channel,p_actor,p_id,p_at);
 exception when others then raise warning 'winterfest_activity_message_failed %',SQLSTATE;
 end;
end$$;
revoke all on function public.rewards_winterfest_activity_channel(text),public.rewards_winterfest_activity_add(uuid,date,text,int,int),public.rewards_winterfest_activity_sample(timestamptz,jsonb),public.rewards_winterfest_activity_message(text,text,text,timestamptz),public.rewards_live_economy_sample(timestamptz,jsonb),public.rewards_live_economy_message(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_winterfest_activity_channel(text),public.rewards_winterfest_activity_add(uuid,date,text,int,int),public.rewards_winterfest_activity_sample(timestamptz,jsonb),public.rewards_winterfest_activity_message(text,text,text,timestamptz),public.rewards_live_economy_sample(timestamptz,jsonb),public.rewards_live_economy_message(text,text,text,timestamptz) to service_role;
notify pgrst,'reload schema';
