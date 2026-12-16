-- Dynamic clan tasks start Monday 2026-12-21 (Europe/Moscow).
-- Global task rows continue to be immutable weekly snapshots; target is the
-- five-member baseline. Historic rows retain their original fixed targets.
-- This migration also subsumes the previous Red Button retirement, so it
-- can safely be applied on a VPS that has not run that migration yet.
do $setup$
declare current_period date:=public.rewards_clan_period(clock_timestamp());
begin
 perform pg_advisory_xact_lock(827392105::bigint);
 delete from public.rewards_clan_task_templates where source='red';
 if not exists(select 1 from pg_attribute where attrelid='public.rewards_clan_tasks'::regclass and attname='scaled' and not attisdropped) then
  -- Freeze the current week's legacy templates before changing future goals.
  if current_period<date '2026-12-21' then
   insert into public.rewards_clan_tasks(period,source,label,target,cxp)
   select current_period,source,label,target,cxp from public.rewards_clan_task_templates on conflict do nothing;
  end if;
  alter table public.rewards_clan_tasks add column scaled boolean not null default false;
  update public.rewards_clan_task_templates set target=case source
   when 'vault' then 175 when 'defuse' then 40 when 'ms' then 30
   when 'daily' then 30 when 'promo' then 30 when 'deposit' then 1250
   else target end
  where source in('vault','defuse','ms','daily','promo','deposit');
 end if;
end
$setup$;
drop trigger if exists rewards_clan_red on public.rewards_red_button_rounds;

-- Membership history is the immutable Monday snapshot: leaving later does
-- not reduce the target, and joining later does not add eligible progress.
create or replace function public.rewards_clan_week_size(p_clan uuid,p_period date)
returns int language sql stable set search_path='' as $$
 select greatest(5,count(distinct m.user_id))::int
 from public.rewards_clan_members m
 where m.clan_id=p_clan and m.joined_at<=(p_period::timestamp at time zone 'Europe/Moscow')
 and (m.left_at is null or m.left_at>(p_period::timestamp at time zone 'Europe/Moscow'))
$$;

create or replace function public.rewards_clan_task_member(p_clan uuid,p_user uuid,p_period date,p_scaled boolean)
returns boolean language sql stable set search_path='' as $$
 select not p_scaled or exists(select 1 from public.rewards_clan_members m
 where m.clan_id=p_clan and m.user_id=p_user and m.joined_at<=(p_period::timestamp at time zone 'Europe/Moscow')
 and (m.left_at is null or m.left_at>(p_period::timestamp at time zone 'Europe/Moscow')))
$$;

create or replace function public.rewards_clan_task_goal(p_clan uuid,p_period date,p_base int,p_scaled boolean)
returns int language sql stable set search_path='' as $$
 select case when p_scaled then ceil(p_base::numeric*public.rewards_clan_week_size(p_clan,p_period)/5)::int else p_base end
$$;

create or replace function public.rewards_clan_materialize_tasks(p_period date)
returns void language sql set search_path='' as $$
 insert into public.rewards_clan_tasks(period,source,label,target,cxp,scaled)
 select p_period,source,label,target,cxp,p_period>=date '2026-12-21'
 from public.rewards_clan_task_templates where source<>'red' on conflict do nothing
$$;

-- A single authoritative read for both members and the owner inspection.
-- There is deliberately no per-player quota; all eligible receipts add to
-- the common clan objective. Already-awarded tasks remain done.
create or replace function public.rewards_clan_task_status(p_clan uuid,p_period date)
returns table(source text,label text,target int,cxp int,"cpRate" int,progress bigint,done boolean)
language sql stable set search_path='' as $$
 select t.source,t.label,public.rewards_clan_task_goal(p_clan,t.period,t.target,t.scaled),t.cxp,public.rewards_clan_cp_rate(t.source),
 coalesce((select sum(e.amount) from public.rewards_clan_events e where e.clan_id=p_clan and e.source=t.source
 and public.rewards_clan_period(e.occurred_at)=t.period and public.rewards_clan_task_member(e.clan_id,e.user_id,t.period,t.scaled)),0),
 exists(select 1 from public.rewards_clan_task_awards a where a.clan_id=p_clan and a.period=t.period and a.source=t.source)
 from public.rewards_clan_tasks t where t.period=p_period and t.source<>'red'
 order by t.source
$$;
revoke all on function public.rewards_clan_week_size(uuid,date),public.rewards_clan_task_member(uuid,uuid,date,boolean),public.rewards_clan_task_goal(uuid,date,int,boolean),public.rewards_clan_materialize_tasks(date),public.rewards_clan_task_status(uuid,date) from public,anon,authenticated;
grant execute on function public.rewards_clan_week_size(uuid,date),public.rewards_clan_task_member(uuid,uuid,date,boolean),public.rewards_clan_task_goal(uuid,date,int,boolean),public.rewards_clan_materialize_tasks(date),public.rewards_clan_task_status(uuid,date) to service_role;

-- Seasonal base points and over-target CP use the exact same threshold and
-- qualifying receipts as CXP, while all legacy weeks keep the old rules.
create or replace function public.rewards_clan_cp_scores(p_start date,p_until timestamptz,p_clan uuid default null)
returns table(clan_id uuid,base_cp bigint,bonus_cp bigint,cp bigint,last_at timestamptz)
language sql stable set search_path='' as $$
with bounds as (select p_start::timestamp at time zone 'Europe/Moscow' lo,least(p_until,public.rewards_clan_season_end(p_start)::timestamp at time zone 'Europe/Moscow') hi),
base_receipts as (select a.clan_id,a.cxp,coalesce((select min(x.received_at) from (select e.received_at,sum(e.amount) over(order by e.received_at,e.event_key rows unbounded preceding) total from public.rewards_clan_events e where e.clan_id=a.clan_id and e.source=a.source and e.occurred_at>=a.period::timestamp at time zone 'Europe/Moscow' and e.occurred_at<(case when a.period=date '2026-11-20' then date '2026-11-30' else a.period+7 end)::timestamp at time zone 'Europe/Moscow' and e.received_at<=a.awarded_at and public.rewards_clan_task_member(e.clan_id,e.user_id,a.period,t.scaled))x where x.total>=public.rewards_clan_task_goal(a.clan_id,a.period,t.target,t.scaled)),a.awarded_at) completed_at
 from public.rewards_clan_task_awards a join public.rewards_clan_tasks t on t.period=a.period and t.source=a.source cross join bounds b where a.awarded_at>=b.lo and a.period<(b.hi at time zone 'Europe/Moscow')::date+1 and (p_clan is null or a.clan_id=p_clan)),
base as (select a.clan_id,sum(a.cxp)::bigint points,max(a.completed_at) latest from base_receipts a cross join bounds b where a.completed_at>=b.lo and a.completed_at<b.hi group by a.clan_id),
relevant as (select distinct e.clan_id,e.source,public.rewards_clan_period(e.occurred_at) period from public.rewards_clan_events e cross join bounds b where e.received_at>=b.lo and e.received_at<b.hi and public.rewards_clan_cp_rate(e.source)>0 and (p_clan is null or e.clan_id=p_clan)),
periods as (select distinct r.clan_id,r.period,r.period::timestamp at time zone 'Europe/Moscow' lo,(case when r.period=date '2026-11-20' then date '2026-11-30' else r.period+7 end)::timestamp at time zone 'Europe/Moscow' hi from relevant r),
roster as (select p.clan_id,p.period,case when exists(select 1 from public.rewards_clan_tasks t where t.period=p.period and t.scaled) then public.rewards_clan_week_size(p.clan_id,p.period)::numeric else greatest(5,count(distinct m.user_id))::numeric end size from periods p cross join bounds b left join public.rewards_clan_members m on m.clan_id=p.clan_id and m.joined_at<least(p.hi,b.hi) and (m.left_at is null or m.left_at>p.lo) group by p.clan_id,p.period),
running as (select e.clan_id,r.period,e.source,e.event_key,e.amount,e.received_at,public.rewards_clan_task_goal(e.clan_id,r.period,t.target,t.scaled) target,public.rewards_clan_cp_rate(e.source) rate,sum(e.amount) over(partition by e.clan_id,r.period,e.source order by e.received_at,e.event_key rows unbounded preceding) total
 from relevant r join periods p on p.clan_id=r.clan_id and p.period=r.period join public.rewards_clan_tasks t on t.period=r.period and t.source=r.source join public.rewards_clan_events e on e.clan_id=r.clan_id and e.source=r.source and e.occurred_at>=p.lo and e.occurred_at<p.hi cross join bounds b where e.received_at<b.hi and public.rewards_clan_task_member(e.clan_id,e.user_id,r.period,t.scaled)),
extras as (select r.clan_id,r.period,r.source,r.event_key,r.received_at,(greatest(0,r.total-r.target)-greatest(0,r.total-r.amount-r.target))*r.rate raw from running r cross join bounds b where r.received_at>=b.lo and r.total>r.target),
weighted as (select e.*,f.size,sum(e.raw) over(partition by e.clan_id,e.period order by e.received_at,e.source,e.event_key rows unbounded preceding) total from extras e join roster f on f.clan_id=e.clan_id and f.period=e.period),
weekly as (select w.clan_id,w.period,max(floor(w.total*5/w.size))::bigint points,max(w.received_at) filter(where floor(w.total*5/w.size)>floor((w.total-w.raw)*5/w.size)) latest from weighted w group by w.clan_id,w.period),
bonus as (select w.clan_id,sum(w.points)::bigint points,max(w.latest) latest from weekly w group by w.clan_id),
stream as (select a.clan_id,count(*)::bigint points,max(a.awarded_at) latest from public.rewards_clan_chat_cp_awards a cross join bounds b where a.season_start=p_start and a.awarded_at>=b.lo and a.awarded_at<b.hi and (p_clan is null or a.clan_id=p_clan) group by a.clan_id)
select c.id,coalesce(b.points,0),coalesce(x.points,0),coalesce(b.points,0)+coalesce(x.points,0)+coalesce(s.points,0),greatest(b.latest,x.latest,s.latest)
from public.rewards_clans c left join base b on b.clan_id=c.id left join bonus x on x.clan_id=c.id left join stream s on s.clan_id=c.id where (p_clan is null or c.id=p_clan) and c.created_at<p_until;
$$;

create or replace function public.rewards_clan_tick() returns void language plpgsql set search_path='' as $$
declare t record; c record;l int;coins int; current_period date:=public.rewards_clan_period(clock_timestamp()); season date; season_end date;begin
 perform pg_advisory_xact_lock(827392105::bigint);
 perform public.rewards_clan_materialize_tasks(current_period);
 for t in select e.clan_id,ts.period,ts.source,ts.cxp from public.rewards_clan_events e join public.rewards_clan_tasks ts on ts.period=public.rewards_clan_period(e.occurred_at) and ts.source=e.source where public.rewards_clan_task_member(e.clan_id,e.user_id,ts.period,ts.scaled) and not exists(select 1 from public.rewards_clan_task_awards a where a.clan_id=e.clan_id and a.period=ts.period and a.source=ts.source) group by e.clan_id,ts.period,ts.source,ts.cxp,ts.target,ts.scaled having sum(e.amount)>=public.rewards_clan_task_goal(e.clan_id,ts.period,ts.target,ts.scaled) loop
 insert into public.rewards_clan_task_awards(clan_id,period,source,cxp) values(t.clan_id,t.period,t.source,t.cxp) on conflict do nothing;
 if found then update public.rewards_clans set cxp=cxp+t.cxp where id=t.clan_id;end if;
 end loop;
 for c in select id,cxp from public.rewards_clans loop
 for l in 2..public.rewards_clan_level(c.cxp) loop
 insert into public.rewards_clan_levels values(c.id,l) on conflict do nothing;
 if found then coins:=case l when 4 then 50 when 8 then 50 when 13 then 75 when 19 then 100 when 25 then 125 when 32 then 150 when 41 then 200 when 48 then 250 when 54 then 300 when 61 then 350 else 0 end;
 if coins>0 then update public.rewards_clans set treasury=treasury+coins where id=c.id;insert into public.rewards_clan_ledger(clan_id,amount,kind) values(c.id,coins,'level');end if;end if;
 end loop;end loop;
 -- Freeze the finalized seasonal CP podium; prize distribution remains deferred.
 season:=date '2026-11-20';
 loop
 season_end:=public.rewards_clan_season_end(season);
 exit when clock_timestamp()<(season_end::timestamp at time zone 'Europe/Moscow')+interval '2 minutes';
 insert into public.rewards_clan_cp_seasons(season_start,season_end) values(season,season_end) on conflict do nothing;
 if found then
  insert into public.rewards_clan_season_results(season_start,clan_id,name,rank,score,prize,base_cp,bonus_cp,stream_cp)
  select season,r.id,r.name,r.rank::int,r.score,case r.rank when 1 then 1500 when 2 then 750 when 3 then 250 end,r.base_cp,r.bonus_cp,r.score-r.base_cp-r.bonus_cp
  from public.rewards_clan_cp_rank(season,season_end::timestamp at time zone 'Europe/Moscow') r where r.rank<=3 and r.score>0 on conflict do nothing;
 end if;
 season:=season_end;end loop;
end $$;

-- Patch only the task projection of the current RPC, leaving membership,
-- shop, owner visit and hidden standings behavior untouched.
do $api$
declare
 definition text;
 legacy_clause constant text := $legacy$'tasks',(select coalesce(jsonb_agg(jsonb_build_object('source',t.source,'label',t.label,'target',t.target,'cxp',t.cxp,'cpRate',public.rewards_clan_cp_rate(t.source),'progress',coalesce((select sum(e.amount) from public.rewards_clan_events e where e.clan_id=c.id and e.source=t.source and public.rewards_clan_period(e.occurred_at)=p),0),'done',exists(select 1 from public.rewards_clan_task_awards a where a.clan_id=c.id and a.period=p and a.source=t.source))),'[]') from public.rewards_clan_tasks t where t.period=p),$legacy$;
 retired_clause constant text := $retired$'tasks',(select coalesce(jsonb_agg(jsonb_build_object('source',t.source,'label',t.label,'target',t.target,'cxp',t.cxp,'cpRate',public.rewards_clan_cp_rate(t.source),'progress',coalesce((select sum(e.amount) from public.rewards_clan_events e where e.clan_id=c.id and e.source=t.source and public.rewards_clan_period(e.occurred_at)=p),0),'done',exists(select 1 from public.rewards_clan_task_awards a where a.clan_id=c.id and a.period=p and a.source=t.source))),'[]') from public.rewards_clan_tasks t where t.period=p and t.source<>'red'),$retired$;
 new_clause constant text := $new$'tasks',(select coalesce(jsonb_agg(to_jsonb(t) order by t.source),'[]') from public.rewards_clan_task_status(c.id,p) t),$new$;
begin
 definition:=pg_get_functiondef('public.rewards_clan_api(text,text,jsonb)'::regprocedure);
 if strpos(definition,new_clause)=0 then
  if strpos(definition,retired_clause)>0 then
   execute replace(definition,retired_clause,new_clause);
  elsif strpos(definition,legacy_clause)>0 then
   execute replace(definition,legacy_clause,new_clause);
  else
   raise exception 'unexpected_clan_api_definition';
  end if;
 end if;
end
$api$;
notify pgrst,'reload schema';
