-- Independent Winterfest donation intake. Provider alerts are pending until the
-- owner verifies settlement and the actual payment timestamp against Twitch.
create table if not exists public.rewards_winterfest_stream_windows(
 broadcaster text not null, stream_id text not null,
 started_at timestamptz not null, last_seen_at timestamptz not null,
 primary key(broadcaster,stream_id), check(last_seen_at>=started_at)
);
create table if not exists public.rewards_winterfest_donations(
 provider text not null check(provider in ('donationalerts','ihaq')),
 event_id text not null, broadcaster text not null,
 amount_kopecks bigint not null check(amount_kopecks between 50 and 1000000000),
 donor text not null default '', claimed_user_id uuid,
 event_at timestamptz not null, provider_timestamp boolean not null,
 received_at timestamptz not null default clock_timestamp(),
 status text not null default 'pending' check(status in ('pending','confirmed','rejected')),
 user_id uuid references public.rewards_users(id), paid_at timestamptz,
 stream_id text, reviewed_at timestamptz, reviewed_by text,
 primary key(provider,event_id),
 foreign key(broadcaster,stream_id) references public.rewards_winterfest_stream_windows(broadcaster,stream_id),
 check(status<>'confirmed' or (user_id is not null and paid_at is not null and stream_id is not null))
);
create index if not exists rewards_winterfest_donations_user_idx on public.rewards_winterfest_donations(user_id) where status='confirmed';
alter table public.rewards_winterfest_stream_windows enable row level security;
alter table public.rewards_winterfest_donations enable row level security;
revoke all on public.rewards_winterfest_stream_windows,public.rewards_winterfest_donations from public,anon,authenticated;
grant select,insert,update on public.rewards_winterfest_stream_windows,public.rewards_winterfest_donations to service_role;
create or replace function public.rewards_winterfest_stream_observe(p_channel text,p_stream_id text,p_started_at timestamptz,p_observed_at timestamptz)
returns void language plpgsql set search_path='' as $$
begin
 if p_channel !~ '^[0-9]{1,30}$' or p_stream_id !~ '^[0-9]{1,30}$' or p_started_at is null or p_observed_at is null or p_started_at>p_observed_at or p_observed_at>clock_timestamp()+interval '30 seconds' then raise exception 'invalid_stream';end if;
 if p_observed_at<'2026-12-06T21:00:00Z'::timestamptz or p_started_at>='2026-12-31T21:00:00Z'::timestamptz then return;end if;
 insert into public.rewards_winterfest_stream_windows(broadcaster,stream_id,started_at,last_seen_at) values(p_channel,p_stream_id,p_started_at,p_observed_at)
 on conflict(broadcaster,stream_id) do update set last_seen_at=greatest(rewards_winterfest_stream_windows.last_seen_at,excluded.last_seen_at)
 where rewards_winterfest_stream_windows.started_at=excluded.started_at;
end $$;
create or replace function public.rewards_winterfest_donation_capture(p_provider text,p_event text,p_channel text,p_rub numeric,p_donor text,p_code uuid,p_at timestamptz,p_provider_timestamp boolean)
returns void language plpgsql set search_path='' as $$
begin
 if p_provider is null or p_provider not in ('donationalerts','ihaq') or p_event is null or length(p_event)>100 or length(p_event)=0 or p_channel is null or p_channel !~ '^[0-9]{1,30}$' or p_rub is null or p_rub<0.5 or p_rub>10000000 or p_rub*100<>trunc(p_rub*100) or p_at is null or p_at>clock_timestamp()+interval '30 seconds' or p_provider_timestamp is null then raise exception 'invalid_donation';end if;
 if p_at<'2026-12-06T21:00:00Z'::timestamptz or p_at>='2026-12-31T21:00:00Z'::timestamptz then return;end if;
 insert into public.rewards_winterfest_donations(provider,event_id,broadcaster,amount_kopecks,donor,claimed_user_id,event_at,provider_timestamp)
 values(p_provider,p_event,p_channel,(p_rub*100)::bigint,left(coalesce(p_donor,''),100),p_code,p_at,p_provider_timestamp)
 on conflict(provider,event_id) do nothing;
end $$;
create or replace function public.rewards_winterfest_donation_review(p_provider text,p_event text,p_channel text,p_actor text,p_action text,p_login text,p_paid_at timestamptz)
returns jsonb language plpgsql set search_path='' as $$
declare d public.rewards_winterfest_donations%rowtype; uid uuid; paid timestamptz; sid text;
begin
 if p_actor is distinct from p_channel or p_action is null or p_action not in ('confirm','reject') then raise exception 'invalid_review';end if;
 select * into d from public.rewards_winterfest_donations where provider=p_provider and event_id=p_event and broadcaster=p_channel for update;
 if not found then raise exception 'donation_not_found';end if;
 if p_action='reject' then
 update public.rewards_winterfest_donations set status='rejected',reviewed_at=clock_timestamp(),reviewed_by=p_actor where provider=p_provider and event_id=p_event;
 return jsonb_build_object('status','rejected');
 end if;
 if d.status='confirmed' then return jsonb_build_object('status','confirmed');end if;
 if d.status<>'pending' then raise exception 'donation_not_pending';end if;
 paid:=case when d.provider_timestamp then d.event_at else p_paid_at end;
 if paid is null or paid<'2026-12-06T21:00:00Z'::timestamptz or paid>='2026-12-31T21:00:00Z'::timestamptz or paid>clock_timestamp() or (not d.provider_timestamp and paid>d.received_at+interval '30 seconds') then raise exception 'invalid_payment_time';end if;
 select w.stream_id into sid from public.rewards_winterfest_stream_windows w where w.broadcaster=d.broadcaster and w.started_at<=paid and w.last_seen_at>=paid order by w.started_at desc limit 1;
 if sid is null then raise exception 'stream_not_verified';end if;
 if d.claimed_user_id is not null then
 select u.id into uid from public.rewards_users u where u.id=d.claimed_user_id;
 if uid is null then raise exception 'invalid_donation_code';end if;
 if nullif(trim(p_login),'') is not null and not exists(select 1 from public.rewards_users u where u.id=uid and lower(u.twitch_login)=lower(trim(p_login))) then raise exception 'donation_code_mismatch';end if;
 else
 select u.id into uid from public.rewards_users u where lower(u.twitch_login)=lower(trim(p_login)) limit 1;
 end if;
 if uid is null then raise exception 'unknown_user';end if;
 update public.rewards_winterfest_donations set status='confirmed',user_id=uid,paid_at=paid,stream_id=sid,reviewed_at=clock_timestamp(),reviewed_by=p_actor where provider=p_provider and event_id=p_event;
 return jsonb_build_object('status','confirmed');
end $$;
revoke all on function public.rewards_winterfest_stream_observe(text,text,timestamptz,timestamptz), public.rewards_winterfest_donation_capture(text,text,text,numeric,text,uuid,timestamptz,boolean), public.rewards_winterfest_donation_review(text,text,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_winterfest_stream_observe(text,text,timestamptz,timestamptz), public.rewards_winterfest_donation_capture(text,text,text,numeric,text,uuid,timestamptz,boolean), public.rewards_winterfest_donation_review(text,text,text,text,text,text,timestamptz) to service_role;
notify pgrst,'reload schema';
