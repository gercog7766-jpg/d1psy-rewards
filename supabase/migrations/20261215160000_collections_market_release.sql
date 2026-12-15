-- Collections: production transactions, private offers and profile showcases.
-- The launch switch is deliberately NOT changed by this migration.
alter table public.rewards_collections_config add column if not exists public_enabled boolean not null default false;
update public.rewards_collections_config set public_enabled=true where sales_enabled;
alter table public.rewards_collections_config add column if not exists limited_gift_fee integer not null default 5 check(limited_gift_fee between 0 and 1000000);
alter table public.rewards_collections_config add column if not exists swap_fee integer not null default 5 check(swap_fee between 0 and 1000000);
alter table public.rewards_collection_items add column if not exists distribution text not null default 'shop' check(distribution in ('shop','award'));
alter table public.rewards_collection_items add column if not exists direct_allowed boolean not null default false;
alter table public.rewards_collection_items add column if not exists swap_allowed boolean not null default false;
alter table public.rewards_collection_items add column if not exists purchase_gift_allowed boolean not null default false;
-- Preserve the owner's existing selections when introducing independent permissions.
update public.rewards_collection_items set direct_allowed=resale_allowed,swap_allowed=resale_allowed,purchase_gift_allowed=gift_allowed;
alter table public.rewards_collection_items drop constraint if exists rewards_collection_award_limited;
alter table public.rewards_collection_items add constraint rewards_collection_award_limited check(distribution='shop' or kind='limited');
alter table public.rewards_collection_instances drop constraint if exists rewards_collection_instances_primary_price_check;
alter table public.rewards_collection_instances add constraint rewards_collection_instance_price_nonnegative check(primary_price>=0);
create or replace function public.rewards_collection_distribution_guard() returns trigger
language plpgsql security invoker set search_path='' as $
begin
 if (old.edition_locked or old.issued>0) and new.distribution is distinct from old.distribution then raise exception 'edition_locked';end if;
 return new;
end $;
revoke all on function public.rewards_collection_distribution_guard() from public,anon,authenticated;
grant execute on function public.rewards_collection_distribution_guard() to service_role;
drop trigger if exists rewards_collection_distribution_guard on public.rewards_collection_items;
create trigger rewards_collection_distribution_guard before update on public.rewards_collection_items for each row execute function public.rewards_collection_distribution_guard();
alter table public.rewards_collection_purchase_receipts add column if not exists gift_recipient uuid references public.rewards_users(id);
grant update(gift_recipient) on public.rewards_collection_purchase_receipts to service_role;
grant update(owner_id,first_owner_id) on public.rewards_collection_instances to service_role;
grant update(public_enabled,sales_enabled,market_fee_bps,limited_gift_fee,swap_fee) on public.rewards_collections_config to service_role;
insert into public.rewards_collection_groups(name,description) values('Обычные подарки','Постоянная коллекция Dropso') on conflict(name) do nothing;
create table if not exists public.rewards_collection_offers(
 id uuid primary key default gen_random_uuid(), created_by uuid not null references public.rewards_users(id),
 target_id uuid references public.rewards_users(id), instance_id uuid not null references public.rewards_collection_instances(id),
 other_instance_id uuid references public.rewards_collection_instances(id),
 kind text not null check(kind in ('market','direct','bid','swap')),
 price integer not null check(price between 0 and 1000000), fee_bps integer not null check(fee_bps between 0 and 10000),
 swap_fee integer not null check(swap_fee between 0 and 1000000),
 status text not null default 'open' check(status in ('open','accepted','cancelled','declined','expired')),
 created_at timestamptz not null default now(), expires_at timestamptz not null, resolved_at timestamptz,
 check((kind='market' and target_id is null) or (kind<>'market' and target_id is not null and created_by<>target_id)),
 check((kind='swap' and other_instance_id is not null and other_instance_id<>instance_id and price=0) or (kind<>'swap' and other_instance_id is null and price>0))
);
create index if not exists rewards_collection_offers_actor on public.rewards_collection_offers(created_by,status,created_at desc);
create index if not exists rewards_collection_offers_target on public.rewards_collection_offers(target_id,status,created_at desc);
create index if not exists rewards_collection_offers_instance on public.rewards_collection_offers(instance_id,status,expires_at);
create unique index if not exists rewards_collection_one_asking_offer on public.rewards_collection_offers(instance_id) where status='open' and kind in ('market','direct','swap');
create table if not exists public.rewards_collection_showcase(
 instance_id uuid primary key references public.rewards_collection_instances(id),
 user_id uuid not null references public.rewards_users(id), pinned_at timestamptz not null default now()
);
create index if not exists rewards_collection_showcase_user on public.rewards_collection_showcase(user_id,pinned_at,instance_id);
create table if not exists public.rewards_collection_commands(
 user_id uuid not null references public.rewards_users(id),request_id uuid not null,
 action text not null,args jsonb not null,result jsonb not null,created_at timestamptz not null default now(),
 primary key(user_id,request_id)
);
alter table public.rewards_collection_events drop constraint if exists rewards_collection_events_check;
alter table public.rewards_collection_events drop constraint if exists rewards_collection_events_fee_coins_check;
alter table public.rewards_collection_events add constraint rewards_collection_event_fee_valid check(fee_coins>=0 and (action='gift' or fee_coins<=price_coins));
alter table public.rewards_collection_events add column if not exists offer_id uuid references public.rewards_collection_offers(id);
create index if not exists rewards_collection_events_from on public.rewards_collection_events(from_user,created_at desc);
create index if not exists rewards_collection_events_to on public.rewards_collection_events(to_user,created_at desc);
alter table public.rewards_collection_offers enable row level security;
alter table public.rewards_collection_showcase enable row level security;
alter table public.rewards_collection_commands enable row level security;
revoke all on public.rewards_collection_offers,public.rewards_collection_showcase,public.rewards_collection_commands from public,anon,authenticated,service_role;
grant select,insert,update on public.rewards_collection_offers to service_role;
grant select,insert,delete on public.rewards_collection_showcase to service_role;
grant select,insert on public.rewards_collection_commands to service_role;

create or replace function public.rewards_collection_slots(p_user uuid) returns integer
language sql stable security invoker set search_path='' as $$
 select case public.rewards_stars_entitlements(u.twitch_user_id)->>'tier' when 'plus' then 24 when 'lite' then 12 else 6 end
 from public.rewards_users u where u.id=p_user and not coalesce(u.banned,false)
$$;
create or replace function public.rewards_collection_locked(p_instance uuid,p_except uuid default null) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.rewards_collection_offers o where o.instance_id=p_instance and o.kind in ('market','direct','swap') and o.status='open' and o.expires_at>now() and o.id is distinct from p_except)
$$;
create or replace function public.rewards_collection_debit(p_user uuid,p_amount integer,p_note text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if p_amount<0 then raise exception 'invalid_amount';end if;
 if p_amount=0 then return;end if;
 if (select coalesce(sum(amount),0) from public.rewards_coin_transactions where user_id=p_user)<p_amount then raise exception 'insufficient_coins';end if;
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,-p_amount,'adjustment',p_note);
end $$;

create or replace function public.rewards_collection_command(p_user uuid,p_request uuid,p_action text,p_args jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare cfg public.rewards_collections_config; prev public.rewards_collection_commands; rec public.rewards_collection_purchase_receipts;
 inst public.rewards_collection_instances; other public.rewards_collection_instances; item public.rewards_collection_items; other_item public.rewards_collection_items;
 offer public.rewards_collection_offers; peer uuid; seller uuid; buyer uuid; price integer; fee integer; owned bigint; iid uuid; oid uuid; target uuid; mode text; result jsonb; msg text; stamp timestamptz:=now();
begin
 if p_user is null or p_request is null or p_action is null or jsonb_typeof(p_args) is distinct from 'object' then raise exception 'invalid_request';end if;
 -- All Collections writes serialize on a single row; wallet writers elsewhere
 -- share the ordered rewards_users locks. No HTTP read/modify/write balances.
 select * into cfg from public.rewards_collections_config where id for update;
 if not found or not cfg.public_enabled then raise exception 'collections_not_launched';end if;
 if not exists(select 1 from public.rewards_users where id=p_user and not coalesce(banned,false)) then raise exception 'user_unavailable';end if;
 select * into prev from public.rewards_collection_commands where user_id=p_user and request_id=p_request;
 if found then
  if prev.action<>p_action or prev.args is distinct from p_args then raise exception 'request_conflict';end if;
  return prev.result;
 end if;
 if not cfg.sales_enabled and p_action not in ('pin','unpin','cancel','decline') then raise exception 'sales_paused';end if;
 if p_action in ('purchase','gift','list','bid','swap') and coalesce(p_args->>'peer','')<>'' then
  peer:=public.rewards_social_peer(p_user,p_args->>'peer');
 end if;
 if p_action='purchase' then
  iid:=(p_args->>'item')::uuid;price:=(p_args->>'price')::integer;
  perform 1 from public.rewards_users where id=p_user or id=peer order by id for update;
  if exists(select 1 from public.rewards_users where (id=p_user or id=peer) and coalesce(banned,false)) then raise exception 'user_unavailable';end if;
  select * into rec from public.rewards_collection_purchase_receipts where user_id=p_user and request_id=p_request;
  if found then
   if rec.item_id<>iid or rec.expected_price<>price or rec.gift_recipient is distinct from peer then raise exception 'request_conflict';end if;
   result:=jsonb_build_object('id',rec.instance_id);
  else
   select * into item from public.rewards_collection_items where id=iid for update;
   if not found or item.distribution<>'shop' then raise exception 'item_not_available';end if;
   if peer is not null then
    if not item.purchase_gift_allowed or public.rewards_social_blocked(p_user,peer) then raise exception 'contact_unavailable';end if;
    if item.per_user_limit is not null then
     select count(*) into owned from (select instance_id as id from public.rewards_collection_purchase_receipts where user_id=peer and item_id=iid union select id from public.rewards_collection_instances where first_owner_id=peer and item_id=iid) x;
     if owned>=item.per_user_limit then raise exception 'purchase_limit';end if;
    end if;
   end if;
   oid:=public.rewards_collection_purchase(p_user,iid,p_request,price);
   if peer is not null then
    update public.rewards_collection_instances set owner_id=peer,first_owner_id=peer where id=oid;
    update public.rewards_collection_purchase_receipts set gift_recipient=peer where user_id=p_user and request_id=p_request;
    insert into public.rewards_collection_events(instance_id,action,from_user,to_user,price_coins) values(oid,'gift',p_user,peer,0);
    msg:='Коллекции · подарок: '||item.name||'. '||left(coalesce(p_args->>'message',''),400);
   end if;
   result:=jsonb_build_object('id',oid);
  end if;
 elsif p_action in ('list','bid','swap','gift','pin','unpin') then
  iid:=(p_args->>'instance')::uuid;
  select * into inst from public.rewards_collection_instances where id=iid;
  if not found then raise exception 'item_not_available';end if;
  select * into item from public.rewards_collection_items where id=inst.item_id;
  if p_action='bid' then
   if peer is null or inst.owner_id<>peer then raise exception 'item_not_available';end if;
  elsif inst.owner_id<>p_user then raise exception 'not_owner';
  end if;
  perform 1 from public.rewards_users where id=p_user or id=peer order by id for update;
  if exists(select 1 from public.rewards_users where (id=p_user or id=peer) and coalesce(banned,false)) then raise exception 'user_unavailable';end if;
  if peer is not null and public.rewards_social_blocked(p_user,peer) then raise exception 'contact_unavailable';end if;
  if p_action='pin' then
   if exists(select 1 from public.rewards_collection_showcase where instance_id=iid and user_id=p_user) then null;
   elsif (select count(*) from public.rewards_collection_showcase where user_id=p_user)>=public.rewards_collection_slots(p_user) then raise exception 'showcase_full';
   else insert into public.rewards_collection_showcase(instance_id,user_id) values(iid,p_user);end if;
   result:=jsonb_build_object('id',iid);
  elsif p_action='unpin' then
   delete from public.rewards_collection_showcase where instance_id=iid and user_id=p_user;
   result:=jsonb_build_object('id',iid);
  elsif p_action='gift' then
   if peer is null or not item.gift_allowed then raise exception 'gift_disabled';end if;
   if public.rewards_collection_locked(iid) then raise exception 'item_locked';end if;
   fee:=case when item.kind='limited' then cfg.limited_gift_fee else 0 end;
   if (p_args->>'fee')::integer is distinct from fee then raise exception 'price_changed';end if;
   perform public.rewards_collection_debit(p_user,fee,'Коллекции · комиссия подарка '||iid::text);
   delete from public.rewards_collection_showcase where instance_id=iid;
   update public.rewards_collection_instances set owner_id=peer where id=iid;
   update public.rewards_collection_offers set status='cancelled',resolved_at=stamp where instance_id=iid and status='open';
   insert into public.rewards_collection_events(instance_id,action,from_user,to_user,price_coins,fee_coins) values(iid,'gift',p_user,peer,0,fee);
   msg:='Коллекции · подарок: '||item.name||'. '||left(coalesce(p_args->>'message',''),400);
   result:=jsonb_build_object('id',iid,'fee',fee);
  else
   if item.kind<>'limited' or (p_action='swap' and not item.swap_allowed) or (p_action='bid' and not item.direct_allowed) or (p_action='list' and ((peer is null and not item.resale_allowed) or (peer is not null and not item.direct_allowed))) then raise exception 'resale_disabled';end if;
   if (select count(*) from public.rewards_collection_offers where created_by=p_user and status='open' and expires_at>stamp)>=20
      or (select count(*) from public.rewards_collection_offers where created_by=p_user and created_at>stamp-interval '1 minute')>=10 then raise exception 'offer_limit';end if;
   update public.rewards_collection_offers set status='expired',resolved_at=stamp where instance_id=iid and status='open' and expires_at<=stamp;
   if public.rewards_collection_locked(iid) then raise exception 'item_locked';end if;
   if p_action='swap' then
    if peer is null then raise exception 'invalid_request';end if;
    select * into other from public.rewards_collection_instances where id=(p_args->>'other')::uuid and owner_id=peer;
    if not found then raise exception 'item_not_available';end if;
    select * into other_item from public.rewards_collection_items where id=other.item_id;
    if other_item.kind<>'limited' or not other_item.swap_allowed or public.rewards_collection_locked(other.id) then raise exception 'resale_disabled';end if;
    mode:='swap';price:=0;
   else
    price:=(p_args->>'price')::integer;
    if price is null or price not between 1 and 1000000 then raise exception 'invalid_amount';end if;
    if p_action='bid' then mode:='bid';
    elsif peer is not null then mode:='direct';else mode:='market';end if;
   end if;
   insert into public.rewards_collection_offers(created_by,target_id,instance_id,other_instance_id,kind,price,fee_bps,swap_fee,expires_at)
    values(p_user,peer,iid,other.id,mode,price,cfg.market_fee_bps,cfg.swap_fee,stamp+case when mode='market' then interval '30 days' else interval '24 hours' end) returning id into oid;
   if peer is not null then msg:='Коллекции · предложение сделки: '||item.name||'. Открой раздел «Коллекции · сделки».';end if;
   result:=jsonb_build_object('id',oid);
  end if;
 elsif p_action in ('accept','cancel','decline') then
  select * into offer from public.rewards_collection_offers where id=(p_args->>'offer')::uuid;
  if not found or offer.status<>'open' then raise exception 'offer_unavailable';end if;
  if p_action='cancel' or p_action='decline' then
   if (p_action='cancel' and offer.created_by<>p_user) or (p_action='decline' and offer.target_id is distinct from p_user) then raise exception 'not_owner';end if;
   update public.rewards_collection_offers set status=case when p_action='cancel' then 'cancelled' else 'declined' end,resolved_at=stamp where id=offer.id;
   result:=jsonb_build_object('id',offer.id);
  else
   if offer.expires_at<=stamp or offer.created_by=p_user or (offer.target_id is not null and offer.target_id<>p_user) then raise exception 'offer_unavailable';end if;
   if (p_args->>'price')::integer is distinct from offer.price then raise exception 'price_changed';end if;
   peer:=offer.created_by;
   perform 1 from public.rewards_users where id in(p_user,peer) order by id for update;
   if exists(select 1 from public.rewards_users where id in(p_user,peer) and coalesce(banned,false)) then raise exception 'user_unavailable';end if;
   if public.rewards_social_blocked(p_user,peer) then raise exception 'contact_unavailable';end if;
   select * into inst from public.rewards_collection_instances where id=offer.instance_id;
   select * into item from public.rewards_collection_items where id=inst.item_id;
   if item.kind<>'limited' or (offer.kind='market' and not item.resale_allowed) or (offer.kind in ('direct','bid') and not item.direct_allowed) or (offer.kind='swap' and not item.swap_allowed) or public.rewards_collection_locked(inst.id,offer.id) then raise exception 'resale_disabled';end if;
   seller:=case when offer.kind='bid' then p_user else peer end;
   buyer:=case when offer.kind='bid' then peer else p_user end;
   if inst.owner_id<>seller then raise exception 'offer_unavailable';end if;
   if offer.kind='swap' then
    select * into other from public.rewards_collection_instances where id=offer.other_instance_id and owner_id=p_user;
    if not found or public.rewards_collection_locked(other.id) then raise exception 'item_locked';end if;
    select * into other_item from public.rewards_collection_items where id=other.item_id;
    if other_item.kind<>'limited' or not other_item.swap_allowed then raise exception 'resale_disabled';end if;
    perform public.rewards_collection_debit(p_user,offer.swap_fee,'Коллекции · комиссия обмена '||offer.id::text);
    perform public.rewards_collection_debit(peer,offer.swap_fee,'Коллекции · комиссия обмена '||offer.id::text);
    delete from public.rewards_collection_showcase where instance_id in(inst.id,other.id);
    update public.rewards_collection_instances set owner_id=case when id=inst.id then p_user else peer end where id in(inst.id,other.id);
    insert into public.rewards_collection_events(instance_id,action,from_user,to_user,price_coins,fee_coins,offer_id) values(inst.id,'gift',peer,p_user,0,offer.swap_fee,offer.id),(other.id,'gift',p_user,peer,0,offer.swap_fee,offer.id);
    update public.rewards_collection_offers set status='cancelled',resolved_at=stamp where status='open' and id<>offer.id and (instance_id in(inst.id,other.id) or other_instance_id in(inst.id,other.id));
    result:=jsonb_build_object('id',offer.id,'fee',offer.swap_fee);
   else
    fee:=ceil(offer.price::numeric*offer.fee_bps/10000)::integer;
    perform public.rewards_collection_debit(buyer,offer.price,'Коллекции · покупка у игрока '||offer.id::text);
    if offer.price>fee then insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(seller,offer.price-fee,'adjustment','Коллекции · продажа '||offer.id::text);end if;
    delete from public.rewards_collection_showcase where instance_id=inst.id;
    update public.rewards_collection_instances set owner_id=buyer where id=inst.id;
    insert into public.rewards_collection_events(instance_id,action,from_user,to_user,price_coins,fee_coins,offer_id) values(inst.id,'sale',seller,buyer,offer.price,fee,offer.id);
    update public.rewards_collection_offers set status='cancelled',resolved_at=stamp where status='open' and id<>offer.id and (instance_id=inst.id or other_instance_id=inst.id);
    result:=jsonb_build_object('id',offer.id,'fee',fee);
   end if;
   update public.rewards_collection_offers set status='accepted',resolved_at=stamp where id=offer.id;
   msg:='Коллекции · сделка завершена: '||item.name||'.';
  end if;
 else raise exception 'invalid_request';
 end if;
 if msg is not null and peer is not null then
  insert into public.rewards_messages(sender_id,recipient_id,request_id,body) values(p_user,peer,p_request,msg) on conflict(sender_id,request_id) do nothing;
 end if;
 insert into public.rewards_collection_commands(user_id,request_id,action,args,result) values(p_user,p_request,p_action,p_args,result);
 return result;
end $$;

-- Catalog projection excludes owner/admin IDs and all draft art.
create or replace function public.rewards_collection_card(p_item uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',i.id,'name',i.name,'description',i.description,'group',g.name,'art',i.art_id,'rarity',i.rarity,'kind',i.kind,'edition',i.edition_size,'issued',i.issued,'price',i.price_coins,'limit',i.per_user_limit,'starts',i.starts_at,'status',i.status,'resale',i.resale_allowed,'direct',i.direct_allowed,'swap',i.swap_allowed,'gift',i.gift_allowed,'purchaseGift',i.purchase_gift_allowed,'distribution',i.distribution)
 from public.rewards_collection_items i join public.rewards_collection_groups g on g.id=i.group_id where i.id=p_item
$$;
create or replace function public.rewards_collection_instance_card(p_instance uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',x.id,'serial',x.serial,'owner',u.twitch_login,'primaryPrice',x.primary_price,'minted',x.minted_at,'item',public.rewards_collection_card(x.item_id),'pinned',exists(select 1 from public.rewards_collection_showcase s where s.instance_id=x.id and s.user_id=x.owner_id),'locked',public.rewards_collection_locked(x.id))
 from public.rewards_collection_instances x join public.rewards_users u on u.id=x.owner_id where x.id=p_instance
$$;
create or replace function public.rewards_collection_public_showcase(p_user uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(public.rewards_collection_instance_card(v.instance_id) order by v.pinned_at,v.instance_id),'[]'::jsonb)
 from (select s.instance_id,s.pinned_at from public.rewards_collection_showcase s join public.rewards_collection_instances x on x.id=s.instance_id and x.owner_id=s.user_id where s.user_id=p_user order by s.pinned_at,s.instance_id limit coalesce(public.rewards_collection_slots(p_user),0)) v
$$;
create or replace function public.rewards_collection_view(p_user uuid,p_tab text,p_page integer,p_search text,p_rarity text,p_sort text,p_peer text default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare cfg public.rewards_collections_config; entries jsonb; n bigint; target uuid; balance bigint; tier_slots integer; login text; off integer;
begin
 if p_page is null or p_page not between 0 and 10000 then raise exception 'invalid_request';end if;
 select * into cfg from public.rewards_collections_config where id;
 if not found or not cfg.public_enabled then raise exception 'collections_not_launched';end if;
 select twitch_login into login from public.rewards_users where id=p_user and not coalesce(banned,false);
 if not found then raise exception 'user_unavailable';end if;
 off:=p_page*36;
 select coalesce(sum(amount),0) into balance from public.rewards_coin_transactions where user_id=p_user;
 tier_slots:=public.rewards_collection_slots(p_user);
 if p_tab='catalog' then
  with filtered as (select i.* from public.rewards_collection_items i join public.rewards_collection_groups g on g.id=i.group_id where i.status='ready' and (coalesce(p_search,'')='' or position(lower(p_search) in lower(i.name||' '||g.name))>0) and (coalesce(p_rarity,'')='' or i.rarity=p_rarity)),
  paged as (select * from filtered order by case when p_sort='price' then price_coins end,case when p_sort='expensive' then price_coins end desc,created_at desc,id offset off limit 36)
  select (select count(*) from filtered),coalesce(jsonb_agg(public.rewards_collection_card(v.id)||jsonb_build_object('purchased',(select count(*) from (select instance_id id from public.rewards_collection_purchase_receipts where user_id=p_user and item_id=v.id union select id from public.rewards_collection_instances where first_owner_id=p_user and item_id=v.id) a))),'[]'::jsonb) into n,entries from paged v;
 elsif p_tab='mine' then
  with filtered as (select x.* from public.rewards_collection_instances x join public.rewards_collection_items i on i.id=x.item_id join public.rewards_collection_groups g on g.id=i.group_id where x.owner_id=p_user and (coalesce(p_search,'')='' or position(lower(p_search) in lower(i.name||' '||g.name))>0) and (coalesce(p_rarity,'')='' or i.rarity=p_rarity)),paged as(select * from filtered order by minted_at desc,id offset off limit 36)
  select (select count(*) from filtered),coalesce(jsonb_agg(public.rewards_collection_instance_card(v.id)),'[]'::jsonb) into n,entries from paged v;
 elsif p_tab in ('market','offers') then
  with filtered as (select o.* from public.rewards_collection_offers o join public.rewards_collection_instances x on x.id=o.instance_id join public.rewards_collection_items i on i.id=x.item_id join public.rewards_collection_groups g on g.id=i.group_id where
   ((p_tab='market' and o.kind='market' and o.status='open' and o.expires_at>now() and x.owner_id=o.created_by and i.resale_allowed) or (p_tab='offers' and (o.created_by=p_user or o.target_id=p_user) and (coalesce(p_peer,'')='' or exists(select 1 from public.rewards_users peer_account where lower(peer_account.twitch_login)=lower(p_peer) and peer_account.id=case when o.created_by=p_user then o.target_id else o.created_by end))))
   and (coalesce(p_search,'')='' or position(lower(p_search) in lower(i.name||' '||g.name))>0) and (coalesce(p_rarity,'')='' or i.rarity=p_rarity)),
  paged as (select * from filtered order by case when p_sort='price' then price end,case when p_sort='expensive' then price end desc,created_at desc,id offset off limit 36)
  select (select count(*) from filtered),coalesce(jsonb_agg(jsonb_build_object('id',v.id,'kind',v.kind,'price',v.price,'fee',ceil(v.price::numeric*v.fee_bps/10000),'swapFee',v.swap_fee,'status',case when v.status='open' and v.expires_at<=now() then 'expired' else v.status end,'expires',v.expires_at,'mine',v.created_by=p_user,'targetMe',v.target_id=p_user,'creator',u.twitch_login,'target',t.twitch_login,'instance',public.rewards_collection_instance_card(v.instance_id),'other',public.rewards_collection_instance_card(v.other_instance_id))),'[]'::jsonb)
  into n,entries from paged v join public.rewards_users u on u.id=v.created_by left join public.rewards_users t on t.id=v.target_id;
 elsif p_tab='history' then
  with filtered as (select e.* from public.rewards_collection_events e where e.from_user=p_user or e.to_user=p_user),
  paged as (select * from filtered order by created_at desc,id offset off limit 36)
  select (select count(*) from filtered),coalesce(jsonb_agg(jsonb_build_object('id',e.id,'action',case when o.kind='swap' then 'swap' else e.action end,'from',f.twitch_login,'to',t.twitch_login,'price',e.price_coins,'fee',e.fee_coins,'created',e.created_at,'instance',public.rewards_collection_instance_card(e.instance_id))),'[]'::jsonb)
  into n,entries from paged e left join public.rewards_users f on f.id=e.from_user join public.rewards_users t on t.id=e.to_user left join public.rewards_collection_offers o on o.id=e.offer_id;
 elsif p_tab='showcase' then
  target:=p_user;
  if coalesce(p_peer,'')<>'' and lower(p_peer)<>lower(login) then target:=public.rewards_social_peer(p_user,p_peer);end if;
  if target<>p_user and (exists(select 1 from public.rewards_users where id=target and profile_private) or public.rewards_social_blocked(p_user,target)) then entries:='[]'::jsonb;else entries:=public.rewards_collection_public_showcase(target);end if;n:=jsonb_array_length(entries);
 else raise exception 'invalid_request';end if;
 return jsonb_build_object('items',entries,'salesEnabled',cfg.sales_enabled,'total',n,'page',p_page,'balance',balance,'login',login,'slots',tier_slots,'marketFeeBps',cfg.market_fee_bps,'giftFee',cfg.limited_gift_fee,'swapFee',cfg.swap_fee);
end $$;
revoke all on function public.rewards_collection_slots(uuid),public.rewards_collection_locked(uuid,uuid),public.rewards_collection_debit(uuid,integer,text),public.rewards_collection_command(uuid,uuid,text,jsonb),public.rewards_collection_card(uuid),public.rewards_collection_instance_card(uuid),public.rewards_collection_public_showcase(uuid),public.rewards_collection_view(uuid,text,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.rewards_collection_slots(uuid),public.rewards_collection_locked(uuid,uuid),public.rewards_collection_debit(uuid,integer,text),public.rewards_collection_command(uuid,uuid,text,jsonb),public.rewards_collection_card(uuid),public.rewards_collection_instance_card(uuid),public.rewards_collection_public_showcase(uuid),public.rewards_collection_view(uuid,text,integer,text,text,text,text) to service_role;
create or replace function public.rewards_collection_details(p_user uuid,p_item uuid,p_instance uuid default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $
declare inst public.rewards_collection_instances; item public.rewards_collection_items; history jsonb:='[]'; prices jsonb; ask integer; last_price integer; last_at timestamptz;
begin
 if not exists(select 1 from public.rewards_collections_config where id and public_enabled) then raise exception 'collections_not_launched';end if;
 if not exists(select 1 from public.rewards_users where id=p_user and not coalesce(banned,false)) then raise exception 'user_unavailable';end if;
 select * into item from public.rewards_collection_items where id=p_item;
 if not found then raise exception 'item_not_available';end if;
 if p_instance is not null then
  select * into inst from public.rewards_collection_instances where id=p_instance and item_id=p_item;
  if not found then raise exception 'item_not_available';end if;
  if inst.owner_id<>p_user
   and not exists(select 1 from public.rewards_collection_showcase s join public.rewards_users u on u.id=s.user_id where s.instance_id=inst.id and s.user_id=inst.owner_id and not u.profile_private and not u.banned and not public.rewards_social_blocked(p_user,u.id)
    and s.instance_id in (select v.instance_id from public.rewards_collection_showcase v where v.user_id=s.user_id order by v.pinned_at,v.instance_id limit coalesce(public.rewards_collection_slots(s.user_id),0)))
   and not exists(select 1 from public.rewards_collection_offers o where o.instance_id=inst.id and o.status='open' and o.expires_at>now() and o.kind='market')
   and not exists(select 1 from public.rewards_collection_offers o where (o.instance_id=inst.id or o.other_instance_id=inst.id) and (o.created_by=p_user or o.target_id=p_user))
   and not exists(select 1 from public.rewards_collection_events e where e.instance_id=inst.id and (e.from_user=p_user or e.to_user=p_user))
   then raise exception 'item_not_available';end if;
  select coalesce(jsonb_agg(jsonb_build_object('action',case when o.kind='swap' then 'swap' else e.action end,'created',e.created_at,
   'from',case when e.from_user is null then null when e.from_user=p_user or e.to_user=p_user or not f.profile_private then f.twitch_login else 'Скрытый профиль' end,
   'to',case when e.from_user=p_user or e.to_user=p_user or not t.profile_private then t.twitch_login else 'Скрытый профиль' end,
   'price',case when e.action='issue' or o.kind='market' or e.from_user=p_user or e.to_user=p_user then e.price_coins else null end,
   'fee',case when e.from_user=p_user or e.to_user=p_user then e.fee_coins else null end) order by e.created_at desc,e.id desc),'[]'::jsonb) into history
   from (select * from public.rewards_collection_events where instance_id=p_instance order by created_at desc,id desc limit 100) e
   left join public.rewards_collection_offers o on o.id=e.offer_id left join public.rewards_users f on f.id=e.from_user join public.rewards_users t on t.id=e.to_user;
 elsif item.status<>'ready' then raise exception 'item_not_available';end if;
 select min(o.price) into ask from public.rewards_collection_offers o join public.rewards_collection_instances x on x.id=o.instance_id where x.item_id=p_item and o.kind='market' and o.status='open' and o.expires_at>now() and o.created_by=x.owner_id and item.resale_allowed;
 select e.price_coins,e.created_at into last_price,last_at from public.rewards_collection_events e join public.rewards_collection_instances x on x.id=e.instance_id join public.rewards_collection_offers o on o.id=e.offer_id and o.kind='market' where x.item_id=p_item and e.action='sale' order by e.created_at desc,e.id desc limit 1;
 select coalesce(jsonb_agg(jsonb_build_object('price',v.price_coins,'created',v.created_at) order by v.created_at,v.id),'[]'::jsonb) into prices from
 (select e.id,e.price_coins,e.created_at from public.rewards_collection_events e join public.rewards_collection_instances x on x.id=e.instance_id join public.rewards_collection_offers o on o.id=e.offer_id and o.kind='market' where x.item_id=p_item and e.action='sale' order by e.created_at desc,e.id desc limit 30) v;
 return jsonb_build_object('item',public.rewards_collection_card(p_item),'instance',public.rewards_collection_instance_card(p_instance),'history',history,'marketMin',ask,'lastPrice',last_price,'lastAt',last_at,'prices',prices);
end $;
revoke all on function public.rewards_collection_details(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.rewards_collection_details(uuid,uuid,uuid) to service_role;
-- Owner-only HTTP route binds p_actor to the authenticated owner. No player endpoint exposes this function.
create or replace function public.rewards_collection_award(p_actor uuid,p_recipient text,p_item uuid,p_request uuid) returns jsonb
language plpgsql security invoker set search_path='' as $
declare target uuid; item public.rewards_collection_items; prev public.rewards_collection_commands; result jsonb; minted uuid; owned bigint; args jsonb;
begin
 if p_actor is null or p_recipient is null or p_item is null or p_request is null then raise exception 'invalid_request';end if;
 if not exists(select 1 from public.rewards_users u join public.rewards_admins a on a.twitch_user_id=u.twitch_user_id where u.id=p_actor and not u.banned) then raise exception 'admin_required';end if;
 perform 1 from public.rewards_collections_config where id for update;
 if not found then raise exception 'collections_not_launched';end if;
 select id into target from public.rewards_users where lower(twitch_login)=lower(p_recipient) and not coalesce(banned,false);
 if not found then raise exception 'profile_not_found';end if;
 perform 1 from public.rewards_users where id in(p_actor,target) order by id for update;
 if exists(select 1 from public.rewards_users where id in(p_actor,target) and coalesce(banned,false)) then raise exception 'user_unavailable';end if;
 args:=jsonb_build_object('item',p_item,'recipient',target);
 select * into prev from public.rewards_collection_commands where user_id=p_actor and request_id=p_request;
 if found then if prev.action<>'award' or prev.args is distinct from args then raise exception 'request_conflict';end if;return prev.result;end if;
 select * into item from public.rewards_collection_items where id=p_item for update;
 if not found or item.distribution<>'award' or item.status<>'ready' then raise exception 'item_not_available';end if;
 if item.issued>=item.edition_size then raise exception 'sold_out';end if;
 select count(*) into owned from public.rewards_collection_instances where first_owner_id=target and item_id=p_item;
 if owned>=item.per_user_limit then raise exception 'purchase_limit';end if;
 insert into public.rewards_collection_instances(item_id,serial,owner_id,first_owner_id,primary_price) values(p_item,item.issued+1,target,target,0) returning id into minted;
 update public.rewards_collection_items set issued=issued+1 where id=p_item;
 insert into public.rewards_collection_events(instance_id,action,from_user,to_user,price_coins) values(minted,'issue',null,target,0);
 result:=jsonb_build_object('id',minted);
 insert into public.rewards_collection_commands(user_id,request_id,action,args,result) values(p_actor,p_request,'award',args,result);
 if target<>p_actor then insert into public.rewards_messages(sender_id,recipient_id,request_id,body) values(p_actor,target,p_request,'Коллекции · получена эксклюзивная награда: '||item.name||'.') on conflict(sender_id,request_id) do nothing;end if;
 return result;
end $;
revoke all on function public.rewards_collection_award(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.rewards_collection_award(uuid,text,uuid,uuid) to service_role;
notify pgrst,'reload schema';
