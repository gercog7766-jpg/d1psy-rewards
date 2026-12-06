-- Final Stage 3 outcomes and confirmed playoff bracket, 6 Dec 2026.
-- Times interpreted as Europe/Berlin from the supplied local schedule.
-- Run in one transaction. Re-running the same settlement never credits twice.
select pg_advisory_xact_lock(hashtextextended('rewards_major_pickem_settle',0));
do $$ begin
 if (select count(*) from public.rewards_major_pickem_teams where stage=3)<>16 then raise exception 'stage_three_incomplete'; end if;
 if exists(select 1 from public.rewards_major_pickem_picks where stage=4) and (
   (select count(*) from public.rewards_major_pickem_pairs where stage=4)<>4 or
   exists(select 1 from (values(1,'g2','nip'),(2,'fut','navi'),(3,'vitality','1win'),(4,'furia','spirit')) v(slot,a,b)
      where not exists(select 1 from public.rewards_major_pickem_pairs p where p.stage=4 and p.slot=v.slot and p.team_a=v.a and p.team_b=v.b))
 ) then raise exception 'playoff_predictions_exist_for_other_bracket'; end if;
end $$;
select public.rewards_major_pickem_settle(3,'{"furia":"3:0","fut":"3:0","g2":"3:1","vitality":"3:1","1win":"3:1","spirit":"3:2","navi":"3:2","nip":"3:2","mouz":"2:3","aurora":"2:3","legacy":"2:3","betboom":"1:3","nemiga":"1:3","falcons":"1:3","astralis":"0:3","100t":"0:3"}'::jsonb);
insert into public.rewards_major_pickem_teams(stage,team,name,logo)
select 4,team,name,logo from public.rewards_major_pickem_teams where stage=3 and team in ('g2','nip','fut','navi','vitality','1win','furia','spirit')
on conflict(stage,team) do update set name=excluded.name,logo=excluded.logo;
insert into public.rewards_major_pickem_pairs(stage,slot,team_a,team_b,starts_at) values
 (4,1,'g2','nip','2026-12-10 10:00:00+01'),
 (4,2,'fut','navi','2026-12-10 13:00:00+01'),
 (4,3,'vitality','1win','2026-12-11 10:00:00+01'),
 (4,4,'furia','spirit','2026-12-11 13:00:00+01')
on conflict(stage,slot) do update set team_a=excluded.team_a,team_b=excluded.team_b,starts_at=excluded.starts_at;
do $$ begin
 if (select count(*) from public.rewards_major_pickem_teams where stage=4)<>8 or
 (select count(*) from public.rewards_major_pickem_pairs where stage=4)<>4 then raise exception 'invalid_playoff_slate'; end if;
 -- Preserve the installed Swiss RPC, including any later changes to entry/promo logic.
 if to_regprocedure('public.rewards_major_pickem_swiss_v1(text,text,integer,jsonb)') is null then
   alter function public.rewards_major_pickem(text,text,integer,jsonb) rename to rewards_major_pickem_swiss_v1;
 end if;
end $$;
create or replace function public.rewards_major_pickem(p_actor text,p_action text,p_stage integer default null,p_selections jsonb default null)
returns jsonb language plpgsql set search_path='' as $$
declare player public.rewards_users; deadline timestamptz; opening timestamptz; now_at timestamptz;
begin
 if p_action='save' and p_stage=4 then
  select * into player from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
  if not found then raise exception 'user_unavailable';end if;
  if not exists(select 1 from public.rewards_major_pickem_entries where user_id=player.id) then raise exception 'entry_required';end if;
  select open_at,lock_at into opening,deadline from public.rewards_major_pickem_stages where stage=4 for share;
  now_at:=clock_timestamp();
  if opening is null or deadline is null or now_at<opening or now_at>=deadline then raise exception 'stage_locked';end if;
  if p_selections is null or jsonb_typeof(p_selections)<>'object' then raise exception 'invalid_picks';end if;
  if (select array_agg(key order by key collate "C") from jsonb_each_text(p_selections)) is distinct from array['final','qf-1','qf-2','qf-3','qf-4','sf-1','sf-2']
    or exists(select 1 from jsonb_each_text(p_selections) where value is null)
    or (select count(*) from public.rewards_major_pickem_pairs p where p.stage=4 and p_selections->>('qf-'||p.slot) in (p.team_a,p.team_b))<>4
    or p_selections->>'sf-1' not in (p_selections->>'qf-1',p_selections->>'qf-2')
    or p_selections->>'sf-2' not in (p_selections->>'qf-3',p_selections->>'qf-4')
    or p_selections->>'final' not in (p_selections->>'sf-1',p_selections->>'sf-2') then raise exception 'invalid_picks';end if;
  insert into public.rewards_major_pickem_picks(stage,user_id,selections,saved_at) values(4,player.id,p_selections,now_at)
   on conflict(stage,user_id) do update set selections=excluded.selections,saved_at=excluded.saved_at;
  return public.rewards_major_pickem_swiss_v1(p_actor,'state',null,null);
 end if;
 return public.rewards_major_pickem_swiss_v1(p_actor,p_action,p_stage,p_selections);
end $$;
revoke all on function public.rewards_major_pickem(text,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.rewards_major_pickem(text,text,integer,jsonb) to service_role;
update public.rewards_major_pickem_stages set open_at='2026-12-06 17:00:00+00',lock_at='2026-12-10 09:45:00+01',first_match_at='2026-12-10 10:00:00+01' where stage=4;
notify pgrst,'reload schema';
