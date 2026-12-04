-- Immutable published contracts and transactional, once-per-player delivery.
create table public.rewards_most_wanted_contracts(
 id uuid primary key default gen_random_uuid(),broadcaster text not null,starts_on date not null,ends_on date not null,
 prize_id uuid not null references public.rewards_prizes(id),tasks jsonb not null,
 published_at timestamptz not null default clock_timestamp(),settled_at timestamptz,unique(ends_on,broadcaster),
 check(ends_on-starts_on between 0 and 6),check(jsonb_typeof(tasks)='array' and jsonb_array_length(tasks) between 1 and 10)
);
create table public.rewards_most_wanted_receipts(
 contract_id uuid not null references public.rewards_most_wanted_contracts(id),user_id uuid not null references public.rewards_users(id),
 win_id uuid not null unique references public.rewards_wins(id),awarded_at timestamptz not null default clock_timestamp(),primary key(contract_id,user_id)
);
alter table public.rewards_most_wanted_contracts enable row level security;
alter table public.rewards_most_wanted_receipts enable row level security;
revoke all on public.rewards_most_wanted_contracts,public.rewards_most_wanted_receipts from public,anon,authenticated;
grant select,insert on public.rewards_most_wanted_contracts,public.rewards_most_wanted_receipts to service_role;
grant update(settled_at) on public.rewards_most_wanted_contracts to service_role;

create function public.rewards_most_wanted_publish(p_owner text,p_end date,p_revision integer) returns integer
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
 if exists(select 1 from public.rewards_most_wanted_contracts where starts_on<=p_end and ends_on>=lo) then raise exception 'period_already_published';end if;
 for c in select value from jsonb_array_elements(d->'contracts') loop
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

-- One set-based aggregation for both the player's view and the offline settlement worker.
create function public.rewards_most_wanted_metrics(p_contract uuid,p_user uuid default null)
returns table(user_id uuid,metrics jsonb) language sql stable security invoker set search_path='' as $$
with c as (select w.*,w.starts_on::timestamp at time zone 'Europe/Moscow' as lo,(w.ends_on+1)::timestamp at time zone 'Europe/Moscow' as hi,
 exists(select 1 from public.rewards_streamers s where s.is_primary and s.twitch_broadcaster_id=w.broadcaster) as main from public.rewards_most_wanted_contracts w where w.id=p_contract),
 selected as (select value->>'id' id from c cross join lateral jsonb_array_elements(c.tasks)),
 live as (select d.user_id,sum(d.seconds)/60 as watch,sum(d.messages) as chat from c join public.rewards_live_economy_daily d on d.broadcaster=c.broadcaster and d.day between c.starts_on and c.ends_on where (p_user is null or d.user_id=p_user) and exists(select 1 from selected where id in('watch','chat')) group by d.user_id),
 raw as (
 select user_id,'watch' k, floor(watch)::bigint n from live where exists(select 1 from selected where id='watch') union all
 select user_id,'chat',chat::bigint from live where exists(select 1 from selected where id='chat') union all
 select v.user_id,'streams',count(distinct v.stream_id) from c join public.rewards_s2_stream_visits v on v.broadcaster=c.broadcaster and v.day between c.starts_on and c.ends_on where (p_user is null or v.user_id=p_user) and exists(select 1 from selected where id='streams') and exists(select 1 from public.rewards_s2_stream_tracking where id and started_at<=c.lo) group by v.user_id union all
 select h.user_id,'boss',count(*) from c join public.rewards_boss_hits h on c.main and h.created_at>=c.lo and h.created_at<c.hi where h.source='free' and h.confirmed and not h.rejected and (p_user is null or h.user_id=p_user) and exists(select 1 from selected where id='boss') group by h.user_id union all
 select h.user_id,'boss',count(*) from c join public.rewards_partner_boss_runs b on not c.main and b.broadcaster_id=c.broadcaster join public.rewards_partner_boss_hits h on h.run_id=b.id and h.created_at>=c.lo and h.created_at<c.hi where h.source='free' and h.confirmed and not h.rejected and (p_user is null or h.user_id=p_user) and exists(select 1 from selected where id='boss') group by h.user_id union all
 select w.user_id,'drops',count(*) from c join public.rewards_wins w on c.main and w.won_at>=c.lo and w.won_at<c.hi join public.rewards_rounds r on r.id=w.round_id left join public.rewards_streamers s on s.id=r.streamer_id where (r.streamer_id is null or s.twitch_broadcaster_id=c.broadcaster) and (p_user is null or w.user_id=p_user) and exists(select 1 from selected where id='drops') group by w.user_id union all
 select w.user_id,'drops',count(*) from c join public.rewards_streamer_live_awards w on not c.main and w.broadcaster_id=c.broadcaster and w.round_id is not null and w.created_at>=c.lo and w.created_at<c.hi where (p_user is null or w.user_id=p_user) and exists(select 1 from selected where id='drops') group by w.user_id union all
 select b.user_id,'bonus',count(*) from c join public.rewards_bonus_claims b on b.claimed_at>=c.lo and b.claimed_at<c.hi where (p_user is null or b.user_id=p_user) and exists(select 1 from selected where id='bonus') group by b.user_id union all
 select x.user_id,'xp',sum(x.amount)::bigint from c join public.rewards_xp_history x on x.created_at>=c.lo and x.created_at<c.hi where x.amount>0 and x.source_type<>'admin_adjustment' and (p_user is null or x.user_id=p_user) and exists(select 1 from selected where id='xp') group by x.user_id union all
 select w.user_id,'word',count(*) from c join public.rewards_wordly_games w on w.game_day between c.starts_on and c.ends_on where w.answer=any(w.guesses) and (p_user is null or w.user_id=p_user) and exists(select 1 from selected where id='word') group by w.user_id union all
 select m.user_id,'mine',count(*) from c join public.rewards_ms_games m on m.finished_at>=c.lo and m.finished_at<c.hi where m.status='won' and m.difficulty='easy' and (p_user is null or m.user_id=p_user) and exists(select 1 from selected where id='mine') group by m.user_id union all
 select d.user_id,'defuse',count(*) from c join public.rewards_defuse_games d on d.finished_at>=c.lo and d.finished_at<c.hi where d.status='won' and d.difficulty='rookie' and (p_user is null or d.user_id=p_user) and exists(select 1 from selected where id='defuse') group by d.user_id
 ) select raw.user_id,jsonb_object_agg(raw.k,raw.n) from raw where raw.user_id is not null group by raw.user_id;
$$;

create function public.rewards_most_wanted_settle() returns integer language plpgsql security invoker set search_path='' as $$
declare c public.rewards_most_wanted_contracts; u record; win uuid; n int:=0; batch int; today date:=(clock_timestamp() at time zone 'Europe/Moscow')::date;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('rewards_most_wanted_settle',0)) then return 0;end if;
 for c in select * from public.rewards_most_wanted_contracts where starts_on<=today and settled_at is null order by starts_on,id loop
  batch:=0;
  for u in select m.user_id from public.rewards_most_wanted_metrics(c.id,null) m join public.rewards_users p on p.id=m.user_id where not coalesce(p.banned,false) and not coalesce(p.participation_restricted,false) and p.twitch_user_id<>c.broadcaster
   and not exists(select 1 from public.rewards_most_wanted_receipts r where r.contract_id=c.id and r.user_id=m.user_id)
   and not exists(select 1 from jsonb_array_elements(c.tasks) t where coalesce((m.metrics->>(t->>'id'))::bigint,0)<(t->>'target')::bigint) order by m.user_id limit 500 loop
   batch:=batch+1;
   -- Recheck eligibility while locking the user; receipt and inventory win commit together.
   perform 1 from public.rewards_users p where p.id=u.user_id and not coalesce(p.banned,false) and not coalesce(p.participation_restricted,false) for update;
   if not found then continue;end if;
   insert into public.rewards_wins(user_id,prize_id,won_at,delivery_status,choice_status,source_type) values(u.user_id,c.prize_id,clock_timestamp(),'awaiting_choice','awaiting_choice','most_wanted') returning id into win;
   insert into public.rewards_most_wanted_receipts(contract_id,user_id,win_id) values(c.id,u.user_id,win);n:=n+1;
  end loop;
  if c.ends_on<today-1 and batch<500 then update public.rewards_most_wanted_contracts set settled_at=clock_timestamp() where id=c.id;end if;
 end loop;return n;
end $$;
revoke all on function public.rewards_most_wanted_publish(text,date,integer),public.rewards_most_wanted_metrics(uuid,uuid),public.rewards_most_wanted_settle() from public,anon,authenticated;
grant execute on function public.rewards_most_wanted_publish(text,date,integer),public.rewards_most_wanted_metrics(uuid,uuid),public.rewards_most_wanted_settle() to service_role;

-- Publish the owner's latest *currently running* saved contract, not future or expired drafts.
do $$declare owner_id text; d record; today date:=(clock_timestamp() at time zone 'Europe/Moscow')::date;begin
 select twitch_broadcaster_id into owner_id from public.rewards_streamers where is_primary limit 1;
 if owner_id is not null then
  select p.revision,case when p.actor like '%:end:%' then right(p.actor,10)::date else right(p.actor,10)::date+6 end end_date into d
  from public.rewards_s2_test_profiles p where p.sample=1 and (p.actor like 'most-wanted:'||owner_id||':end:%' or p.actor like 'most-wanted:'||owner_id||':____-__-__')
   and jsonb_typeof(p.state->'contracts')='array' and jsonb_array_length(p.state->'contracts') between 1 and 2
   and coalesce((p.state->>'start')::date,right(p.actor,10)::date)<=today
   and (case when p.actor like '%:end:%' then right(p.actor,10)::date else right(p.actor,10)::date+6 end)>=today order by p.updated_at desc limit 1;
  if found then perform public.rewards_most_wanted_publish(owner_id,d.end_date,d.revision);end if;
 end if;
end $$;
notify pgrst,'reload schema';
