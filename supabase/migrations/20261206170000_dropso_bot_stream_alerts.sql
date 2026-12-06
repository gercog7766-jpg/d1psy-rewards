alter table public.rewards_dropso_bot add column if not exists channel_snapshot jsonb;
notify pgrst,'reload schema';
