-- Run in one transaction (psql -1). Same serialization boundary as the weekly settlement.
select pg_advisory_xact_lock(519701322070::bigint);
create table if not exists public.dropso_button_refunds(
 round_id uuid not null,user_id uuid not null,amount integer not null check(amount=50),
 refunded_at timestamptz not null default clock_timestamp(), primary key(round_id,user_id)
);
alter table public.dropso_button_refunds enable row level security;
revoke all on public.dropso_button_refunds from public,anon,authenticated;
create or replace function public.dropso_button_retired() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'round_closed';end $$;
drop trigger if exists dropso_button_retired on public.rewards_red_button_members;
create trigger dropso_button_retired before insert on public.rewards_red_button_members for each statement execute function public.dropso_button_retired();

do $$
declare g public.rewards_red_button_rounds; n int;
begin
 select * into g from public.rewards_red_button_rounds where weekly and day=date '2026-12-21' for update;
 if not found or g.closed_at is not null then return;end if;
 if g.winner is not null or g.win_id is not null then raise exception 'round_already_awarded';end if;
 perform 1 from public.rewards_users where id in (select user_id from public.rewards_red_button_members where round_id=g.id) order by id for update;
 if exists(select from public.rewards_red_button_members m where m.round_id=g.id and
   (m.registration_request is null or (select count(*) from public.rewards_coin_transactions t where t.user_id=m.user_id
   and t.amount=-50 and t.transaction_type='adjustment' and t.note='Красная кнопка · регистрация · '||g.day)<>1))
 then raise exception 'registration_ledger_mismatch';end if;
 with refunds as (
  insert into public.dropso_button_refunds(round_id,user_id,amount)
   select g.id,m.user_id,50 from public.rewards_red_button_members m where m.round_id=g.id
   on conflict do nothing returning user_id,amount
 )
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note)
  select user_id,amount,'adjustment','Красная кнопка · возврат взноса · '||g.day from refunds;
 get diagnostics n=row_count;
 update public.rewards_red_button_rounds set closed_at=clock_timestamp(),prize_name='Отменено · взносы возвращены',price=0 where id=g.id;
 raise notice 'Refunds: %, coins: %',n,n*50;
end $$;
create or replace function public.rewards_red_button_tick() returns void language plpgsql set search_path='' as $$begin return;end $$;
create or replace function public.rewards_red_button_week(p_actor text,p_round uuid,p_request uuid,p_slot integer,p_hour integer)
returns jsonb language plpgsql set search_path='' as $$begin raise exception 'round_closed';end $$;
revoke execute on function public.rewards_red_button_daily_tick(),public.rewards_red_button_daily(text,uuid,uuid) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
