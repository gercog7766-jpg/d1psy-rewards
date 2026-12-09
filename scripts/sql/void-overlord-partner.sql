-- Keep partner raids wallet-funded, with existing coin-only settlement.
alter table public.rewards_partner_boss_runs drop constraint if exists rewards_partner_boss_runs_kind_check;
alter table public.rewards_partner_boss_runs add constraint rewards_partner_boss_runs_kind_check check(kind in ('dropsy','guardian','titan','overlord'));
alter table public.rewards_partner_boss_runs drop constraint if exists rewards_partner_boss_overlord_hp_check;
alter table public.rewards_partner_boss_runs add constraint rewards_partner_boss_overlord_hp_check check(kind<>'overlord' or max_hp=50000);
do $$
declare definition text; revised text;
begin
 definition:=pg_get_functiondef('public.rewards_partner_boss_control(text,text,uuid,integer,integer,text)'::regprocedure);
 revised:=replace(definition,'p_kind not in (''dropsy'',''guardian'',''titan'')','p_kind not in (''dropsy'',''guardian'',''titan'',''overlord'') or (p_kind=''overlord'' and p_hp<>50000)');
 if revised=definition and position('p_kind not in (''dropsy'',''guardian'',''titan'',''overlord'')' in definition)=0 then raise exception 'unexpected_partner_boss_control';end if;
 if revised<>definition then execute revised;end if;
end$$;
notify pgrst,'reload schema';
