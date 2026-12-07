-- Isolated private IRL preparation. No reward, inventory, ticket or public event writes.
create table public.rewards_irl_event(
 id boolean primary key default true check(id),
 revision int not null default 0 check(revision>=0),
 config jsonb not null default '{"date":"","streamUrl":"","donationUrl":"","goalKopecks":100000,"stepKopecks":250,"watchMinutes":60,"chatMessages":150,"donationTicketKopecks":10000,"donationTickets":5,"prizes":[null,null,null]}'::jsonb,
 streamer_id uuid,
 started_at timestamptz,
 closed_at timestamptz,
 total_kopecks bigint not null default 0 check(total_kopecks>=0 and total_kopecks<=9000000000000),
 payment_count bigint not null default 0 check(payment_count>=0),
 check((started_at is null and streamer_id is null and closed_at is null) or (started_at is not null and streamer_id is not null)),
 check(closed_at is null or closed_at>=started_at)
);
insert into public.rewards_irl_event(id) values(true);
create table public.rewards_irl_donations(
 event_id uuid primary key,
 streamer_id uuid not null,
 paid_at timestamptz not null,
 amount_kopecks bigint not null check(amount_kopecks between 50 and 1000000000),
 donor_name text not null check(length(donor_name)<=100)
);
alter table public.rewards_irl_event enable row level security;
alter table public.rewards_irl_donations enable row level security;
revoke all on public.rewards_irl_event,public.rewards_irl_donations from public,anon,authenticated;
grant select,update on public.rewards_irl_event to service_role;
grant select,insert on public.rewards_irl_donations to service_role;
-- Atomic start binds the immutable Donli profile; no backdating or reset.
create function public.rewards_irl_begin(p_revision int,p_streamer uuid) returns jsonb
language plpgsql set search_path='' as $$
declare r public.rewards_irl_event;
begin
 if p_streamer is null then raise exception 'invalid_profile';end if;
 update public.rewards_irl_event set started_at=clock_timestamp(),streamer_id=p_streamer,revision=revision+1
 where id and revision=p_revision and started_at is null returning * into r;
 if not found then raise exception 'irl_conflict';end if;
 return jsonb_build_object('startedAt',r.started_at,'revision',r.revision);
end$$;
-- Freeze the payment window; the poller continues reconciling until its end.
create function public.rewards_irl_close(p_revision int) returns jsonb
language plpgsql set search_path='' as $$
declare r public.rewards_irl_event;
begin
 update public.rewards_irl_event set closed_at=clock_timestamp(),revision=revision+1
 where id and revision=p_revision and started_at is not null and closed_at is null returning * into r;
 if not found then raise exception 'irl_conflict';end if;
 return jsonb_build_object('closedAt',r.closed_at,'revision',r.revision);
end$$;
create function public.rewards_irl_capture(p_event uuid,p_streamer uuid,p_paid_at timestamptz,p_amount bigint,p_donor text) returns boolean
language plpgsql set search_path='' as $$
declare r public.rewards_irl_event;
begin
 if p_event is null or p_streamer is null or p_paid_at is null or p_amount is null or p_amount not between 50 and 1000000000 or p_paid_at>clock_timestamp() then raise exception 'invalid_payment';end if;
 select * into r from public.rewards_irl_event where id for update;
 if not found or r.started_at is null or r.streamer_id<>p_streamer or p_paid_at<r.started_at or (r.closed_at is not null and p_paid_at>=r.closed_at) then return false;end if;
 insert into public.rewards_irl_donations(event_id,streamer_id,paid_at,amount_kopecks,donor_name)
 values(p_event,p_streamer,p_paid_at,p_amount,left(coalesce(p_donor,''),100)) on conflict do nothing;
 if not found then return false;end if;
 update public.rewards_irl_event set total_kopecks=total_kopecks+p_amount,payment_count=payment_count+1 where id;
 return true;
end$$;
revoke all on function public.rewards_irl_begin(int,uuid),public.rewards_irl_close(int),public.rewards_irl_capture(uuid,uuid,timestamptz,bigint,text) from public,anon,authenticated;
grant execute on function public.rewards_irl_begin(int,uuid),public.rewards_irl_close(int),public.rewards_irl_capture(uuid,uuid,timestamptz,bigint,text) to service_role;
notify pgrst,'reload schema';
