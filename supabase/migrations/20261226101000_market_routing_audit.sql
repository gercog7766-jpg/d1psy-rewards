-- Record why a pending order did or did not enter the automatic purchase queue.
-- Existing financial limits and trade-protection rules are unchanged.
create table if not exists public.dropso_market_routing_audit (
 order_id uuid primary key references public.rewards_orders(id) on delete cascade,
 decided_at timestamptz not null default clock_timestamp(),
 reason text not null
);
alter table public.dropso_market_routing_audit enable row level security;
revoke all on public.dropso_market_routing_audit from public,anon,authenticated;
grant select on public.dropso_market_routing_audit to service_role;

create or replace function public.dropso_market_route() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c dropso_market_pilot; recipient text; login_id text; h text; cost int; spent_kopecks bigint; budget_kopecks bigint := 50000; decision_reason text;
begin
 if new.status is distinct from 'pending' then return new; end if;
 <<decision>>
 begin
 if not coalesce(new.price_coins between 1 and 50,false) then decision_reason:='price_limit'; exit decision; end if;
 -- Serialize reservations across the whole wallet, even for different users.
 select * into c from dropso_market_pilot where singleton and expires>clock_timestamp() for update;
 if not found then decision_reason:='lease_inactive'; exit decision; end if;
 select u.twitch_user_id,substring(u.steam_trade_url from '^https://steamcommunity[.]com/tradeoffer/new/[?]partner=([1-9][0-9]{0,9})&token=[A-Za-z0-9_-]{8}$')
 into login_id,recipient from rewards_users u where u.id=new.user_id and not u.banned
 and not u.participation_restricted and u.steam_trade_url_valid;
 if recipient is null or recipient::bigint>4294967295 or login_id is null or login_id !~ '^[0-9]+$' then decision_reason:='recipient_invalid'; exit decision; end if;
 if login_id=c.actor then
  if recipient<>c.partner then decision_reason:='recipient_scope'; exit decision; end if;
 elsif not c.public_delivery or recipient=c.partner then decision_reason:='recipient_scope'; exit decision;
 end if;
 -- At most one unaccepted offer per wallet. Unresolved disputes pause all purchases.
 if exists(select from dropso_market_jobs where state='review') then decision_reason:='wallet_review'; exit decision; end if;
 if exists(select from dropso_market_jobs where state='queued' or (state='checking' and coalesce(reason,'') !~ '^settlement:[1-9][0-9]*$')) then decision_reason:='wallet_unaccepted'; exit decision; end if;
 if c.public_delivery and exists(select from dropso_market_jobs where state='checking' and (partner=recipient or actor=login_id)) then decision_reason:='recipient_protected'; exit decision; end if;
 if exists(select from dropso_market_jobs where state='manual' and reserved>clock_timestamp()-interval '24 hours'
  and (actor=login_id or partner=recipient)) then decision_reason:='recipient_recent_manual'; exit decision; end if;
 select min(v.market_hash_name),min(floor(new.price_coins*10000::numeric/(100+s.markup)))::int into h,cost
 from rewards_shop_items i join rewards_shop_item_variants v on v.shop_item_id=i.id
 cross join rewards_market_catalog_settings s
 where s.id=1 and (i.id=new.shop_item_id or (new.shop_item_id is null and i.name=new.item_name))
 and v.wear=new.item_wear and v.variant_kind=new.item_variant_kind
 and coalesce(new.item_stattrak,false)=(v.variant_kind='stattrak')
 and v.available and v.market_seen_at>now()-interval '3 hours' and v.market_hash_name<>''
 and v.market_rub>0 and v.market_rub*100<=floor(new.price_coins*10000::numeric/(100+s.markup))
 having count(*)=1;
 if h is null or cost is null then decision_reason:='catalog_unavailable'; exit decision; end if;
 -- Calendar-day wallet budget, including pending and protected reservations.
 -- Confirmed purchases use actual paid kopecks, not their original caps.
 select coalesce(sum(case when state='sent' and paid_kopecks > 0 then paid_kopecks
                         when state='manual' then 0 else cap end),0)
 into spent_kopecks from dropso_market_jobs
 where (reserved at time zone 'Europe/Berlin')::date = (clock_timestamp() at time zone 'Europe/Berlin')::date;
 if spent_kopecks + cost > budget_kopecks then decision_reason:='daily_budget'; exit decision; end if;
 insert into dropso_market_jobs(order_id,actor,partner,hash_name,coins,cap) values(new.id,login_id,recipient,h,new.price_coins,cost);
 decision_reason:='queued';
 end decision;
 insert into dropso_market_routing_audit(order_id,reason) values(new.id,decision_reason);
 return new;
end $$;

notify pgrst,'reload schema';
