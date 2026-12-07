-- Private, opt-in Telegram notifications. Existing account binding is authoritative.
create table if not exists public.rewards_tg_notice_preferences(
 user_id uuid primary key references public.rewards_users(id) on delete cascade,
 enabled jsonb not null default '{}'::jsonb,
 checked_at timestamptz not null default '-infinity'
);
create table if not exists public.rewards_tg_notice_observations(
 user_id uuid not null references public.rewards_users(id) on delete cascade,
 kind text not null check(kind in ('skin','winterfest','boss','wanted')),
 event_key text not null, value bigint not null, primary key(user_id,kind,event_key)
);
create table if not exists public.rewards_tg_notice_outbox(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.rewards_users(id) on delete cascade,
 kind text not null check(kind in ('skin','winterfest','boss','wanted')),
 event_key text not null, value bigint not null, message text not null, path text not null,
 created_at timestamptz not null default now(), next_at timestamptz not null default now(),
 attempts int not null default 0, lease uuid, lease_until timestamptz, finished_at timestamptz,
 unique(user_id,kind,event_key,value)
);
create index if not exists rewards_tg_notice_pending on public.rewards_tg_notice_outbox(next_at,created_at) where finished_at is null;
alter table public.rewards_tg_notice_preferences enable row level security;
alter table public.rewards_tg_notice_observations enable row level security;
alter table public.rewards_tg_notice_outbox enable row level security;
revoke all on public.rewards_tg_notice_preferences,public.rewards_tg_notice_observations,public.rewards_tg_notice_outbox from public,anon,authenticated;
grant select,insert,update,delete on public.rewards_tg_notice_preferences,public.rewards_tg_notice_observations,public.rewards_tg_notice_outbox to service_role;
create or replace function public.rewards_tg_notice_settings(p_telegram text,p_kind text default null,p_enabled boolean default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare uid uuid; p public.rewards_tg_notice_preferences;
begin
 select u.id into uid from public.rewards_bonus_telegram_links l join public.rewards_users u on u.id=l.user_id where l.telegram_id=p_telegram and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false);
 if uid is null then return jsonb_build_object('linked',false);end if;
 insert into public.rewards_tg_notice_preferences(user_id) values(uid) on conflict do nothing;
 select * into p from public.rewards_tg_notice_preferences where user_id=uid for update;
 if p_kind is not null then
  if p_kind not in ('skin','winterfest','boss','wanted') or p_enabled is null then raise exception 'invalid_preference';end if;
  if p_enabled and not p.enabled ? p_kind then
   update public.rewards_tg_notice_preferences set enabled=enabled||jsonb_build_object(p_kind,now()),checked_at='-infinity' where user_id=uid returning * into p;
  elsif not p_enabled and p.enabled ? p_kind then
   update public.rewards_tg_notice_preferences set enabled=enabled-p_kind where user_id=uid returning * into p;
   update public.rewards_tg_notice_outbox set finished_at=now() where user_id=uid and kind=p_kind and finished_at is null;
   delete from public.rewards_tg_notice_observations where user_id=uid and kind=p_kind;
  end if;
 end if;
 return jsonb_build_object('linked',true,'enabled',p.enabled);
end $$;
create or replace function public.rewards_tg_notice_observe(p_user uuid,p_kind text,p_key text,p_value bigint,p_message text,p_path text,p_baseline boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
declare prev bigint; prefs jsonb;
begin
 if p_kind not in ('skin','winterfest','boss','wanted') or p_value<0 or length(p_key)>180 or length(p_message)>1000 or p_path not in ('/account','/winterfest','/bosses','/most-wanted') then raise exception 'invalid_observation';end if;
 select enabled into prefs from public.rewards_tg_notice_preferences where user_id=p_user for update;
 if not found or not prefs ? p_kind or not exists(select 1 from public.rewards_bonus_telegram_links l join public.rewards_users u on u.id=l.user_id where l.user_id=p_user and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)) then return false;end if;
 select value into prev from public.rewards_tg_notice_observations where user_id=p_user and kind=p_kind and event_key=p_key;
 if prev is not null and p_value<=prev then return false;end if;
 insert into public.rewards_tg_notice_observations values(p_user,p_kind,p_key,p_value) on conflict(user_id,kind,event_key) do update set value=excluded.value;
 if prev is null and p_baseline then return false;end if;
 if p_value=0 then return false;end if;
 insert into public.rewards_tg_notice_outbox(user_id,kind,event_key,value,message,path) values(p_user,p_kind,p_key,p_value,p_message,p_path) on conflict do nothing;
 return found;
end $$;
create or replace function public.rewards_tg_notice_claim() returns table(id uuid,lease uuid,telegram_id text,message text,path text) language plpgsql security invoker set search_path='' as $$
begin
 update public.rewards_tg_notice_outbox o set finished_at=now() where o.finished_at is null and (o.attempts>=5 or o.created_at<now()-interval '24 hours');
 return query with pending as (
 select o.id,l.telegram_id::text as chat from public.rewards_tg_notice_outbox o join public.rewards_tg_notice_preferences p on p.user_id=o.user_id join public.rewards_bonus_telegram_links l on l.user_id=o.user_id join public.rewards_users u on u.id=o.user_id
 where o.finished_at is null and o.next_at<=now() and (o.lease_until is null or o.lease_until<now()) and p.enabled ? o.kind and (o.kind<>'boss' or (o.created_at>now()-interval '10 minutes' and exists(select 1 from public.rewards_boss_runs b join public.rewards_boss_cooldowns c on c.run_id=b.id and c.user_id=o.user_id where b.status='active' and not b.hidden and c.remaining_seconds=0 and o.event_key=b.id::text||':'||floor(extract(epoch from c.last_attack_at))::bigint::text and public.rewards_boss_presence_eligible(o.user_id)))) and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
 order by o.created_at,o.id limit 10 for update of o skip locked
 ),claimed as (
 update public.rewards_tg_notice_outbox o set lease=gen_random_uuid(),lease_until=now()+interval '3 minutes',attempts=o.attempts+1 from pending p where o.id=p.id returning o.id,o.lease,p.chat,o.message,o.path
 ) select c.id,c.lease,c.chat,c.message,c.path from claimed c;
end $$;
create or replace function public.rewards_tg_notice_ack(p_id uuid,p_lease uuid,p_result text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_result not in ('sent','blocked','retry') then raise exception 'invalid_result';end if;
 update public.rewards_tg_notice_outbox o set finished_at=case when p_result in ('sent','blocked') then now() else null end,lease=null,lease_until=null,next_at=now()+interval '2 minutes'*o.attempts where o.id=p_id and o.lease=p_lease and o.finished_at is null;
 return found;
end $$;
revoke all on function public.rewards_tg_notice_settings(text,text,boolean),public.rewards_tg_notice_observe(uuid,text,text,bigint,text,text,boolean),public.rewards_tg_notice_claim(),public.rewards_tg_notice_ack(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_tg_notice_settings(text,text,boolean),public.rewards_tg_notice_observe(uuid,text,text,bigint,text,text,boolean),public.rewards_tg_notice_claim(),public.rewards_tg_notice_ack(uuid,uuid,text) to service_role;
notify pgrst,'reload schema';

-- Only new stream/contract rewards, not purchases, market transfers or upgrade inputs.
create or replace function public.rewards_tg_notice_collect_skins() returns void language sql security invoker set search_path='' as $$
 insert into public.rewards_tg_notice_outbox(user_id,kind,event_key,value,message,path)
 select w.user_id,'skin',w.id::text,1,'🎁 Ты выиграл скин! '||left(p.name,250)||'. Награда в твоём инвентаре.','/account'
 from public.rewards_wins w join public.rewards_prizes p on p.id=w.prize_id join public.rewards_tg_notice_preferences n on n.user_id=w.user_id join public.rewards_users u on u.id=w.user_id join public.rewards_bonus_telegram_links l on l.user_id=w.user_id
 where n.enabled ? 'skin' and w.won_at>=(n.enabled->>'skin')::timestamptz and w.won_at>=now()-interval '24 hours' and (w.round_id is not null or w.source_type in ('streamer','most_wanted'))
 and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
 and not exists(select 1 from public.rewards_tg_notice_outbox o where o.user_id=w.user_id and o.kind='skin' and o.event_key=w.id::text and o.value=1)
 order by w.won_at,w.id limit 100 on conflict do nothing
$$;
revoke all on function public.rewards_tg_notice_collect_skins() from public,anon,authenticated;
grant execute on function public.rewards_tg_notice_collect_skins() to service_role;
notify pgrst,'reload schema';
