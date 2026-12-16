-- Fixed Moscow dates, no repeat schedule. The helper is deterministic for testing the boundary.
create or replace function public.rewards_premium_pass_discount(p_tier text,p_at timestamptz) returns int
language sql immutable security invoker set search_path='' as $$
 select case p_tier when 'lite' then case when p_at>=timestamptz '2026-12-16 15:00:00+03' and p_at<timestamptz '2026-12-17 15:00:00+03' then 10 else 2 end
 when 'plus' then case when p_at>=timestamptz '2026-12-16 15:00:00+03' and p_at<timestamptz '2026-12-17 15:00:00+03' then 20 else 5 end else 0 end
$$;
revoke all on function public.rewards_premium_pass_discount(text,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_premium_pass_discount(text,timestamptz) to service_role;
-- Calendar window in Moscow, end exclusive. Existing receipts retain their price.
create or replace function public.rewards_stars_discount_percent(p_user uuid,p_kind text) returns int
language sql stable security invoker set search_path='' as $$
 select case public.rewards_stars_gift_tier(p_user)
 when 'lite' then case p_kind when 'shop' then 1 when 'collection' then 1 when 'cosmetics' then 10 when 'battlePass' then public.rewards_premium_pass_discount('lite',statement_timestamp()) else 0 end
 when 'plus' then case p_kind when 'shop' then 2 when 'collection' then 2 when 'cosmetics' then 20 when 'battlePass' then public.rewards_premium_pass_discount('plus',statement_timestamp()) else 0 end else 0 end;
$$;
alter table public.rewards_stars_pilot_orders drop constraint if exists rewards_stars_pilot_orders_discount_percent_check;
alter table public.rewards_stars_pilot_orders add constraint rewards_stars_pilot_orders_discount_percent_check check(discount_percent in(0,2,5,10,20));


notify pgrst,'reload schema';
