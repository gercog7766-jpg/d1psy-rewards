alter table public.rewards_dropso_bot add column if not exists settings jsonb;
create table if not exists public.rewards_dropso_bot_alert_receipts (
 event_key text primary key, created_at timestamptz not null default now()
);
alter table public.rewards_dropso_bot_alert_receipts enable row level security;
revoke all on public.rewards_dropso_bot_alert_receipts from public,anon,authenticated;
grant select,insert on public.rewards_dropso_bot_alert_receipts to service_role;
notify pgrst,'reload schema';
