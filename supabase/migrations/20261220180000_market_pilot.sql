-- Owner pilot. No backfill. The worker renews the lease only with a RUB wallet.
create table public.dropso_market_pilot (
 singleton boolean primary key default true check(singleton),
 actor text not null, partner text not null, expires timestamptz not null
);
create table public.dropso_market_jobs (
 order_id uuid primary key references public.rewards_orders(id),
 actor text not null, partner text not null, hash_name text not null,
 coins int not null check(coins between 1 and 50),
 cap int not null check(cap between 1 and 5000),
 reserved timestamptz not null default clock_timestamp(),
 state text not null default 'queued' check(state in ('queued','checking','review','manual','sent')),
 checked timestamptz, reason text
);
alter table public.dropso_market_pilot enable row level security;
alter table public.dropso_market_jobs enable row level security;
revoke all on public.dropso_market_jobs,public.dropso_market_pilot from public,anon,authenticated;
grant select,insert,update on public.dropso_market_pilot to service_role;
grant select,update on public.dropso_market_jobs to service_role;

create function public.dropso_market_route() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c dropso_market_pilot; h text; cost int; n int; spent bigint;
begin
 if new.status is distinct from 'pending' or not coalesce(new.price_coins between 1 and 50,false) then return new; end if;
 select p.* into c from dropso_market_pilot p join rewards_users u on u.twitch_user_id=p.actor
 where u.id=new.user_id and p.expires>clock_timestamp() and not u.banned and not u.participation_restricted
 and u.steam_trade_url_valid and u.steam_trade_url ~ ('^https://steamcommunity[.]com/tradeoffer/new/[?]partner='||p.partner||'&token=[A-Za-z0-9_-]{8}$')
 for update of p;
 if not found then return new; end if;
 if exists(select from dropso_market_jobs where partner=c.partner and state in ('queued','checking','review')) then return new; end if;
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
create trigger dropso_route after insert on public.rewards_orders for each row execute function public.dropso_market_route();

create function public.dropso_market_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare k uuid;
begin
 if tg_table_name='rewards_orders' then k:=old.id; else k:=new.order_id; end if;
 if exists(select from dropso_market_jobs where order_id=k and state in ('queued','checking','review')) then
  raise exception 'market_order_locked';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger dropso_lock before update or delete on public.rewards_orders for each row execute function public.dropso_market_guard();
create trigger dropso_lock before insert or update on public.rewards_admin_order_procurement for each row execute function public.dropso_market_guard();
create trigger dropso_lock before insert on public.rewards_order_replacements for each row execute function public.dropso_market_guard();

-- Preserve existing queue columns, including any added after procurement.
do $$ begin
 execute 'create or replace view public.rewards_admin_order_queue as select q.* from (' ||
 rtrim(pg_get_viewdef('public.rewards_admin_order_queue'::regclass), E' ;\n') ||
 ') q where not exists(select from public.dropso_market_jobs j where j.order_id=q.id and j.state in (''queued'',''checking'',''review''))';
end $$;

create function public.dropso_market_finish(p_order uuid) returns void language plpgsql set search_path=public,pg_temp as $$
declare w uuid;
begin
 update dropso_market_jobs set state='sent' where order_id=p_order and state='checking';
 if not found then return; end if;
 update rewards_orders set status='sent',sent_at=now() where id=p_order and status='pending' returning win_id into w;
 if not found then raise exception 'order_state_changed'; end if;
 if w is not null then
  update rewards_wins set delivery_status='received',delivered_at=now() where id=w;
  if not found then raise exception 'missing_win'; end if;
 end if;
end $$;
revoke all on function public.dropso_market_finish(uuid) from public,anon,authenticated;
grant execute on function public.dropso_market_finish(uuid) to service_role;
notify pgrst,'reload schema';

create view public.dropso_manual_orders as select o.* from public.rewards_orders o
 where not exists(select from public.dropso_market_jobs j where j.order_id=o.id and j.state in ('queued','checking','review'));
revoke all on public.dropso_manual_orders from public,anon,authenticated;
grant select on public.dropso_manual_orders to service_role;
