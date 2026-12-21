create table public.dropso_chess (
 id uuid primary key, host uuid not null references public.rewards_users, guest uuid references public.rewards_users,
 mode text not null check(mode in ('classic','blitz')), stake integer not null check(stake between 10 and 200 and stake%5=0),
 proof text, state text not null default 'waiting' check(state in ('waiting','active','won','draw','cancelled')),
 position jsonb not null, revision int not null default 0,
 white_ms int not null default 300000, black_ms int not null default 300000,
 started timestamptz, turn_at timestamptz, deadline timestamptz not null,
 offer uuid, winner uuid references public.rewards_users, reason text, finished timestamptz,
 check(host<>guest),check(winner is null or winner=host or winner=guest)
);
alter table public.dropso_chess enable row level security;
revoke all on public.dropso_chess from public,anon,authenticated;
grant select,insert,update on public.dropso_chess to service_role;
create index dropso_chess_deadline on public.dropso_chess(deadline) where state in ('waiting','active');
create index dropso_chess_recent on public.dropso_chess(finished) where state='won';
create unique index dropso_chess_host on public.dropso_chess(host) where state in ('waiting','active');
create unique index dropso_chess_guest on public.dropso_chess(guest) where state='active';

create function public.dropso_chess_pay(p_user uuid,p_room uuid,p_stake int,p_skin uuid)
returns void language plpgsql set search_path=pg_catalog,public as $$
begin
 if exists(select from dropso_chess where p_user in(host,guest) and state in ('active','waiting')) then raise exception 'already_in_room';end if;
 if p_skin is not null then
  perform 1 from rewards_wins w join rewards_prizes p on p.id=w.prize_id where w.id=p_skin and w.user_id=p_user
   and w.choice_status='awaiting_choice' and w.delivery_status in ('pending','awaiting_choice') and p.sell_price_coins=p_stake for update of w;
  if not found then raise exception 'invalid_skin';end if;
  perform rewards_sell_win(p_skin,p_user);
 end if;
 if (select coalesce(sum(amount),0) from rewards_coin_transactions where user_id=p_user)<p_stake then raise exception 'insufficient_coins';end if;
 insert into rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user,-p_stake,'adjustment','Шахматы · взнос · '||p_room);
end $$;

create function public.dropso_chess_finish(p_room uuid,p_winner uuid,p_reason text)
returns void language plpgsql set search_path=pg_catalog,public as $$
declare g dropso_chess;
begin
 select * into g from dropso_chess where id=p_room for update;
 if not found or g.state not in ('active','waiting') then return;end if;
 perform 1 from rewards_users where id in (g.host,g.guest) order by id for update;
 if p_winner is not null then
  if g.state<>'active' or p_winner not in (g.host,g.guest) then raise exception 'bad_winner';end if;
  insert into rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_winner,g.stake*9/5,'adjustment','Шахматы · выигрыш · '||g.id);
 else
  insert into rewards_coin_transactions(user_id,amount,transaction_type,note) select id,g.stake,'adjustment','Шахматы · возврат · '||g.id from rewards_users where id in (g.host,g.guest);
 end if;
 update dropso_chess set state=case when p_winner is not null then 'won' when guest is null then 'cancelled' else 'draw' end,
  winner=p_winner,reason=p_reason,finished=clock_timestamp(),revision=revision+1,offer=null where id=g.id;
end $$;

create function public.dropso_chess_timeout(p_room uuid)
returns void language plpgsql set search_path=pg_catalog,public as $$
declare g dropso_chess;
begin
 select * into g from dropso_chess where id=p_room for update;
 if not found or g.state not in ('active','waiting') or g.deadline>clock_timestamp() then return;end if;
 if g.state='waiting' then perform dropso_chess_finish(g.id,null,'expired');
 elsif g.mode='classic' and g.deadline=g.started+interval '1 hour' then perform dropso_chess_finish(g.id,null,'hour');
 elsif g.position->>'opponentBare'='true' then perform dropso_chess_finish(g.id,null,'material');
 else perform dropso_chess_finish(g.id,case when g.position->>'turn'='w' then g.guest else g.host end,'timeout');end if;
end $$;

create function public.dropso_chess_expire() returns void language plpgsql set search_path=pg_catalog,public as $$
declare k uuid;
begin
 for k in select id from dropso_chess where state in ('waiting','active') and deadline<=clock_timestamp()
  order by deadline limit 25 for update skip locked loop perform dropso_chess_timeout(k);end loop;
end $$;

create function public.dropso_chess_action(p_actor text,p_room uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,public as $$
declare u rewards_users;g dropso_chess;t timestamptz;other_id uuid;side text;amount_in int;remaining int;is_white boolean;
begin
 select * into u from rewards_users where twitch_user_id=p_actor and not coalesce(banned,false);
 if not found then raise exception 'user_unavailable';end if;
 if p_action='state' and p_room is null then
  return jsonb_build_object('balance',(select coalesce(sum(amount),0) from rewards_coin_transactions where user_id=u.id),
   'current',(select id from dropso_chess where u.id in(host,guest) and state in ('active','waiting') limit 1),
   'rooms',(select coalesce(jsonb_agg(x),'[]') from (select r.id,r.stake,r.mode,coalesce(a.twitch_display_name,a.twitch_login) nick
    from dropso_chess r join rewards_users a on r.host=a.id where r.state='waiting' and r.proof is null and r.deadline>clock_timestamp() order by r.deadline limit 80)x),
   'skins',(select coalesce(jsonb_agg(x),'[]') from (select w.id,p.name,p.sell_price_coins price from rewards_wins w join rewards_prizes p on p.id=w.prize_id
    where w.user_id=u.id and w.choice_status='awaiting_choice' and w.delivery_status in ('pending','awaiting_choice') and p.sell_price_coins between 10 and 200
     and p.sell_price_coins%5=0 order by p.sell_price_coins limit 250)x),
   'leaders',(select coalesce(jsonb_agg(x),'[]') from (select coalesce(a.twitch_display_name,a.twitch_login) nick,count(*) wins
    from dropso_chess r join rewards_users a on a.id=r.winner where r.state='won'
    and r.finished >= (date_trunc('week',now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow')
    group by a.id order by count(*) desc,min(r.finished) limit 10)x));
 end if;
 if p_action='create' then
  amount_in:=(p_data->>'stake')::int;
  if amount_in is null or amount_in not between 10 and 200 or amount_in%5<>0 or coalesce(p_data->>'mode','') not in ('classic','blitz') then raise exception 'invalid_stake';end if;
  perform 1 from rewards_users where id=u.id and not banned and not participation_restricted for update;
  if not found then raise exception 'user_unavailable';end if;
  perform dropso_chess_pay(u.id,p_room,amount_in,(p_data->>'skin')::uuid);
  insert into dropso_chess(id,host,mode,stake,proof,position,deadline) values(p_room,u.id,p_data->>'mode',amount_in,p_data->>'proof',p_data->'position',clock_timestamp()+interval '15 minutes');
 elsif p_action<>'state' or exists(select from dropso_chess where id=p_room and state in ('active','waiting') and deadline<=clock_timestamp()) then
  select * into g from dropso_chess where id=p_room for update;
  if not found then raise exception 'room_not_found';end if;
  t:=clock_timestamp();
  if g.state in ('active','waiting') and g.deadline<=t then
   perform dropso_chess_timeout(g.id);
  elsif p_action='join' then
   if g.state<>'waiting' or g.host=u.id then raise exception 'room_closed';end if;
   if g.proof is not null and g.proof is distinct from p_data->>'proof' then raise exception 'wrong_password';end if;
   if (p_data->>'stake')::int is distinct from g.stake then raise exception 'invalid_stake';end if;
   perform 1 from rewards_users where id in(g.host,u.id) and not banned and not participation_restricted order by id for update;
   if (select count(*) from rewards_users where id in(g.host,u.id) and not banned and not participation_restricted)<>2 then raise exception 'user_unavailable';end if;
   perform dropso_chess_pay(u.id,g.id,g.stake,(p_data->>'skin')::uuid);
   t:=clock_timestamp();
   if g.deadline<=t then raise exception 'room_closed';end if;
   update dropso_chess set guest=u.id,state='active',started=t,turn_at=t,revision=revision+1,
    deadline=t+case when g.mode='blitz' then interval '5 minutes' else interval '90 seconds' end where id=g.id;
  elsif p_action<>'state' then
   side:=case when g.host=u.id then 'w' when g.guest=u.id then 'b' end;
   if side is null then raise exception 'not_participant';end if;
   if g.state not in ('waiting','active') then raise exception 'room_closed';end if;
   if g.revision is distinct from (p_data->>'revision')::int then raise exception 'stale_move';end if;
   other_id:=case when side='w' then g.guest else g.host end;
   if p_action='leave' then perform dropso_chess_finish(g.id,other_id,case when other_id is null then 'cancelled' else 'resign' end);
   elsif g.state<>'active' then raise exception 'room_closed';
   elsif p_action='draw' then
    if g.offer=other_id then perform dropso_chess_finish(g.id,null,'agreement');
    elsif g.offer is null then update dropso_chess set offer=u.id,revision=revision+1 where id=g.id;end if;
   elsif p_action='move' then
    if g.position->>'turn' is distinct from side or p_data->'position'->>'turn' is distinct from (case when side='w' then 'b' else 'w' end) then raise exception 'not_your_turn';end if;
    is_white:=side='w';
    remaining:=greatest(0,floor(extract(epoch from g.deadline-t)*1000)::int);
    update dropso_chess set position=p_data->'position',turn_at=t,revision=revision+1,offer=case when offer=other_id then null else offer end,
     white_ms=case when is_white and mode='blitz' then remaining else white_ms end,
     black_ms=case when not is_white and mode='blitz' then remaining else black_ms end,
     deadline=case when mode='classic' then least(g.started+interval '1 hour',t+interval '90 seconds')
      else t+make_interval(secs=>(case when is_white then g.black_ms else g.white_ms end)/1000.0) end where id=g.id;
    if p_data->>'outcome'='mate' then perform dropso_chess_finish(g.id,u.id,'mate');
    elsif p_data->>'outcome' in ('stalemate','material','repetition','fifty') then perform dropso_chess_finish(g.id,null,p_data->>'outcome');end if;
   else raise exception 'invalid_request';end if;
  end if;
 end if;
 select * into g from dropso_chess where id=p_room;
 if not found then raise exception 'room_not_found';end if;
 side:=case when g.host=u.id then 'w' when g.guest=u.id then 'b' end;
 if side is null and g.state<>'waiting' then raise exception 'not_participant';end if;
 return jsonb_build_object('id',g.id,'mode',g.mode,'stake',g.stake,'state',g.state,'private',g.proof is not null,
  'white',(select coalesce(twitch_display_name,twitch_login) from rewards_users where id=g.host),
  'black',(select coalesce(twitch_display_name,twitch_login) from rewards_users where id=g.guest),
  'side',side,'turn',g.position->>'turn','revision',g.revision,'position',g.position,'serverNow',clock_timestamp(),
  'started',g.started,'deadline',g.deadline,'whiteMs',g.white_ms,'blackMs',g.black_ms,
  'offer',case when g.offer=g.host then 'w' when g.offer=g.guest then 'b' end,
  'winner',case when g.winner=g.host then 'w' when g.winner=g.guest then 'b' end,'reason',g.reason);
end $$;
revoke all on function public.dropso_chess_action(text,uuid,text,jsonb),public.dropso_chess_pay(uuid,uuid,int,uuid),public.dropso_chess_finish(uuid,uuid,text),public.dropso_chess_timeout(uuid),public.dropso_chess_expire() from public,anon,authenticated;
grant execute on function public.dropso_chess_action(text,uuid,text,jsonb),public.dropso_chess_pay(uuid,uuid,int,uuid),public.dropso_chess_finish(uuid,uuid,text),public.dropso_chess_timeout(uuid),public.dropso_chess_expire() to service_role;
notify pgrst,'reload schema';