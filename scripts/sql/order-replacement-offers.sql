-- Apply once after bank, order procurement and Telegram reward notifications.
-- Service-only records; the original order is unchanged until explicit acceptance.
create table public.rewards_order_replacements(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.rewards_orders(id),
 user_id uuid not null references public.rewards_users(id),
 actor text not null,
 old_name text not null,old_image text,old_wear text,old_kind text,old_price integer not null check(old_price>0),
 item_id uuid not null references public.rewards_shop_items(id),variant_id uuid references public.rewards_shop_item_variants(id),
 new_name text not null,new_image text,new_wear text,new_kind text,new_price integer not null check(new_price>0),
 status text not null default 'pending' check(status in ('pending','accepted','declined','withdrawn')),
 created_at timestamptz not null default clock_timestamp(),resolved_at timestamptz,
 check((status='pending')=(resolved_at is null))
);
create unique index rewards_order_replacements_one_pending on public.rewards_order_replacements(order_id) where status='pending';
create index rewards_order_replacements_user on public.rewards_order_replacements(user_id,created_at desc);
alter table public.rewards_order_replacements enable row level security;
revoke all on public.rewards_order_replacements from public,anon,authenticated;
grant select,insert,update on public.rewards_order_replacements to service_role;
create policy replacements_service_only on public.rewards_order_replacements for all to service_role using(true) with check(true);

-- A pending offer cannot be bypassed by legacy delivery/cancel endpoints.
create function public.rewards_replacement_order_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.rewards_order_replacements r where r.order_id=old.id and r.status='pending') then
  raise exception 'replacement_pending';
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end$$;
create trigger rewards_replacement_order_guard before update or delete on public.rewards_orders for each row execute function public.rewards_replacement_order_guard();
create function public.rewards_replacement_procurement_guard() returns trigger language plpgsql set search_path='' as $$
begin
 perform 1 from public.rewards_orders where id=new.order_id and status='pending' for update;
 if not found then raise exception 'order_not_pending';end if;
 if exists(select 1 from public.rewards_order_replacements where order_id=new.order_id and status='pending') then raise exception 'replacement_pending';end if;
 return new;
end$$;
create trigger rewards_replacement_procurement_guard before insert or update on public.rewards_admin_order_procurement for each row execute function public.rewards_replacement_procurement_guard();
create function public.rewards_replacement_win_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.rewards_orders o join public.rewards_order_replacements r on r.order_id=o.id and r.status='pending' where o.win_id=old.id) then raise exception 'replacement_pending';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end$$;
create trigger rewards_replacement_win_guard before update of prize_id,choice_status,delivery_status or delete on public.rewards_wins for each row execute function public.rewards_replacement_win_guard();

-- Lock user then order; checkout, bank and profile purchases use the same user row.
create function public.rewards_order_replacement_offer(p_actor text,p_order uuid,p_item uuid,p_variant uuid,p_expected integer,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare o public.rewards_orders; i public.rewards_shop_items; v public.rewards_shop_item_variants; r public.rewards_order_replacements; uid uuid; price integer; label text; wear text; kind text;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_request is null or p_expected is null or p_expected<=0 then raise exception 'invalid_input';end if;
 select user_id into uid from public.rewards_orders where id=p_order;
 if not found then raise exception 'order_not_found';end if;
 perform 1 from public.rewards_users where id=uid and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into o from public.rewards_orders where id=p_order and user_id=uid for update;
 if not found then raise exception 'order_not_found';end if;
 select * into r from public.rewards_order_replacements where id=p_request;
 if found then
  if r.actor<>p_actor or r.order_id<>p_order or r.item_id<>p_item or r.variant_id is distinct from p_variant or r.new_price<>p_expected then raise exception 'request_conflict';end if;
  return to_jsonb(r);
 end if;
 if o.status<>'pending' or o.price_coins is null or o.price_coins<=0 then raise exception 'order_not_replaceable';end if;
 if exists(select 1 from public.rewards_admin_order_procurement where order_id=o.id) then raise exception 'order_already_purchased';end if;
 if exists(select 1 from public.rewards_order_replacements where order_id=o.id and status='pending') then raise exception 'replacement_pending';end if;
 -- Unlimited catalog only: finite shop stock uses a distinct purchase/reservation lifecycle.
 select * into i from public.rewards_shop_items where id=p_item and status='available' and stock is null for share;
 if not found then raise exception 'item_not_available';end if;
 price:=i.price_coins;
 if p_variant is not null then
  select * into v from public.rewards_shop_item_variants where id=p_variant and shop_item_id=i.id and available for share;
  if not found then raise exception 'variant_not_available';end if;
  price:=v.price_coins;wear:=v.wear;kind:=v.variant_kind;
 elsif exists(select 1 from public.rewards_shop_item_variants where shop_item_id=i.id) then raise exception 'variant_required';end if;
 if price is null or price<=0 or price<>p_expected then raise exception 'price_changed';end if;
 label:=case kind when 'stattrak' then 'StatTrak™ ' when 'souvenir' then 'Сувенирный ' else '' end||i.name;
 if o.item_name=label and o.item_wear is not distinct from wear and o.item_variant_kind is not distinct from kind and o.price_coins=price then raise exception 'same_skin';end if;
 insert into public.rewards_order_replacements(id,order_id,user_id,actor,old_name,old_image,old_wear,old_kind,old_price,item_id,variant_id,new_name,new_image,new_wear,new_kind,new_price)
 values(p_request,o.id,o.user_id,p_actor,o.item_name,o.image_url,o.item_wear,o.item_variant_kind,o.price_coins,i.id,p_variant,label,i.image_url,wear,kind,price) returning * into r;
 -- Use the existing opt-in, durable Telegram delivery queue. A retry of the offer cannot duplicate it.
 perform public.rewards_tg_notice_observe(r.user_id,'skin','replacement:'||r.id::text,1,
 '🔄 Предложена замена скина: '||left(r.old_name,200)||' → '||left(r.new_name,200)||'. Открой инвентарь DROPSO, чтобы принять или отклонить.','/account');
 return to_jsonb(r);
end$$;

create function public.rewards_order_replacement_resolve(p_actor text,p_id uuid,p_action text) returns jsonb language plpgsql set search_path='' as $$
declare r public.rewards_order_replacements; o public.rewards_orders; u public.rewards_users; win public.rewards_wins; i public.rewards_shop_items; delta integer; prize uuid;
begin
 if p_action not in ('accept','decline','withdraw') then raise exception 'invalid_action';end if;
 select * into r from public.rewards_order_replacements where id=p_id;
 if not found then raise exception 'replacement_not_found';end if;
 if p_action='withdraw' then
  if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 else
  if not exists(select 1 from public.rewards_users where id=r.user_id and twitch_user_id=p_actor) then raise exception 'replacement_not_found';end if;
 end if;
 select * into u from public.rewards_users where id=r.user_id for update;
 select * into o from public.rewards_orders where id=r.order_id and user_id=r.user_id for update;
 if not found then raise exception 'order_not_found';end if;
 select * into r from public.rewards_order_replacements where id=p_id for update;
 if r.status<>'pending' then
  if (p_action='accept' and r.status='accepted') or (p_action='decline' and r.status='declined') or (p_action='withdraw' and r.status='withdrawn') then return to_jsonb(r);end if;
  raise exception 'replacement_resolved';
 end if;
 if p_action<>'accept' then
  update public.rewards_order_replacements set status=case p_action when 'decline' then 'declined' else 'withdrawn' end,resolved_at=clock_timestamp() where id=r.id returning * into r;
  update public.rewards_tg_notice_outbox set finished_at=clock_timestamp() where user_id=r.user_id and kind='skin' and event_key='replacement:'||r.id::text and finished_at is null;
  return to_jsonb(r);
 end if;
 if coalesce(u.banned,false) or coalesce(u.participation_restricted,false) then raise exception 'user_unavailable';end if;
 if o.status<>'pending' or o.price_coins is distinct from r.old_price or o.item_name is distinct from r.old_name or o.item_wear is distinct from r.old_wear or o.item_variant_kind is distinct from r.old_kind then raise exception 'order_changed';end if;
 if exists(select 1 from public.rewards_admin_order_procurement where order_id=o.id) then raise exception 'order_already_purchased';end if;
 select * into i from public.rewards_shop_items where id=r.item_id and status='available' and stock is null for share;
 if not found then raise exception 'item_not_available';end if;
 if r.variant_id is not null then
  perform 1 from public.rewards_shop_item_variants where id=r.variant_id and shop_item_id=r.item_id and available for share;
  if not found then raise exception 'variant_not_available';end if;
 elsif exists(select 1 from public.rewards_shop_item_variants where shop_item_id=r.item_id) then raise exception 'variant_required';end if;
 delta:=r.old_price-r.new_price;
 -- Bank settlement follows its existing rules. A replacement must never cause a new negative balance.
 perform public.rewards_bank_settle_user(u.id,false);
 if delta<0 and public.rewards_bank_balance(u.id)<-delta then raise exception 'insufficient_coins';end if;
 if o.win_id is not null then
  select * into win from public.rewards_wins where id=o.win_id and user_id=u.id for update;
  if not found or win.choice_status<>'claimed' or win.delivery_status='received' then raise exception 'inventory_changed';end if;
  -- New prize snapshot, never change the shared prize of other winners.
  insert into public.rewards_prizes(name,image_url,status,unlimited,draw_weight,sell_price_coins)
   values(r.new_name,r.new_image,'disabled',true,1,r.new_price) returning id into prize;
 end if;
 -- Resolve first inside the transaction so the database guards permit this exact update.
 update public.rewards_order_replacements set status='accepted',resolved_at=clock_timestamp() where id=r.id returning * into r;
 if delta<>0 then
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(u.id,delta,'adjustment','Замена скина · '||r.id::text);
 end if;
 if o.win_id is not null then
  update public.rewards_wins set prize_id=prize,item_wear=r.new_wear,item_variant_kind=r.new_kind where id=o.win_id;
 end if;
 update public.rewards_orders set item_name=r.new_name,image_url=r.new_image,price_coins=r.new_price,item_wear=r.new_wear,item_variant_kind=r.new_kind,item_stattrak=coalesce(r.new_kind='stattrak',false),
 shop_item_id=case when o.win_id is null and o.source_type='shop' then r.item_id else o.shop_item_id end where id=o.id;
 update public.rewards_tg_notice_outbox set finished_at=clock_timestamp() where user_id=r.user_id and kind='skin' and event_key='replacement:'||r.id::text and finished_at is null;
 return to_jsonb(r);
end$$;
revoke all on function public.rewards_replacement_order_guard(),public.rewards_replacement_procurement_guard(),public.rewards_replacement_win_guard(),public.rewards_order_replacement_offer(text,uuid,uuid,uuid,integer,uuid),public.rewards_order_replacement_resolve(text,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_replacement_order_guard(),public.rewards_replacement_procurement_guard(),public.rewards_replacement_win_guard(),public.rewards_order_replacement_offer(text,uuid,uuid,uuid,integer,uuid),public.rewards_order_replacement_resolve(text,uuid,text) to service_role;
-- Append private queue columns; the original column order and pagination are preserved.
create or replace view public.rewards_admin_order_queue as
select o.id,o.user_id,o.item_name,o.item_wear,o.item_variant_kind,o.price_coins,o.source_type,o.status,o.created_at,
 p.purchased_at,
 case when o.status='pending' and p.order_id is null then 0 when o.status='pending' then 1 else 2 end as queue_rank,
 u.twitch_login,u.twitch_display_name,u.steam_trade_url,u.steam_trade_url_valid,
 r.id as replacement_id,r.status as replacement_status,r.new_name as replacement_name,r.new_price as replacement_price
from public.rewards_orders o
left join public.rewards_admin_order_procurement p on p.order_id=o.id
left join public.rewards_users u on u.id=o.user_id
left join lateral (select id,status,new_name,new_price from public.rewards_order_replacements where order_id=o.id order by created_at desc,id desc limit 1) r on true;
revoke all on public.rewards_admin_order_queue from public,anon,authenticated;
grant select on public.rewards_admin_order_queue to service_role;
notify pgrst,'reload schema';
