alter table public.dropso_market_jobs
 add column if not exists trade_id text,
 add column if not exists paid_kopecks int,
 add column if not exists protected_until timestamptz;
notify pgrst,'reload schema';
create or replace function public.dropso_market_route() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c dropso_market_pilot; h text; cost int; n int; spent bigint;
begin
 if new.status is distinct from 'pending' or not coalesce(new.price_coins between 1 and 50,false) then return new; end if;
 select p.* into c from dropso_market_pilot p join rewards_users u on u.twitch_user_id=p.actor
 where u.id=new.user_id and p.expires>clock_timestamp() and not u.banned and not u.participation_restricted
 and u.steam_trade_url_valid and u.steam_trade_url ~ ('^https://steamcommunity[.]com/tradeoffer/new/[?]partner='||p.partner||'&token=[A-Za-z0-9_-]{8}$')
 for update of p;
 if not found then return new; end if;
 if exists(select from dropso_market_jobs where partner=c.partner and (state in ('queued','review') or
 (state='checking' and coalesce(reason,'') !~ '^settlement:[1-9][0-9]*$'))) then return new; end if;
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
 insert into dropso_market_jobs(order_id,actor,partner,hash_name,coins,cap) values(new.id,c.actor,c.partner,h,new.price_coins,cost);
 return new;
end $$;
