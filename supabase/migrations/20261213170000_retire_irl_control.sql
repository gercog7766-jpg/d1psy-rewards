-- Detach IRL collection while preserving the original Live Economy and Winter Fest handlers.
do $retire$
declare
  fn record;
  definition text;
  patched text;
begin
  for fn in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('rewards_live_economy_sample','rewards_live_economy_message')
  loop
    definition := pg_get_functiondef(fn.signature);
    if position('perform public.rewards_irl_' in lower(definition)) > 0 then
      patched := regexp_replace(definition,
        'begin\s+perform public\.rewards_irl_(sample|message)\([^;]+;\s*exception when others then raise warning [^;]+;\s*end;', '', 'i');
      if definition=patched or position(fn.proname || '_pre_irl(' in patched)=0 then
        raise exception 'Unexpected live collection handler %',fn.signature;
      end if;
      execute patched;
    end if;
  end loop;
  if to_regclass('public.rewards_irl_event') is not null then
    update public.rewards_irl_event set enabled=false where id and enabled;
  end if;
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and starts_with(p.proname,'rewards_irl_')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end
$retire$;
notify pgrst,'reload schema';
