-- Server assigns practice at start. The original reward window never slides on replays.
alter table public.rewards_ms_games add column practice boolean not null default false, add check(not practice or reward_transaction_id is null);
alter table public.rewards_defuse_games add column practice boolean not null default false, add check(not practice or reward_transaction_id is null);
alter table public.rewards_nr_games add column practice boolean not null default false, add column reward_after timestamptz, add check(not practice or (settlement_transaction_id is null and coalesce(paid_coins,0)=0));
create index rewards_nr_paid_start on public.rewards_nr_games(user_id,started_at desc) where not practice;

create or replace function public.rewards_ms_prepare(p_user uuid) returns void language plpgsql security invoker set search_path='' as $$
declare g public.rewards_ms_games;
begin
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 insert into public.rewards_ms_cycles(user_id) values(p_user) on conflict do nothing;
 select * into g from public.rewards_ms_games where user_id=p_user and status='playing' for update;
 if found and g.deadline_at<=clock_timestamp() then
  update public.rewards_ms_games set status='lost',timed_out=true,finished_at=g.deadline_at,version=version+1 where id=g.id;
  if not g.practice and g.attempt=3 then update public.rewards_ms_cycles set cooldown_until=g.deadline_at+interval '12 hours' where user_id=p_user and cycle_id=g.cycle_id;end if;
 end if;
 -- A late return does not extend either the game or the cooldown.
 update public.rewards_ms_cycles set cycle_id=gen_random_uuid(),attempts_used=0,cooldown_until=null where user_id=p_user and cooldown_until<=clock_timestamp() and not exists(select 1 from public.rewards_ms_games where user_id=p_user and status='playing');
end $$;
create or replace function public.rewards_ms_start(p_user uuid,p_id uuid,p_difficulty text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.rewards_ms_cycles;g public.rewards_ms_games;s public.rewards_ms_settings;
begin
 if p_id is null or p_difficulty is null or p_difficulty not in('easy','medium','hard') then raise exception 'invalid_request';end if;
 perform public.rewards_ms_prepare(p_user);
 select * into g from public.rewards_ms_games where id=p_id;
 if found then
  if g.user_id<>p_user or g.difficulty<>p_difficulty then raise exception 'request_conflict';end if;
  return public.rewards_ms_public(p_user);
 end if;
 select * into c from public.rewards_ms_cycles where user_id=p_user;

 if exists(select 1 from public.rewards_ms_games where user_id=p_user and cycle_id=c.cycle_id and status='playing') then return public.rewards_ms_public(p_user);end if;
 if c.cooldown_until is not null then
  update public.rewards_ms_cycles set cycle_id=gen_random_uuid() where user_id=p_user returning * into c;
  c.attempts_used:=0;
 elsif c.attempts_used>=3 then raise exception 'invalid_request';end if;
 select * into s from public.rewards_ms_settings where difficulty=p_difficulty;
 insert into public.rewards_ms_games(id,user_id,cycle_id,attempt,difficulty,mine_count,reward,width,height,time_seconds,practice) values(p_id,p_user,c.cycle_id,c.attempts_used+1,p_difficulty,s.mines,s.reward,s.width,s.height,s.time_seconds,c.cooldown_until is not null);
 update public.rewards_ms_cycles set attempts_used=attempts_used+1 where user_id=p_user and cooldown_until is null;
 return public.rewards_ms_public(p_user);
end $$;
create or replace function public.rewards_ms_public(p_user uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.rewards_ms_cycles;g public.rewards_ms_games;cells jsonb;levels jsonb;
begin
 select * into c from public.rewards_ms_cycles where user_id=p_user;
 select * into g from public.rewards_ms_games where user_id=p_user and cycle_id=c.cycle_id order by attempt desc limit 1;
 select jsonb_agg(jsonb_build_object('difficulty',difficulty,'mines',mines,'reward',reward,'timeLimitSeconds',time_seconds,'width',width,'height',height) order by reward) into levels from public.rewards_ms_settings;
 if g.id is not null then
  with opened as (select unnest(g.opened) i),flags as (select unnest(g.flags) i),mines as (select unnest(g.mines) i),
   counts as (select o.i,count(m.i)::int value from opened o cross join lateral unnest(public.rewards_ms_neighbors(o.i,g.width,g.height)) n(cell) left join mines m on m.i=n.cell group by o.i)
  select jsonb_agg(jsonb_build_object('index',grid.i,'open',o.i is not null,'flag',f.i is not null,
   'mine',g.status<>'playing' and m.i is not null,
   'value',case when o.i is not null then case when m.i is not null then -1 else coalesce(a.value,0) end end) order by grid.i) into cells
  from generate_series(0,g.width*g.height-1) grid(i) left join opened o on o.i=grid.i left join flags f on f.i=grid.i left join mines m on m.i=grid.i left join counts a on a.i=grid.i;
 end if;
 return jsonb_build_object('serverNow',clock_timestamp(),'attemptsLeft',case when c.cooldown_until is not null then 0 else 3-coalesce(c.attempts_used,0) end,
  'cooldownUntil',c.cooldown_until,'levels',levels,'game',case when g.id is null then null else jsonb_build_object(
  'id',g.id,'attempt',g.attempt,'difficulty',g.difficulty,'mineCount',g.mine_count,'practice',g.practice,'reward',case when g.practice then 0 else g.reward end,'status',g.status,'version',g.version,
  'width',g.width,'height',g.height,'timeLimitSeconds',g.time_seconds,'startedAt',g.started_at,'deadlineAt',g.deadline_at,'timedOut',g.timed_out,'finishedAt',g.finished_at,'cells',cells) end);
end $$;
create or replace function public.rewards_ms_move(p_user uuid,p_game uuid,p_version integer,p_action text,p_cell integer,p_request uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.rewards_ms_games;c public.rewards_ms_cycles;queue integer[];queued boolean[];head integer:=1;neighbor integer;neighbors integer[];cell integer;adj integer;flagged integer;payload text;stamp timestamptz;tx uuid;
begin
 if p_request is null or p_game is null or p_version is null or p_version<0 or p_action is null or p_action not in('open','flag','chord','giveup') or p_cell is null or p_cell not between 0 and 624 then raise exception 'invalid_request';end if;
 perform public.rewards_ms_prepare(p_user);
 select * into c from public.rewards_ms_cycles where user_id=p_user;
 select * into g from public.rewards_ms_games where id=p_game and user_id=p_user and cycle_id=c.cycle_id for update;
 if not found then raise exception 'game_not_found';end if;
 if p_cell>=g.width*g.height then raise exception 'invalid_request';end if;
 payload:=p_action||':'||p_cell||':'||p_version;
 if g.last_request=p_request then
  if g.last_payload<>payload then raise exception 'request_conflict';end if;
  return public.rewards_ms_public(p_user);
 end if;
 if g.status<>'playing' then return public.rewards_ms_public(p_user);end if;
 if g.version<>p_version then raise exception 'stale_move';end if;
 queue:='{}';
 if p_action='giveup' then g.status:='lost';
 elsif p_action='flag' then
  if not p_cell=any(g.opened) then
   if p_cell=any(g.flags) then g.flags:=array_remove(g.flags,p_cell);
   elsif cardinality(g.flags)<g.mine_count then g.flags:=array_append(g.flags,p_cell);end if;
  end if;
 elsif p_action='open' and not p_cell=any(g.opened) and not p_cell=any(g.flags) then
  if cardinality(g.mines)=0 then
   -- Excluding the first cell and its neighbors guarantees a safe zero opening.
   neighbors:=array_append(public.rewards_ms_neighbors(p_cell,g.width,g.height),p_cell);
   g.mines:=array(select i from generate_series(0,g.width*g.height-1) i where not i=any(neighbors) order by random() limit g.mine_count);
  end if;
  queue:=array[p_cell];
 elsif p_action='chord' and p_cell=any(g.opened) then
  neighbors:=public.rewards_ms_neighbors(p_cell,g.width,g.height);
  select count(*) into adj from unnest(neighbors) n where n=any(g.mines);
  select count(*) into flagged from unnest(neighbors) n where n=any(g.flags);
  if adj=flagged then queue:=neighbors;end if;
 end if;
 queued:=array_fill(false,array[g.width*g.height]);
 foreach neighbor in array queue loop queued[neighbor+1]:=true;end loop;
 while head<=cardinality(queue) loop
  cell:=queue[head];head:=head+1;
  if cell=any(g.opened) or cell=any(g.flags) then continue;end if;
  g.opened:=array_append(g.opened,cell);
  if cell=any(g.mines) then g.status:='lost';exit;end if;
  neighbors:=public.rewards_ms_neighbors(cell,g.width,g.height);
  select count(*) into adj from unnest(neighbors) n where n=any(g.mines);
  if adj=0 then
   foreach neighbor in array neighbors loop
    if not queued[neighbor+1] and not neighbor=any(g.opened) and not neighbor=any(g.flags) then
     queued[neighbor+1]:=true;queue:=array_append(queue,neighbor);
    end if;
   end loop;
  end if;
 end loop;
 stamp:=clock_timestamp();
 -- Check again after flood/chord processing, before any reward is issued.
 if stamp>=g.deadline_at then g.status:='lost';g.timed_out:=true;stamp:=g.deadline_at;end if;
 if g.status='playing' and cardinality(g.mines)>0 and cardinality(g.opened)=g.width*g.height-g.mine_count then
  g.status:='won';g.flags:=g.mines;
  if not g.practice then insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,g.reward,'adjustment','Сапёр · победа · '||g.id) returning id into tx;
  g.reward_transaction_id:=tx;end if;
 end if;
 if g.status<>'playing' then
  g.finished_at:=stamp;
  if not g.practice and (g.status='won' or g.attempt=3) then update public.rewards_ms_cycles set cooldown_until=stamp+interval '12 hours' where user_id=p_user;end if;
 end if;
 update public.rewards_ms_games set mines=g.mines,opened=g.opened,flags=g.flags,status=g.status,version=version+1,last_request=p_request,last_payload=payload,finished_at=g.finished_at,reward_transaction_id=g.reward_transaction_id,timed_out=g.timed_out where id=g.id;
 return public.rewards_ms_public(p_user);
end $$;
create or replace function public.rewards_defuse_start(p_user uuid,p_id uuid,p_difficulty text,p_puzzles jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.rewards_defuse_games; duration integer; t timestamptz;
begin
 if p_id is null or p_difficulty not in('rookie','swat','expert') or p_difficulty is null or jsonb_typeof(p_puzzles)<>'array' or jsonb_array_length(p_puzzles)<>3 then raise exception 'invalid_request'; end if;
 if not exists(select 1 from public.rewards_users where id=p_user and not coalesce(banned,false)) then raise exception 'user_unavailable'; end if;
 perform pg_advisory_xact_lock(hashtextextended('defuse:'||p_user::text,0));
 select * into g from public.rewards_defuse_games where id=p_id;
 if found then
  if g.user_id<>p_user or g.difficulty<>p_difficulty then raise exception 'invalid_request'; end if;
  return public.rewards_defuse_state(p_user);
 end if;
 select * into g from public.rewards_defuse_games where user_id=p_user order by started_at desc limit 1 for update;
 t:=clock_timestamp();
 if g.id is not null and g.status='playing' and g.deadline>t then return public.rewards_defuse_state(p_user); end if;
 update public.rewards_defuse_games set status='lost',finished_at=t where user_id=p_user and status='playing';
 duration:=case p_difficulty when 'rookie' then 45 when 'swat' then 35 else 25 end;
 insert into public.rewards_defuse_games(id,user_id,difficulty,started_at,deadline,next_available_at,stage_started_at,ready_at,puzzles,practice)
 values(p_id,p_user,p_difficulty,t,t+duration*interval '1 second',case when g.next_available_at>t then g.next_available_at else t+interval '8 hours' end,t,t+interval '3 seconds',p_puzzles,coalesce(g.next_available_at>t,false));
 return public.rewards_defuse_state(p_user);
end $$;
create or replace function public.rewards_defuse_answer(p_user uuid,p_game uuid,p_stage integer,p_answer text,p_request uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.rewards_defuse_games; idx integer; t timestamptz; reward integer; tx uuid; content text; next_stage integer;
begin
 if p_request is null or p_stage is null or p_stage not between 0 and 2 or p_answer is null or p_answer !~ '^[0-9]{1,12}$' then raise exception 'invalid_request'; end if;
 if not exists(select 1 from public.rewards_users where id=p_user and not coalesce(banned,false)) then raise exception 'user_unavailable'; end if;
 select * into g from public.rewards_defuse_games where id=p_game and user_id=p_user for update;
 if not found then raise exception 'game_not_found'; end if;
 content:=p_stage::text||':'||p_answer;idx:=array_position(g.request_ids,p_request);
 if idx is not null then
  if g.request_payloads[idx]<>content then raise exception 'invalid_request'; end if;
  return jsonb_build_object('serverNow',clock_timestamp(),'game',to_jsonb(g));
 end if;
 t:=clock_timestamp();
 if g.status<>'playing' then return jsonb_build_object('serverNow',t,'game',to_jsonb(g)); end if;
 if g.deadline<=t then
  update public.rewards_defuse_games set status='lost',finished_at=t where id=g.id returning * into g;
  return jsonb_build_object('serverNow',t,'game',to_jsonb(g));
 end if;
 if p_stage<>g.stage then raise exception 'stale_stage'; end if;
 if t<g.ready_at then raise exception 'memorize_first'; end if;
 update public.rewards_defuse_games set request_ids=array_append(request_ids,p_request),request_payloads=array_append(request_payloads,content) where id=g.id;
 if p_answer=g.puzzles->g.stage->>'answer' then
  next_stage:=g.stage+1;
  if next_stage=3 then
   if g.practice then reward:=0;else reward:=case g.difficulty when 'rookie' then 3 when 'swat' then 5 else 10 end;
   insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,reward,'adjustment','DEFUSE THE BOMB · '||g.difficulty||' · '||g.id::text) returning id into tx;end if;
   update public.rewards_defuse_games set stage=3,status='won',finished_at=t,reward_transaction_id=tx,reward_coins=reward where id=g.id;
  else
   update public.rewards_defuse_games set stage=next_stage,stage_started_at=t,ready_at=t+coalesce((puzzles->next_stage->>'previewMs')::integer,0)*interval '1 millisecond' where id=g.id;
  end if;
 else
  update public.rewards_defuse_games set mistakes=mistakes+1,deadline=deadline-interval '5 seconds',
   status=case when mistakes+1>=3 or deadline-interval '5 seconds'<=t then 'lost' else 'playing' end,
   finished_at=case when mistakes+1>=3 or deadline-interval '5 seconds'<=t then t else null end where id=g.id;
 end if;
 select * into g from public.rewards_defuse_games where id=p_game;
 return jsonb_build_object('serverNow',clock_timestamp(),'game',to_jsonb(g));
end $$;
create or replace function public.rewards_nr_four_hour_gate() returns trigger language plpgsql security invoker set search_path='' as $$
declare until_at timestamptz;
begin
 perform 1 from public.rewards_users where id=new.user_id for update;
 select started_at+interval '4 hours' into until_at from public.rewards_nr_games
 where user_id=new.user_id and not practice order by started_at desc limit 1;
 new.practice:=coalesce(until_at>new.started_at,false);
 if new.practice and new.version<>5 then raise exception 'cooldown_active';end if;
 new.reward_after:=case when new.practice then until_at else new.started_at+interval '4 hours' end;
 return new;
end $$;
create or replace function public.rewards_nr_start_v5(p_user uuid,p_id uuid,p_seed bigint) returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.rewards_nr_games;begin
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 if p_id is null or p_seed is null or p_seed not between 1 and 2147483646 then raise exception 'invalid_request';end if;
 select * into g from public.rewards_nr_games where id=p_id;
 if found then if g.user_id<>p_user then raise exception 'game_not_found';end if;return public.rewards_nr_state(p_user);end if;
 perform public.rewards_nr_state(p_user);
 select * into g from public.rewards_nr_games where user_id=p_user order by started_at desc,id limit 1;
 if found and (g.status='playing') then return public.rewards_nr_state(p_user);end if;
 insert into public.rewards_nr_games(id,user_id,seed,version,next_coin_tick,next_coin_distance) values(p_id,p_user,p_seed,5,public.rewards_nr_gap_v5(p_seed,1),public.rewards_nr_gap_v5(p_seed,1)::bigint*80);
 return public.rewards_nr_state(p_user);
end $$;
create or replace function public.rewards_nr_state(p_user uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.rewards_nr_games;begin
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_nr_games where user_id=p_user order by started_at desc,id limit 1 for update;
 if found and g.status='playing' and clock_timestamp()-g.last_seen>interval '8 seconds' then update public.rewards_nr_games set status='expired' where id=g.id returning * into g;end if;
 if g.id is not null and g.version in(3,4,5) and g.status<>'playing' then perform public.rewards_nr_settle_v3(p_user,g.id);select * into g from public.rewards_nr_games where id=g.id;end if;
 return jsonb_build_object('game',case when g.id is null then null else to_jsonb(g)-'user_id' end,'serverNow',clock_timestamp(),'nextAvailableAt',case when g.id is null then null else coalesce(g.reward_after,g.started_at+interval '4 hours') end);
end $$;
create or replace function public.rewards_nr_step_v4(p_user uuid,p_game uuid,p_from integer,p_inputs integer[],p_stop boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.rewards_nr_games;target integer;maximum integer;old_d bigint;old_x integer;new_x integer;v integer;r integer;b integer;crossing bigint;hit boolean;loss integer;accepted boolean:=false;begin
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 if p_from is null or p_from<0 or p_inputs is null or cardinality(p_inputs)>30 or (cardinality(p_inputs)=0 and not coalesce(p_stop,false)) or exists(select 1 from unnest(p_inputs) x where x is null or x not between 0 and 2) then raise exception 'invalid_request';end if;
 select * into g from public.rewards_nr_games where id=p_game and user_id=p_user for update;
 if not found or g.version not in(4,5) then raise exception 'game_not_found';end if;
 if p_from>g.tick then raise exception 'stale_game';end if;
 maximum:=floor(extract(epoch from(clock_timestamp()-g.started_at))*10);
 if g.status='playing' and clock_timestamp()-g.last_seen>interval '8 seconds' then g.status:='expired';
 elsif g.status='playing' and p_from=g.tick then
  accepted:=true;
  if g.tick+cardinality(p_inputs)>maximum then raise exception 'too_fast';end if;
  if maximum-(g.tick+cardinality(p_inputs))>50 then g.status:='expired';else
   v:=public.rewards_nr_speed_pickup(g.version,g.collected_coins);
   foreach target in array p_inputs loop
    g.tick:=g.tick+1;old_d:=g.distance;old_x:=g.position;new_x:=old_x+sign(target*1000-old_x)::integer*least(abs(target*1000-old_x),500);
    g.distance:=g.distance+v;g.position:=new_x;g.lane:=floor(new_x/1000.0+0.5);hit:=false;
    if g.tick>=g.invulnerable_until_tick then
     for r in (old_d/1000+1)::integer..(g.distance/1000)::integer loop
      crossing:=r::bigint*1000-old_d;
      foreach b in array public.rewards_nr_blocks_pickup(g.version,g.seed,r,g.next_coin_distance,g.last_coin_distance,v) loop
       if abs((old_x-b*1000)::bigint*v+(new_x-old_x)*crossing)<480::bigint*v then
        loss:=least(case g.hits when 0 then 6 when 1 then 9 else 5 end,g.coins);g.coins:=g.coins-loss;g.lost_coins:=g.lost_coins+loss;g.hits:=g.hits+1;g.last_hit_tick:=g.tick;g.invulnerable_until_tick:=g.tick+10;hit:=true;
        insert into public.rewards_nr_v3_events(game_id,tick,kind,amount,coins_after) values(g.id,g.tick,'hit',loss,g.coins);
        if g.hits>=3 then g.status:='crashed';g.distance:=r::bigint*1000;g.position:=floor(old_x+(new_x-old_x)*crossing::numeric/v+0.5);g.lane:=floor(g.position/1000.0+0.5);end if;exit;
       end if;
      end loop;
      if hit then exit;end if;
     end loop;
    end if;
    if g.status='crashed' then exit;end if;
    if g.tick=g.next_coin_tick then
     if abs(g.position-(public.rewards_nr_hash(g.seed+999,g.coin_index)%3)*1000)<=380 then g.coins:=g.coins+1;g.collected_coins:=g.collected_coins+1;insert into public.rewards_nr_v3_events(game_id,tick,kind,amount,coins_after) values(g.id,g.tick,'pickup',1,g.coins);end if;
     v:=public.rewards_nr_speed_pickup(g.version,g.collected_coins);g.last_coin_tick:=g.next_coin_tick;g.coin_index:=g.coin_index+1;g.next_coin_tick:=g.next_coin_tick+public.rewards_nr_gap_pickup(g.version,g.seed,g.coin_index);g.last_coin_distance:=g.distance;g.next_coin_distance:=g.distance+public.rewards_nr_gap_pickup(g.version,g.seed,g.coin_index)::bigint*v;
    end if;
   end loop;
   if coalesce(p_stop,false) and g.status='playing' then g.status:='stopped';end if;
  end if;
 end if;
 -- Replayed old checkpoints are observational: never refresh their heartbeat.
 if accepted or g.status<>'playing' then
  update public.rewards_nr_games set tick=g.tick,lane=g.lane,position=g.position,distance=g.distance,coins=g.coins,status=g.status,coin_index=g.coin_index,next_coin_tick=g.next_coin_tick,last_coin_tick=g.last_coin_tick,next_coin_distance=g.next_coin_distance,last_coin_distance=g.last_coin_distance,collected_coins=g.collected_coins,lost_coins=g.lost_coins,hits=g.hits,last_hit_tick=g.last_hit_tick,invulnerable_until_tick=g.invulnerable_until_tick,last_seen=case when accepted then clock_timestamp() else last_seen end where id=g.id;
 end if;
 if g.status<>'playing' then perform public.rewards_nr_settle_v3(p_user,g.id);end if;
 select * into g from public.rewards_nr_games where id=p_game;
 return jsonb_build_object('game',to_jsonb(g)-'user_id','serverNow',clock_timestamp(),'nextAvailableAt',coalesce(g.reward_after,g.started_at+interval '4 hours'));
end $$;
create or replace function public.rewards_nr_settle_v3(p_user uuid,p_game uuid) returns void language plpgsql security invoker set search_path='' as $$
declare g public.rewards_nr_games;tx uuid;amount integer;begin
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_nr_games where id=p_game and user_id=p_user for update;
 if not found then raise exception 'game_not_found';end if;
 if g.version not in(3,4,5) or g.status='playing' or g.settled_at is not null then return;end if;
 amount:=case when g.practice then 0 when (g.status in('stopped','expired') or g.version in(4,5) and g.status='crashed') then least(g.coins,10) else 0 end;
 if amount>0 then insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,amount,'adjustment','NIGHT RUN · завершение забега') returning id into tx;end if;
 update public.rewards_nr_games set paid_coins=amount,settlement_transaction_id=tx,settled_at=clock_timestamp() where id=g.id;
end $$;
create or replace function public.rewards_ms_week_config() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status='won' and (tg_op='INSERT' or old.status<>'won') then
  new.weekly_config_key:=case when (new.practice or new.reward_transaction_id is not null) and exists(select 1 from public.rewards_ms_settings s where s.difficulty=new.difficulty and s.width=new.width and s.height=new.height and s.mines=new.mine_count and s.time_seconds=new.time_seconds) then concat_ws(':',new.width,new.height,new.mine_count,new.time_seconds) else null end;
 elsif tg_op='UPDATE' then new.weekly_config_key:=old.weekly_config_key;end if;
 return new;
end $$;
create or replace function public.rewards_game_week_rankings(p_week date)
returns table(game text,category text,rank bigint,user_id uuid,score bigint,elapsed_ms bigint,attempts integer,completed_at timestamptz,result_key text)
language sql stable security invoker set search_path='' as $$
with bounds as(select p_week::timestamp at time zone 'Europe/Moscow' lo,(p_week+7)::timestamp at time zone 'Europe/Moscow' hi),candidates as(
 select 'night-run'::text game,'overall'::text category,g.user_id,case when g.version in(2,3,4,5) then g.distance/40 else g.tick::bigint*2 end score,g.tick::bigint*100 elapsed_ms,0 attempts,
 coalesce(g.finished_at,case when g.status='playing' and g.last_seen+interval '8 seconds'<=public.rewards_weekly_now() then g.last_seen+interval '8 seconds' end) completed_at,g.id::text result_key
 from public.rewards_nr_games g cross join bounds b where g.started_at>=b.lo and g.started_at<b.hi and g.tick>0 and (g.status in('stopped','crashed','expired') or g.status='playing' and g.last_seen+interval '8 seconds'<=public.rewards_weekly_now())
 union all
 select 'minesweeper',g.difficulty,g.user_id,0,greatest(0,floor(extract(epoch from(g.finished_at-g.started_at))*1000))::bigint,0,g.finished_at,g.id::text
 from public.rewards_ms_games g cross join bounds b where g.started_at>=b.lo and g.started_at<b.hi and g.status='won' and (g.practice or g.reward_transaction_id is not null) and g.weekly_config_key=concat_ws(':',g.width,g.height,g.mine_count,g.time_seconds) and g.finished_at>=g.started_at
 union all
 select 'defuse',g.difficulty,g.user_id,0,greatest(0,floor(extract(epoch from(g.finished_at-g.started_at))*1000))::bigint,0,g.finished_at,g.id::text
 from public.rewards_defuse_games g cross join bounds b where g.started_at>=b.lo and g.started_at<b.hi and g.status='won' and (g.practice or g.reward_transaction_id is not null) and g.finished_at>=g.started_at
 union all
 select 'wordly','overall',g.user_id,0,greatest(0,floor(extract(epoch from(g.finished_at-g.started_at))*1000))::bigint,cardinality(g.guesses),g.finished_at,g.game_day::text
 from public.rewards_wordly_games g cross join bounds b where g.started_at>=b.lo and g.started_at<b.hi and g.timing_eligible and g.answer=any(g.guesses) and g.reward_transaction_id is not null and g.finished_at>=g.started_at
),best as(
 select distinct on(c.game,c.category,c.user_id) c.* from candidates c cross join bounds b join public.rewards_users u on u.id=c.user_id where p_week>='2026-11-09' and extract(isodow from p_week)=1 and not coalesce(u.banned,false) and c.completed_at>=b.lo and c.completed_at<b.hi and c.completed_at<=public.rewards_weekly_now()
 order by c.game,c.category,c.user_id,c.score desc,c.elapsed_ms,c.attempts,c.completed_at,c.result_key
),ranked as(select x.game,x.category,row_number() over(partition by x.game,x.category order by x.score desc,x.elapsed_ms,x.attempts,x.completed_at,x.user_id,x.result_key) rank,x.user_id,x.score,x.elapsed_ms,x.attempts,x.completed_at,x.result_key from best x)
select * from ranked where rank<=10
$$;
-- Task queries see only credited attempts. Game statistics and weekly rankings keep all runs.
create view public.dropso_paid_ms as select * from public.rewards_ms_games where not practice and reward_transaction_id is not null;
create view public.dropso_paid_defuse as select * from public.rewards_defuse_games where not practice and reward_transaction_id is not null;
create view public.dropso_paid_nr as select * from public.rewards_nr_games where not practice and paid_coins>0 and settlement_transaction_id is not null;
revoke all on public.dropso_paid_ms,public.dropso_paid_defuse,public.dropso_paid_nr from public,anon,authenticated;
grant select on public.dropso_paid_ms,public.dropso_paid_defuse,public.dropso_paid_nr to service_role;

-- Apply the same predicate to owner and partner task readers without changing their date or difficulty rules.
do $patch$
declare f record; src text;
begin
 for f in select p.oid from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f'
 and p.proname ~ '(most_wanted|_clan_|_s2_|_season_|_challenge|_quest|_task)'
 and p.prosrc ~* '(from|join)\s+public\.rewards_(ms|defuse|nr)_games\M'
 loop
  src:=regexp_replace(pg_get_functiondef(f.oid),'(from|join)(\s+)public\.rewards_(ms|defuse|nr)_games\M','\1\2public.dropso_paid_\3','gi');
  execute src;
 end loop;
end $patch$;

-- Only the update that records the payout can generate task progress.
do $guard$
declare f record; src text;
begin
 for f in select distinct p.oid,p.proname from pg_trigger t join pg_proc p on t.tgfoid=p.oid
 where t.tgrelid in('public.rewards_ms_games'::regclass,'public.rewards_defuse_games'::regclass,'public.rewards_nr_games'::regclass,'public.rewards_game_week_results'::regclass)
 and not t.tgisinternal and (t.tgtype & 2)=0 and (t.tgtype & 1)=1
 and (p.proname||' '||t.tgname) ~* '(clan|season|_s[12]_|task|quest|challenge|wanted|achievement|progress)'
 loop
  src:=pg_get_functiondef(f.oid);
  if src !~* '\mbegin\M' then raise exception 'Unexpected task trigger %',f.proname;end if;
  execute regexp_replace(src,'\mbegin\M',$body$begin
  if tg_table_name='rewards_game_week_results' then
    if new.game='night-run' then
      if not exists(select from public.dropso_paid_nr where id=new.result_key::uuid and user_id=new.user_id) then return new;end if;
    elsif new.game='minesweeper' then
      if not exists(select from public.dropso_paid_ms where id=new.result_key::uuid and user_id=new.user_id) then return new;end if;
    elsif new.game='defuse' then
      if not exists(select from public.dropso_paid_defuse where id=new.result_key::uuid and user_id=new.user_id) then return new;end if;
    end if;
  end if;
  if tg_table_name in ('rewards_ms_games','rewards_defuse_games','rewards_nr_games') then
    if tg_op<>'UPDATE' then return new;end if;
    if new.practice then return new;end if;
    if tg_table_name='rewards_nr_games' then
      if new.settlement_transaction_id is null or new.paid_coins<=0 or old.settlement_transaction_id is not null then return new;end if;
    elsif new.reward_transaction_id is null or old.reward_transaction_id is not null then return new;end if;
  end if;
$body$,'i');
 end loop;
end $guard$;
notify pgrst,'reload schema';

