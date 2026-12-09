-- Preserve existing raid state and reward settlement. Apply transactionally before new UI.
alter table public.rewards_boss_runs drop constraint if exists rewards_boss_runs_kind_check;
alter table public.rewards_boss_runs add constraint rewards_boss_runs_kind_check check(kind in ('dropsy','guardian','titan','overlord'));
do $$
declare definition text; revised text;
begin
 definition:=pg_get_functiondef('public.rewards_boss_control(text,text,jsonb)'::regprocedure);
 revised:=replace(definition,'when ''titan'' then 25000 end','when ''titan'' then 25000 when ''overlord'' then 50000 end');
 if revised=definition and position('when ''overlord'' then 50000' in definition)=0 then raise exception 'unexpected_boss_control';end if;
 if revised<>definition then execute revised;end if;
end$$;
notify pgrst,'reload schema';
