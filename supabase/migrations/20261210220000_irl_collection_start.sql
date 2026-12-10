-- The announced stream date remains separate from the start of ticket collection.
alter table public.rewards_irl_event
  add column if not exists collection_starts_at timestamptz;

do $migration$
declare
  target record;
  original text;
  patched text;
begin
  for target in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in (
      'rewards_irl_configure','rewards_irl_sample','rewards_irl_message',
      'rewards_irl_import','rewards_irl_review'
    )
  loop
    original := pg_get_functiondef(target.signature);
    patched := replace(original, 'e.starts_at', 'coalesce(e.collection_starts_at,e.starts_at)');
    patched := replace(patched, 's.starts_at', 'coalesce(s.collection_starts_at,s.starts_at)');
    patched := replace(patched, 'delete from public.rewards_irl_presence;',
      'delete from public.rewards_irl_presence where user_id is not null;');
    if patched = original and strpos(original,'collection_starts_at') = 0 then
      raise exception 'Unexpected IRL function: %', target.signature;
    end if;
    if patched <> original and strpos(original,'collection_starts_at') = 0 then
      execute patched;
    end if;
  end loop;
  update public.rewards_irl_event
  set collection_starts_at=clock_timestamp(), ticket_rub=100, ticket_count=1,
      revision=revision+1
  where id and enabled and broadcaster is not null and ends_at>clock_timestamp()
    and collection_starts_at is null;
  if not exists(select 1 from public.rewards_irl_event where id and collection_starts_at is not null) then
    raise exception 'IRL collection requires an enabled event with a configured channel and future end';
  end if;
end
$migration$;

notify pgrst,'reload schema';
