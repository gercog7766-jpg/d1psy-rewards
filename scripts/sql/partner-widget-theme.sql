-- Apply once to the live database, after PR 406's patches, in a transaction.
-- Every partner has two independent, optional OBS themes. Defaults remain in the renderer.
create table if not exists public.rewards_partner_widget_themes(
 broadcaster_id text not null references public.rewards_streamer_live_profiles(broadcaster_id) on delete cascade,
 kind text not null check(kind in ('drops','connect')),
 theme jsonb not null,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(broadcaster_id,kind),
 constraint partner_widget_theme_shape check(
  jsonb_typeof(theme)='object' and theme ?& array['accent','accent2','background','text','angle','opacity']
  and theme - array['accent','accent2','background','text','angle','opacity'] = '{}'::jsonb
  and jsonb_typeof(theme->'accent')='string' and (theme->>'accent') ~ '^#[0-9A-Fa-f]{6}$'
  and jsonb_typeof(theme->'accent2')='string' and (theme->>'accent2') ~ '^#[0-9A-Fa-f]{6}$'
  and jsonb_typeof(theme->'background')='string' and (theme->>'background') ~ '^#[0-9A-Fa-f]{6}$'
  and jsonb_typeof(theme->'text')='string' and (theme->>'text') ~ '^#[0-9A-Fa-f]{6}$'
  and jsonb_typeof(theme->'angle')='number' and (theme->>'angle')::numeric between -15 and 15
  and jsonb_typeof(theme->'opacity')='number' and (theme->>'opacity')::numeric between 0 and 100
  and (theme->>'opacity')::numeric=trunc((theme->>'opacity')::numeric)
 )
);
alter table public.rewards_partner_widget_themes enable row level security;
revoke all on public.rewards_partner_widget_themes from public,anon,authenticated;
grant select,insert,update,delete on public.rewards_partner_widget_themes to service_role;
drop policy if exists partner_widget_theme_service_only on public.rewards_partner_widget_themes;
create policy partner_widget_theme_service_only on public.rewards_partner_widget_themes for all to service_role using (true) with check (true);
notify pgrst,'reload schema';
