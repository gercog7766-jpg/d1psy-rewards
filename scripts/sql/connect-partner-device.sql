-- Manual schema patch. Apply only after the draft PR is approved and tests pass.
-- Requires the exact round-boundary/shared catalog migration and partner wallet schema.
do $$begin
 if to_regprocedure('public.rewards_partner_live_reserve(text,bigint,uuid,text)') is null then raise exception 'partner_wallet_migration_missing';end if;
 if to_regprocedure('public.rewards_connect_ingest(text,text,jsonb)') is null or position('round_finished' in pg_get_functiondef('public.rewards_connect_ingest(text,text,jsonb)'::regprocedure))=0 or position('rewards_drop_shop_pick' in pg_get_functiondef('public.rewards_connect_ingest(text,text,jsonb)'::regprocedure))=0 then raise exception 'connect_catalog_migration_missing';end if;
end$$;
alter table public.rewards_connect_settings add column if not exists device_authorized boolean not null default false;
create or replace function public.rewards_connect_channel_allowed(p_actor text) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.rewards_streamers where is_primary and enabled and twitch_broadcaster_id=p_actor) or exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_actor and status='approved')
$$;
revoke all on function public.rewards_connect_channel_allowed(text) from public,anon,authenticated;
grant execute on function public.rewards_connect_channel_allowed(text) to service_role;

-- Preserve the fixed coin field in state responses while older site assets may still be cached.
create or replace function public.rewards_connect_admin(p_actor text,p_action text,p_body jsonb default '{}'::jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg jsonb;rule jsonb;k text;s public.rewards_connect_sessions;begin
 if not public.rewards_connect_channel_allowed(p_actor) then raise exception 'owner_required';end if;
 insert into public.rewards_connect_settings(broadcaster) values(p_actor) on conflict do nothing;
 perform 1 from public.rewards_connect_settings where broadcaster=p_actor for update;
 if p_action='configure' then
  cfg:=p_body->'config';
  if cfg is null or jsonb_typeof(cfg)<>'object' or (select count(*) from jsonb_object_keys(cfg))<>10 or not cfg ?& array['events','modes','cooldown','lookback','minViewers','maxAwards','budget','tradeRequired','excludePrevious','enabled'] or jsonb_typeof(cfg->'events')<>'object' or (select count(*) from jsonb_object_keys(cfg->'events'))<>6 or not (cfg->'events') ?& array['kill1','kill2','kill3','kill4','ace','win'] then raise exception 'invalid_config';end if;
  for k in select unnest(array['kill1','kill2','kill3','kill4','ace','win']) loop
   rule:=cfg->'events'->k;
   if jsonb_typeof(rule)<>'object' or jsonb_typeof(rule->'enabled')<>'boolean' or rule->>'type' not in('coins','skin') then raise exception 'invalid_config';end if;
   if (select count(*) from jsonb_object_keys(rule))=5 and rule ?& array['enabled','type','coins','min','max'] then
    if (rule->>'coins')::int not between 1 and 3000 or (rule->>'min')::int not between 2 and 3000 or (rule->>'max')::int not between (rule->>'min')::int and 3000 then raise exception 'invalid_config';end if;
    rule:=(rule-'coins')||jsonb_build_object('coinMin',(rule->>'coins')::int,'coinMax',(rule->>'coins')::int);
    cfg:=jsonb_set(cfg,array['events',k],rule,true);
   elsif (select count(*) from jsonb_object_keys(rule))=6 and rule ?& array['enabled','type','coinMin','coinMax','min','max'] then
    if jsonb_typeof(rule->'coinMin')<>'number' or jsonb_typeof(rule->'coinMax')<>'number' or (rule->>'coinMin')::int not between 1 and 3000 or (rule->>'coinMax')::int not between (rule->>'coinMin')::int and 3000 or (rule->>'min')::int not between 2 and 3000 or (rule->>'max')::int not between (rule->>'min')::int and 3000 then raise exception 'invalid_config';end if;
   else raise exception 'invalid_config';end if;
  end loop;
  if jsonb_typeof(cfg->'modes')<>'array' or jsonb_array_length(cfg->'modes') not between 1 and 5 or exists(select 1 from jsonb_array_elements_text(cfg->'modes') m where m not in('competitive','casual','scrimcomp2v2','deathmatch','gungameprogressive')) or (cfg->>'cooldown')::int not between 0 and 3600 or (cfg->>'lookback')::int not between 1 and 3600 or (cfg->>'minViewers')::int not between 1 and 1000 or (cfg->>'maxAwards')::int not between 1 and 1000 or (cfg->>'budget')::int not between 1 and 1000000 or jsonb_typeof(cfg->'tradeRequired')<>'boolean' or jsonb_typeof(cfg->'excludePrevious')<>'boolean' or jsonb_typeof(cfg->'enabled')<>'boolean' then raise exception 'invalid_config';end if;
  update public.rewards_connect_settings set config=cfg-'enabled',enabled=(cfg->>'enabled')::boolean,updated_at=now() where broadcaster=p_actor;
  update public.rewards_connect_sessions set snapshot=null,kill_progress=0,win_progress=0,kill_since=now(),win_since=now(),event_state='{}'::jsonb where broadcaster=p_actor and ended_at is null;
 elsif p_action in ('key','device_key') then
  if coalesce(p_body->>'hash','') !~ '^[a-f0-9]{64}$' then raise exception 'invalid_key';end if;
  update public.rewards_connect_sessions set ended_at=now() where broadcaster=p_actor and ended_at is null;
  update public.rewards_connect_settings set key_hash=p_body->>'hash',device_authorized=(p_action='device_key'),key_expires=now()+case when p_action='device_key' then interval '90 days' else interval '24 hours' end where broadcaster=p_actor;
 elsif p_action='stop' then update public.rewards_connect_sessions set ended_at=now() where broadcaster=p_actor and ended_at is null;
 elsif p_action='revoke' then update public.rewards_connect_sessions set ended_at=now() where broadcaster=p_actor and ended_at is null;update public.rewards_connect_settings set key_hash=null,key_expires=null,device_authorized=false where broadcaster=p_actor;
 elsif p_action<>'state' then raise exception 'invalid_action';end if;
 select * into s from public.rewards_connect_sessions where broadcaster=p_actor order by started_at desc limit 1;
 return jsonb_build_object('config',(select (config||jsonb_build_object('enabled',enabled))||jsonb_build_object('events',(select jsonb_object_agg(e.key,e.value||jsonb_build_object('coins',e.value->'coinMin')) from jsonb_each(config->'events') e(key,value))) from public.rewards_connect_settings where broadcaster=p_actor),'keyExpires',(select key_expires from public.rewards_connect_settings where broadcaster=p_actor),'session',to_jsonb(s),'history',coalesce((select jsonb_agg(x) from(select a.*,u.twitch_display_name as name from public.rewards_connect_awards a left join public.rewards_users u on u.id=a.winner where a.session_id=s.id order by a.created_at desc limit 30)x),'[]'::jsonb));
end $$;

-- Let the owner-operated Windows client manage Connect rules with its short-lived scoped key.
-- The key is only accepted for the currently enabled primary streamer and expires after 24 hours.
create or replace function public.rewards_connect_program_config(p_hash text,p_action text,p_body jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare actor text;
begin
 select s.broadcaster into actor
 from public.rewards_connect_settings s
 where s.key_hash=p_hash and s.key_expires>now() and public.rewards_connect_channel_allowed(s.broadcaster)
 for update of s;
 if actor is null then raise exception 'invalid_key';end if;
 if p_action not in('state','configure') then raise exception 'invalid_action';end if;
 return public.rewards_connect_admin(actor,p_action,p_body);
end $$;
revoke all on function public.rewards_connect_program_config(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.rewards_connect_program_config(text,text,jsonb) to service_role;

-- Fail closed if the existing shared catalog has not been installed.
do $$begin if to_regprocedure('public.rewards_drop_shop_pick(integer,integer,uuid,uuid,boolean)') is null then raise exception 'shared_drop_catalog_missing'; end if; end$$;
-- Connect uses the shared stream-drop catalog. Preserve the verified round-boundary and eligibility logic.
CREATE OR REPLACE FUNCTION public.rewards_connect_ingest(p_hash text, p_action text, p_body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c public.rewards_connect_settings;s public.rewards_connect_sessions;prev jsonb;cfg jsonb;rule jsonb;kind text;threshold int;earned int:=0;victory int:=0;n int;w public.rewards_users;pr public.rewards_prizes;wid uuid;cid uuid;cost int;label text;since_at timestamptz;last_at timestamptz;stamp timestamptz;result_status text;state jsonb;crossed boolean; round_finished boolean:=false; prior_end jsonb; trace jsonb; trace_entry jsonb; advanced_end boolean:=false; primary_channel boolean;
begin
 select * into c from public.rewards_connect_settings where key_hash=p_hash and key_expires>now() for update;
 if not found or not public.rewards_connect_channel_allowed(c.broadcaster) then raise exception 'invalid_key';end if;
 primary_channel:=exists(select 1 from public.rewards_streamers where is_primary and enabled and twitch_broadcaster_id=c.broadcaster);
 if not primary_channel then
  perform 1 from public.rewards_streamer_live_profiles where broadcaster_id=c.broadcaster and status='approved' for update;
  if not found then raise exception 'invalid_key';end if;
 end if;
 if c.device_authorized and c.key_expires<now()+interval '30 days' then update public.rewards_connect_settings set key_expires=now()+interval '90 days' where broadcaster=c.broadcaster;end if;
 if p_action='start' then
  if coalesce(p_body->>'version','')<>'1.0.1' then raise exception 'invalid_client_version';end if;
  update public.rewards_connect_sessions set ended_at=now() where broadcaster=c.broadcaster and ended_at is null;
  insert into public.rewards_connect_sessions(broadcaster) values(c.broadcaster) returning * into s;return jsonb_build_object('session',s.id);
 end if;
 select * into s from public.rewards_connect_sessions where id=(p_body->>'session')::uuid and broadcaster=c.broadcaster and ended_at is null for update;
 if not found then raise exception 'session_closed';end if;
 if p_action='stop' then update public.rewards_connect_sessions set ended_at=now() where id=s.id;return jsonb_build_object('ok',true);end if;
 if p_action<>'snapshot' then raise exception 'invalid_action';end if;
 if (p_body->>'seq')::int<=s.seq then return jsonb_build_object('ok',true,'duplicate',true);end if;
 stamp:=to_timestamp((p_body->>'at')::bigint);if abs(extract(epoch from(now()-stamp)))>30 then raise exception 'stale_snapshot';end if;
 prev:=s.snapshot;cfg:=c.config;state:=coalesce(s.event_state,'{}'::jsonb);
 prior_end:=state->'_round_end';
 -- A CS2 map.round can count completed rounds: the end frame is R+1 and the
 -- next live round then starts at that same R+1. Do not confuse it with a replay.
 if prev is not null and prev->>'steamId'=p_body->>'steamId' and prev->>'map'=p_body->>'map' and prev->>'mode'=p_body->>'mode' and coalesce((prev->>'live')::boolean,false) and (p_body->>'live')::boolean then
  if stamp<to_timestamp((prev->>'at')::bigint) then return jsonb_build_object('ok',true,'ignored','late_round_packet');end if;
  if prev->>'round'=p_body->>'round' and prev->>'phase'='over' and p_body->>'phase'<>'over' then
   if not coalesce((prior_end->>'advanced')::boolean,false) or p_body->>'phase' not in ('freezetime','live') or (p_body->>'kills')::int<>0 or stamp<=to_timestamp((prev->>'at')::bigint) then
    return jsonb_build_object('ok',true,'ignored','late_round_packet');
   end if;
  end if;
 end if;
 -- Pin the session to the first observed local SteamID, including during invalid/spectator states.
 if prev is not null and prev->>'steamId'<>p_body->>'steamId' then return jsonb_build_object('ok',true,'ignored','different_player');end if;
 if (p_body->>'live')::boolean and coalesce((prev->>'live')::boolean,false) and prev->>'team'=p_body->>'team' and cfg->'modes' ? (p_body->>'mode') and prev is not null and prev->>'steamId'=p_body->>'steamId' and prev->>'map'=p_body->>'map' and prev->>'mode'=p_body->>'mode' and (p_body->>'round')::int>=(prev->>'round')::int and stamp>=to_timestamp((prev->>'at')::bigint) then
  advanced_end:=(p_body->>'round')::int=(prev->>'round')::int+1 and p_body->>'phase'='over';
  round_finished:=prev->>'phase' in ('live','freezetime') and p_body->>'phase'='over'
   and ((p_body->>'round')::int=(prev->>'round')::int or advanced_end)
   and p_body->>'winner' in ('CT','T') and (p_body->>'kills')::int >= (prev->>'kills')::int
   and not coalesce(prior_end->>'map'=p_body->>'map' and prior_end->>'mode'=p_body->>'mode' and (prior_end->>'round')::int=(p_body->>'round')::int,false);
  earned:=case when prev->>'round'=p_body->>'round' or advanced_end then (p_body->>'kills')::int-(prev->>'kills')::int else (p_body->>'kills')::int end;if earned<0 or earned>10 then earned:=0;end if;
  if round_finished and p_body->>'team'=p_body->>'winner' then victory:=1;end if;
 end if;
 -- Reset the end marker only when a new map/mode is observed or the match
 -- genuinely returns to round zero from a non-live state.
 if prev is not null and (prev->>'map'<>p_body->>'map' or prev->>'mode'<>p_body->>'mode' or (not coalesce((prev->>'live')::boolean,false) and (p_body->>'live')::boolean and (p_body->>'round')::int=0 and (p_body->>'phase') in ('freezetime','live'))) then state:=state-'_round_end';end if;
 if round_finished then
  state:=jsonb_set(state,'{_round_end}',jsonb_build_object('map',p_body->>'map','mode',p_body->>'mode','round',(p_body->>'round')::int,'advanced',advanced_end),true);
 end if;
 -- Keep only the last twelve meaningful changes, without SteamID or tokens.
 if prev is null or (prev - 'at' - 'seq' - 'session') is distinct from (p_body - 'at' - 'seq' - 'session') then
  trace:=coalesce(state->'_round_trace','[]'::jsonb);
  trace_entry:=jsonb_build_object('at',p_body->'at','round',p_body->'round','phase',p_body->'phase','kills',p_body->'kills','winner',p_body->'winner','team',p_body->'team','mode',p_body->'mode','live',p_body->'live','finished',round_finished);
  if jsonb_array_length(trace)>=12 then trace:=trace-0;end if;
  state:=jsonb_set(state,'{_round_trace}',trace||jsonb_build_array(trace_entry),true);
 end if;
 -- Some GSI senders provide phase=over before win_team is populated. Retain the
 -- previous live baseline until the authoritative winner arrives.
 if prev is not null and coalesce((prev->>'live')::boolean,false) and (p_body->>'live')::boolean and p_body->>'phase'='over' and p_body->>'winner' not in ('CT','T') and prev->>'phase' in ('live','freezetime') and prev->>'map'=p_body->>'map' and prev->>'mode'=p_body->>'mode' then
  update public.rewards_connect_sessions set seq=(p_body->>'seq')::int,last_seen=now(),event_state=state where id=s.id;
  return jsonb_build_object('ok',true,'ignored','awaiting_round_winner');
 end if;
 update public.rewards_connect_sessions set seq=(p_body->>'seq')::int,snapshot=p_body,last_seen=now(),kills=kills+earned,wins=wins+victory,event_state=state where id=s.id returning * into s;
 if not (p_body->>'live')::boolean or not c.enabled or not cfg->'modes' ? (p_body->>'mode') then return jsonb_build_object('ok',true,'kills',s.kills,'wins',s.wins,'awards',s.awards);end if;
 foreach kind in array array['kill1','kill2','kill3','kill4','ace','win'] loop
  if kind='win' then crossed:=victory=1;else
   threshold:=case kind when 'kill1' then 1 when 'kill2' then 2 when 'kill3' then 3 when 'kill4' then 4 else 5 end;
   crossed:=round_finished and (p_body->>'kills')::int=threshold;
  end if;
  if not crossed then continue;end if;
  rule:=cfg->'events'->kind;if not coalesce((rule->>'enabled')::boolean,false) then continue;end if;
  since_at:=coalesce((state->kind->>'since')::timestamptz,s.started_at);last_at:=(state->kind->>'last')::timestamptz;
  result_status:='awarded';wid:=null;cid:=null;cost:=0;label:=null;w:=null;pr:=null;
  if last_at is not null and now()<last_at+(cfg->>'cooldown')::int*interval '1 second' then result_status:='cooldown';end if;
  if s.awards>=(cfg->>'maxAwards')::int or s.spent>=(cfg->>'budget')::int then result_status:='limit_reached';end if;
  if result_status='awarded' then
   -- Keep role changes from racing with selection and prize delivery.
   lock table public.rewards_admins in share mode;
   select count(*) into n from public.rewards_connect_chat ch join public.rewards_users u on u.id=ch.user_id where ch.session_id=s.id and ch.last_at>=greatest(since_at,now()-(cfg->>'lookback')::int*interval '1 second') and ch.last_at<=now() and not u.banned and not u.participation_restricted and u.twitch_user_id<>c.broadcaster
     and not exists (select 1 from public.rewards_admins a where a.twitch_user_id=u.twitch_user_id)
     and (not (cfg->>'tradeRequired')::boolean or u.steam_trade_url_valid) and (not (cfg->>'excludePrevious')::boolean or u.id is distinct from s.previous_winner);
   if n<(cfg->>'minViewers')::int then result_status:='no_participants';else
    select u.* into w from public.rewards_connect_chat ch join public.rewards_users u on u.id=ch.user_id where ch.session_id=s.id and ch.last_at>=greatest(since_at,now()-(cfg->>'lookback')::int*interval '1 second') and ch.last_at<=now() and not u.banned and not u.participation_restricted and u.twitch_user_id<>c.broadcaster
     and not exists (select 1 from public.rewards_admins a where a.twitch_user_id=u.twitch_user_id)
     and (not (cfg->>'tradeRequired')::boolean or u.steam_trade_url_valid) and (not (cfg->>'excludePrevious')::boolean or u.id is distinct from s.previous_winner) order by u.id offset public.rewards_crypto_index(n) limit 1;
    if rule->>'type'='coins' then cost:=(rule->>'coinMin')::int+public.rewards_crypto_index((rule->>'coinMax')::int-(rule->>'coinMin')::int+1);label:=cost||' монет';else
     -- Same authoritative catalog and immutable price/wear snapshots as normal stream drops.
     -- Finite shop stock is deliberately excluded by the shared drop pool.
     pr.id:=(public.rewards_drop_shop_pick((rule->>'min')::int,least((rule->>'max')::int,(cfg->>'budget')::int-s.spent),null,null,true)->>'id')::uuid;
     select * into pr from public.rewards_prizes where id=pr.id;
     if not found then result_status:='no_prize';else cost:=pr.sell_price_coins;label:=pr.name;end if;
    end if;
    if s.spent+cost>(cfg->>'budget')::int then result_status:='limit_reached';end if;
   end if;
  end if;
  if result_status='awarded' and not primary_channel then
   if not public.rewards_partner_live_reserve(c.broadcaster,cost,gen_random_uuid(),'connect') then result_status:='insufficient_budget';end if;
  end if;
  if result_status='awarded' then
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(w.id::text,0));
   if rule->>'type'='coins' then insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(w.id,cost,'adjustment','Dropso Connect · '||kind||' · '||s.id) returning id into cid;
   else insert into public.rewards_wins(user_id,prize_id,source_type,delivery_status,choice_status) values(w.id,pr.id,'streamer','awaiting_choice','awaiting_choice') returning id into wid;end if;
   update public.rewards_connect_sessions set awards=awards+1,spent=spent+cost,previous_winner=w.id where id=s.id returning * into s;
  end if;
  if result_status<>'cooldown' then state:=jsonb_set(state,array[kind],jsonb_build_object('since',now(),'last',now()),true);update public.rewards_connect_sessions set event_state=state where id=s.id;end if;
  insert into public.rewards_connect_awards(session_id,seq,kind,status,winner,winner_name,prize_name,cost,win_id,coin_id) values(s.id,s.seq,kind,result_status,case when result_status='awarded' then w.id end,case when result_status='awarded' then w.twitch_display_name end,label,case when result_status='awarded' then cost else 0 end,wid,cid);
 end loop;
 select * into s from public.rewards_connect_sessions where id=s.id;
 return jsonb_build_object('ok',true,'kills',s.kills,'wins',s.wins,'awards',s.awards);
end $function$;
revoke all on function public.rewards_connect_ingest(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.rewards_connect_ingest(text,text,jsonb) to service_role;
notify pgrst,'reload schema';

create or replace function public.rewards_connect_device_revoke(p_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare target text;
begin
 select broadcaster into target from public.rewards_connect_settings where key_hash=p_hash and device_authorized and key_expires>now() for update;
 if target is null then raise exception 'invalid_key';end if;
 update public.rewards_connect_sessions set ended_at=now() where broadcaster=target and ended_at is null;
 update public.rewards_connect_settings set key_hash=null,key_expires=null,device_authorized=false where broadcaster=target;
 return jsonb_build_object('ok',true);
end$$;
revoke all on function public.rewards_connect_device_revoke(text) from public,anon,authenticated;
grant execute on function public.rewards_connect_device_revoke(text) to service_role;
notify pgrst,'reload schema';
