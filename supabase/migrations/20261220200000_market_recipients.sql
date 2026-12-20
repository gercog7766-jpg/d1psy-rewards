alter table public.dropso_market_jobs
 add column if not exists trade_id text,
 add column if not exists paid_kopecks int,
 add column if not exists protected_until timestamptz;
notify pgrst,'reload schema';
alter table public.dropso_market_pilot add column if not exists public_delivery boolean not null default false;
create index if not exists dropso_market_reserved on public.dropso_market_jobs(reserved);
create index if not exists dropso_market_open on public.dropso_market_jobs(state,checked)
 where state in ('review','checking','queued');

create or replace function public.dropso_market_route() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c dropso_market_pilot; recipient text; login_id text; h text; cost int; n int; spent bigint;
begin
 if new.status is distinct from 'pending' or not coalesce(new.price_coins between 1 and 50,false) then return new; end if;
 -- Serialize reservations across the whole wallet, even for different users.
 select * into c from dropso_market_pilot where singleton and expires>clock_timestamp() for update;
 if not found then return new; end if;
 select u.twitch_user_id,substring(u.steam_trade_url from '^https://steamcommunity[.]com/tradeoffer/new/[?]partner=([1-9][0-9]{0,9})&token=[A-Za-z0-9_-]{8}$')
 into login_id,recipient from rewards_users u where u.id=new.user_id and not u.banned
 and not u.participation_restricted and u.steam_trade_url_valid;
 if recipient is null or recipient::bigint>4294967295 or login_id is null or login_id !~ '^[0-9]+$' then return new; end if;
 if login_id=c.actor then
  if recipient<>c.partner then return new; end if;
 elsif not c.public_delivery or recipient=c.partner then return new;
 end if;
 -- At most one unaccepted offer per wallet. Unresolved disputes pause all purchases.
 if exists(select from dropso_market_jobs where state in ('queued','review') or
 (state='checking' and (coalesce(reason,'') !~ '^settlement:[1-9][0-9]*$'
 or (c.public_delivery and (partner=recipient or actor=login_id))))) then return new; end if;
 if exists(select from dropso_market_jobs where state='manual' and reserved>clock_timestamp()-interval '24 hours'
  and (actor=login_id or partner=recipient)) then return new; end if;
 if (select count(*) from dropso_market_jobs where reserved>clock_timestamp()-interval '24 hours')>=5 then return new; end if;
 select count(*),coalesce(sum(coins),0) into n,spent from dropso_market_jobs where state <> 'manual' and reserved>clock_timestamp()-interval '24 hours';
 if n>=5 or spent+new.price_coins>250 then return new; end if;
 select min(v.market_hash_name),min(floor(new.price_coins*10000::numeric/(100+s.markup)))::int into h,cost
 from rewards_shop_items i join rewards_shop_item_variants v on v.shop_item_id=i.id
 cross join rewards_market_catalog_settings s
 where s.id=1 and (i.id=new.shop_item_id or (new.shop_item_id is null and i.name=new.item_name))
 and v.wear=new.item_wear and v.variant_kind=new.item_variant_kind
 and coalesce(new.item_stattrak,false)=(v.variant_kind='stattrak')
 and v.available and v.market_seen_at>now()-interval '3 hours' and v.market_hash_name<>''
 and v.market_rub>0 and v.market_rub*100<=floor(new.price_coins*10000::numeric/(100+s.markup))
 having count(*)=1;
 if h is null or cost is null then return new; end if;
 insert into dropso_market_jobs(order_id,actor,partner,hash_name,coins,cap) values(new.id,login_id,recipient,h,new.price_coins,cost);
 return new;
end $$;
