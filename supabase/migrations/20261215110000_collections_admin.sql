-- Collections preparation only. No public endpoints or live sales are enabled.
create table if not exists public.rewards_collections_config (
 id boolean primary key default true check(id),
 sales_enabled boolean not null default false,
 market_fee_bps integer not null default 500 check(market_fee_bps between 0 and 10000)
);
insert into public.rewards_collections_config(id) values(true) on conflict do nothing;
create table if not exists public.rewards_collection_groups (
 id uuid primary key default gen_random_uuid(),
 name text not null unique check(char_length(btrim(name)) between 1 and 100),
 description text not null default '' check(char_length(description)<=2000),
 created_at timestamptz not null default now()
);
create table if not exists public.rewards_collection_art (
 id text primary key check(id ~ '^[0-9a-f]{64}$'),
 mime text not null check(mime in ('image/png','image/webp')),
 encoded text not null check(char_length(encoded) between 1 and 6990508),
 created_at timestamptz not null default now()
);
create table if not exists public.rewards_collection_items (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.rewards_collection_groups(id),
 art_id text not null references public.rewards_collection_art(id),
 name text not null check(char_length(btrim(name)) between 1 and 120),
 description text not null default '' check(char_length(description)<=2000),
 rarity text not null check(rarity in ('common','uncommon','rare','epic','legendary','mythic')),
 kind text not null check(kind in ('limited','unlimited')),
 edition_size integer check(edition_size between 1 and 1000000),
 issued integer not null default 0 check(issued>=0),
 price_coins integer not null check(price_coins between 1 and 1000000),
 per_user_limit integer check(per_user_limit between 1 and 1000000),
 starts_at timestamptz not null default now(),
 status text not null default 'draft' check(status in ('draft','ready','paused')),
 edition_locked boolean not null default false,
 resale_allowed boolean not null default false,
 gift_allowed boolean not null default false,
 revision integer not null default 0 check(revision>=0),
 updated_by text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check((kind='limited' and edition_size is not null and issued<=edition_size) or (kind='unlimited' and edition_size is null))
);
create table if not exists public.rewards_collection_instances (
 id uuid primary key default gen_random_uuid(),
 item_id uuid not null references public.rewards_collection_items(id),
 serial integer check(serial>0),
 owner_id uuid not null references public.rewards_users(id),
 first_owner_id uuid not null references public.rewards_users(id),
 primary_price integer not null check(primary_price>0),
 minted_at timestamptz not null default now(),
 unique(item_id,serial)
);
create index if not exists rewards_collection_instances_owner on public.rewards_collection_instances(owner_id,item_id);
create index if not exists rewards_collection_instances_buyer on public.rewards_collection_instances(first_owner_id,item_id);
create table if not exists public.rewards_collection_purchase_receipts (
 user_id uuid not null references public.rewards_users(id),
 request_id uuid not null,
 item_id uuid not null references public.rewards_collection_items(id),
 expected_price integer not null,
 instance_id uuid not null unique references public.rewards_collection_instances(id),
 created_at timestamptz not null default now(),
 primary key(user_id,request_id)
);
create table if not exists public.rewards_collection_events (
 id uuid primary key default gen_random_uuid(),
 instance_id uuid not null references public.rewards_collection_instances(id),
 action text not null check(action in ('issue','sale','gift')),
 from_user uuid references public.rewards_users(id),
 to_user uuid not null references public.rewards_users(id),
 price_coins integer not null check(price_coins>=0),
 fee_coins integer not null default 0 check(fee_coins between 0 and price_coins),
 created_at timestamptz not null default now()
);
create index if not exists rewards_collection_events_instance on public.rewards_collection_events(instance_id,created_at);
alter table public.rewards_collections_config enable row level security;
alter table public.rewards_collection_groups enable row level security;
alter table public.rewards_collection_art enable row level security;
alter table public.rewards_collection_items enable row level security;
alter table public.rewards_collection_instances enable row level security;
alter table public.rewards_collection_purchase_receipts enable row level security;
alter table public.rewards_collection_events enable row level security;
revoke all on public.rewards_collections_config,public.rewards_collection_groups,public.rewards_collection_art,public.rewards_collection_items,public.rewards_collection_instances,public.rewards_collection_purchase_receipts,public.rewards_collection_events from public,anon,authenticated,service_role;
grant select on public.rewards_collections_config to service_role;
grant select,insert,update on public.rewards_collection_groups,public.rewards_collection_items to service_role;
grant select,insert on public.rewards_collection_art,public.rewards_collection_instances,public.rewards_collection_purchase_receipts,public.rewards_collection_events to service_role;
create or replace function public.rewards_collection_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.edition_locked and (new.kind is distinct from old.kind or new.edition_size is distinct from old.edition_size) then raise exception 'edition_locked';end if;
  new.edition_locked:=old.edition_locked or new.status='ready';
  if old.issued>0 and (new.art_id is distinct from old.art_id or new.name is distinct from old.name or new.rarity is distinct from old.rarity or new.group_id is distinct from old.group_id) then raise exception 'issued_identity_locked';end if;
  if new.issued<old.issued or new.issued>old.issued+1 then raise exception 'invalid_issued';end if;
  new.revision:=old.revision+1;
 else
  if new.issued<>0 then raise exception 'invalid_issued';end if;
  new.edition_locked:=new.status='ready';
 end if;
 new.updated_at:=now();
 return new;
end $$;
revoke all on function public.rewards_collection_guard() from public,anon,authenticated;
grant execute on function public.rewards_collection_guard() to service_role;
drop trigger if exists rewards_collection_guard on public.rewards_collection_items;
create trigger rewards_collection_guard before insert or update on public.rewards_collection_items for each row execute function public.rewards_collection_guard();

-- Future server-side purchase path. Uses the same user-row lock as ordinary
-- shop checkout, then an edition row lock. No HTTP purchase route in this release.
create or replace function public.rewards_collection_purchase(p_user uuid,p_item uuid,p_request uuid,p_expected_price integer) returns uuid
language plpgsql security invoker set search_path='' as $$
declare item public.rewards_collection_items; prior public.rewards_collection_purchase_receipts; balance bigint; owned bigint; minted uuid;
begin
 if p_user is null or p_item is null or p_request is null or p_expected_price is null or p_expected_price<1 then raise exception 'invalid_request';end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_not_found';end if;
 select * into prior from public.rewards_collection_purchase_receipts where user_id=p_user and request_id=p_request;
 if found then
  if prior.item_id<>p_item or prior.expected_price<>p_expected_price then raise exception 'request_conflict';end if;
  return prior.instance_id;
 end if;
 if not exists(select 1 from public.rewards_collections_config where id and sales_enabled) then raise exception 'collections_not_launched';end if;
 select * into item from public.rewards_collection_items where id=p_item for update;
 if not found or item.status<>'ready' or item.starts_at>now() then raise exception 'item_not_available';end if;
 if item.price_coins<>p_expected_price then raise exception 'price_changed';end if;
 if item.edition_size is not null and item.issued>=item.edition_size then raise exception 'sold_out';end if;
 if item.per_user_limit is not null then
  select count(*) into owned from public.rewards_collection_instances where first_owner_id=p_user and item_id=p_item;
  if owned>=item.per_user_limit then raise exception 'purchase_limit';end if;
 end if;
 select coalesce(sum(amount),0) into balance from public.rewards_coin_transactions where user_id=p_user;
 if balance<item.price_coins then raise exception 'insufficient_coins';end if;
 insert into public.rewards_collection_instances(item_id,serial,owner_id,first_owner_id,primary_price)
 values(p_item,case when item.kind='limited' then item.issued+1 else null end,p_user,p_user,item.price_coins) returning id into minted;
 update public.rewards_collection_items set issued=issued+1 where id=p_item;
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note)
 values(p_user,-item.price_coins,'adjustment','Коллекции · покупка '||minted::text);
 insert into public.rewards_collection_events(instance_id,action,to_user,price_coins) values(minted,'issue',p_user,item.price_coins);
 insert into public.rewards_collection_purchase_receipts(user_id,request_id,item_id,expected_price,instance_id) values(p_user,p_request,p_item,p_expected_price,minted);
 return minted;
end $$;
revoke all on function public.rewards_collection_purchase(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.rewards_collection_purchase(uuid,uuid,uuid,integer) to service_role;
notify pgrst,'reload schema';
