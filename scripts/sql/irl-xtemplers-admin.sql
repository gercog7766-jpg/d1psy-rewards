-- Closed IRL warm-up. No public page, no wallet or prize issuance.
-- Run once in a transaction after the Winterfest independent activity migration.
create table public.rewards_irl_event(
 id boolean primary key check(id), revision integer not null default 0,
 broadcaster text, starts_at timestamptz not null default '2026-12-25T11:00:00Z' check(starts_at='2026-12-25T11:00:00Z'),
 ends_at timestamptz, enabled boolean not null default false,
 ticket_rub integer not null default 100 check(ticket_rub between 1 and 10000000),
 ticket_count integer not null default 0 check(ticket_count between 0 and 1000),
 prizes jsonb not null default '[null,null,null]'::jsonb check(jsonb_typeof(prizes)='array' and jsonb_array_length(prizes)=3),
 check(ends_at is null or (ends_at>starts_at and ends_at<=starts_at+interval '24 hours')),
 check(not enabled or (broadcaster is not null and ends_at is not null))
);
insert into public.rewards_irl_event(id) values(true);
create table public.rewards_irl_activity(
 user_id uuid primary key references public.rewards_users(id), seconds bigint not null default 0 check(seconds>=0),
 messages bigint not null default 0 check(messages>=0)
);
create table public.rewards_irl_presence(user_id uuid primary key references public.rewards_users(id));
create table public.rewards_irl_clock(id boolean primary key check(id),observed_at timestamptz);
insert into public.rewards_irl_clock(id) values(true);
create table public.rewards_irl_messages(event_id text primary key);
create table public.rewards_irl_donations(
 event_id uuid primary key, streamer_id uuid not null, donor text, amount_kopecks bigint not null check(amount_kopecks>0),
 paid_at timestamptz not null, status text not null default 'pending' check(status in ('pending','confirmed','rejected')),
 user_id uuid references public.rewards_users(id), reviewed_at timestamptz, reviewed_by text,
 check((status='confirmed')=(user_id is not null))
);
do $$declare t text;begin
 foreach t in array array['rewards_irl_event','rewards_irl_activity','rewards_irl_presence','rewards_irl_clock','rewards_irl_messages','rewards_irl_donations'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 execute format('create policy irl_service_only on public.%I for all to service_role using (true) with check (true)',t);
 end loop;
end$$;

create function public.rewards_irl_channel(p_channel text) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_channel and lower(login)='xtemplers' and status='approved')
$$;

-- Revision checks and row locking serialize configuration with payment review.
create function public.rewards_irl_configure(p_revision integer,p_end timestamptz,p_enabled boolean,p_rub integer,p_count integer,p_prizes jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare s public.rewards_irl_event; target text;
begin
 select * into s from public.rewards_irl_event where id for update;
 if s.revision<>p_revision then raise exception 'stale_revision';end if;
 select broadcaster_id into target from public.rewards_streamer_live_profiles where lower(login)='xtemplers' and status='approved';
 if p_enabled and (target is null or p_end is null or p_end<=clock_timestamp()) then raise exception 'irl_channel_or_period';end if;
 if s.broadcaster is not null and target is distinct from s.broadcaster then raise exception 'irl_channel_changed';end if;
 -- Once collection starts, keep the same window and tariff; disabling collection is allowed.
 if clock_timestamp()>=s.starts_at and s.enabled and (p_end is distinct from s.ends_at or p_rub<>s.ticket_rub or p_count<>s.ticket_count) then raise exception 'irl_event_locked';end if;
 if (exists(select 1 from public.rewards_irl_activity) or exists(select 1 from public.rewards_irl_donations))
 and (p_end is distinct from s.ends_at or p_rub<>s.ticket_rub or p_count<>s.ticket_count) then raise exception 'irl_event_locked';end if;
 update public.rewards_irl_event set revision=revision+1,broadcaster=coalesce(s.broadcaster,target),ends_at=p_end,enabled=p_enabled,ticket_rub=p_rub,ticket_count=p_count,prizes=p_prizes where id returning * into s;
 if not p_enabled then delete from public.rewards_irl_presence;update public.rewards_irl_clock set observed_at=null where id;end if;
 return to_jsonb(s);
end$$;

-- Count the same verified Twitch chat presence as WINTERFEST, but only the configured channel and event window.
create function public.rewards_irl_sample(p_at timestamptz,p_channels jsonb) returns void language plpgsql set search_path='' as $$
declare e public.rewards_irl_event; prior timestamptz; delta int;
begin
 select * into e from public.rewards_irl_event where id for share;
 if not e.enabled or p_at<e.starts_at or p_at>=e.ends_at or not public.rewards_irl_channel(e.broadcaster) then return;end if;
 if abs(extract(epoch from p_at-clock_timestamp()))>90 or jsonb_typeof(p_channels) is distinct from 'array' or jsonb_array_length(p_channels)>200 then return;end if;
 select observed_at into prior from public.rewards_irl_clock where id for update;
 if prior is not null and p_at<=prior then return;end if;
 delta:=case when prior>=e.starts_at and p_at-prior<=interval '6 minutes' then least(300,greatest(0,floor(extract(epoch from p_at-prior))::int)) else 0 end;
 if exists(select 1 from public.rewards_clan_chat_channels where broadcaster=e.broadcaster and authorized_at is not null and last_error is null) then
  insert into public.rewards_irl_activity(user_id,seconds)
  select distinct u.id,delta from jsonb_array_elements(p_channels) x
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x->'viewers')='array' then x->'viewers' else '[]'::jsonb end) v(value)
  join public.rewards_users u on u.twitch_user_id=v.value join public.rewards_irl_presence p on p.user_id=u.id
  where delta>0 and x->>'broadcaster'=e.broadcaster and x->>'live'='true' and u.twitch_user_id<>e.broadcaster and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
  on conflict(user_id) do update set seconds=rewards_irl_activity.seconds+excluded.seconds;
  delete from public.rewards_irl_presence;
  insert into public.rewards_irl_presence(user_id)
  select distinct u.id from jsonb_array_elements(p_channels) x
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x->'viewers')='array' then x->'viewers' else '[]'::jsonb end) v(value)
  join public.rewards_users u on u.twitch_user_id=v.value
  where x->>'broadcaster'=e.broadcaster and x->>'live'='true' and u.twitch_user_id<>e.broadcaster and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
  on conflict do nothing;
 else delete from public.rewards_irl_presence;end if;
 update public.rewards_irl_clock set observed_at=p_at where id;
end$$;
create function public.rewards_irl_message(p_channel text,p_actor text,p_id text,p_at timestamptz) returns void language plpgsql set search_path='' as $$
declare e public.rewards_irl_event; u uuid;
begin
 select * into e from public.rewards_irl_event where id for share;
 if not e.enabled or p_channel is distinct from e.broadcaster or p_actor=p_channel or p_at<e.starts_at or p_at>=e.ends_at or not public.rewards_irl_channel(p_channel)
 or p_id is null or length(p_id) not between 1 and 200 or abs(extract(epoch from p_at-clock_timestamp()))>600 then return;end if;
 if not exists(select 1 from public.rewards_live_economy_channels where broadcaster=p_channel and live and observed_at>clock_timestamp()-interval '6 minutes') then return;end if;
 if not exists(select 1 from public.rewards_clan_chat_channels where broadcaster=p_channel and authorized_at is not null and last_error is null) then return;end if;
 select id into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);if not found then return;end if;
 insert into public.rewards_irl_messages values(p_id) on conflict do nothing;if not found then return;end if;
 insert into public.rewards_irl_activity(user_id,messages) values(u,1) on conflict(user_id) do update set messages=rewards_irl_activity.messages+1;
end$$;
-- Receipt import and configuration are serialized; a retry cannot reset an owner decision.
create function public.rewards_irl_import(p_revision integer,p_streamer uuid,p_rows jsonb) returns integer language plpgsql set search_path='' as $$
declare e public.rewards_irl_event; inserted integer;
begin
 select * into e from public.rewards_irl_event where id for update;
 if e.revision<>p_revision or e.ends_at is null or clock_timestamp()<e.starts_at or not public.rewards_irl_channel(e.broadcaster) then raise exception 'irl_channel_or_period';end if;
 if not exists(select 1 from public.rewards_partner_donli_credentials c where c.broadcaster_id=e.broadcaster and c.streamer_id=p_streamer) then raise exception 'donli_wrong_profile';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>100 then raise exception 'invalid_receipts';end if;
 if exists(select 1 from jsonb_to_recordset(p_rows) as x(event_id uuid,streamer_id uuid,donor text,amount_kopecks bigint,paid_at timestamptz)
 where x.event_id is null or x.streamer_id is distinct from p_streamer or x.amount_kopecks is null or x.amount_kopecks<=0 or x.paid_at is null or x.paid_at<e.starts_at or x.paid_at>=e.ends_at or x.paid_at>clock_timestamp()) then raise exception 'invalid_receipts';end if;
 insert into public.rewards_irl_donations(event_id,streamer_id,donor,amount_kopecks,paid_at)
 select x.event_id,x.streamer_id,x.donor,x.amount_kopecks,x.paid_at from jsonb_to_recordset(p_rows) as x(event_id uuid,streamer_id uuid,donor text,amount_kopecks bigint,paid_at timestamptz)
 on conflict(event_id) do nothing;
 get diagnostics inserted=row_count;return inserted;
end$$;
-- A paid provider receipt can be reviewed once; owner attribution is explicit.
create function public.rewards_irl_review(p_id uuid,p_actor text,p_action text,p_login text) returns jsonb language plpgsql set search_path='' as $$
declare e public.rewards_irl_event; d public.rewards_irl_donations; u uuid;
begin
 select * into e from public.rewards_irl_event where id for update;
 if not exists(select 1 from public.rewards_streamers where is_primary and enabled and twitch_broadcaster_id=p_actor) then raise exception 'owner_required';end if;
 select * into d from public.rewards_irl_donations where event_id=p_id for update;
 if not found or d.status<>'pending' then raise exception 'donation_not_pending';end if;
 if p_action='confirm' then
 if e.ticket_count<=0 or e.ends_at is null or d.paid_at<e.starts_at or d.paid_at>=e.ends_at or d.paid_at>clock_timestamp() then raise exception 'irl_donation_rule_or_period';end if;
 select id into u from public.rewards_users where lower(twitch_login)=lower(p_login) and twitch_user_id<>e.broadcaster and twitch_user_id<>p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);
 if not found then raise exception 'unknown_user';end if;
 elsif p_action<>'reject' then raise exception 'invalid_review';end if;
 update public.rewards_irl_donations set status=case when p_action='confirm' then 'confirmed' else 'rejected' end,user_id=u,reviewed_at=clock_timestamp(),reviewed_by=p_actor where event_id=p_id returning * into d;
 return to_jsonb(d);
end$$;
create function public.rewards_irl_ticket_rows() returns table(user_id uuid,login text,seconds bigint,messages bigint,kopecks bigint,watch_tickets bigint,chat_tickets bigint,donation_tickets bigint) language sql stable set search_path='' as $$
 with donations as(select d.user_id,sum(d.amount_kopecks)::bigint kopecks from public.rewards_irl_donations d where status='confirmed' group by d.user_id),
 ids as(select a.user_id from public.rewards_irl_activity a union select d.user_id from donations d)
 select u.id,u.twitch_login,coalesce(a.seconds,0),coalesce(a.messages,0),coalesce(d.kopecks,0),
 coalesce(a.seconds,0)/3600,coalesce(a.messages,0)/150,(coalesce(d.kopecks,0)/(e.ticket_rub::bigint*100))*e.ticket_count
 from ids join public.rewards_users u on u.id=ids.user_id cross join public.rewards_irl_event e
 left join public.rewards_irl_activity a on a.user_id=u.id left join donations d on d.user_id=u.id
 where not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false) and u.twitch_user_id<>e.broadcaster
 and not exists(select 1 from public.rewards_streamers s where s.is_primary and s.enabled and s.twitch_broadcaster_id=u.twitch_user_id)
$$;
create function public.rewards_irl_paid_total() returns bigint language sql stable set search_path='' as $$
 select coalesce(sum(amount_kopecks),0)::bigint from public.rewards_irl_donations
$$;
-- Preserve the existing payout and Winterfest entry points verbatim; isolate IRL errors.
alter function public.rewards_live_economy_sample(timestamptz,jsonb) rename to rewards_live_economy_sample_pre_irl;
alter function public.rewards_live_economy_message(text,text,text,timestamptz) rename to rewards_live_economy_message_pre_irl;
create function public.rewards_live_economy_sample(p_at timestamptz,p_channels jsonb) returns void language plpgsql set search_path='' as $$
begin perform public.rewards_live_economy_sample_pre_irl(p_at,p_channels);begin perform public.rewards_irl_sample(p_at,p_channels);exception when others then raise warning 'irl_sample_failed %',SQLSTATE;end;end$$;
create function public.rewards_live_economy_message(p_channel text,p_actor text,p_id text,p_at timestamptz) returns void language plpgsql set search_path='' as $$
begin perform public.rewards_live_economy_message_pre_irl(p_channel,p_actor,p_id,p_at);begin perform public.rewards_irl_message(p_channel,p_actor,p_id,p_at);exception when others then raise warning 'irl_message_failed %',SQLSTATE;end;end$$;
do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'rewards_irl_%' or p.proname in ('rewards_live_economy_sample','rewards_live_economy_message')) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end$$;
notify pgrst,'reload schema';
