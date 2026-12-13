-- Final playoff results supplied on 13 December 2026: FURIA 3:1 NAVI.
-- Apply in one transaction. The existing settlement RPC is atomic and idempotent.
do $$
begin
  if (select count(*) from public.rewards_major_pickem_results where stage in (1,2,3)) <> 3 then
    raise exception 'swiss_stages_not_settled';
  end if;
  if (select count(*) from public.rewards_major_pickem_pairs where stage=4) <> 4
    or exists (
      select 1 from (values (1,'g2','nip'),(2,'fut','navi'),(3,'vitality','1win'),(4,'furia','spirit')) v(slot,a,b)
      where not exists (
        select 1 from public.rewards_major_pickem_pairs p
        where p.stage=4 and p.slot=v.slot and p.team_a=v.a and p.team_b=v.b
      )
    ) then raise exception 'unexpected_playoff_bracket'; end if;
end $$;
select public.rewards_major_pickem_settle(4,'{"qf-1":"g2","qf-2":"navi","qf-3":"1win","qf-4":"furia","sf-1":"navi","sf-2":"furia","final":"furia"}'::jsonb) as settled;
