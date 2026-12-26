-- Presence and Nightshift progress are independent of partner-funded LIVE CENTER payouts.
-- Disabled or unfunded partner rewards still track verified seconds/messages.
-- An unfunded threshold is not carried as a debt, and no coins are minted.
create or replace function public.rewards_live_economy_credit(p_user uuid,p_day date,p_channel text,p_seconds int,p_messages int) returns void language plpgsql set search_path='' as $$
declare t public.rewards_live_economy_totals; time_reward int;chat_reward int;streak_reward int:=0;day_seconds bigint;next_streak int;badge text; progress public.rewards_live_economy_wallet_progress; primary_channel boolean; payout_enabled boolean;
begin
 if p_seconds not between 0 and 300 or p_messages not between 0 and 1 then raise exception 'invalid_credit';end if;
 primary_channel:=exists(select 1 from public.rewards_streamers where is_primary and enabled and twitch_broadcaster_id=p_channel);
 if not primary_channel then
  perform 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_channel and status='approved' for update;
  if not found then return;end if;
 end if;
 payout_enabled:=primary_channel or exists(select 1 from public.rewards_partner_live_settings where broadcaster_id=p_channel and rewards_enabled);
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then return;end if;
 insert into public.rewards_live_economy_totals(user_id) values(p_user) on conflict do nothing;
 select * into t from public.rewards_live_economy_totals where user_id=p_user for update;
 select * into progress from public.rewards_live_economy_wallet_progress where user_id=p_user and broadcaster=p_channel;
 time_reward:=case when payout_enabled then ((coalesce(progress.seconds,0)+p_seconds)/3600)*5 else 0 end;chat_reward:=case when payout_enabled then ((coalesce(progress.messages,0)+p_messages)/100)*2 else 0 end;
 if payout_enabled and not primary_channel and not public.rewards_partner_live_reserve(p_channel,time_reward+chat_reward,gen_random_uuid(),'live_center') then
  payout_enabled:=false;time_reward:=0;chat_reward:=0;
 end if;
 insert into public.rewards_live_economy_wallet_progress values(p_user,p_channel,(coalesce(progress.seconds,0)+p_seconds)%3600,(coalesce(progress.messages,0)+p_messages)%100) on conflict(user_id,broadcaster) do update set seconds=excluded.seconds,messages=excluded.messages;
 insert into public.rewards_live_economy_daily(user_id,day,broadcaster,seconds,messages,time_coins,chat_coins) values(p_user,p_day,p_channel,p_seconds,p_messages,time_reward,chat_reward)
 on conflict(user_id,day,broadcaster) do update set seconds=rewards_live_economy_daily.seconds+excluded.seconds,messages=rewards_live_economy_daily.messages+excluded.messages,time_coins=rewards_live_economy_daily.time_coins+excluded.time_coins,chat_coins=rewards_live_economy_daily.chat_coins+excluded.chat_coins;
 update public.rewards_live_economy_totals set seconds=seconds+p_seconds,messages=messages+p_messages where user_id=p_user;
 if time_reward>0 then insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,time_reward,'adjustment','LIVE REWARDS · эфир · '||p_channel);end if;
 if chat_reward>0 then insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,chat_reward,'adjustment','LIVE REWARDS · чат · '||p_channel);end if;
 if p_seconds>0 and (t.last_day is null or p_day>t.last_day) then
  select coalesce(sum(seconds),0) into day_seconds from public.rewards_live_economy_daily where user_id=p_user and day=p_day;
  if day_seconds>=3600 then
   next_streak:=case when t.last_day is not null and not exists(select 1 from public.rewards_live_economy_days where day>t.last_day and day<p_day and seconds>=3600) then t.streak+1 else 1 end;
   streak_reward:=case when payout_enabled then public.rewards_live_economy_streak_reward(next_streak) else 0 end;
   badge:=case next_streak when 50 then 'LIVE STREAK 50' when 100 then 'LIVE STREAK 100' when 150 then 'LIVE STREAK 150' when 200 then 'LIVE STREAK 200' end;
   update public.rewards_live_economy_totals set streak=next_streak,best_streak=greatest(best_streak,next_streak),last_day=p_day where user_id=p_user;
   if streak_reward>0 then
    insert into public.rewards_live_economy_milestones values(p_user,p_day,next_streak,streak_reward,badge);
    insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,streak_reward,'adjustment','LIVE STREAK · '||next_streak);
    update public.rewards_live_economy_daily set streak_coins=streak_coins+streak_reward where user_id=p_user and day=p_day and broadcaster=p_channel;
    if badge is not null then insert into public.rewards_profile_style(user_id,title) values(p_user,badge) on conflict(user_id) do update set title=excluded.title where rewards_profile_style.title is null or rewards_profile_style.title ~ '^LIVE STREAK [0-9]+$';end if;
   end if;
  end if;
 end if;
end$$;

create or replace function public.rewards_live_economy_sample_original(p_at timestamptz,p_channels jsonb) returns void language plpgsql set search_path='' as $$
declare s public.rewards_live_economy_clock; c jsonb; item record; delta int; d date; lo timestamptz; a int; b int; has_live boolean;
begin
 if p_at is null or abs(extract(epoch from p_at-clock_timestamp()))>90 or jsonb_typeof(p_channels) is distinct from 'array' or jsonb_array_length(p_channels)>200 then raise exception 'invalid_sample';end if;
 perform pg_advisory_xact_lock(78104922);
 select * into s from public.rewards_live_economy_clock where id=1 for update;
 if s.observed_at is not null and p_at<=s.observed_at then return;end if;
 d:=(p_at at time zone 'Europe/Moscow')::date;lo:=d::timestamp at time zone 'Europe/Moscow';
 has_live:=exists(select 1 from jsonb_array_elements(p_channels) x where public.rewards_live_economy_approved(x->>'broadcaster') and x->>'live'='true');
 delta:=case when s.observed_at is not null and p_at-s.observed_at<=interval '6 minutes' then least(300,greatest(0,round(extract(epoch from p_at-s.observed_at))::int)) else 0 end;
 a:=least(delta,greatest(0,floor(extract(epoch from p_at-lo))::int));b:=delta-a;
 if has_live then
  insert into public.rewards_live_economy_days(day,seconds) values(d,case when s.live then a else 0 end) on conflict(day) do update set seconds=rewards_live_economy_days.seconds+excluded.seconds;
  if s.live and b>0 then insert into public.rewards_live_economy_days(day,seconds) values(d-1,b) on conflict(day) do update set seconds=rewards_live_economy_days.seconds+excluded.seconds;end if;
 end if;
 -- Confirm both ends of the interval on the same authorized channel, deduplicate across channels.
 for item in select distinct on(u.id) u.id,x->>'broadcaster' channel from jsonb_array_elements(p_channels) x cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x->'viewers')='array' then x->'viewers' else '[]'::jsonb end) v(value)
 join public.rewards_users u on u.twitch_user_id=v.value join public.rewards_live_economy_presence p on p.user_id=u.id and p.broadcaster=x->>'broadcaster' and p.observed_at=s.observed_at
 where delta>0 and x->>'live'='true' and public.rewards_live_economy_approved(x->>'broadcaster') and u.twitch_user_id<>x->>'broadcaster' and exists(select 1 from public.rewards_clan_chat_channels h where h.broadcaster=x->>'broadcaster' and h.authorized_at is not null and h.last_error is null)

 order by u.id,(exists(select 1 from public.rewards_streamers q where q.is_primary and q.enabled and q.twitch_broadcaster_id=x->>'broadcaster')) desc,x->>'broadcaster' loop
  if b>0 then perform public.rewards_live_economy_credit(item.id,d-1,item.channel,b,0);end if;
  if a>0 then perform public.rewards_live_economy_credit(item.id,d,item.channel,a,0);end if;
 end loop;
 delete from public.rewards_live_economy_presence where observed_at<=p_at;
 update public.rewards_live_economy_channels set live=false,observed_at=p_at where observed_at<p_at;
 for c in select value from jsonb_array_elements(p_channels) loop
  if not public.rewards_live_economy_approved(c->>'broadcaster') then continue;end if;
  insert into public.rewards_live_economy_channels values(c->>'broadcaster',p_at,coalesce(c->>'live'='true',false)) on conflict(broadcaster) do update set observed_at=excluded.observed_at,live=excluded.live where rewards_live_economy_channels.observed_at<=excluded.observed_at;
  if c->>'live'='true' and jsonb_typeof(c->'viewers')='array' and exists(select 1 from public.rewards_clan_chat_channels where broadcaster=c->>'broadcaster' and authorized_at is not null and last_error is null) then
   insert into public.rewards_live_economy_presence select u.id,c->>'broadcaster',p_at from public.rewards_users u where u.twitch_user_id in(select jsonb_array_elements_text(c->'viewers')) and u.twitch_user_id<>c->>'broadcaster' and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false) on conflict do nothing;
  end if;
 end loop;
 update public.rewards_live_economy_clock set observed_at=p_at,live=has_live where id=1;
end$$;

notify pgrst,'reload schema';
