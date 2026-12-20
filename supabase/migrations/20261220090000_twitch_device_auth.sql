-- Device grants are only read by the backend. The existing resolver never returns them.
alter table public.rewards_device_sessions add column if not exists twitch_grant text;
revoke all on public.rewards_device_sessions from public, anon, authenticated;
notify pgrst, 'reload schema';
