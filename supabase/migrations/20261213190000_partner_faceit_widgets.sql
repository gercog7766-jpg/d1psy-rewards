create table if not exists public.rewards_partner_faceit_widgets (
  broadcaster_id text primary key references public.rewards_streamer_live_profiles(broadcaster_id) on delete cascade,
  player_id uuid not null,
  nickname text not null,
  day date not null,
  opening_elo integer check (opening_elo >= 0)
);
alter table public.rewards_partner_faceit_widgets enable row level security;
revoke all on public.rewards_partner_faceit_widgets from public, anon, authenticated;
grant select, insert, update on public.rewards_partner_faceit_widgets to service_role;
notify pgrst,'reload schema';
