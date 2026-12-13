create or replace function public.rewards_steam_quote(p_actor text,p_currency text,p_amount numeric) returns jsonb
language plpgsql set search_path='' as $$
declare uid uuid; tier text; pct numeric; cost numeric; rate public.rewards_steam_rates; balance bigint;
begin
 select id into strict uid from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false);
 if p_amount is null or p_amount<=0 or p_amount>10000000 or p_amount<>round(p_amount,2) then raise exception 'invalid_amount';end if;
 if p_amount < (case p_currency when 'RUB' then 50 when 'KZT' then 300 when 'USD' then 0.65 end) then
  raise exception 'below_minimum';
 end if;
 if p_amount > (case p_currency when 'RUB' then 5000 when 'KZT' then 28000 when 'USD' then 50 end) then
  raise exception 'above_maximum';
 end if;
 select * into strict rate from public.rewards_steam_rates where currency=p_currency;
 tier:=public.rewards_stars_gift_tier(uid);
 pct:=case tier when 'lite' then 1 when 'plus' then 1.5 else 0 end;
 cost:=ceil(p_amount*rate.rub*(100+rate.fee)*(100-pct)/(rate.units*10000));
 if cost not between 1 and 2147483647 then raise exception 'invalid_amount';end if;
 select coalesce(sum(amount),0) into balance from public.rewards_coin_transactions where user_id=uid;
 return jsonb_build_object('coins',cost,'discount',pct,'balance',balance);
end$$;
