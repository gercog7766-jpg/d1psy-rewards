-- Collection discounts apply only to new purchases from Dropso, including purchases as gifts.
create or replace function public.rewards_collection_purchase(p_user uuid,p_item uuid,p_request uuid,p_expected_price integer) returns uuid
language plpgsql security invoker set search_path='' as $$
declare item public.rewards_collection_items; prior public.rewards_collection_purchase_receipts; balance bigint; owned bigint; minted uuid; payable integer;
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
 payable:=public.rewards_stars_coin_price(p_user,'collection',item.price_coins);
 if payable<>p_expected_price then raise exception 'price_changed';end if;
 if item.edition_size is not null and item.issued>=item.edition_size then raise exception 'sold_out';end if;
 -- Primary purchase entitlement is lifetime per release, not current ownership.
 -- Receipts record the payer independently of later transfers or gifts.
 if item.per_user_limit is not null or item.kind='limited' then
  -- Union receipt payer and original owner records without double counting instances.
  select count(*) into owned from (
   select instance_id as id from public.rewards_collection_purchase_receipts where user_id=p_user and item_id=p_item
   union
   select id from public.rewards_collection_instances where first_owner_id=p_user and item_id=p_item
  ) primary_acquisitions;
  if owned>=coalesce(item.per_user_limit,1) then raise exception 'purchase_limit';end if;
 end if;
 select coalesce(sum(amount),0) into balance from public.rewards_coin_transactions where user_id=p_user;
 if balance<payable then raise exception 'insufficient_coins';end if;
 insert into public.rewards_collection_instances(item_id,serial,owner_id,first_owner_id,primary_price)
 values(p_item,case when item.kind='limited' then item.issued+1 else null end,p_user,p_user,payable) returning id into minted;
 update public.rewards_collection_items set issued=issued+1 where id=p_item;
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note)
 values(p_user,-payable,'adjustment','Коллекции · покупка '||minted::text);
 insert into public.rewards_collection_events(instance_id,action,to_user,price_coins) values(minted,'issue',p_user,payable);
 insert into public.rewards_collection_purchase_receipts(user_id,request_id,item_id,expected_price,instance_id) values(p_user,p_request,p_item,p_expected_price,minted);
 return minted;
end $$;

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
  select (select count(*) from filtered),coalesce(jsonb_agg(public.rewards_collection_card(v.id)||jsonb_build_object('basePrice',v.price_coins,'price',public.rewards_stars_coin_price(p_user,'collection',v.price_coins),'discountPercent',public.rewards_stars_discount_percent(p_user,'collection'),'purchased',(select count(*) from (select instance_id id from public.rewards_collection_purchase_receipts where user_id=p_user and item_id=v.id union select id from public.rewards_collection_instances where first_owner_id=p_user and item_id=v.id) a))),'[]'::jsonb) into n,entries from paged v;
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

create or replace function public.rewards_collection_details(p_user uuid,p_item uuid,p_instance uuid default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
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
    and s.instance_id::text in (select v->>'id' from jsonb_array_elements(public.rewards_collection_public_showcase(inst.owner_id)) v))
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
 return jsonb_build_object('item',public.rewards_collection_card(p_item)||jsonb_build_object('basePrice',item.price_coins,'price',public.rewards_stars_coin_price(p_user,'collection',item.price_coins),'discountPercent',public.rewards_stars_discount_percent(p_user,'collection')),'instance',public.rewards_collection_instance_card(p_instance),'history',history,'marketMin',ask,'lastPrice',last_price,'lastAt',last_at,'prices',prices);
end $$;
revoke all on function public.rewards_collection_details(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.rewards_collection_details(uuid,uuid,uuid) to service_role;
-- Owner-only HTTP route binds p_actor to the authenticated owner. No player endpoint exposes this function.


-- Only confirmed upgrade receipts belonging to the signed-in actor are counted.
create or replace function public.rewards_premium_upgrade_stats(p_actor text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare me uuid; tier text; result jsonb;
begin
 select id into me from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false);
 if me is null then raise exception 'user_unavailable';end if;
 tier:=public.rewards_stars_gift_tier(me);
 if tier not in('lite','plus') then raise exception 'premium_required';end if;
 if tier='lite' then return jsonb_build_object('tier',tier,'total',(select count(*) from public.rewards_upgrades where user_id=me and result in('won','lost')));end if;
 select jsonb_build_object('tier',tier,'total',count(*),'won',count(*) filter(where result='won'),'lost',count(*) filter(where result='lost'),
 'bestValue',(select jsonb_build_object('coins',u.target_value_coins,'chanceBps',u.chance_bps,'createdAt',u.created_at) from public.rewards_upgrades u where u.user_id=me and u.result='won' and u.target_value_coins is not null order by u.target_value_coins desc,u.created_at desc limit 1),
 'bestChance',(select jsonb_build_object('coins',u.target_value_coins,'chanceBps',u.chance_bps,'createdAt',u.created_at) from public.rewards_upgrades u where u.user_id=me and u.result='won' and u.chance_bps is not null order by u.chance_bps asc,u.created_at desc limit 1))
 into result from public.rewards_upgrades where user_id=me and result in('won','lost');
 return result;
end $$;

-- Snapshot trophies are cosmetic records only, not ownership or credit.
create table if not exists public.rewards_premium_trophy_pins(
 user_id uuid not null references public.rewards_users(id) on delete cascade,
 win_id uuid not null references public.rewards_wins(id) on delete cascade,
 name text not null,image text,won_at timestamptz not null,pinned_at timestamptz not null default clock_timestamp(),
 primary key(user_id,win_id)
);
alter table public.rewards_premium_trophy_pins enable row level security;
revoke all on public.rewards_premium_trophy_pins from public,anon,authenticated;
grant select,insert,delete on public.rewards_premium_trophy_pins to service_role;
create or replace function public.rewards_premium_trophy_public(p_viewer uuid,p_user uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select case when not exists(select 1 from public.rewards_users u where u.id=p_user and not coalesce(u.banned,false) and (u.id=p_viewer or (not coalesce(u.profile_private,false) and not public.rewards_social_blocked(p_viewer,u.id)))) then '[]'::jsonb
 else coalesce((select jsonb_agg(to_jsonb(x) order by x.pinned_at,x.win_id) from (select win_id,name,image,won_at,pinned_at from public.rewards_premium_trophy_pins where user_id=p_user order by pinned_at,win_id limit case public.rewards_stars_gift_tier(p_user) when 'plus' then 3 when 'lite' then 1 else 0 end)x),'[]'::jsonb) end
$$;
create or replace function public.rewards_premium_trophies(p_actor text,p_action text,p_win uuid default null,p_page int default 0) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare me uuid; cap int; tier text; total bigint; candidates jsonb;
begin
 if p_action not in('state','pin','unpin') or p_page not between 0 and 10000 or (p_action<>'state' and p_win is null) then raise exception 'invalid_request';end if;
 select id into me from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) for update;
 if me is null then raise exception 'user_unavailable';end if;
 tier:=public.rewards_stars_gift_tier(me);cap:=case tier when 'plus' then 3 when 'lite' then 1 else 0 end;
 if p_action='unpin' then delete from public.rewards_premium_trophy_pins where user_id=me and win_id=p_win;
 elsif p_action='pin' then
  if cap=0 then raise exception 'premium_required';end if;
  if not exists(select 1 from public.rewards_premium_trophy_pins where user_id=me and win_id=p_win) then
   if (select count(*) from public.rewards_premium_trophy_pins where user_id=me)>=cap then raise exception 'trophy_limit';end if;
   insert into public.rewards_premium_trophy_pins(user_id,win_id,name,image,won_at)
   select me,w.id,p.name,p.image_url,w.won_at from public.rewards_wins w join public.rewards_prizes p on p.id=w.prize_id
   where w.user_id=me and w.id=p_win and coalesce(w.source_type::text,'draw') not in('promo_upgrade','skin_gift','shop','shop_purchase','purchase');
   if not found then raise exception 'trophy_unavailable';end if;
  end if;
 end if;
 if cap>0 then
  select count(*) into total from public.rewards_wins w where w.user_id=me and coalesce(w.source_type::text,'draw') not in('promo_upgrade','skin_gift','shop','shop_purchase','purchase');
  select coalesce(jsonb_agg(to_jsonb(x) order by x.won_at desc,x.win_id),'[]'::jsonb) into candidates from
   (select w.id win_id,p.name,p.image_url image,w.won_at from public.rewards_wins w join public.rewards_prizes p on p.id=w.prize_id where w.user_id=me and coalesce(w.source_type::text,'draw') not in('promo_upgrade','skin_gift','shop','shop_purchase','purchase') order by w.won_at desc,w.id offset p_page*24 limit 24)x;
 else total:=0;candidates:='[]'::jsonb;end if;
 return jsonb_build_object('tier',tier,'limit',cap,'total',total,'page',p_page,'candidates',candidates,'pinned',(select coalesce(jsonb_agg(to_jsonb(x) order by x.pinned_at,x.win_id),'[]'::jsonb) from (select win_id,name,image,won_at,pinned_at from public.rewards_premium_trophy_pins where user_id=me)x));
end $$;
revoke all on function public.rewards_premium_upgrade_stats(text),public.rewards_premium_trophy_public(uuid,uuid),public.rewards_premium_trophies(text,text,uuid,int) from public,anon,authenticated;
grant execute on function public.rewards_premium_upgrade_stats(text),public.rewards_premium_trophy_public(uuid,uuid),public.rewards_premium_trophies(text,text,uuid,int) to service_role;


notify pgrst,'reload schema';
