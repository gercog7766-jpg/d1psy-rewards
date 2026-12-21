-- Only live Nightshift profiles. Compare today's two groups, not the whole season.
-- The slot, not the replaceable task ID, owns the single award.
create or replace function public.dropso_vault_s2_sync(
 p_user uuid, p_season text, p_state jsonb, p_before jsonb, p_backfill boolean
) returns void language plpgsql security invoker set search_path='' as $$
declare
 stamp timestamptz := public.rewards_vault_now();
 today date := (stamp at time zone 'Europe/Moscow')::date;
 origin date;
 day_no integer;
 g record;
 current_group jsonb;
 bits integer;
 i integer;
 task text;
begin
 if today < date '2026-12-21' or (p_backfill and today <> date '2026-12-21') then return; end if;
 select (s.starts_at at time zone 'Europe/Moscow')::date into origin
 from public.rewards_s2_live_config c join public.rewards_stars_seasons s using(season)
 where c.season=p_season and c.enabled and stamp>=s.starts_at and stamp<s.ends_at;
 if origin is null or p_state->>'start' is distinct from to_char(origin,'YYYY-MM-DD') then return; end if;
 day_no := today-origin+1;
 if day_no not between 1 and 90 then return; end if;
 for g in select * from (values
   ('days','d',day_no,3), ('weeks','w',(day_no-1)/7+1,9)
 ) as groups(group_name,kind,num,slots) loop
   -- Existing weekly bits have no timestamp. Only day one proves completion today.
   if p_backfill and g.kind='w' and (day_no-1)%7<>0 then continue; end if;
   current_group := p_state->g.group_name->(g.num::text);
   bits := coalesce((current_group->>'mask')::integer,0)
         & ~coalesce((p_before->g.group_name->(g.num::text)->>'mask')::integer,0);
   if bits=0 then continue; end if;
   for i in 0..(g.slots-1) loop
     if (bits & (1<<i))=0 then continue; end if;
     task := current_group->'tasks'->i->>'id';
     if nullif(task,'') is null then continue; end if;
     perform public.rewards_vault_enqueue(p_user,'mission',
       format('s2:%s:%s:%s:%s',p_season,g.kind,g.num,i),stamp,
       jsonb_build_object('season',p_season,'task',task,'scope',g.group_name,
                          'period',g.num,'slot',i,'backfill',p_backfill));
   end loop;
 end loop;
end$$;

create or replace function public.dropso_vault_s2_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.dropso_vault_s2_sync(new.user_id,new.season,new.state,
   case when tg_op='UPDATE' then old.state else '{}'::jsonb end,false);
 return new;
end$$;
revoke all on function public.dropso_vault_s2_sync(uuid,text,jsonb,jsonb,boolean),
 public.dropso_vault_s2_changed() from public,anon,authenticated;
grant execute on function public.dropso_vault_s2_sync(uuid,text,jsonb,jsonb,boolean),
 public.dropso_vault_s2_changed() to service_role;

drop trigger if exists dropso_vault_s2_mission on public.rewards_s2_live_profiles;
create trigger dropso_vault_s2_mission after insert or update of state
 on public.rewards_s2_live_profiles for each row execute function public.dropso_vault_s2_changed();

-- Never backfill a different day on migration replay. Normal Vault processing
-- handles eligibility, the weekly cap, wallet and ledger in one transaction.
do $$
declare p record;
begin
 if (public.rewards_vault_now() at time zone 'Europe/Moscow')::date=date '2026-12-21' then
   for p in select a.user_id,a.season,a.state from public.rewards_s2_live_profiles a
     join public.rewards_s2_live_config c using(season) where c.enabled
   loop
     perform public.dropso_vault_s2_sync(p.user_id,p.season,p.state,'{}',true);
   end loop;
 end if;
end$$;
