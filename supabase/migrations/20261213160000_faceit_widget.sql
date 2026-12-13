create table if not exists public.rewards_faceit_widget (
  id boolean primary key default true check (id),
  player_id uuid not null,
  nickname text not null,
  day date not null,
  opening_elo integer check (opening_elo >= 0)
);
alter table public.rewards_faceit_widget enable row level security;
revoke all on public.rewards_faceit_widget from public, anon, authenticated;
grant select, insert, update on public.rewards_faceit_widget to service_role;
notify pgrst, 'reload schema';
