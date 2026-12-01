create table if not exists public.rewards_admin_order_procurement (
 order_id uuid primary key references public.rewards_orders(id) on delete cascade,
 purchased_at timestamptz not null default now(),
 purchased_by text not null
);
alter table public.rewards_admin_order_procurement enable row level security;
revoke all on public.rewards_admin_order_procurement from public, anon, authenticated;
grant select,insert,update,delete on public.rewards_admin_order_procurement to service_role;
create or replace view public.rewards_admin_order_queue as
select o.id,o.user_id,o.item_name,o.item_wear,o.item_variant_kind,o.price_coins,o.source_type,o.status,o.created_at,
 p.purchased_at,
 case when o.status='pending' and p.order_id is null then 0 when o.status='pending' then 1 else 2 end as queue_rank,
 u.twitch_login,u.twitch_display_name,u.steam_trade_url,u.steam_trade_url_valid
from public.rewards_orders o
left join public.rewards_admin_order_procurement p on p.order_id=o.id
left join public.rewards_users u on u.id=o.user_id;
revoke all on public.rewards_admin_order_queue from public,anon,authenticated;
grant select on public.rewards_admin_order_queue to service_role;
notify pgrst,'reload schema';
