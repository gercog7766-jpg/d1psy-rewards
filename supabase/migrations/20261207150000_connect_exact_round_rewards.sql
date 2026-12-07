-- Award exactly one kill tier at a verified round end. Preserve independent win rule and admin exclusion.
CREATE OR REPLACE FUNCTION public.rewards_connect_ingest(p_hash text, p_action text, p_body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c public.rewards_connect_settings;s public.rewards_connect_sessions;prev jsonb;cfg jsonb;rule jsonb;kind text;threshold int;earned int:=0;victory int:=0;n int;w public.rewards_users;pr public.rewards_prizes;wid uuid;cid uuid;cost int;label text;since_at timestamptz;last_at timestamptz;stamp timestamptz;result_status text;state jsonb;crossed boolean; round_finished boolean:=false;
begin
 select * into c from public.rewards_connect_settings where key_hash=p_hash and key_expires>now() for update;
 if not found or not exists(select 1 from public.rewards_streamers where is_primary and enabled and twitch_broadcaster_id=c.broadcaster) then raise exception 'invalid_key';end if;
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
 -- Never allow a late packet to reopen a finished round or rewind a live match.
 if prev is not null and prev->>'steamId'=p_body->>'steamId' and prev->>'map'=p_body->>'map' and prev->>'mode'=p_body->>'mode' and coalesce((prev->>'live')::boolean,false) and (p_body->>'live')::boolean then
  if stamp<to_timestamp((prev->>'at')::bigint) or ((prev->>'round'=p_body->>'round') and prev->>'phase'='over' and p_body->>'phase'<>'over') then return jsonb_build_object('ok',true,'ignored','late_round_packet');end if;
 end if;
 -- Pin the session to the first observed local SteamID, including during invalid/spectator states.
 if prev is not null and prev->>'steamId'<>p_body->>'steamId' then return jsonb_build_object('ok',true,'ignored','different_player');end if;
 if (p_body->>'live')::boolean and coalesce((prev->>'live')::boolean,false) and prev->>'team'=p_body->>'team' and cfg->'modes' ? (p_body->>'mode') and prev is not null and prev->>'steamId'=p_body->>'steamId' and prev->>'map'=p_body->>'map' and prev->>'mode'=p_body->>'mode' and (p_body->>'round')::int>=(prev->>'round')::int and stamp>=to_timestamp((prev->>'at')::bigint) then
  earned:=case when prev->>'round'=p_body->>'round' then (p_body->>'kills')::int-(prev->>'kills')::int else (p_body->>'kills')::int end;if earned<0 or earned>10 then earned:=0;end if;
  round_finished:=prev->>'phase' in ('live','freezetime') and p_body->>'phase'='over' and prev->>'round'=p_body->>'round' and p_body->>'winner' in ('CT','T') and (p_body->>'kills')::int >= (prev->>'kills')::int;
  if round_finished and p_body->>'team'=p_body->>'winner' then victory:=1;end if;
 end if;
 update public.rewards_connect_sessions set seq=(p_body->>'seq')::int,snapshot=p_body,last_seen=now(),kills=kills+earned,wins=wins+victory where id=s.id returning * into s;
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
   select count(*) into n from public.rewards_connect_chat ch join public.rewards_users u on u.id=ch.user_id where ch.session_id=s.id and ch.last_at>=greatest(since_at,now()-(cfg->>'lookback')::int*interval '1 second') and ch.last_at<=now() and not u.banned and not u.participation_restricted
     and not exists (select 1 from public.rewards_admins a where a.twitch_user_id=u.twitch_user_id)
     and (not (cfg->>'tradeRequired')::boolean or u.steam_trade_url_valid) and (not (cfg->>'excludePrevious')::boolean or u.id is distinct from s.previous_winner);
   if n<(cfg->>'minViewers')::int then result_status:='no_participants';else
    select u.* into w from public.rewards_connect_chat ch join public.rewards_users u on u.id=ch.user_id where ch.session_id=s.id and ch.last_at>=greatest(since_at,now()-(cfg->>'lookback')::int*interval '1 second') and ch.last_at<=now() and not u.banned and not u.participation_restricted
     and not exists (select 1 from public.rewards_admins a where a.twitch_user_id=u.twitch_user_id)
     and (not (cfg->>'tradeRequired')::boolean or u.steam_trade_url_valid) and (not (cfg->>'excludePrevious')::boolean or u.id is distinct from s.previous_winner) order by u.id offset public.rewards_crypto_index(n) limit 1;
    if rule->>'type'='coins' then cost:=(rule->>'coinMin')::int+public.rewards_crypto_index((rule->>'coinMax')::int-(rule->>'coinMin')::int+1);label:=cost||' монет';else
     select * into pr from public.rewards_prizes where status='available' and sell_price_coins between (rule->>'min')::int and least((rule->>'max')::int,(cfg->>'budget')::int-s.spent) order by id offset public.rewards_crypto_index(greatest(1,(select count(*)::int from public.rewards_prizes where status='available' and sell_price_coins between (rule->>'min')::int and least((rule->>'max')::int,(cfg->>'budget')::int-s.spent)))) limit 1;
     if not found then result_status:='no_prize';else cost:=pr.sell_price_coins;label:=pr.name;end if;
    end if;
    if s.spent+cost>(cfg->>'budget')::int then result_status:='limit_reached';end if;
   end if;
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
-- Prevent the pre-migration in-progress round from paying twice; preserve counters and historical awards.
update public.rewards_connect_sessions set snapshot=null where ended_at is null;
revoke all on function public.rewards_connect_ingest(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.rewards_connect_ingest(text,text,jsonb) to service_role;
notify pgrst,'reload schema';
