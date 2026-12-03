-- Virtual Dropso coins only. Closed by default until the operator explicitly enables issuance.
create table public.rewards_bank_control(id boolean primary key default true check(id),enabled boolean not null default false);
insert into public.rewards_bank_control(id) values(true);
create table public.rewards_bank_loans(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.rewards_users(id),
 request_id uuid not null, tier text not null check(tier in ('lite','plus')),
 principal integer not null check(principal between 1 and 1000000),
 rate integer not null check(rate in (20,30)), interest integer not null check(interest>=0),
 status text not null check(status in ('pending','active','rejected','repaid')),
 created_at timestamptz not null default now(), issued_at timestamptz, due_at timestamptz, repaid_at timestamptz,
 decided_by text, repayment_kind text check(repayment_kind in ('early','automatic')),
 unique(user_id,request_id),
 check(interest=ceil(principal::numeric*rate/100)),
 check((tier='lite' and rate=30) or (tier='plus' and rate=20)),
 check((status in ('active','repaid'))=(issued_at is not null and due_at is not null)),
 check((status='repaid')=(repaid_at is not null and repayment_kind is not null))
);
create unique index rewards_bank_one_open on public.rewards_bank_loans(user_id) where status in ('pending','active');
create index rewards_bank_due on public.rewards_bank_loans(due_at) where status='active';
alter table public.rewards_bank_control enable row level security;
alter table public.rewards_bank_loans enable row level security;
revoke all on public.rewards_bank_control,public.rewards_bank_loans from public,anon,authenticated;
grant select,update on public.rewards_bank_control to service_role;
grant select,insert,update on public.rewards_bank_loans to service_role;

create function public.rewards_bank_balance(p_user uuid) returns bigint language sql stable security invoker set search_path='' as $$
 select coalesce(sum(t.amount),0)::bigint from public.rewards_coin_transactions t where t.user_id=p_user
$$;
create function public.rewards_bank_settle_user(p_user uuid,p_early boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
declare loan public.rewards_bank_loans; stamp timestamptz:=clock_timestamp();
begin
 perform 1 from public.rewards_users where id=p_user for update;
 select l.* into loan from public.rewards_bank_loans l where l.user_id=p_user and l.status='active' for update;
 if not found or (not p_early and loan.due_at>stamp) then return false; end if;
 if p_early and loan.due_at>stamp and public.rewards_bank_balance(p_user)<loan.principal+loan.interest then raise exception 'bank_insufficient_balance';end if;
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note)
 values(p_user,-(loan.principal+loan.interest),'adjustment','DROPSO BANK · погашение · '||loan.id);
 update public.rewards_bank_loans set status='repaid',repaid_at=stamp,repayment_kind=case when loan.due_at<=stamp then 'automatic' else 'early' end where id=loan.id;
 return true;
end $$;
create function public.rewards_bank_settle_due() returns integer language plpgsql security invoker set search_path='' as $$
declare u uuid; n integer:=0;
begin
 for u in select l.user_id from public.rewards_bank_loans l where status='active' and due_at<=clock_timestamp() order by l.user_id limit 100 loop
  if public.rewards_bank_settle_user(u,false) then n:=n+1;end if;
 end loop;return n;
end $$;
create function public.rewards_bank_action(p_actor text,p_action text,p_amount integer default null,p_request uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare u public.rewards_users; loan public.rewards_bank_loans; tier text; enabled boolean; rate integer; lim integer; stamp timestamptz;
begin
 select * into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) for update;
 if not found then raise exception 'bank_user_unavailable';end if;
 perform public.rewards_bank_settle_user(u.id,false);
 tier:=public.rewards_stars_entitlements(p_actor)->>'tier';
 select c.enabled into enabled from public.rewards_bank_control c where c.id for share;
 if p_action='request' then
  if p_request is null or p_amount is null or p_amount not between 1 and 1000000 then raise exception 'bank_invalid_request';end if;
  select l.* into loan from public.rewards_bank_loans l where l.user_id=u.id and l.request_id=p_request;
  if found then
   if loan.principal<>p_amount then raise exception 'bank_request_conflict';end if;
  else
   if not enabled then raise exception 'bank_closed';end if;
   if tier not in ('lite','plus') or tier is null then raise exception 'bank_membership_required';end if;
   if public.rewards_bank_balance(u.id)<0 then raise exception 'bank_negative_balance';end if;
   if exists(select 1 from public.rewards_bank_loans l where l.user_id=u.id and l.status in ('pending','active')) then raise exception 'bank_open_loan';end if;
   if exists(select 1 from public.rewards_orders o where o.user_id=u.id and o.status='pending') then raise exception 'bank_pending_delivery';end if;
   rate:=case when tier='lite' then 30 else 20 end;lim:=case when tier='lite' then 100 else 200 end;stamp:=clock_timestamp();
   insert into public.rewards_bank_loans(user_id,request_id,tier,principal,rate,interest,status,issued_at,due_at)
   values(u.id,p_request,tier,p_amount,rate,ceil(p_amount::numeric*rate/100)::integer,case when p_amount<=lim then 'active' else 'pending' end,
   case when p_amount<=lim then stamp end,case when p_amount<=lim then stamp+interval '336 hours' end) returning * into loan;
   if loan.status='active' then insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(u.id,p_amount,'adjustment','DROPSO BANK · выдача · '||loan.id);end if;
  end if;
 elsif p_action='repay' then
  if p_request is null then raise exception 'bank_invalid_request';end if;
  select l.* into loan from public.rewards_bank_loans l where l.user_id=u.id and l.id=p_request;
  if not found or loan.status not in ('active','repaid') then raise exception 'bank_loan_unavailable';end if;
  if loan.status='active' then perform public.rewards_bank_settle_user(u.id,true);end if;
 elsif p_action<>'state' then raise exception 'bank_invalid_request';
 end if;
 return jsonb_build_object('tier',tier,'enabled',enabled,'balance',public.rewards_bank_balance(u.id),
  'loan',(select to_jsonb(l)-'user_id'-'decided_by' from public.rewards_bank_loans l where l.user_id=u.id and l.status in ('pending','active')),
  'history',coalesce((select jsonb_agg(to_jsonb(h)-'user_id'-'decided_by' order by h.created_at desc) from (select * from public.rewards_bank_loans l where l.user_id=u.id order by l.created_at desc limit 20) h),'[]'::jsonb));
end $$;
create function public.rewards_bank_admin(p_actor text,p_action text,p_id uuid default null,p_enabled boolean default null,p_page integer default 1,p_filter text default '',p_query text default '') returns jsonb language plpgsql security invoker set search_path='' as $$
declare loan public.rewards_bank_loans; u public.rewards_users; tier text; stamp timestamptz;
begin
 if not exists(select 1 from public.rewards_admins a join public.rewards_users r on r.twitch_user_id=a.twitch_user_id where a.twitch_user_id=p_actor and not coalesce(r.banned,false)) then raise exception 'admin_required';end if;
 if p_page is null or p_page not between 1 and 100000 or p_filter not in ('','pending','active','repaid','rejected') or length(p_query)>60 then raise exception 'bank_invalid_request';end if;
 if p_action='toggle' then
  if p_enabled is null then raise exception 'bank_invalid_request';end if;
  update public.rewards_bank_control set enabled=p_enabled where id;
 elsif p_action in ('approve','reject') then
  select l.* into loan from public.rewards_bank_loans l where l.id=p_id;
  if not found then raise exception 'bank_loan_unavailable';end if;
  select * into u from public.rewards_users where id=loan.user_id for update;
  select l.* into loan from public.rewards_bank_loans l where l.id=p_id for update;
  if loan.status<>'pending' then raise exception 'bank_loan_unavailable';end if;
  if p_action='reject' then update public.rewards_bank_loans set status='rejected',decided_by=p_actor where id=p_id;
  else
   if not (select enabled from public.rewards_bank_control where id for share) then raise exception 'bank_closed';end if;
   tier:=public.rewards_stars_entitlements(u.twitch_user_id)->>'tier';
   if tier is distinct from loan.tier or coalesce(u.banned,false) then raise exception 'bank_membership_changed';end if;
   if public.rewards_bank_balance(u.id)<0 then raise exception 'bank_negative_balance';end if;
   if exists(select 1 from public.rewards_orders o where o.user_id=u.id and o.status='pending') then raise exception 'bank_pending_delivery';end if;
   stamp:=clock_timestamp();update public.rewards_bank_loans set status='active',issued_at=stamp,due_at=stamp+interval '336 hours',decided_by=p_actor where id=p_id;
   insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(u.id,loan.principal,'adjustment','DROPSO BANK · выдача · '||loan.id);
  end if;
 elsif p_action<>'state' then raise exception 'bank_invalid_request';end if;
 return jsonb_build_object('enabled',(select enabled from public.rewards_bank_control where id),
 'stats',(select jsonb_build_object('active',count(*) filter(where status='active'),'pending',count(*) filter(where status='pending'),'issued',coalesce(sum(principal) filter(where issued_at is not null),0),'outstanding',coalesce(sum(principal+interest) filter(where status='active'),0),'repaid',coalesce(sum(principal+interest) filter(where status='repaid'),0),'interest',coalesce(sum(interest) filter(where status='repaid'),0),'debtors',(select count(*) from (select distinct user_id from public.rewards_bank_loans where status='repaid') b where public.rewards_bank_balance(b.user_id)<0)) from public.rewards_bank_loans),
 'total',(select count(*) from public.rewards_bank_loans l join public.rewards_users r on r.id=l.user_id where (p_filter='' or l.status=p_filter) and (p_query='' or strpos(lower(coalesce(r.twitch_login,'')),lower(p_query))>0)),
 'loans',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select l.*,r.twitch_login as login,public.rewards_bank_balance(l.user_id) as balance from public.rewards_bank_loans l join public.rewards_users r on r.id=l.user_id where (p_filter='' or l.status=p_filter) and (p_query='' or strpos(lower(coalesce(r.twitch_login,'')),lower(p_query))>0) order by l.created_at desc,l.id limit 50 offset (p_page-1)*50) q),'[]'::jsonb));
end $$;
-- Every delivery path is guarded in the database, not merely in browser controls.
create function public.rewards_bank_guard_delivery() returns trigger language plpgsql security invoker set search_path='' as $$
declare blocked boolean:=false;
begin
 if tg_table_name='rewards_orders' then
  if tg_op='INSERT' then blocked:=new.status in ('pending','sent');
  else blocked:=new.status in ('pending','sent') and new.status is distinct from old.status;end if;
 else
  if tg_op='INSERT' then blocked:=new.delivery_status='received';
  else blocked:=(new.choice_status='claimed' and new.choice_status is distinct from old.choice_status) or (new.delivery_status='received' and new.delivery_status is distinct from old.delivery_status);end if;
 end if;
 if not coalesce(blocked,false) then return new;end if;
 perform 1 from public.rewards_users where id=new.user_id for update;
 perform public.rewards_bank_settle_user(new.user_id,false);
 if exists(select 1 from public.rewards_bank_loans l where l.user_id=new.user_id and l.status='active') or (public.rewards_bank_balance(new.user_id)<0 and exists(select 1 from public.rewards_bank_loans l where l.user_id=new.user_id and l.status='repaid')) then raise exception 'bank_delivery_blocked';end if;
 return new;
end $$;
create trigger rewards_bank_orders_guard before insert or update on public.rewards_orders for each row execute function public.rewards_bank_guard_delivery();
create trigger rewards_bank_wins_guard before insert or update on public.rewards_wins for each row execute function public.rewards_bank_guard_delivery();
revoke all on function public.rewards_bank_balance(uuid),public.rewards_bank_settle_user(uuid,boolean),public.rewards_bank_settle_due(),public.rewards_bank_action(text,text,integer,uuid),public.rewards_bank_admin(text,text,uuid,boolean,integer,text,text),public.rewards_bank_guard_delivery() from public,anon,authenticated;
grant execute on function public.rewards_bank_balance(uuid),public.rewards_bank_settle_user(uuid,boolean),public.rewards_bank_settle_due(),public.rewards_bank_action(text,text,integer,uuid),public.rewards_bank_admin(text,text,uuid,boolean,integer,text,text),public.rewards_bank_guard_delivery() to service_role;
notify pgrst,'reload schema';
