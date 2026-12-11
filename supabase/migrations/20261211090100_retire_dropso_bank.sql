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
 if public.rewards_bank_balance(new.user_id)<0 then raise exception 'bank_delivery_negative_balance';end if;
 return new;
end $$;
revoke all on function public.rewards_bank_guard_delivery() from public,anon,authenticated;
grant execute on function public.rewards_bank_guard_delivery() to service_role;
-- Keep loan history and the coin ledger for audit.
update public.rewards_bank_control set enabled=false where id;
drop function if exists public.rewards_bank_admin(text,text,uuid,boolean,integer,text,text);
drop function if exists public.rewards_bank_action(text,text,integer,uuid);
drop function if exists public.rewards_bank_settle_due();
drop function if exists public.rewards_bank_settle_user(uuid,boolean);
revoke insert, update on public.rewards_bank_loans from service_role;
revoke update on public.rewards_bank_control from service_role;
notify pgrst,'reload schema';
