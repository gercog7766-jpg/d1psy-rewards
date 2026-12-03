-- Closed Twitch Channel Points integration. Requires explicit owner activation.
create table public.rewards_twitch_reward_control(id boolean primary key default true check(id),enabled boolean not null default false);
insert into public.rewards_twitch_reward_control(id) values(true);
create table public.rewards_twitch_reward_credentials(id boolean primary key default true check(id),broadcaster text not null,ciphertext text not null,updated_at timestamptz not null default now());
create table public.rewards_twitch_rewards(
 id uuid primary key default gen_random_uuid(),broadcaster text not null,title text not null check(length(title) between 1 and 45),
 description text not null default '' check(length(description)<=200),cost integer not null check(cost between 1 and 1000000000),
 kind text not null check(kind in ('skin','upgrade_skin','three_doors','pick')),
 prize_id uuid references public.rewards_prizes(id),stake integer,min_messages integer not null default 0 check(min_messages between 0 and 1000000),
 twitch_id uuid unique,enabled boolean not null default false,created_at timestamptz default now(),
 check((kind in ('skin','upgrade_skin') and prize_id is not null and stake is null) or (kind='three_doors' and prize_id is null and stake is not null and stake in (10,20,50,100,200,500)) or (kind='pick' and prize_id is null and stake is null)),
 check(not enabled or twitch_id is not null)
);
create unique index rewards_twitch_rewards_title on public.rewards_twitch_rewards(broadcaster,lower(title));
create table public.rewards_twitch_reward_receipts(
 redemption_id uuid primary key,reward_id uuid not null references public.rewards_twitch_rewards(id),actor text not null,
 status text not null check(status in ('fulfilled','canceled')),reason text,weekly_messages bigint not null default 0,
 win_id uuid references public.rewards_wins(id),created_at timestamptz not null default now(),twitch_synced_at timestamptz
);
do $$ declare t text;begin foreach t in array array['rewards_twitch_reward_control','rewards_twitch_reward_credentials','rewards_twitch_rewards','rewards_twitch_reward_receipts'] loop
 execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant select,insert,update on public.%I to service_role',t);
end loop;end $$;
create function public.rewards_twitch_reward_redeem(p_redemption uuid,p_reward uuid,p_channel text,p_actor text,p_at timestamptz) returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.rewards_twitch_rewards; receipt public.rewards_twitch_reward_receipts; u public.rewards_users; n bigint:=0; reason text; prize uuid; win uuid; day_at date; global_enabled boolean;
begin
 if p_redemption is null or p_reward is null or p_channel is null or p_actor is null or p_at is null or p_at>clock_timestamp()+interval '10 minutes' then raise exception 'invalid_redemption';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_redemption::text,0));
 select rr.* into receipt from public.rewards_twitch_reward_receipts rr where rr.redemption_id=p_redemption;
 select x.* into r from public.rewards_twitch_rewards x where x.twitch_id=p_reward and x.broadcaster=p_channel for share;
 if not found then raise exception 'unknown_reward';end if;
 if receipt.redemption_id is not null then
  if receipt.reward_id<>r.id or receipt.actor<>p_actor then raise exception 'redemption_conflict';end if;
  return jsonb_build_object('status',receipt.status,'reason',receipt.reason);
 end if;
 select c.enabled into global_enabled from public.rewards_twitch_reward_control c where c.id for share;
 select x.* into u from public.rewards_users x where x.twitch_user_id=p_actor for update;
 day_at:=(p_at at time zone 'Europe/Moscow')::date;
 if u.id is not null then select coalesce(sum(d.messages),0) into n from public.rewards_live_economy_daily d where d.user_id=u.id and d.broadcaster=p_channel and d.day between day_at-6 and day_at;end if;
 if not global_enabled or not r.enabled then reason:='disabled';
 elsif p_actor=p_channel then reason:='broadcaster';
 elsif u.id is null or coalesce(u.banned,false) or coalesce(u.participation_restricted,false) then reason:='user_unavailable';
 elsif n<r.min_messages then reason:='messages_required';
 elsif r.kind in ('skin','upgrade_skin') then
  insert into public.rewards_prizes(name,image_url,status,unlimited,draw_weight,sell_price_coins)
   select p.name,p.image_url,'disabled',true,1,p.sell_price_coins from public.rewards_prizes p where p.id=r.prize_id and p.sell_price_coins>0 returning id into prize;
  if prize is null then reason:='prize_unavailable';else
   insert into public.rewards_wins(user_id,prize_id,won_at,delivery_status,choice_status,source_type)
    values(u.id,prize,clock_timestamp(),'awaiting_choice','awaiting_choice',case when r.kind='upgrade_skin' then 'promo_upgrade' end) returning id into win;
  end if;
 else
  insert into public.rewards_promo_game_credits as c(user_id,game,stake,balance) values(u.id,r.kind,case when r.kind='pick' then 0 else r.stake end,case when r.kind='pick' then 50 else 1 end)
   on conflict(user_id,game,stake) do update set balance=c.balance+excluded.balance;
 end if;
 insert into public.rewards_twitch_reward_receipts(redemption_id,reward_id,actor,status,reason,weekly_messages,win_id)
 values(p_redemption,r.id,p_actor,case when reason is null then 'fulfilled' else 'canceled' end,reason,n,win);
 return jsonb_build_object('status',case when reason is null then 'fulfilled' else 'canceled' end,'reason',reason);
end $$;
revoke all on function public.rewards_twitch_reward_redeem(uuid,uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_twitch_reward_redeem(uuid,uuid,text,text,timestamptz) to service_role;
notify pgrst,'reload schema';
