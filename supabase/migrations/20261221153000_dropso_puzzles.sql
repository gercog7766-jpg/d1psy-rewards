-- Run atomically. Game state and solutions are private to the application server.
create table public.dropso_puzzles(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.rewards_users(id),
 kind text not null check(kind in ('tiles','sudoku')),revision int not null default 0,
 board jsonb not null,started timestamptz not null default clock_timestamp(),finished timestamptz,
 qualified timestamptz,score bigint not null default 0,peak int not null default 0,level int not null default 0,
 elapsed int, active boolean not null default true
);
create unique index dropso_puzzle_current on public.dropso_puzzles(user_id,kind) where active;
create index dropso_puzzle_progress on public.dropso_puzzles(user_id,qualified) where qualified is not null;
create index dropso_puzzle_week on public.dropso_puzzles(kind,started) where score>0;
create index dropso_sudoku_week on public.dropso_puzzles(level,finished) where elapsed is not null;
create table public.dropso_puzzle_awards(
 user_id uuid references public.rewards_users(id),day date, milestone int check(milestone in (2048,4096)),
 game uuid not null references public.dropso_puzzles(id),primary key(user_id,day,milestone)
);
create table public.dropso_puzzle_frames(
 user_id uuid primary key references public.rewards_users(id),equipped int not null default 0 check(equipped in(0,2048,4096))
);
alter table public.dropso_puzzles enable row level security;
alter table public.dropso_puzzle_awards enable row level security;
alter table public.dropso_puzzle_frames enable row level security;
revoke all on public.dropso_puzzles,public.dropso_puzzle_awards,public.dropso_puzzle_frames from public,anon,authenticated;
grant select,insert,update on public.dropso_puzzles,public.dropso_puzzle_frames to service_role;
grant select,insert on public.dropso_puzzle_awards to service_role;

-- Preserve the existing clan task identity, completed awards and this week's contributions.
update public.rewards_clan_task_templates set label='Решить судоку' where source='checkers';
update public.rewards_clan_tasks set label='Решить судоку' where source='checkers' and period>=public.rewards_clan_period(clock_timestamp());
drop trigger if exists rewards_clan_checkers on public.rewards_checkers_rooms;
insert into public.rewards_clan_task_templates(source,label,target,cxp) values('tiles','Собрать 256 в разных партиях «2048»',20,60);
insert into public.rewards_clan_tasks(period,source,label,target,cxp,scaled)
 select public.rewards_clan_period(clock_timestamp()),source,label,target,cxp,true from public.rewards_clan_task_templates where source='tiles' on conflict do nothing;

create function public.dropso_puzzle_action(p_actor text,p_kind text,p_action text,p_data jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public as $$
declare u uuid; g public.dropso_puzzles; stamp timestamptz; today date; wk timestamptz;
 b jsonb; m int; earned int:=0; previous int; qualifying boolean; leaders jsonb;
begin
 if p_kind not in ('tiles','sudoku') then raise exception 'invalid_game';end if;
 select id into u from rewards_users where twitch_user_id=p_actor and not coalesce(banned,false)
 and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'unavailable';end if;
 stamp:=clock_timestamp(); today:=(stamp at time zone 'Europe/Moscow')::date;
 wk:=date_trunc('week',stamp at time zone 'Europe/Moscow') at time zone 'Europe/Moscow';
 select * into g from dropso_puzzles where user_id=u and kind=p_kind and active for update;
 if p_action='start' then
  if g.id is distinct from (p_data->>'id')::uuid or g.revision is distinct from (p_data->>'revision')::int then raise exception 'stale';end if;
  if g.id is not null and stamp<g.started+interval '2 seconds' then raise exception 'slow_down';end if;
  update dropso_puzzles set active=false where id=g.id;
  b:=p_data->'board';
  insert into dropso_puzzles(user_id,kind,board,started,level,peak)
   values(u,p_kind,b,stamp,coalesce((b->>'level')::int,0),coalesce((b->>'peak')::int,0)) returning * into g;
 elsif p_action='move' then
  if g.id is null or g.finished is not null or g.id is distinct from (p_data->>'id')::uuid or g.revision is distinct from (p_data->>'revision')::int then raise exception 'stale';end if;
  b:=p_data->'board';previous:=g.peak;
  qualifying:=g.qualified is null and case when p_kind='tiles' then (b->>'peak')::int>=256 else (b->>'done')::boolean end;
  update dropso_puzzles set revision=revision+1,board=b,score=coalesce((b->>'score')::bigint,0),peak=coalesce((b->>'peak')::int,0),
   finished=case when (b->>'done')::boolean then stamp end,
   qualified=case when qualifying then stamp else qualified end,
   elapsed=case when p_kind='sudoku' and (b->>'done')::boolean then least(2147483647,ceil(extract(epoch from stamp-g.started)*1000))::int end
   where id=g.id returning * into g;
  if qualifying then
   perform public.rewards_clan_record(case when p_kind='tiles' then 'tiles' else 'checkers' end,g.id::text,u,1,stamp,null);
  end if;
  if p_kind='tiles' then
   foreach m in array array[2048,4096] loop
    if previous<m and g.peak>=m then
     insert into dropso_puzzle_awards values(u,today,m,g.id) on conflict do nothing;
     if found then
      insert into rewards_coin_transactions(user_id,amount,transaction_type,note)
       values(u,5,'adjustment','2048 · плитка '||m||' · '||today);
      earned:=earned+5;
     end if;
    end if;
   end loop;
  end if;
 elsif p_action='frame' then
  m:=(p_data->>'frame')::int;
  if m<>0 and not exists(select from dropso_puzzle_awards where user_id=u and milestone=m) then raise exception 'locked';end if;
  insert into dropso_puzzle_frames values(u,m) on conflict(user_id) do update set equipped=excluded.equipped;
 elsif p_action='leaders' then
  if p_kind='tiles' then
   select coalesce(jsonb_agg(x),'[]') into leaders from (
    select coalesce(a.twitch_display_name,a.twitch_login) nick,max(p.score) best,sum(p.score) total,max(p.peak) peak
    from dropso_puzzles p join rewards_users a on a.id=p.user_id where p.kind='tiles' and p.started>=wk and p.score>0 and not coalesce(a.banned,false)
    group by a.id order by max(p.score) desc,sum(p.score) desc,max(p.peak) desc,a.id limit 20)x;
  else
   select coalesce(jsonb_agg(x),'[]') into leaders from (
    select coalesce(a.twitch_display_name,a.twitch_login) nick,min(p.elapsed) ms
    from dropso_puzzles p join rewards_users a on a.id=p.user_id where p.kind='sudoku' and p.finished>=wk and p.started>=wk
    and p.level=(p_data->>'level')::int and p.elapsed is not null and not coalesce(a.banned,false)
    group by a.id order by min(p.elapsed),a.id limit 20)x;
  end if;
  return leaders;
 elsif p_action<>'state' then raise exception 'invalid_action';end if;
 return jsonb_build_object('id',g.id,'revision',g.revision,'board',g.board,'started',g.started,'now',stamp,'elapsed',g.elapsed,'earned',earned,
 'today',(select coalesce(jsonb_agg(milestone),'[]') from dropso_puzzle_awards where user_id=u and day=today),
 'unlocked',(select coalesce(jsonb_agg(distinct milestone),'[]') from dropso_puzzle_awards where user_id=u),
 'frame',coalesce((select equipped from dropso_puzzle_frames where user_id=u),0));
end $$;
create function public.dropso_puzzle_styles(p_logins text[]) returns table(login text,frame int)
language sql stable set search_path=pg_catalog,public as $$
 select a.twitch_login::text,f.equipped from public.dropso_puzzle_frames f join public.rewards_users a on a.id=f.user_id
 where a.twitch_login=any(p_logins) and f.equipped>0
$$;
revoke all on function public.dropso_puzzle_action(text,text,text,jsonb),public.dropso_puzzle_styles(text[]) from public,anon,authenticated;
grant execute on function public.dropso_puzzle_action(text,text,text,jsonb),public.dropso_puzzle_styles(text[]) to service_role;
notify pgrst,'reload schema';