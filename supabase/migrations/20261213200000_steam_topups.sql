create table if not exists public.rewards_steam_rates (
 currency text primary key check(currency in ('RUB','KZT','USD')),
 rub numeric not null check(rub between 0.000001 and 1000000),
 units numeric not null check(units between 0.000001 and 1000000),
 fee numeric not null check(fee between 0 and 1000)
);
insert into public.rewards_steam_rates values ('RUB',1,1,35),('KZT',1,6,35),('USD',95,1,35) on conflict do nothing;
create table if not exists public.rewards_steam_topups(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.rewards_users(id),
 request_id uuid not null, steam_login text not null, currency text not null references public.rewards_steam_rates(currency),
 amount numeric not null check(amount>0), coins integer not null check(coins>0), discount numeric not null,
 status text not null default 'pending' check(status in ('pending','sent','cancelled')),
 created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by text, unique(user_id,request_id)
);
create index if not exists rewards_steam_topups_queue on public.rewards_steam_topups(status,created_at);
alter table public.rewards_steam_rates enable row level security;
alter table public.rewards_steam_topups enable row level security;
revoke all on public.rewards_steam_rates,public.rewards_steam_topups from public,anon,authenticated;
grant select,update on public.rewards_steam_rates to service_role;
grant select,insert,update on public.rewards_steam_topups to service_role;

create or replace function public.rewards_steam_quote(p_actor text,p_currency text,p_amount numeric) returns jsonb
language plpgsql set search_path='' as $$
declare uid uuid; tier text; pct numeric; cost numeric; rate public.rewards_steam_rates; balance bigint;
begin
 select id into strict uid from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false);
 if p_amount is null or p_amount<=0 or p_amount>10000000 or p_amount<>round(p_amount,2) then raise exception 'invalid_amount';end if;
 select * into strict rate from public.rewards_steam_rates where currency=p_currency;
 tier:=public.rewards_stars_gift_tier(uid);
 pct:=case tier when 'lite' then 1 when 'plus' then 1.5 else 0 end;
 cost:=ceil(p_amount*rate.rub*(100+rate.fee)*(100-pct)/(rate.units*10000));
 if cost not between 1 and 2147483647 then raise exception 'invalid_amount';end if;
 select coalesce(sum(amount),0) into balance from public.rewards_coin_transactions where user_id=uid;
 return jsonb_build_object('coins',cost,'discount',pct,'balance',balance);
end$$;
create or replace function public.rewards_steam_submit(p_actor text,p_request uuid,p_login text,p_currency text,p_amount numeric,p_expected int) returns uuid
language plpgsql set search_path='' as $$
declare uid uuid; q jsonb; old public.rewards_steam_topups; item uuid;
begin
 select id into strict uid from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) for update;
 if p_login is null or p_login !~ '^[A-Za-z0-9_]{2,64}$' or p_request is null then raise exception 'invalid_login';end if;
 select * into old from public.rewards_steam_topups where user_id=uid and request_id=p_request;
 if found then
  if (old.steam_login,old.currency,old.amount,old.coins) is distinct from (p_login,p_currency,p_amount,p_expected) then raise exception 'request_conflict';end if;
  return old.id;
 end if;
 q:=public.rewards_steam_quote(p_actor,p_currency,p_amount);
 if (q->>'coins')::int is distinct from p_expected then raise exception 'price_changed';end if;
 if (q->>'balance')::bigint<p_expected then raise exception 'insufficient_coins';end if;
 insert into public.rewards_steam_topups(user_id,request_id,steam_login,currency,amount,coins,discount)
 values(uid,p_request,p_login,p_currency,p_amount,p_expected,(q->>'discount')::numeric) returning id into item;
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(uid,-p_expected,'adjustment','Пополнение Steam · '||item);
 return item;
end$$;
create or replace function public.rewards_steam_review(p_actor text,p_id uuid,p_status text) returns void
language plpgsql set search_path='' as $$
declare item public.rewards_steam_topups;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_status is null or p_status not in ('sent','cancelled') then raise exception 'invalid_status';end if;
 select * into strict item from public.rewards_steam_topups where id=p_id for update;
 if item.status=p_status then return;end if;
 if item.status<>'pending' then raise exception 'already_reviewed';end if;
 if p_status='cancelled' then
  perform 1 from public.rewards_users where id=item.user_id for update;
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(item.user_id,item.coins,'adjustment','Возврат за пополнение Steam · '||item.id);
 end if;
 update public.rewards_steam_topups set status=p_status,reviewed_by=p_actor,reviewed_at=now() where id=item.id;
end$$;
revoke all on function public.rewards_steam_quote(text,text,numeric),public.rewards_steam_submit(text,uuid,text,text,numeric,int),public.rewards_steam_review(text,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_quote(text,text,numeric),public.rewards_steam_submit(text,uuid,text,text,numeric,int),public.rewards_steam_review(text,uuid,text) to service_role;
notify pgrst,'reload schema';

alter table public.rewards_faceit_widget add column if not exists appearance jsonb not null default '{}';
alter table public.rewards_partner_faceit_widgets add column if not exists appearance jsonb not null default '{}';
