alter table public.rewards_boss_runs
 add column if not exists free_cooldown_minutes integer not null default 30
 check (free_cooldown_minutes between 1 and 30);

create or replace function public.rewards_boss_hit(p_source text,p_event text,p_actor text,p_donor text default null,p_rub numeric default null,p_gifts int default 1,p_code uuid default null,p_at timestamptz default null,p_confirmed boolean default true) returns jsonb
language plpgsql set search_path='' as $$
declare b public.rewards_boss_runs; u uuid; dmg int; sec bigint; stamp timestamptz:=clock_timestamp(); prev bigint; roll int; hit_kind text:='normal'; cooldown_seconds int;
begin
 if p_event is null or length(p_event)>200 or p_source not in ('free','subscription','gift','donationalerts','ihaq') then raise exception 'invalid_event';end if;
 perform pg_advisory_xact_lock(78104921);
 if exists(select 1 from public.rewards_boss_hits where source=p_source and event_id=p_event) then return '{"duplicate":true}';end if;
 select * into b from public.rewards_boss_runs where status='active' for update;
 if b.id is null then raise exception 'boss_inactive';end if;
 if p_at is not null and (p_at<b.active_since or p_at>stamp+interval '30 seconds') then raise exception 'event_outside_battle';end if;
 sec:=b.elapsed_seconds+greatest(0,floor(extract(epoch from stamp-b.active_since))::bigint);
 if p_source in ('free','subscription','gift') then
  select id into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);
  if p_source='free' then
   if u is null then raise exception 'user_required';end if;
   if not public.rewards_boss_presence_eligible(u) then raise exception 'stream_presence_required';end if;
   select remaining_seconds into prev from public.rewards_boss_cooldowns where run_id=b.id and user_id=u;
   if coalesce(prev,0)>0 then raise exception 'cooldown';end if;
   cooldown_seconds:=60*b.free_cooldown_minutes;
   roll:=public.rewards_crypto_index(100);
   if roll<5 then hit_kind:='critical';dmg:=90+public.rewards_crypto_index(21);
   elsif roll=5 then hit_kind:='multishot';dmg:=35+public.rewards_crypto_index(11);cooldown_seconds:=0;
   else dmg:=35+public.rewards_crypto_index(11);end if;
  elsif p_source='subscription' then dmg:=150;
  else if p_gifts not between 1 and 1000 then raise exception 'invalid_gifts';end if;dmg:=150*p_gifts;end if;
 else
  if p_rub is null or p_rub<=0 or p_rub>10000000 then raise exception 'invalid_amount';end if;
  select id into u from public.rewards_users where (id=p_code or (p_code is null and lower(twitch_login)=lower(p_donor))) and not coalesce(banned,false) and not coalesce(participation_restricted,false);
  if u is null and p_code is not null then select id into u from public.rewards_users where lower(twitch_login)=lower(p_donor) and not coalesce(banned,false) and not coalesce(participation_restricted,false);end if;
  if public.rewards_crypto_index(100)<50 then hit_kind:='critical';dmg:=floor(p_rub*(250+public.rewards_crypto_index(151))/100);else dmg:=floor(p_rub*2);end if;
 end if;
 dmg:=least(dmg,b.hp);if dmg<=0 then raise exception 'invalid_damage';end if;
 insert into public.rewards_boss_hits(run_id,user_id,source,event_id,donor,amount_rub,damage,active_second,confirmed,hit_kind) values(b.id,u,p_source,p_event,left(p_donor,100),p_rub,dmg,sec,p_confirmed,hit_kind);
 if p_source='free' then insert into public.rewards_boss_cooldowns(run_id,user_id,remaining_seconds,last_attack_at) values(b.id,u,cooldown_seconds,stamp) on conflict(run_id,user_id) do update set remaining_seconds=excluded.remaining_seconds,last_attack_at=stamp;end if;
 update public.rewards_boss_runs set hp=hp-dmg,regen_observed_at=case when hp=max_hp and regen_observed_at is not null then greatest(regen_observed_at,stamp) else regen_observed_at end,regen_seconds=case when hp=max_hp then 0 else regen_seconds end,status=case when hp=dmg then 'review' else status end,elapsed_seconds=case when hp=dmg then sec else elapsed_seconds end,active_since=case when hp=dmg then null else active_since end where id=b.id;
 return jsonb_build_object('damage',dmg,'hp',b.hp-dmg,'kind',hit_kind,'cooldown',case when p_source='free' then cooldown_seconds else null end);
end$$;

create or replace function public.rewards_boss_set_free_cooldown(p_actor text,p_run uuid,p_minutes integer)
returns void language plpgsql set search_path='' as $$
declare previous_minutes integer;
begin
 if not exists(select 1 from public.rewards_streamers where is_primary and enabled and twitch_broadcaster_id=p_actor) then
   raise exception 'owner_required';
 end if;
 if p_minutes is null or p_minutes not between 1 and 30 then raise exception 'invalid_minutes';end if;
 -- Use the same lock as hits, raid switches and presence samples.
 perform pg_advisory_xact_lock(78104921);
 select free_cooldown_minutes into previous_minutes from public.rewards_boss_runs
 where id=p_run and status in ('active','paused') for update;
 if not found then raise exception 'raid_changed';end if;
 if previous_minutes=p_minutes then return;end if;
 update public.rewards_boss_runs set free_cooldown_minutes=p_minutes where id=p_run;
 -- Preserve presence time already earned and leave ready attacks available.
 update public.rewards_boss_cooldowns
 set remaining_seconds=greatest(0,remaining_seconds+60*(p_minutes-previous_minutes))
 where run_id=p_run and remaining_seconds>0;
end $$;
revoke all on function public.rewards_boss_set_free_cooldown(text,uuid,integer) from public,anon,authenticated;
grant execute on function public.rewards_boss_set_free_cooldown(text,uuid,integer) to service_role;
notify pgrst,'reload schema';
