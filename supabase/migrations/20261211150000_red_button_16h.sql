create or replace function public.rewards_red_button_week(p_actor text,p_round uuid,p_request uuid,p_slot integer,p_hour integer)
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
       if p_hour is null or p_hour not between 0 and 8 then raise exception 'invalid_request';end if;
       if (select coalesce(sum(amount),0) from public.rewards_coin_transactions where user_id=player.id)<50 then raise exception 'insufficient_coins';end if;
       insert into public.rewards_red_button_members(round_id,user_id,last_press,registration_request) values(game.id,player.id,stamp,p_request);
       insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(player.id,-50,'adjustment','Красная кнопка · регистрация · '||game.day);
       -- Five 192-minute blocks span 16 hours. Allow up to 132 minutes of jitter per block, leaving a full hour to press.
       insert into public.rewards_red_button_windows(round_id,user_id,slot,opens_at)
         select game.id,player.id,d*5+n+1,game.starts_at+make_interval(days=>d+1,hours=>p_hour,mins=>192*n,secs=>floor(random()*(132*60+1)))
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
