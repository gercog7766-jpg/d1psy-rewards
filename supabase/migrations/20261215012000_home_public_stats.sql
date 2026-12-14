-- Read-only public aggregates; the database function is callable only by the trusted server.
-- D1PSY primary rounds and real partner round awards are disjoint from Connect.
-- A skin credited to inventory is a drop, not necessarily a Steam delivery.
create or replace function public.rewards_home_public_stats() returns jsonb
language sql stable security invoker set search_path='' as $$
 with channels as (
   select twitch_broadcaster_id as id from public.rewards_streamers
   where is_primary=true and enabled=true and twitch_broadcaster_id is not null
   union
   select broadcaster_id from public.rewards_streamer_live_profiles where status='approved'
 ), regular as (
   select w.user_id from public.rewards_wins w
   join public.rewards_rounds r on r.id=w.round_id
   where r.status='completed' and r.winner_user_id=w.user_id
   union all
   select a.user_id from public.rewards_streamer_live_awards a
   join public.rewards_streamer_live_rounds r on r.id=a.round_id
   where r.status='completed' and r.winner=a.user_id
     and (a.win_id is not null or a.coin_transaction_id is not null)
 ), connect as (
   select a.winner as user_id from public.rewards_connect_awards a
   where a.status='awarded' and a.winner is not null
     and (a.win_id is not null or a.coin_id is not null)
 ), unique_winners as (
   select user_id from regular where user_id is not null
   union
   select user_id from connect
 )
 select jsonb_build_object(
   'streamers',(select count(*) from channels),
   'drops',(select count(*) from regular),
   'connect',(select count(*) from connect),
   'winners',(select count(*) from unique_winners)
 );
$$;
revoke all on function public.rewards_home_public_stats() from public,anon,authenticated;
grant execute on function public.rewards_home_public_stats() to service_role;
notify pgrst,'reload schema';
