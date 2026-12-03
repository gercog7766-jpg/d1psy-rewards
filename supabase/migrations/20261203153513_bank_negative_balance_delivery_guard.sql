-- Protect withdrawals on every account, even without any DROPSO BANK history.
-- The existing triggers and their permissions are retained.
create or replace function public.rewards_bank_guard_delivery() returns trigger
language plpgsql security invoker set search_path='' as $$
declare blocked boolean:=false;
begin
 if tg_table_name='rewards_orders' then
  if tg_op='INSERT' then blocked:=new.status in ('pending','sent');
  else blocked:=new.status in ('pending','sent') and new.status is distinct from old.status;end if;
 else
  if tg_op='INSERT' then blocked:=new.delivery_status='received' or new.choice_status='claimed';
  else blocked:=(new.choice_status='claimed' and new.choice_status is distinct from old.choice_status) or (new.delivery_status='received' and new.delivery_status is distinct from old.delivery_status);end if;
 end if;
 if not coalesce(blocked,false) then return new;end if;
 perform 1 from public.rewards_users where id=new.user_id for update;
 perform public.rewards_bank_settle_user(new.user_id,false);
 if exists(select 1 from public.rewards_bank_loans l where l.user_id=new.user_id and l.status='active') then raise exception 'bank_delivery_blocked';end if;
 if public.rewards_bank_balance(new.user_id)<0 then raise exception 'bank_delivery_negative_balance';end if;
 return new;
end $$;
revoke all on function public.rewards_bank_guard_delivery() from public,anon,authenticated;
grant execute on function public.rewards_bank_guard_delivery() to service_role;
notify pgrst,'reload schema';
