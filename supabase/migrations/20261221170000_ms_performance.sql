create or replace function public.rewards_ms_public(p_user uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.rewards_ms_cycles;g public.rewards_ms_games;cells jsonb;levels jsonb;
 opened boolean[];flagged boolean[];counts integer[];i integer;x integer;y integer;k integer;
begin
 select * into c from public.rewards_ms_cycles where user_id=p_user;
 select * into g from public.rewards_ms_games where user_id=p_user and cycle_id=c.cycle_id order by attempt desc limit 1;
 select jsonb_agg(jsonb_build_object('difficulty',difficulty,'mines',mines,'reward',reward,'timeLimitSeconds',time_seconds,'width',width,'height',height) order by reward) into levels from public.rewards_ms_settings;
 if g.id is not null then
  -- Zero-based arrays match the cell numbers used by the game. Count from mines
  -- once, rather than evaluating a SQL neighbours function for every open cell.
  opened:=array_fill(false,array[g.width*g.height],array[0]);
  flagged:=array_fill(false,array[g.width*g.height],array[0]);
  counts:=array_fill(0,array[g.width*g.height],array[0]);
  foreach i in array g.opened loop opened[i]:=true;end loop;
  foreach i in array g.flags loop flagged[i]:=true;end loop;
  foreach i in array g.mines loop
   counts[i]:=-1;
   for y in greatest(0,i/g.width-1)..least(g.height-1,i/g.width+1) loop
    for x in greatest(0,i%g.width-1)..least(g.width-1,i%g.width+1) loop
     k:=y*g.width+x;
     if counts[k]>=0 then counts[k]:=counts[k]+1;end if;
    end loop;
   end loop;
  end loop;
  select jsonb_agg(jsonb_build_object('index',idx,'open',opened[idx],'flag',flagged[idx],
   'mine',g.status<>'playing' and counts[idx]<0,
   'value',case when opened[idx] then counts[idx] end) order by idx) into cells
  from generate_series(0,g.width*g.height-1) as grid(idx);
 end if;
 return jsonb_build_object('serverNow',clock_timestamp(),'attemptsLeft',case when c.cooldown_until is not null then 0 else 3-coalesce(c.attempts_used,0) end,
  'cooldownUntil',c.cooldown_until,'levels',levels,'game',case when g.id is null then null else jsonb_build_object(
  'id',g.id,'attempt',g.attempt,'difficulty',g.difficulty,'mineCount',g.mine_count,'practice',g.practice,'reward',case when g.practice then 0 else g.reward end,'status',g.status,'version',g.version,
  'width',g.width,'height',g.height,'timeLimitSeconds',g.time_seconds,'startedAt',g.started_at,'deadlineAt',g.deadline_at,'timedOut',g.timed_out,'finishedAt',g.finished_at,'cells',cells) end);
end $$;
create or replace function public.rewards_ms_move(p_user uuid,p_game uuid,p_version integer,p_action text,p_cell integer,p_request uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.rewards_ms_games;c public.rewards_ms_cycles;queue integer[];queued boolean[];blocked boolean[];is_mine boolean[];x integer;y integer;head integer:=1;neighbor integer;neighbors integer[];cell integer;adj integer;flagged integer;payload text;stamp timestamptz;tx uuid;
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
 if cardinality(queue)>0 then
  -- Visit each square at most once, retaining row-major chord order.
  blocked:=array_fill(false,array[g.width*g.height],array[0]);
  is_mine:=array_fill(false,array[g.width*g.height],array[0]);
  foreach cell in array g.opened loop blocked[cell]:=true;end loop;
  foreach cell in array g.flags loop blocked[cell]:=true;end loop;
  foreach cell in array g.mines loop is_mine[cell]:=true;end loop;
  queued:=blocked;
  foreach neighbor in array queue loop queued[neighbor]:=true;end loop;
  while head<=cardinality(queue) loop
   cell:=queue[head];head:=head+1;
   if blocked[cell] then continue;end if;
   g.opened:=array_append(g.opened,cell);
   if is_mine[cell] then g.status:='lost';exit;end if;
   neighbors:='{}';adj:=0;
   <<scan_rows>>
   for y in greatest(0,cell/g.width-1)..least(g.height-1,cell/g.width+1) loop
    for x in greatest(0,cell%g.width-1)..least(g.width-1,cell%g.width+1) loop
     neighbor:=y*g.width+x;
     if is_mine[neighbor] then adj:=1;exit scan_rows;end if;
     if not queued[neighbor] then neighbors:=array_append(neighbors,neighbor);end if;
    end loop;
   end loop;
   if adj=0 then
    foreach neighbor in array neighbors loop
     queued[neighbor]:=true;queue:=array_append(queue,neighbor);
    end loop;
   end if;
  end loop;
 end if;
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
