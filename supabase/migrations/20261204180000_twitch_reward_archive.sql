-- Keep reward identity and all activation receipts after deleting its Twitch card.
alter table public.rewards_twitch_rewards add column deleting_at timestamptz,add column deleted_at timestamptz;
alter table public.rewards_twitch_rewards add constraint rewards_twitch_rewards_archive_disabled check((deleting_at is null and deleted_at is null) or not enabled);
drop index public.rewards_twitch_rewards_title;
create unique index rewards_twitch_rewards_title on public.rewards_twitch_rewards(broadcaster,lower(title)) where deleted_at is null;
notify pgrst,'reload schema';
