create table if not exists public.rewards_dropso_bot (
 id boolean primary key default true check(id),
 ciphertext text,
 enabled boolean not null default false,
 commands jsonb not null default '{"!dropso":"https://dropso.site","!босс":"https://dropso.site/live-boss","!контракт":"https://dropso.site/most-wanted","!челлендж":"https://dropso.site/challenges"}',
 timer_text text not null default '',
 timer_minutes integer not null default 15 check(timer_minutes between 5 and 120),
 round jsonb,
 updated_at timestamptz not null default now()
);
alter table public.rewards_dropso_bot enable row level security;
revoke all on public.rewards_dropso_bot from public,anon,authenticated;
grant select,insert,update on public.rewards_dropso_bot to service_role;
insert into public.rewards_dropso_bot(id) values(true) on conflict do nothing;
create table if not exists public.rewards_dropso_bot_entries (
 round_id uuid not null, actor text not null, login text not null,
 created_at timestamptz not null default now(), primary key(round_id,actor)
);
alter table public.rewards_dropso_bot_entries enable row level security;
revoke all on public.rewards_dropso_bot_entries from public,anon,authenticated;
grant select,insert on public.rewards_dropso_bot_entries to service_role;
notify pgrst,'reload schema';
