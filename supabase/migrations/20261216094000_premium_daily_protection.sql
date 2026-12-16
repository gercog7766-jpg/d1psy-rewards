-- Streak protection is consumed only on a real claim. It never credits a missed day.
create table if not exists public.rewards_premium_daily_protections(
 user_id uuid not null references public.rewards_users(id) on delete cascade,
 claim_day date not null,days_used int not null check(days_used between 1 and 3),
 primary key(user_id,claim_day)
);
alter table public.rewards_premium_daily_protections enable row level security;
revoke all on public.rewards_premium_daily_protections from public,anon,authenticated;
grant select,insert on public.rewards_premium_daily_protections to service_role;
create or replace function public.rewards_premium_daily_state(p_user uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare today date:=(statement_timestamp() at time zone 'Europe/Moscow')::date; last_day date; current_day int; next_day int; cap int; spent int; gap int; protect boolean; claimed boolean; rewards int[]:=array[1,3,5,10,15,25,40];
begin
 if not exists(select 1 from public.rewards_users where id=p_user and not coalesce(banned,false)) then raise exception 'user_unavailable';end if;
 select streak_day,last_claim_date into current_day,last_day from public.rewards_daily_bonus where user_id=p_user;
 current_day:=coalesce(current_day,0);
 cap:=case public.rewards_stars_gift_tier(p_user) when 'lite' then 1 when 'plus' then 3 else 0 end;
 select coalesce(sum(days_used),0)::int into spent from public.rewards_premium_daily_protections where user_id=p_user and claim_day>=date_trunc('month',today)::date and claim_day<=today;
 claimed:=coalesce(last_day=today,false);gap:=coalesce(today-last_day-1,0);
 protect:=not claimed and gap>0 and gap<=greatest(0,cap-spent) and current_day between 1 and 6;
 next_day:=case when claimed then greatest(1,current_day) when (last_day=today-1 or protect) and current_day between 1 and 6 then current_day+1 else 1 end;
 return jsonb_build_object('claimed',claimed,'currentDay',current_day,'nextDay',next_day,'nextAmount',rewards[next_day],'rewards',to_jsonb(rewards),'protectionLimit',cap,'protectionRemaining',greatest(0,cap-spent),'protectionWillUse',case when protect then gap else 0 end);
end $$;
create or replace function public.rewards_premium_daily_claim(p_user uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare today date:=(statement_timestamp() at time zone 'Europe/Moscow')::date; original_date date; state jsonb; gap int; result jsonb; claimed_date date;
begin
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select last_claim_date into original_date from public.rewards_daily_bonus where user_id=p_user for update;
 if (clock_timestamp() at time zone 'Europe/Moscow')::date<>today then raise exception 'day_changed';end if;
 state:=public.rewards_premium_daily_state(p_user);gap:=(state->>'protectionWillUse')::int;
 if gap>0 then
  -- Let the existing authoritative claim function advance the same streak.
  -- No historical transaction is inserted, and the change is rolled back on error.
  update public.rewards_daily_bonus set last_claim_date=today-1 where user_id=p_user;
 end if;
 if (select proretset from pg_proc where oid='public.rewards_claim_daily_bonus(uuid)'::regprocedure) then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from public.rewards_claim_daily_bonus(p_user) x;
 else
  select to_jsonb(x) into result from public.rewards_claim_daily_bonus(p_user) x;
 end if;
 if (clock_timestamp() at time zone 'Europe/Moscow')::date<>today then raise exception 'day_changed';end if;
 if gap>0 then
  select last_claim_date into claimed_date from public.rewards_daily_bonus where user_id=p_user;
  if claimed_date=today then insert into public.rewards_premium_daily_protections(user_id,claim_day,days_used) values(p_user,today,gap);
  else update public.rewards_daily_bonus set last_claim_date=original_date where user_id=p_user and last_claim_date=today-1;end if;
 end if;
 return result;
end $$;
revoke all on function public.rewards_premium_daily_state(uuid),public.rewards_premium_daily_claim(uuid) from public,anon,authenticated;
grant execute on function public.rewards_premium_daily_state(uuid),public.rewards_premium_daily_claim(uuid) to service_role;
notify pgrst,'reload schema';
