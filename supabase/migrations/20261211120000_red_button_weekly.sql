-- Preserve paid daily rounds and isolate the new weekly history.
alter table public.rewards_red_button_rounds add column weekly boolean not null default false;
alter table public.rewards_red_button_members add column registration_request uuid unique;
create table public.rewards_red_button_windows (
 round_id uuid not null, user_id uuid not null, slot smallint not null check(slot between 1 and 30),
 opens_at timestamptz not null, pressed_at timestamptz, request_id uuid unique,
 primary key(round_id,user_id,slot),
 foreign key(round_id,user_id) references public.rewards_red_button_members(round_id,user_id),
 check ((pressed_at is null)=(request_id is null)),
 check (pressed_at>=opens_at and pressed_at<opens_at+interval '1 hour')
);
alter table public.rewards_red_button_windows enable row level security;
revoke all on public.rewards_red_button_windows from public,anon,authenticated;
grant select,insert,update on public.rewards_red_button_windows to service_role;
create function public.rewards_red_button_daily_tick() returns void
language plpgsql set search_path='' as $$
declare
  stamp timestamptz; today date; round_day date; game public.rewards_red_button_rounds;
  best record; prize record; previous_name text; prize_id uuid; awarded uuid; inherited integer; new_round uuid;
begin
  perform pg_advisory_xact_lock(519701322070::bigint);
  stamp:=clock_timestamp(); today:=(stamp at time zone 'Europe/Moscow')::date;
  -- The timestamp is capped even if the background worker or site has been offline.
  update public.rewards_red_button_holds h set ended_at=least(h.started_at+interval '15 minutes',r.ends_at)
    from public.rewards_red_button_rounds r where h.round_id=r.id and r.closed_at is null
    and (r.jackpot or r.day>=date '2026-11-21') and h.ended_at is null
    and least(h.started_at+interval '15 minutes',r.ends_at)<=stamp;
  update public.rewards_red_button_rounds r set holder=null,held_since=null
    where r.closed_at is null and (r.jackpot or r.day>=date '2026-11-21') and r.holder is not null
    and r.held_since+interval '15 minutes'<=stamp;
  for game in select * from public.rewards_red_button_rounds where not weekly and closed_at is null and ends_at<=stamp order by day for update loop
    update public.rewards_red_button_holds set ended_at=case when game.jackpot or game.day>=date '2026-11-21'
      then least(game.ends_at,started_at+interval '15 minutes') else game.ends_at end
      where round_id=game.id and ended_at is null;
    select h.user_id,sum(h.ended_at-h.started_at) as total_hold into best
      from public.rewards_red_button_holds h join public.rewards_users u on u.id=h.user_id
      where h.round_id=game.id and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
      group by h.user_id order by total_hold desc,min(h.started_at),h.user_id limit 1;
    awarded:=null;
    if game.jackpot then
      -- Recalculate from unique paid members and immutable carry-in under the round lock.
      perform public.rewards_red_button_jackpot_refresh(game.id);
      select * into game from public.rewards_red_button_rounds where id=game.id;
      if best.user_id is null then
        update public.rewards_red_button_rounds set carry_out=carry_out+price,price=0,prize_name='Нет победителя',image_url=null,wear=null,variant_kind=null where id=game.id;
      elsif game.price>0 then
        insert into public.rewards_prizes(name,image_url,status,unlimited,draw_weight,sell_price_coins)
          values(game.prize_name,game.image_url,'disabled',true,1,game.price) returning id into prize_id;
        insert into public.rewards_wins(user_id,prize_id,source_type,delivery_status,choice_status,item_wear,item_variant_kind)
          values(best.user_id,prize_id,'red_button','awaiting_choice','awaiting_choice',game.wear,game.variant_kind) returning id into awarded;
      end if;
    elsif best.user_id is not null then
      if game.day>=date '2026-11-21' and game.variant_kind is null then
        if game.price>0 then
          insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note)
            values(best.user_id,game.price,'adjustment','Красная кнопка · приз · '||game.id);
        end if;
      else
        insert into public.rewards_prizes(name,image_url,status,unlimited,draw_weight,sell_price_coins)
          values(game.prize_name,game.image_url,'disabled',true,1,game.price) returning id into prize_id;
        insert into public.rewards_wins(user_id,prize_id,source_type,delivery_status,choice_status,item_wear,item_variant_kind)
          values(best.user_id,prize_id,'red_button','awaiting_choice','awaiting_choice',game.wear,game.variant_kind) returning id into awarded;
      end if;
    end if;
    update public.rewards_red_button_rounds set closed_at=stamp,winner=best.user_id,win_id=awarded,
      winning_ms=(extract(epoch from best.total_hold)*1000)::bigint where id=game.id;
  end loop;
  if today>=date '2026-12-14' then return;end if;
  -- Never alter a paid legacy round or create a competing open round.
  if exists(select 1 from public.rewards_red_button_rounds where closed_at is null and starts_at<=stamp and ends_at>stamp) then return;end if;
  round_day:=case when today>=date '2026-11-23' then today when today>=date '2026-11-21' then today-mod(today-date '2026-11-21',2) else today end;
  if exists(select 1 from public.rewards_red_button_rounds where day=round_day) then return; end if;
  if round_day>=date '2026-11-23' then
    select carry_out into inherited from public.rewards_red_button_rounds where jackpot and closed_at is not null and day<round_day order by day desc limit 1;
    insert into public.rewards_red_button_rounds(day,starts_at,ends_at,prize_name,price,jackpot,carry_in,carry_out)
      values(round_day,round_day::timestamp at time zone 'Europe/Moscow',(round_day+1)::timestamp at time zone 'Europe/Moscow',
        (coalesce(inherited,0)*4::bigint/5)::text||' монет',coalesce(inherited,0)*4::bigint/5,true,coalesce(inherited,0),coalesce(inherited,0)-coalesce(inherited,0)*4::bigint/5) returning id into new_round;
    perform public.rewards_red_button_jackpot_refresh(new_round);
    return;
  end if;
  if round_day>=date '2026-11-21' then
    insert into public.rewards_red_button_rounds(day,starts_at,ends_at,prize_name,price)
      values(round_day,round_day::timestamp at time zone 'Europe/Moscow',(round_day+2)::timestamp at time zone 'Europe/Moscow','Ожидаем первого участника',0);
    return;
  end if;
  select prize_name into previous_name from public.rewards_red_button_rounds order by day desc limit 1;
  select offers.* into prize from (
    select case v.variant_kind when 'stattrak' then 'StatTrak™ ' when 'souvenir' then 'Сувенирный ' else '' end || i.name as name,
      i.image_url,v.wear,v.variant_kind,v.price_coins as price
      from public.rewards_shop_item_variants v join public.rewards_shop_items i on i.id=v.shop_item_id
      where v.price_coins between 50 and (case when today>=date '2026-11-20' then 200 else 300 end) and v.available and i.status='available'
        and (i.stock is null or i.stock>0) and nullif(i.image_url,'') is not null
  ) offers where offers.name is distinct from previous_name order by gen_random_uuid() limit 1;
  if found then
    insert into public.rewards_red_button_rounds(day,starts_at,ends_at,prize_name,image_url,wear,variant_kind,price)
      values(today,case when previous_name is null then stamp else today::timestamp at time zone 'Europe/Moscow' end,
        (today+1)::timestamp at time zone 'Europe/Moscow',prize.name,prize.image_url,prize.wear,prize.variant_kind,prize.price);
  end if;
end $$;

create or replace function public.rewards_red_button_tick() returns void
language plpgsql set search_path='' as $$
declare
 stamp timestamptz; monday date; game public.rewards_red_button_rounds; best record;
 prize_id uuid; awarded uuid; fund integer;
begin
 perform pg_advisory_xact_lock(519701322070::bigint);
 stamp:=clock_timestamp();
 monday:=date_trunc('week',stamp at time zone 'Europe/Moscow')::date;
 if monday<date '2026-12-14' or exists(select 1 from public.rewards_red_button_rounds where not weekly and closed_at is null) then
   perform public.rewards_red_button_daily_tick();
 end if;
 if monday<date '2026-12-14' then return; end if;
 for game in select * from public.rewards_red_button_rounds where weekly and closed_at is null and ends_at<=stamp for update loop
   -- All thirty windows exist even if the player never returns.
   select w.user_id, sum(coalesce(floor(extract(epoch from w.pressed_at-w.opens_at)),3600))::integer delay,
          count(w.pressed_at) hits into best
   from public.rewards_red_button_windows w join public.rewards_users u on u.id=w.user_id
   where w.round_id=game.id and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
   group by w.user_id
   order by delay,hits desc,random() limit 1;
   awarded:=null;
   select count(*)*45 into fund from public.rewards_red_button_members where round_id=game.id;
   if best.user_id is not null then
     if game.price>0 then
       insert into public.rewards_prizes(name,image_url,status,unlimited,draw_weight,sell_price_coins)
         values(game.prize_name,game.image_url,'disabled',true,1,game.price) returning id into prize_id;
       insert into public.rewards_wins(user_id,prize_id,source_type,delivery_status,choice_status,item_wear,item_variant_kind)
         values(best.user_id,prize_id,'red_button','awaiting_choice','awaiting_choice',game.wear,game.variant_kind) returning id into awarded;
     end if;
     if fund>game.price then
       insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note)
         values(best.user_id,fund-game.price,'adjustment','Красная кнопка · приз недели · '||game.day);
     end if;
   end if;
   update public.rewards_red_button_rounds set closed_at=stamp,winner=best.user_id,winning_ms=best.delay::bigint*1000,win_id=awarded where id=game.id;
 end loop;
 insert into public.rewards_red_button_rounds(day,starts_at,ends_at,weekly,prize_name,price)
 values(monday,monday::timestamp at time zone 'Europe/Moscow',(monday+7)::timestamp at time zone 'Europe/Moscow',true,'Ожидаем участников',0)
 on conflict(day) do nothing;
end $$;

create function public.rewards_red_button_week(p_actor text,p_round uuid,p_request uuid,p_slot integer,p_hour integer)
returns jsonb language plpgsql set search_path='' as $$
declare
 stamp timestamptz; game public.rewards_red_button_rounds; player public.rewards_users;
 member public.rewards_red_button_members; next_window public.rewards_red_button_windows;
 registration boolean; joined boolean; participants integer; skin record; hits integer; missed integer; delay integer;
begin
 stamp:=clock_timestamp();
 -- Polls normally read a snapshot. Mutations and week rollover serialize with settlement.
 if p_round is not null or not exists(select 1 from public.rewards_red_button_rounds where weekly and starts_at<=stamp and ends_at>stamp) then
   perform public.rewards_red_button_tick();
   stamp:=clock_timestamp();
 end if;
 select * into game from public.rewards_red_button_rounds where weekly and starts_at<=stamp and ends_at>stamp;
 if game.id is null then raise exception 'round_closed'; end if;
 select * into player from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false);
 if not found then raise exception 'user_unavailable';end if;
 registration:=stamp<game.starts_at+interval '1 day';
 select * into member from public.rewards_red_button_members where round_id=game.id and user_id=player.id;
 joined:=found;
 if p_round is not null then
   if p_round<>game.id then raise exception 'round_closed';end if;
   if p_request is null or p_slot is null or p_slot not between 0 and 30 then raise exception 'invalid_request';end if;
   perform 1 from public.rewards_users where id=player.id and not banned and not participation_restricted for update;
   if not found then raise exception 'user_unavailable';end if;
   stamp:=clock_timestamp();
   if stamp>=game.ends_at then raise exception 'round_closed';end if;
   registration:=stamp<game.starts_at+interval '1 day';
   if p_slot=0 then
     if not joined then
       if not registration then raise exception 'registration_closed';end if;
       if p_hour is null or p_hour not between 0 and 14 then raise exception 'invalid_request';end if;
       if (select coalesce(sum(amount),0) from public.rewards_coin_transactions where user_id=player.id)<50 then raise exception 'insufficient_coins';end if;
       insert into public.rewards_red_button_members(round_id,user_id,last_press,registration_request) values(game.id,player.id,stamp,p_request);
       insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(player.id,-50,'adjustment','Красная кнопка · регистрация · '||game.day);
       -- Five independent two-hour blocks each day, with a full hour to respond.
       insert into public.rewards_red_button_windows(round_id,user_id,slot,opens_at)
         select game.id,player.id,d*5+n+1,game.starts_at+make_interval(days=>d+1,hours=>p_hour+2*n,secs=>floor(random()*3601))
         from generate_series(0,5) d cross join generate_series(0,4) n;
       joined:=true;
       select count(*) into participants from public.rewards_red_button_members where round_id=game.id;
       select case v.variant_kind when 'stattrak' then 'StatTrak™ ' when 'souvenir' then 'Сувенирный ' else '' end||i.name as name,
              i.image_url,v.wear,v.variant_kind,v.price_coins as price into skin
       from public.rewards_shop_item_variants v join public.rewards_shop_items i on i.id=v.shop_item_id
       where v.available and i.status='available' and (i.stock is null or i.stock>0) and v.price_coins between 1 and participants*45 and nullif(i.image_url,'') is not null
       order by v.price_coins desc,i.id,v.wear,v.variant_kind limit 1;
       update public.rewards_red_button_rounds set price=coalesce(skin.price,0),prize_name=coalesce(skin.name,'Монеты'),
         image_url=skin.image_url,wear=skin.wear,variant_kind=skin.variant_kind where id=game.id returning * into game;
     end if;
   elsif not exists(select 1 from public.rewards_red_button_windows where round_id=game.id and user_id=player.id and slot=p_slot and request_id=p_request) then
     update public.rewards_red_button_windows set pressed_at=stamp,request_id=p_request
       where round_id=game.id and user_id=player.id and slot=p_slot and pressed_at is null and opens_at<=stamp and stamp<opens_at+interval '1 hour';
     if not found then raise exception 'window_closed';end if;
     update public.rewards_red_button_members set last_press=stamp where round_id=game.id and user_id=player.id;
   end if;
 end if;
 select count(*) into participants from public.rewards_red_button_members where round_id=game.id;
 select count(pressed_at),count(*) filter(where pressed_at is null and opens_at+interval '1 hour'<=stamp),
   coalesce(sum(case when pressed_at is not null then floor(extract(epoch from pressed_at-opens_at)) when opens_at+interval '1 hour'<=stamp then 3600 else 0 end),0)
 into hits,missed,delay from public.rewards_red_button_windows where round_id=game.id and user_id=player.id;
 select * into next_window from public.rewards_red_button_windows where round_id=game.id and user_id=player.id and pressed_at is null and opens_at+interval '1 hour'>stamp order by slot limit 1;
 return jsonb_build_object('now',stamp,'canPlay',not coalesce(player.participation_restricted,false),'rules',jsonb_build_object('weekly',true,'entryCost',50),
   'round',jsonb_build_object('id',game.id,'endsAt',game.ends_at,'registrationEnds',game.starts_at+interval '1 day','registration',registration,
    'joined',joined,'playerCount',participants,'fund',participants*45,'prize',game.prize_name,'price',game.price,'wear',game.wear,'image',game.image_url,
    'slot',next_window.slot,'readyAt',next_window.opens_at,'hits',hits,'missed',missed,'delay',delay),
   'history',(select coalesce(jsonb_agg(to_jsonb(h) order by h.day desc),'[]') from (
     select r.day,coalesce(nullif(u.twitch_display_name,''),u.twitch_login) nick,r.prize_name skin,r.winning_ms duration,
       (select count(*)*45 from public.rewards_red_button_members m where m.round_id=r.id)-r.price extra
     from public.rewards_red_button_rounds r join public.rewards_users u on u.id=r.winner where r.weekly order by r.day desc limit 20) h));
end $$;

-- Existing clients may read both formats. Only the slot-aware endpoint can write
-- to the weekly game, so a delayed legacy click cannot become a paid entry.
alter function public.rewards_red_button(text,uuid,uuid) rename to rewards_red_button_daily;
create function public.rewards_red_button(p_actor text,p_round uuid default null,p_request uuid default null)
returns jsonb language plpgsql set search_path='' as $$
begin
 if clock_timestamp()<timestamptz '2026-12-14 00:00:00+03' then
   perform pg_advisory_xact_lock(519701322070::bigint);
   if clock_timestamp()<timestamptz '2026-12-14 00:00:00+03' then
     return public.rewards_red_button_daily(p_actor,p_round,p_request);
   end if;
 end if;
 if p_round is not null then raise exception 'round_closed';end if;
 return public.rewards_red_button_week(p_actor,null,null,null,null);
end $$;
revoke all on function public.rewards_red_button_daily_tick(), public.rewards_red_button(text,uuid,uuid),public.rewards_red_button_week(text,uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.rewards_red_button_daily_tick(),public.rewards_red_button(text,uuid,uuid),public.rewards_red_button_week(text,uuid,uuid,integer,integer) to service_role;
notify pgrst,'reload schema';
