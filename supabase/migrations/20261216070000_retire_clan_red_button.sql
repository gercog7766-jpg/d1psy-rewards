-- Retire only the clan task. The Red Button game itself stays unchanged.
-- Keep historical task definitions, events and awards: the award FK and
-- seasonal CP calculation depend on them (including wins already earned).
do $retire_clan_red$
declare
 definition text;
 old_clause constant text := 'from public.rewards_clan_tasks t where t.period=p),';
 new_clause constant text := 'from public.rewards_clan_tasks t where t.period=p and t.source<>''red''),';
begin
 perform pg_advisory_xact_lock(827392105::bigint);
 definition := pg_get_functiondef('public.rewards_clan_api(text,text,jsonb)'::regprocedure);
 if strpos(definition,new_clause)=0 then
  if strpos(definition,old_clause)=0 then
   raise exception 'unexpected_clan_api_definition';
  end if;
  execute replace(definition,old_clause,new_clause);
 end if;
 delete from public.rewards_clan_task_templates where source='red';
end
$retire_clan_red$;

-- No new clan progress from the game, regardless of old weekly task rows.
drop trigger if exists rewards_clan_red on public.rewards_red_button_rounds;
notify pgrst,'reload schema';
