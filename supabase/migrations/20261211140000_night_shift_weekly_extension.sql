-- Keep the existing daily schedule. Only the current weekly period gets extra time.
do $migration$
declare
  routine regprocedure;
  definition text;
  revised text;
  original_deadline constant text := '2026-12-12 21:00:00+00';
  weekly_deadline constant text := '2026-12-12 23:00:00+00';
begin
  foreach routine in array array[
    'public.rewards_season_add_task_progress(uuid,text,integer,integer,integer,text,boolean)'::regprocedure,
    'public.rewards_s1_sync_red_hold(uuid,timestamptz)'::regprocedure
  ] loop
    definition := pg_get_functiondef(routine);
    if strpos(definition, weekly_deadline)>0 then continue; end if;
    revised := replace(definition, original_deadline, weekly_deadline);
    if revised=definition then raise exception 'Unexpected Season 1 deadline in %', routine; end if;
    if routine='public.rewards_season_add_task_progress(uuid,text,integer,integer,integer,text,boolean)'::regprocedure then
      revised := regexp_replace(revised, '\mbegin\M', $guard$begin
 if clock_timestamp() >= timestamptz '2026-12-12 21:00:00+00'
    and (p_is_daily is distinct from false or p_period is distinct from 'M2026-12-07') then return; end if;
$guard$, 'i');
    end if;
    execute revised;
  end loop;
end
$migration$;
