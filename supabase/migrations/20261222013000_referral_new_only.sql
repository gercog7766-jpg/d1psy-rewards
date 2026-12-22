-- Standalone rollout or correction. Never reset the initial eligibility boundary on retries.
create table if not exists public.dropso_sprint_launch (
 singleton boolean primary key check(singleton), starts_at timestamptz not null
);
alter table public.dropso_sprint_launch enable row level security;
revoke all on public.dropso_sprint_launch from public,anon,authenticated,service_role;
insert into public.dropso_sprint_launch values(true,greatest(clock_timestamp(),timestamptz '2026-12-22 00:00+03'))
 on conflict do nothing;
create table if not exists public.dropso_referral_sprint_202612 (
 referred uuid primary key, referrer uuid not null, order_id uuid unique not null,
 win_id uuid unique, price integer check(price in(39,40,41)), awarded_at timestamptz,
 check(referred<>referrer)
);
alter table public.dropso_referral_sprint_202612 enable row level security;
revoke all on public.dropso_referral_sprint_202612 from public,anon,authenticated;
grant select on public.dropso_referral_sprint_202612 to service_role;

create or replace function public.dropso_referral_sprint_award(p_order uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
 o public.rewards_orders; inviter uuid; prize uuid; win uuid; v record;
begin
 select * into o from public.rewards_orders where id=p_order
 and created_at >= timestamptz '2026-12-22 00:00+03'
 and created_at < timestamptz '2026-12-28 00:00+03'
 and price_coins between 10 and 40 and (win_id is not null or shop_item_id is not null)
 and (status='sent' or (status='pending' and exists(
   select 1 from public.dropso_market_jobs j where j.order_id=rewards_orders.id
   and j.state='checking' and j.trade_id ~ '^[1-9][0-9]*$' and j.reason='settlement:'||j.trade_id and j.protected_until is not null)));
 if not found then return;end if;
 select r.referrer_user_id into inviter from public.rewards_referrals r
 join public.rewards_users a on a.id=r.referrer_user_id
 join public.rewards_users b on b.id=r.referred_user_id
 join public.rewards_registration_identities i on i.twitch_user_id=b.twitch_user_id and i.first_user_id=b.id
 cross join public.dropso_sprint_launch launch
 where i.first_seen_at>=launch.starts_at and b.created_at>=launch.starts_at
 and r.created_at>=launch.starts_at and i.first_seen_at<=o.created_at and b.created_at<=o.created_at
 and r.referred_user_id=o.user_id and r.created_at<=o.created_at and a.id<>b.id
 and not coalesce(a.banned,false) and not coalesce(b.banned,false)
 and not coalesce(a.participation_restricted,false) and not coalesce(b.participation_restricted,false);
 if not found then return;end if;
 -- Unique invitee claim serializes simultaneous deliveries. A missing catalog item can be retried.
 insert into public.dropso_referral_sprint_202612 as d(referred,referrer,order_id)
 values(o.user_id,inviter,o.id)
 on conflict(referred) do update set order_id=excluded.order_id
 where d.win_id is null and d.referrer=excluded.referrer;
 if not found then return;end if;
 select * into v from (
   select p.name,p.image_url,p.sell_price_coins as cost,0 as priority,p.id
   from public.rewards_prizes p where p.status='available' and p.sell_price_coins in(39,40,41)
   union all
   select i.name,i.image_url,x.price_coins,1,x.id
   from public.rewards_shop_item_variants x join public.rewards_shop_items i on i.id=x.shop_item_id
   where x.available and i.status='available' and x.price_coins in(39,40,41)
 ) pool where nullif(btrim(name),'') is not null
 order by case cost when 40 then 0 when 39 then 1 else 2 end,priority,id limit 1;
 if not found then return;end if;
 -- Match the site's upgrade-only promo path without reserving a real item.
 insert into public.rewards_prizes(name,image_url,status,unlimited,draw_weight,sell_price_coins)
 values(v.name,v.image_url,'disabled',true,1,v.cost) returning id into prize;
 insert into public.rewards_wins(user_id,prize_id,won_at,delivery_status,choice_status,source_type)
 values(inviter,prize,clock_timestamp(),'awaiting_choice','awaiting_choice','promo_upgrade') returning id into win;
 update public.dropso_referral_sprint_202612 set win_id=win,price=v.cost,awarded_at=clock_timestamp()
 where referred=o.user_id;
end$$;
revoke all on function public.dropso_referral_sprint_award(uuid) from public,anon,authenticated,service_role;

create or replace function public.dropso_referral_sprint_changed()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.dropso_referral_sprint_award((to_jsonb(new)->>tg_argv[0])::uuid);
 return new;
exception when others then
 -- A promotional error must not roll back an already delivered trade.
 raise warning 'referral sprint failed for %: %',to_jsonb(new)->>tg_argv[0],sqlstate;
 return new;
end$$;
revoke all on function public.dropso_referral_sprint_changed() from public,anon,authenticated,service_role;
drop trigger if exists dropso_referral_sprint on public.rewards_orders;
create trigger dropso_referral_sprint after insert or update of status on public.rewards_orders
 for each row when (new.status='sent' and new.price_coins between 10 and 40
 and new.created_at>='2026-12-22 00:00+03' and new.created_at<'2026-12-28 00:00+03')
 execute function public.dropso_referral_sprint_changed('id');
drop trigger if exists dropso_referral_sprint on public.dropso_market_jobs;
create trigger dropso_referral_sprint after insert or update of reason,state,trade_id,protected_until on public.dropso_market_jobs
 for each row when (new.state='checking' and new.reason like 'settlement:%' and new.protected_until is not null)
 execute function public.dropso_referral_sprint_changed('order_id');
-- Replay safely after late deployment or catalog replenishment.
do $$
declare rec record;
begin
 for rec in select id from public.rewards_orders
 where created_at>='2026-12-22 00:00+03' and created_at<'2026-12-28 00:00+03'
 and price_coins between 10 and 40 and (status='sent' or (status='pending' and exists(
 select 1 from public.dropso_market_jobs j where j.order_id=rewards_orders.id and j.state='checking'
 and j.trade_id ~ '^[1-9][0-9]*$' and j.reason='settlement:'||j.trade_id and j.protected_until is not null)))
 order by created_at,id loop
  perform public.dropso_referral_sprint_award(rec.id);
 end loop;
end$$;

-- Audit only: never claw back old wins or modify other referral rewards.
select starts_at at time zone 'Europe/Moscow' as launch_msk from public.dropso_sprint_launch;
select count(*) filter(where d.win_id is not null) as issued,
 count(*) filter(where d.win_id is not null and (i.first_seen_at is null or i.first_seen_at<l.starts_at or u.created_at<l.starts_at or r.created_at<l.starts_at)) as earlier_issued
from public.dropso_referral_sprint_202612 d cross join public.dropso_sprint_launch l
left join public.rewards_users u on u.id=d.referred
left join public.rewards_registration_identities i on i.first_user_id=u.id and i.twitch_user_id=u.twitch_user_id
left join public.rewards_referrals r on r.referred_user_id=d.referred;
