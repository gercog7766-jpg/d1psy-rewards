-- Use the skin withdrawal recorder, which owns eligibility, rate, deduplication
-- and fractional settlement. Record completed operations from this migration onward.
create or replace function public.rewards_referral_steam_topup() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.rewards_referral_record(new.user_id,'withdrawal',new.id,new.coins::bigint);
 return new;
end $$;

drop trigger if exists rewards_referral_steam_topup_sent on public.rewards_steam_topups;
create trigger rewards_referral_steam_topup_sent after update of status on public.rewards_steam_topups
for each row when (new.status='sent' and old.status is distinct from new.status)
execute function public.rewards_referral_steam_topup();

create or replace function public.rewards_referral_paid_key() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.rewards_referral_record(new.issued_to,'withdrawal',new.id,new.purchase_price::bigint);
 return new;
end $$;

revoke all on function public.rewards_referral_steam_topup(),public.rewards_referral_paid_key() from public,anon,authenticated;
grant execute on function public.rewards_referral_steam_topup(),public.rewards_referral_paid_key() to service_role;

do $$
declare purchase regprocedure:=to_regprocedure('public.rewards_steam_purchase(text,uuid,integer,uuid,text)'); definition text;
begin
 if to_regclass('public.rewards_steam_keys') is not null then
  drop trigger if exists rewards_referral_paid_key_issued on public.rewards_steam_keys;
  create trigger rewards_referral_paid_key_issued after update of issued_to on public.rewards_steam_keys
  for each row when (old.issued_to is null and new.issued_to is not null and new.issued_by like 'purchase:%' and new.purchase_price>0)
  execute function public.rewards_referral_paid_key();
 end if;
 if purchase is not null and to_regprocedure('public.rewards_bank_settle_user(uuid,boolean)') is null then
  definition:=pg_get_functiondef(purchase);
  if strpos(definition,'perform public.rewards_bank_settle_user(u.id,false);')>0 then
   execute replace(definition,'perform public.rewards_bank_settle_user(u.id,false);','');
  end if;
 end if;
end $$;
notify pgrst,'reload schema';
