-- Existing owner-funded contracts remain unlimited. Partner contracts use a fixed, fully funded prize budget.
alter table public.rewards_most_wanted_contracts add column max_winners integer,
 add column unit_cost integer, add column reserved_coins bigint, add column catalogue_item uuid, add column catalogue_variant uuid,
 add column cancelled_at timestamptz, add column refunded_coins bigint not null default 0;
alter table public.rewards_most_wanted_contracts add constraint most_wanted_partner_budget_check check(
 (max_winners is null and unit_cost is null and reserved_coins is null and catalogue_item is null and catalogue_variant is null and refunded_coins=0)
 or (max_winners is not null and unit_cost is not null and reserved_coins is not null and max_winners between 1 and 100 and unit_cost between 2 and 3000 and reserved_coins=unit_cost::bigint*max_winners and catalogue_item is not null and refunded_coins between 0 and reserved_coins));
grant update(cancelled_at,refunded_coins) on public.rewards_most_wanted_contracts to service_role;

create function public.rewards_most_wanted_partner_state(p_actor text) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_actor and status='approved') or not exists(select 1 from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false)) then raise exception 'approval_required';end if;
 return jsonb_build_object('balance',(select coalesce(sum(amount),0) from public.rewards_streamer_live_ledger where broadcaster_id=p_actor),'today',(clock_timestamp() at time zone 'Europe/Moscow')::date);
end$$;
revoke all on function public.rewards_most_wanted_partner_state(text) from public,anon,authenticated;
grant execute on function public.rewards_most_wanted_partner_state(text) to service_role;

create function public.rewards_most_wanted_partner_publish(p_actor text,p_request uuid,p_start date,p_end date,p_item uuid,p_variant uuid,p_price int,p_max int,p_tasks jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c public.rewards_most_wanted_contracts; t jsonb; picked jsonb; today date:=(clock_timestamp() at time zone 'Europe/Moscow')::date; total bigint;
begin
 if p_actor is null or not exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_actor and status='approved') or not exists(select 1 from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false)) then raise exception 'approval_required';end if;
 if p_request is null or p_item is null or p_start is null or p_end is null or p_price is null or p_price not between 2 and 3000 or p_max is null or p_max not between 1 and 100 or jsonb_typeof(p_tasks) is distinct from 'array' or jsonb_array_length(p_tasks) not between 1 and 10 then raise exception 'invalid_contract';end if;
 if (select count(distinct value->>'id') from jsonb_array_elements(p_tasks))<>jsonb_array_length(p_tasks) then raise exception 'invalid_tasks';end if;
 for t in select value from jsonb_array_elements(p_tasks) loop
  if coalesce(t->>'id','') not in ('watch','chat','streams','boss','drops','bonus','xp','word','mine','defuse') or coalesce(t->>'target','') !~ '^[1-9][0-9]{0,7}$' or (t->>'target')::int>10000000 then raise exception 'invalid_task';end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended('rewards_most_wanted_publish',0));
 select * into c from public.rewards_most_wanted_contracts where id=p_request;
 if found then
  if c.broadcaster<>p_actor or c.max_winners is distinct from p_max or c.unit_cost is distinct from p_price or c.catalogue_item is distinct from p_item or c.catalogue_variant is distinct from p_variant or c.starts_on<>p_start or c.ends_on<>p_end or c.tasks<>p_tasks then raise exception 'request_conflict';end if;
  return to_jsonb(c);
 end if;
 if p_start<today or p_start>today+7 or p_end-p_start not between 0 and 6 then raise exception 'invalid_period';end if;
 if exists(select 1 from public.rewards_most_wanted_contracts where broadcaster=p_actor and starts_on<=p_end and ends_on>=p_start) then raise exception 'period_already_published';end if;
 -- Only a current, selected shop quote is valid; the existing helper preserves exact variant metadata.
 picked:=public.rewards_drop_shop_pick(p_price,p_price,p_item,p_variant,false);
 if picked is null or (picked->>'sell_price_coins')::int is distinct from p_price then raise exception 'quote_changed';end if;
 total:=p_price::bigint*p_max;
 if not public.rewards_partner_live_reserve(p_actor,total,p_request,p_actor) then raise exception 'insufficient_streamer_coins';end if;
 insert into public.rewards_most_wanted_contracts(id,broadcaster,starts_on,ends_on,prize_id,tasks,max_winners,unit_cost,reserved_coins,catalogue_item,catalogue_variant)
 values(p_request,p_actor,p_start,p_end,(picked->>'id')::uuid,p_tasks,p_max,p_price,total,p_item,p_variant) returning * into c;
 return to_jsonb(c);
end$$;

create function public.rewards_most_wanted_close_partner(p_contract uuid,p_cancel boolean,p_actor text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare c public.rewards_most_wanted_contracts; paid bigint; refund bigint;
begin
 select * into c from public.rewards_most_wanted_contracts where id=p_contract and max_winners is not null for update;
 if not found then raise exception 'invalid_contract';end if;
 if c.settled_at is not null then return c.refunded_coins;end if;
 select count(*) into paid from public.rewards_most_wanted_receipts where contract_id=c.id;
 refund:=greatest(0,c.reserved_coins-paid*c.unit_cost);
 if refund>0 then insert into public.rewards_streamer_live_ledger(broadcaster_id,amount,kind,request_id,actor) values(c.broadcaster,refund,'refund',c.id,p_actor);end if;
 update public.rewards_most_wanted_contracts set settled_at=clock_timestamp(),refunded_coins=refund,cancelled_at=case when p_cancel then clock_timestamp() else null end where id=c.id;
 return refund;
end$$;

create function public.rewards_most_wanted_partner_stop(p_actor text,p_contract uuid) returns bigint
language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_streamers where is_primary and twitch_broadcaster_id=p_actor) or not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'owner_required';end if;
 perform pg_advisory_xact_lock(hashtextextended('rewards_most_wanted_settle',0));
 return public.rewards_most_wanted_close_partner(p_contract,true,p_actor);
end$$;

create or replace function public.rewards_most_wanted_settle() returns integer language plpgsql security invoker set search_path='' as $$
declare c public.rewards_most_wanted_contracts; u record; win uuid; n int:=0; batch int; slots int; today date:=(clock_timestamp() at time zone 'Europe/Moscow')::date;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('rewards_most_wanted_settle',0)) then return 0;end if;
 for c in select * from public.rewards_most_wanted_contracts where starts_on<=today and settled_at is null order by starts_on,id for update loop
  batch:=0;slots:=500;
  if c.max_winners is not null then select greatest(0,c.max_winners-count(*))::int into slots from public.rewards_most_wanted_receipts where contract_id=c.id;end if;
  -- The metrics are daily aggregates. Completion is confirmed in each settlement pass;
  -- simultaneous confirmations use a stable per-contract tie order, not a client request race.
  for u in select m.user_id from public.rewards_most_wanted_metrics(c.id,null) m join public.rewards_users p on p.id=m.user_id where not coalesce(p.banned,false) and not coalesce(p.participation_restricted,false) and p.twitch_user_id<>c.broadcaster
   and not exists(select 1 from public.rewards_most_wanted_receipts r where r.contract_id=c.id and r.user_id=m.user_id)
   and not exists(select 1 from jsonb_array_elements(c.tasks) t where coalesce((m.metrics->>(t->>'id'))::bigint,0)<(t->>'target')::bigint)
   order by case when c.max_winners is null then m.user_id::text else md5(c.id::text||m.user_id::text) end limit slots loop
   batch:=batch+1;
   perform 1 from public.rewards_users p where p.id=u.user_id and not coalesce(p.banned,false) and not coalesce(p.participation_restricted,false) for update;
   if not found then continue;end if;
   insert into public.rewards_wins(user_id,prize_id,won_at,delivery_status,choice_status,source_type) values(u.user_id,c.prize_id,clock_timestamp(),'awaiting_choice','awaiting_choice','most_wanted') returning id into win;
   insert into public.rewards_most_wanted_receipts(contract_id,user_id,win_id) values(c.id,u.user_id,win);n:=n+1;
  end loop;
  if c.max_winners is not null then
   if (select count(*) from public.rewards_most_wanted_receipts where contract_id=c.id)>=c.max_winners or c.ends_on<today-1 then perform public.rewards_most_wanted_close_partner(c.id,false,'system');end if;
  elsif c.ends_on<today-1 and batch<500 then update public.rewards_most_wanted_contracts set settled_at=clock_timestamp() where id=c.id;end if;
 end loop;return n;
end$$;

revoke all on function public.rewards_most_wanted_partner_publish(text,uuid,date,date,uuid,uuid,int,int,jsonb),public.rewards_most_wanted_close_partner(uuid,boolean,text),public.rewards_most_wanted_partner_stop(text,uuid) from public,anon,authenticated;
grant execute on function public.rewards_most_wanted_partner_publish(text,uuid,date,date,uuid,uuid,int,int,jsonb),public.rewards_most_wanted_close_partner(uuid,boolean,text),public.rewards_most_wanted_partner_stop(text,uuid) to service_role;
create or replace function public.rewards_most_wanted_publish(p_owner text,p_end date,p_revision integer) returns integer
language plpgsql security invoker set search_path='' as $$
declare d jsonb; rev int; lo date; c jsonb; t jsonb; prize uuid; today date:=(clock_timestamp() at time zone 'Europe/Moscow')::date; n int:=0;
begin
 if not exists(select 1 from public.rewards_streamers where is_primary and twitch_broadcaster_id=p_owner) or p_end is null or p_end<today then raise exception 'invalid_publication';end if;
 perform pg_advisory_xact_lock(hashtextextended('rewards_most_wanted_publish',0));
 select state,revision into d,rev from public.rewards_s2_test_profiles where actor='most-wanted:'||p_owner||':end:'||p_end::text and sample=1 for share;
 if d is null and extract(isodow from p_end)=7 then select state,revision into d,rev from public.rewards_s2_test_profiles where actor='most-wanted:'||p_owner||':'||(p_end-6)::text and sample=1 for share;end if;
 if d is null or rev is distinct from p_revision or jsonb_typeof(d->'contracts') is distinct from 'array' or jsonb_array_length(d->'contracts') not between 1 and 2 then raise exception 'invalid_draft';end if;
 lo:=coalesce((d->>'start')::date,p_end-6);
 if p_end-lo not between 0 and 6 then raise exception 'invalid_period';end if;
 for c in select value from jsonb_array_elements(d->'contracts') loop
  if exists(select 1 from public.rewards_most_wanted_contracts where broadcaster=c->>'broadcaster' and starts_on<=p_end and ends_on>=lo) then raise exception 'period_already_published';end if;
  if c->>'broadcaster' !~ '^[0-9]{1,30}$' or jsonb_typeof(c->'tasks') is distinct from 'array' or jsonb_array_length(c->'tasks') not between 1 and 10 then raise exception 'invalid_contract';end if;
  if (select count(distinct value->>'id') from jsonb_array_elements(c->'tasks'))<>jsonb_array_length(c->'tasks') then raise exception 'invalid_tasks';end if;
  for t in select value from jsonb_array_elements(c->'tasks') loop
   if coalesce(t->>'id','') not in ('watch','chat','streams','boss','drops','bonus','xp','word','mine','defuse') or coalesce(t->>'target','') !~ '^[1-9][0-9]{0,7}$' or (t->>'target')::int>10000000 then raise exception 'invalid_task';end if;
  end loop;
  if not exists(select 1 from public.rewards_streamers where is_primary and twitch_broadcaster_id=c->>'broadcaster') and not exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=c->>'broadcaster' and status='approved') then raise exception 'invalid_streamer';end if;
  -- A private replenishable copy keeps the reward and value stable and does not consume shop stock.
  insert into public.rewards_prizes(name,image_url,status,unlimited,draw_weight,sell_price_coins)
   select name,image_url,'disabled',true,1,sell_price_coins from public.rewards_prizes where id=(c->>'prizeId')::uuid and sell_price_coins>0 returning id into prize;
  if prize is null then raise exception 'invalid_prize';end if;
  insert into public.rewards_most_wanted_contracts(broadcaster,starts_on,ends_on,prize_id,tasks) values(c->>'broadcaster',lo,p_end,prize,c->'tasks');n:=n+1;
 end loop;
 return n;
end $$;
notify pgrst,'reload schema';
