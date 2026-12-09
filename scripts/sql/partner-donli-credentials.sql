-- Manual schema patch. Apply only after the draft PR is approved and tests pass.
-- Independent Donli credentials; do not alter DonationAlerts/iHAQ or existing reward ledgers.
create table if not exists public.rewards_partner_donli_credentials(
 broadcaster_id text primary key references public.rewards_streamer_live_profiles(broadcaster_id) on delete cascade,
 streamer_id uuid not null unique,
 nickname text not null,
 ciphertext text not null,
 updated_at timestamptz not null default now()
);
alter table public.rewards_partner_donli_credentials enable row level security;
revoke all on public.rewards_partner_donli_credentials from public,anon,authenticated;
grant select,insert,update,delete on public.rewards_partner_donli_credentials to service_role;
drop policy if exists donli_service_only on public.rewards_partner_donli_credentials;
create policy donli_service_only on public.rewards_partner_donli_credentials for all to service_role using (true) with check (true);
create table if not exists public.rewards_irl_preview_config(
 owner_id text primary key,
 config jsonb not null check(jsonb_typeof(config)='object'),
 updated_at timestamptz not null default now()
);
alter table public.rewards_irl_preview_config enable row level security;
revoke all on public.rewards_irl_preview_config from public,anon,authenticated;
grant select,insert,update,delete on public.rewards_irl_preview_config to service_role;
drop policy if exists irl_preview_service_only on public.rewards_irl_preview_config;
create policy irl_preview_service_only on public.rewards_irl_preview_config for all to service_role using (true) with check (true);
notify pgrst,'reload schema';
