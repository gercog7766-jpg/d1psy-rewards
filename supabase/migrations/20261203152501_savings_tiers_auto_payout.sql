-- Preserve every already-open cycle, including its legacy commission and manual settlement.
alter table public.rewards_personal_savings
 add column rules_version integer not null default 1 check(rules_version in (1,2)),
 add column bonus_bps integer not null default 0 check(bonus_bps in(0,300)),
 drop constraint rewards_personal_savings_commission_bps_check,
 add constraint rewards_personal_savings_commission_bps_check check(commission_bps in(0,350,500));
alter table public.rewards_personal_savings_cycles
 add column rules_version integer not null default 1 check(rules_version in(1,2)),
 add column bonus_bps integer not null default 0 check(bonus_bps in(0,300)),
 add column bonus_paid bigint not null default 0 check(bonus_paid>=0),
 drop constraint rewards_personal_savings_cycles_commission_bps_check,
 add constraint rewards_personal_savings_cycles_commission_bps_check check(commission_bps in(0,350,500));
create index rewards_personal_savings_due on public.rewards_personal_savings(goal_at,user_id)
 where rules_version=2 and status in('active','ready') and goal_type='date';
create index rewards_personal_savings_bonus_recent on public.rewards_personal_savings_cycles(user_id,ended_at desc) where bonus_paid>0;

alter function public.rewards_personal_savings_rpc(text,text,jsonb) rename to rewards_personal_savings_rpc_legacy;
revoke all on function public.rewards_personal_savings_rpc_legacy(text,text,jsonb) from public,anon,authenticated,service_role;

-- Lock order for all balance mutations: user first, then savings and cycle.
-- Only the trusted service RPCs may invoke this private helper.
create function public.rewards_savings_finalize_v2(p_user uuid,p_now timestamptz) returns boolean
language plpgsql security invoker set search_path='' as $$
declare s public.rewards_personal_savings%rowtype; c public.rewards_personal_savings_cycles%rowtype;
 fee bigint; bonus bigint:=0; net bigint; remaining bigint; chunk integer;
begin
 select * into s from public.rewards_personal_savings where user_id=p_user for update;
 if not found or s.rules_version<>2 or s.status not in('active','ready') or not coalesce((s.goal_type='amount' and s.saved_coins>=s.goal_amount) or (s.goal_type='date' and p_now>=s.goal_at),false) then return false;end if;
 select * into strict c from public.rewards_personal_savings_cycles where user_id=p_user and cycle_number=s.cycles_started and status='active' for update;
 fee:=floor(s.saved_coins::numeric*s.commission_bps/10000)::bigint;
 if s.bonus_bps>0 and not exists(select 1 from public.rewards_personal_savings_cycles where user_id=p_user and bonus_paid>0 and ended_at>p_now-interval '30 days') then
  bonus:=floor(s.saved_coins::numeric*s.bonus_bps/10000)::bigint;
 end if;
 net:=s.saved_coins-fee+bonus;
 -- Completion and wallet credit are committed together; the active row can be paid only once.
 update public.rewards_personal_savings_cycles set status='broken',deposited=s.saved_coins,commission_paid=fee,bonus_paid=bonus,payout=net,ended_at=p_now where id=c.id;
 remaining:=net;
 while remaining>0 loop
  chunk:=least(remaining,2147483647)::integer;
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,chunk,'adjustment','Накопления · автоматическая выплата · '||c.id);
  remaining:=remaining-chunk;
 end loop;
 update public.rewards_personal_savings set status='idle',goal_type=null,goal_amount=null,goal_at=null,saved_coins=0,started_at=null,commission_bps=0,bonus_bps=0,updated_at=p_now where user_id=p_user;
 return true;
end;$$;
revoke all on function public.rewards_savings_finalize_v2(uuid,timestamptz) from public,anon,authenticated,service_role;

create function public.rewards_personal_savings_rpc(p_actor text,p_action text,p_body jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u public.rewards_users%rowtype; s public.rewards_personal_savings%rowtype;
 prev public.rewards_personal_savings_requests%rowtype; req uuid; result jsonb;
 typ text; target_at timestamptz; target_amount bigint; amt bigint; remaining bigint; chunk integer;
 fee_rate integer; bonus_rate integer; bonus_at timestamptz; now_at timestamptz;
begin
 if p_actor is null or p_actor!~'^[0-9]{1,30}$' or p_body is null or jsonb_typeof(p_body)<>'object' then raise exception 'invalid_request';end if;
 if p_action='admin_state' then return public.rewards_personal_savings_rpc_legacy(p_actor,p_action,p_body);end if;
 select * into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) for update;
 if not found then raise exception 'user_required';end if;
 insert into public.rewards_personal_savings(user_id) values(u.id) on conflict(user_id) do nothing;
 select * into s from public.rewards_personal_savings where user_id=u.id for update;
 now_at:=clock_timestamp();
 if p_action in('start','deposit','break','extend') then
  req:=(p_body->>'requestId')::uuid;
  if req is null then raise exception 'invalid_request';end if;
  select * into prev from public.rewards_personal_savings_requests where request_id=req;
  if found then
   if prev.user_id<>u.id or prev.action<>p_action then raise exception 'invalid_request';end if;
   return prev.result;
  end if;
 end if;

 -- Finish overdue date cycles before acting on them, even if the worker has not run yet.
 if s.rules_version=2 and s.status in('active','ready') and ((s.goal_type='date' and now_at>=s.goal_at) or (s.goal_type='amount' and s.saved_coins>=s.goal_amount)) then
  perform public.rewards_savings_finalize_v2(u.id,now_at);
  select * into s from public.rewards_personal_savings where user_id=u.id;
  if p_action='deposit' then return jsonb_build_object('ok',false,'completed',true,'status','idle');end if;
 end if;
 if p_action='state' then
  result:=public.rewards_personal_savings_rpc_legacy(p_actor,p_action,p_body);
  select max(ended_at)+interval '30 days' into bonus_at from public.rewards_personal_savings_cycles where user_id=u.id and bonus_paid>0;
  return result||jsonb_build_object('newRulesAvailable',true,'rulesVersion',s.rules_version,'nextActivationFee',0,'nextCommissionBps',0,'bonusBps',s.bonus_bps,'nextBonusAt',bonus_at,'bonusAvailable',bonus_at is null or bonus_at<=now_at);
 elsif p_action='colors' then
  return public.rewards_personal_savings_rpc_legacy(p_actor,p_action,p_body);
 elsif p_action='start' then
  if s.status<>'idle' then raise exception 'already_active';end if;
  typ:=p_body->>'goalType';
  if typ='amount' then
   if coalesce(p_body->>'amount','')!~'^[1-9][0-9]{0,18}$' then raise exception 'invalid_goal';end if;
   target_amount:=(p_body->>'amount')::bigint;
   if target_amount<500 or target_amount>floor(9223372036854775807::numeric/1.03) then raise exception 'invalid_goal';end if;
   fee_rate:=case when target_amount<1500 then 500 else 0 end;
   bonus_rate:=case when target_amount>=3000 then 300 else 0 end;
  elsif typ='date' then
   target_at:=(p_body->>'goalAt')::timestamptz;
   if target_at is null or target_at<now_at+interval '10 days' then raise exception 'invalid_goal';end if;
   fee_rate:=case when target_at<now_at+interval '30 days' then 500 else 0 end;
   bonus_rate:=case when target_at>=now_at+interval '90 days' then 300 else 0 end;
  else raise exception 'invalid_goal';end if;
  update public.rewards_personal_savings set status='active',rules_version=2,cycles_started=cycles_started+1,goal_type=typ,goal_amount=target_amount,goal_at=target_at,saved_coins=0,commission_bps=fee_rate,bonus_bps=bonus_rate,started_at=now_at,updated_at=now_at where user_id=u.id returning * into s;
  insert into public.rewards_personal_savings_cycles(user_id,cycle_number,goal_type,goal_amount,goal_at,commission_bps,bonus_bps,activation_fee,started_at,status,rules_version) values(u.id,s.cycles_started,typ,target_amount,target_at,fee_rate,bonus_rate,0,now_at,'active',2);
  result:=jsonb_build_object('ok',true,'status','active');
 elsif s.rules_version=1 then
  return public.rewards_personal_savings_rpc_legacy(p_actor,p_action,p_body);
 elsif p_action='deposit' then
  if s.status<>'active' then raise exception 'cycle_not_ready';end if;
  if coalesce(p_body->>'amount','')!~'^[1-9][0-9]{0,18}$' then raise exception 'invalid_request';end if;
  amt:=(p_body->>'amount')::bigint;
  if coalesce((select sum(amount) from public.rewards_coin_transactions where user_id=u.id),0)<amt then raise exception 'insufficient_coins';end if;
  -- Keep the eventual whole-coin payout representable as a bigint.
  if s.saved_coins::numeric+amt>floor(9223372036854775807::numeric/1.03) then raise exception 'invalid_request';end if;
  remaining:=amt;while remaining>0 loop chunk:=least(remaining,2147483647)::integer;
   insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(u.id,-chunk,'adjustment','Накопления · взнос · '||req);remaining:=remaining-chunk;
  end loop;
  update public.rewards_personal_savings set saved_coins=saved_coins+amt,updated_at=now_at where user_id=u.id returning * into s;
  update public.rewards_personal_savings_cycles set deposited=s.saved_coins where user_id=u.id and cycle_number=s.cycles_started and status='active';
  if public.rewards_savings_finalize_v2(u.id,now_at) then result:=jsonb_build_object('ok',true,'status','idle','completed',true);
  else result:=jsonb_build_object('ok',true,'status','active');end if;
 else raise exception 'cycle_not_ready';end if;
 insert into public.rewards_personal_savings_requests(request_id,user_id,action,result) values(req,u.id,p_action,result);
 return result;
end;$$;
revoke all on function public.rewards_personal_savings_rpc(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.rewards_personal_savings_rpc(text,text,jsonb) to service_role;

create function public.rewards_savings_settle_due() returns integer
language plpgsql security definer set search_path='' as $$
declare due record; settled integer:=0; now_at timestamptz:=clock_timestamp();
begin
 for due in select s.user_id from public.rewards_personal_savings s join public.rewards_users u on u.id=s.user_id
  where s.rules_version=2 and s.status in('active','ready') and s.goal_type='date' and s.goal_at<=now_at
  order by s.goal_at,s.user_id limit 100 for update of u skip locked loop
  if public.rewards_savings_finalize_v2(due.user_id,now_at) then settled:=settled+1;end if;
 end loop;
 return settled;
end;$$;
revoke all on function public.rewards_savings_settle_due() from public,anon,authenticated;
grant execute on function public.rewards_savings_settle_due() to service_role;
notify pgrst,'reload schema';
