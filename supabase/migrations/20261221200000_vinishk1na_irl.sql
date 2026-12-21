-- Isolated edition. The retired IRL event and its receipts remain untouched.
create table if not exists public.rewards_pizza_event(
 id boolean primary key check(id), broadcaster text, enabled boolean not null default true,
 starts_at timestamptz not null default '2026-12-22 00:00+03', stream_at timestamptz not null default '2027-01-09 15:00+03',
 ends_at timestamptz not null default '2027-01-10 00:00+03',
 ticket_rub integer not null default 100 check(ticket_rub>0), ticket_count integer not null default 0 check(ticket_count>=0)
);
do $$
begin
 if not exists(select 1 from public.rewards_pizza_event) then
  insert into public.rewards_pizza_event(id,broadcaster)
  values(true,(select broadcaster_id from public.rewards_streamer_live_profiles where lower(login)='vinishk1na' and status='approved'));
  if to_regclass('public.rewards_irl_event') is not null then
   update public.rewards_pizza_event p set ticket_rub=e.ticket_rub,ticket_count=e.ticket_count
   from public.rewards_irl_event e where e.id;
  end if;
 end if;
 update public.rewards_pizza_event set broadcaster=(select broadcaster_id from public.rewards_streamer_live_profiles where lower(login)='vinishk1na' and status='approved') where broadcaster is null;
end$$;
create table if not exists public.rewards_pizza_activity(
 user_id uuid primary key references public.rewards_users(id), seconds bigint not null default 0 check(seconds>=0),
 messages bigint not null default 0 check(messages>=0)
);
create table if not exists public.rewards_pizza_presence(user_id uuid primary key references public.rewards_users(id));
create table if not exists public.rewards_pizza_clock(id boolean primary key check(id),observed_at timestamptz);
insert into public.rewards_pizza_clock(id) values(true) on conflict do nothing;
create table if not exists public.rewards_pizza_messages(event_id text primary key);

create table if not exists public.rewards_pizza_donations(
 event_id text primary key, donor text not null, amount_kopecks bigint not null check(amount_kopecks>0),
 paid_at timestamptz not null, user_id uuid references public.rewards_users(id), reviewed_at timestamptz
);
create or replace function public.rewards_pizza_channel(p_channel text) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_channel and lower(login)='vinishk1na' and status='approved')
$$;


create or replace function public.rewards_pizza_sample(p_at timestamptz,p_channels jsonb) returns void language plpgsql set search_path='' as $$
declare e public.rewards_pizza_event; prior timestamptz; delta int;
begin
 select * into e from public.rewards_pizza_event where id for share;
 if not e.enabled or p_at<e.starts_at or p_at>=e.ends_at or not public.rewards_pizza_channel(e.broadcaster) then return;end if;
 if abs(extract(epoch from p_at-clock_timestamp()))>90 or jsonb_typeof(p_channels) is distinct from 'array' or jsonb_array_length(p_channels)>200 then return;end if;
 select observed_at into prior from public.rewards_pizza_clock where id for update;
 if prior is not null and p_at<=prior then return;end if;
 delta:=case when prior>=e.starts_at and p_at-prior<=interval '6 minutes' then least(300,greatest(0,floor(extract(epoch from p_at-prior))::int)) else 0 end;
 if exists(select 1 from public.rewards_clan_chat_channels where broadcaster=e.broadcaster and authorized_at is not null and last_error is null) then
  insert into public.rewards_pizza_activity(user_id,seconds)
  select distinct u.id,delta from jsonb_array_elements(p_channels) x
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x->'viewers')='array' then x->'viewers' else '[]'::jsonb end) v(value)
  join public.rewards_users u on u.twitch_user_id=v.value join public.rewards_pizza_presence p on p.user_id=u.id
  where delta>0 and x->>'broadcaster'=e.broadcaster and x->>'live'='true' and u.twitch_user_id<>e.broadcaster and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
  on conflict(user_id) do update set seconds=rewards_pizza_activity.seconds+excluded.seconds;
  delete from public.rewards_pizza_presence;
  insert into public.rewards_pizza_presence(user_id)
  select distinct u.id from jsonb_array_elements(p_channels) x
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x->'viewers')='array' then x->'viewers' else '[]'::jsonb end) v(value)
  join public.rewards_users u on u.twitch_user_id=v.value
  where x->>'broadcaster'=e.broadcaster and x->>'live'='true' and u.twitch_user_id<>e.broadcaster and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
  on conflict do nothing;
 else delete from public.rewards_pizza_presence;end if;
 update public.rewards_pizza_clock set observed_at=p_at where id;
end$$;
create or replace function public.rewards_pizza_message(p_channel text,p_actor text,p_id text,p_at timestamptz) returns void language plpgsql set search_path='' as $$
declare e public.rewards_pizza_event; u uuid;
begin
 select * into e from public.rewards_pizza_event where id for share;
 if not e.enabled or p_channel is distinct from e.broadcaster or p_actor=p_channel or p_at<e.starts_at or p_at>=e.ends_at or not public.rewards_pizza_channel(p_channel)
 or p_id is null or length(p_id) not between 1 and 200 or abs(extract(epoch from p_at-clock_timestamp()))>600 then return;end if;
 if not exists(select 1 from public.rewards_live_economy_channels where broadcaster=p_channel and live and observed_at>clock_timestamp()-interval '6 minutes') then return;end if;
 if not exists(select 1 from public.rewards_clan_chat_channels where broadcaster=p_channel and authorized_at is not null and last_error is null) then return;end if;
 select id into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);if not found then return;end if;
 insert into public.rewards_pizza_messages values(p_id) on conflict do nothing;if not found then return;end if;
 insert into public.rewards_pizza_activity(user_id,messages) values(u,1) on conflict(user_id) do update set messages=rewards_pizza_activity.messages+1;
end$$;

create or replace function public.rewards_pizza_import(p_channel text,p_rows jsonb) returns void language sql set search_path='' as $$
 insert into public.rewards_pizza_donations(event_id,donor,amount_kopecks,paid_at)
 select r.receipt,left(coalesce(r.donor,''),100),r.amount,r.paid
 from jsonb_to_recordset(p_rows) as r(receipt text, donor text, amount bigint, paid timestamptz)
 cross join public.rewards_pizza_event e where e.enabled and e.broadcaster=p_channel and public.rewards_pizza_channel(p_channel)
 and r.receipt ~ '^[0-9]{1,30}$' and r.amount between 50 and 1000000000
 and r.paid>=e.starts_at and r.paid<e.ends_at and r.paid<=clock_timestamp()
 on conflict(event_id) do nothing
$$;
create or replace function public.rewards_pizza_ticket_rows() returns table(user_id uuid,login text,seconds bigint,messages bigint,kopecks bigint,watch_tickets bigint,chat_tickets bigint,donation_tickets bigint) language sql stable set search_path='' as $$
 with donations as(select d.user_id,sum(d.amount_kopecks)::bigint kopecks from public.rewards_pizza_donations d where d.user_id is not null group by d.user_id),
 ids as(select a.user_id from public.rewards_pizza_activity a union select d.user_id from donations d)
 select u.id,u.twitch_login,coalesce(a.seconds,0),coalesce(a.messages,0),coalesce(d.kopecks,0),
 coalesce(a.seconds,0)/3600,coalesce(a.messages,0)/150,(coalesce(d.kopecks,0)/(e.ticket_rub::bigint*100))*e.ticket_count
 from ids join public.rewards_users u on u.id=ids.user_id cross join public.rewards_pizza_event e
 left join public.rewards_pizza_activity a on a.user_id=u.id left join donations d on d.user_id=u.id
 where not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false) and u.twitch_user_id<>e.broadcaster
 and not exists(select 1 from public.rewards_streamers s where s.is_primary and s.enabled and s.twitch_broadcaster_id=u.twitch_user_id)
$$;
create or replace function public.rewards_pizza_paid_total() returns bigint language sql stable set search_path='' as $$
 select coalesce(sum(amount_kopecks),0)::bigint from public.rewards_pizza_donations
$$;

create or replace function public.rewards_pizza_stats() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('amount',public.rewards_pizza_paid_total(),'players',count(*) filter(where tickets>0),'total',coalesce(sum(tickets),0))
 from (select watch_tickets+chat_tickets+donation_tickets tickets from public.rewards_pizza_ticket_rows()) t
$$;
-- Wrap the deployed live handlers once. Forward all existing jobs, including Winter Fest.
do $$
begin
 if to_regprocedure('public.rewards_live_economy_sample_before_pizza(timestamptz,jsonb)') is null then
  alter function public.rewards_live_economy_sample(timestamptz,jsonb) rename to rewards_live_economy_sample_before_pizza;
  alter function public.rewards_live_economy_message(text,text,text,timestamptz) rename to rewards_live_economy_message_before_pizza;
 end if;
end$$;
create or replace function public.rewards_live_economy_sample(p_at timestamptz,p_channels jsonb) returns void language plpgsql set search_path='' as $$
begin perform public.rewards_live_economy_sample_before_pizza(p_at,p_channels);begin perform public.rewards_pizza_sample(p_at,p_channels);exception when others then raise warning 'irl_sample_failed %',SQLSTATE;end;end$$;
create or replace function public.rewards_live_economy_message(p_channel text,p_actor text,p_id text,p_at timestamptz) returns void language plpgsql set search_path='' as $$
begin perform public.rewards_live_economy_message_before_pizza(p_channel,p_actor,p_id,p_at);begin perform public.rewards_pizza_message(p_channel,p_actor,p_id,p_at);exception when others then raise warning 'irl_message_failed %',SQLSTATE;end;end$$;
do $$
declare t text; f regprocedure;
begin
 foreach t in array array['event','activity','presence','clock','messages','donations'] loop
  execute format('alter table public.%I enable row level security','rewards_pizza_'||t);
  execute format('revoke all on public.%I from public,anon,authenticated','rewards_pizza_'||t);
  execute format('grant select,insert,update,delete on public.%I to service_role','rewards_pizza_'||t);
 end loop;
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
  and (starts_with(proname,'rewards_pizza_') or proname in ('rewards_live_economy_sample','rewards_live_economy_message'))
 loop
  execute format('revoke execute on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end$$;
notify pgrst,'reload schema';
