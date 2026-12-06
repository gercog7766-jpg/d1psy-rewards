create table if not exists public.rewards_dropso_bot_channels (
 broadcaster_id text primary key references public.rewards_streamer_live_profiles(broadcaster_id),
 enabled boolean not null default false,
 settings jsonb,
 round jsonb,
 channel_snapshot jsonb,
 updated_at timestamptz not null default now()
);
alter table public.rewards_dropso_bot_channels enable row level security;
revoke all on public.rewards_dropso_bot_channels from public,anon,authenticated;
grant select,insert,update on public.rewards_dropso_bot_channels to service_role;
notify pgrst,'reload schema';
