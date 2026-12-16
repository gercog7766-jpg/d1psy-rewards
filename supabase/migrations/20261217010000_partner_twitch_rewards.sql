-- Partner Twitch rewards have their own credentials, configuration and receipts.
-- Uses the existing partner live wallet; never charges viewer balances.
create table if not exists public.rewards_partner_twitch_channels(
 broadcaster text primary key references public.rewards_streamer_live_profiles(broadcaster_id),
 ciphertext text,
 enabled boolean not null default false,
 updated_at timestamptz not null default now()
);
create table if not exists public.rewards_partner_twitch_rewards(
 id uuid primary key default gen_random_uuid(),
 broadcaster text not null references public.rewards_streamer_live_profiles(broadcaster_id),
 title text not null check(length(btrim(title)) between 1 and 45),
 description text not null default '' check(length(description)<=160),
 cost integer not null check(cost between 1 and 1000000000),
 kind text not null check(kind in ('coins','skin')),
 coin_amount integer,prize_id uuid references public.rewards_prizes(id),
 min_messages integer not null default 0 check(min_messages between 0 and 1000000),
 twitch_id uuid unique,enabled boolean not null default false,
 created_at timestamptz not null default now(),deleted_at timestamptz,deleting_at timestamptz,
 check(not enabled or (deleted_at is null and deleting_at is null)),
 check((kind='coins' and coin_amount is not null and coin_amount between 1 and 3000 and prize_id is null) or (kind='skin' and prize_id is not null and coin_amount is null)),
 check(not enabled or twitch_id is not null)
);
create unique index if not exists rewards_partner_twitch_title on public.rewards_partner_twitch_rewards(broadcaster,lower(title)) where deleted_at is null;
create index if not exists rewards_partner_twitch_owner on public.rewards_partner_twitch_rewards(broadcaster,created_at desc);
create table if not exists public.rewards_partner_twitch_receipts(
 redemption_id uuid primary key,
 reward_id uuid not null references public.rewards_partner_twitch_rewards(id),
 broadcaster text not null references public.rewards_streamer_live_profiles(broadcaster_id),
 actor text not null,
 status text not null check(status in ('fulfilled','canceled')),
 reason text,weekly_messages bigint not null default 0,
 spent integer not null default 0 check(spent between 0 and 3000),
 win_id uuid references public.rewards_wins(id),
 coin_transaction_id uuid references public.rewards_coin_transactions(id),
 created_at timestamptz not null default now(),twitch_synced_at timestamptz,
 check((status='fulfilled' and spent>0 and ((win_id is not null)::int+(coin_transaction_id is not null)::int=1)) or (status='canceled' and spent=0 and win_id is null and coin_transaction_id is null))
);
create index if not exists rewards_partner_twitch_receipts_owner on public.rewards_partner_twitch_receipts(broadcaster,created_at desc);
do $permissions$ declare t text;begin
 foreach t in array array['rewards_partner_twitch_channels','rewards_partner_twitch_rewards','rewards_partner_twitch_receipts'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('grant select,insert,update on public.%I to service_role',t);
 end loop;
end $permissions$;

create or replace function public.rewards_partner_twitch_redeem(p_redemption uuid,p_reward uuid,p_channel text,p_actor text,p_at timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare rw public.rewards_partner_twitch_rewards; receipt public.rewards_partner_twitch_receipts; viewer public.rewards_users; profile_status text; selected_prize public.rewards_prizes; msg_count bigint:=0; rejection text; value_coins integer:=0; coin_id uuid; awarded_win uuid; day_at date; desired_enabled boolean;
begin
 if p_redemption is null or p_reward is null or p_channel is null or p_actor is null or p_at is null or p_at>clock_timestamp()+interval '10 minutes' then raise exception 'invalid_redemption';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_redemption::text,0));
 -- Lock the partner wallet before viewer rows, matching the existing budget rules.
 select s.status into profile_status from public.rewards_streamer_live_profiles s where s.broadcaster_id=p_channel for update;
 if not found then raise exception 'approval_required';end if;
 select r.* into rw from public.rewards_partner_twitch_rewards r where r.broadcaster=p_channel and r.twitch_id=p_reward for share;
 if not found then raise exception 'unknown_reward';end if;
 select x.* into receipt from public.rewards_partner_twitch_receipts x where x.redemption_id=p_redemption;
 if found then
  if receipt.reward_id<>rw.id or receipt.broadcaster<>p_channel or receipt.actor<>p_actor then raise exception 'redemption_conflict';end if;
  return jsonb_build_object('status',receipt.status,'reason',receipt.reason,'spent',receipt.spent);
 end if;
 select c.enabled into desired_enabled from public.rewards_partner_twitch_channels c where c.broadcaster=p_channel for share;
 select u.* into viewer from public.rewards_users u where u.twitch_user_id=p_actor for update;
 day_at:=(p_at at time zone 'Europe/Moscow')::date;
 if viewer.id is not null and rw.min_messages>0 then select coalesce(sum(d.messages),0) into msg_count from public.rewards_live_economy_daily d where d.user_id=viewer.id and d.broadcaster=p_channel and d.day between day_at-6 and day_at;end if;
 if profile_status<>'approved' or not exists(select 1 from public.rewards_users u where u.twitch_user_id=p_channel and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)) or not coalesce(desired_enabled,false) or not rw.enabled or rw.deleted_at is not null then rejection:='disabled';
 elsif p_actor=p_channel then rejection:='broadcaster';
 elsif viewer.id is null or coalesce(viewer.banned,false) or coalesce(viewer.participation_restricted,false) then rejection:='user_unavailable';
 elsif msg_count<rw.min_messages then rejection:='messages_required';
 elsif rw.kind='coins' then value_coins:=rw.coin_amount;
 elsif rw.kind='skin' then
  select p.* into selected_prize from public.rewards_prizes p where p.id=rw.prize_id and p.status='available' and p.unlimited and p.sell_price_coins between 2 and 3000 for share;
  if not found then rejection:='prize_unavailable';else value_coins:=selected_prize.sell_price_coins;end if;
 else rejection:='invalid_reward';
 end if;
 if rejection is null then
  if not public.rewards_partner_live_reserve(p_channel,value_coins,p_redemption,'twitch_channel_points') then rejection:='insufficient_budget';value_coins:=0;
  elsif rw.kind='coins' then
   insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(viewer.id,value_coins,'adjustment','Баллы Twitch · стример '||p_channel||' · '||p_redemption::text) returning id into coin_id;
  else
   insert into public.rewards_wins(user_id,prize_id,won_at,delivery_status,choice_status,source_type)
   values(viewer.id,selected_prize.id,clock_timestamp(),'awaiting_choice','awaiting_choice','streamer') returning id into awarded_win;
  end if;
 else value_coins:=0;end if;
 insert into public.rewards_partner_twitch_receipts(redemption_id,reward_id,broadcaster,actor,status,reason,weekly_messages,spent,win_id,coin_transaction_id)
 values(p_redemption,rw.id,p_channel,p_actor,case when rejection is null then 'fulfilled' else 'canceled' end,rejection,msg_count,value_coins,awarded_win,coin_id);
 return jsonb_build_object('status',case when rejection is null then 'fulfilled' else 'canceled' end,'reason',rejection,'spent',value_coins);
end $$;
revoke all on function public.rewards_partner_twitch_redeem(uuid,uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_partner_twitch_redeem(uuid,uuid,text,text,timestamptz) to service_role;
notify pgrst,'reload schema';
