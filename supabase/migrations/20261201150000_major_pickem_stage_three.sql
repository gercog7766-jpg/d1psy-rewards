-- Stage 3 seed order from supplied final HLTV simulator screenshot.
do $$ begin
 if exists(select 1 from public.rewards_major_pickem_picks where stage=3) then raise exception 'stage_three_already_has_predictions'; end if;
end $$;
insert into public.rewards_major_pickem_teams(stage,team,name,logo)
select 3,team,name,logo from public.rewards_major_pickem_teams where stage=2 and team in ('fut','g2','nip','1win','astralis','nemiga','100t','navi')
on conflict(stage,team) do update set name=excluded.name,logo=excluded.logo;
insert into public.rewards_major_pickem_teams(stage,team,name,logo) values
(3,'mouz','MOUZ','https://cdn0.heartbase.gg/edb_team_logos/29000/29733.png?1634417836'),
(3,'vitality','Vitality','https://liquipedia.net/commons/images/thumb/8/83/Team_Vitality_2018_allmode.png/157px-Team_Vitality_2018_allmode.png'),
(3,'furia','FURIA','https://upload.wikimedia.org/wikipedia/en/a/ad/FURIA_Esports_logo.svg'),
(3,'aurora','Aurora','https://liquipedia.net/commons/images/thumb/1/18/Aurora_Gaming_2023_allmode.png/199px-Aurora_Gaming_2023_allmode.png'),
(3,'spirit','Spirit','https://liquipedia.net/commons/images/thumb/a/a6/Team_Spirit_2021_lightmode.png/174px-Team_Spirit_2021_lightmode.png'),
(3,'betboom','BetBoom','https://liquipedia.net/commons/images/thumb/5/5b/BetBoom_Team_2024_allmode.png/600px-BetBoom_Team_2024_allmode.png'),
(3,'falcons','Falcons','https://upload.wikimedia.org/wikipedia/ru/9/9a/Team_Falcons_logo.png'),
(3,'legacy','Legacy','https://cdn.escharts.com/uploads/public/65e/889/2ab/65e8892ab9fbd777909057.png')
on conflict(stage,team) do update set name=excluded.name,logo=excluded.logo;
insert into public.rewards_major_pickem_pairs(stage,slot,team_a,team_b,starts_at) values
(3,1,'mouz','fut','2026-12-02 04:00:00+00'),
(3,2,'vitality','g2','2026-12-02 04:00:00+00'),
(3,3,'furia','nip','2026-12-02 05:00:00+00'),
(3,4,'aurora','1win','2026-12-02 05:00:00+00'),
(3,5,'spirit','astralis','2026-12-02 06:00:00+00'),
(3,6,'betboom','nemiga','2026-12-02 06:00:00+00'),
(3,7,'falcons','100t','2026-12-02 07:00:00+00'),
(3,8,'legacy','navi','2026-12-02 07:00:00+00')
on conflict(stage,slot) do update set team_a=excluded.team_a,team_b=excluded.team_b,starts_at=excluded.starts_at;
do $$ begin
 if (select count(*) from public.rewards_major_pickem_teams where stage=3)<>16 or
 (select count(distinct team) from (select team_a team from public.rewards_major_pickem_pairs where stage=3 union all select team_b from public.rewards_major_pickem_pairs where stage=3) t)<>16 then raise exception 'invalid_stage_three_slate'; end if;
end $$;
select public.rewards_major_pickem_settle(2,'{"fut":"3:0","g2":"3:0","lynn-vision":"0:3","imperial":"0:3","astralis":"3:1","1win":"3:1","nip":"3:1","eternal-fire":"1:3","liquid":"1:3","parivision":"1:3","nemiga":"3:2","100t":"3:2","navi":"3:2","mibr":"2:3","flyquest":"2:3","mongolz":"2:3"}'::jsonb);
update public.rewards_major_pickem_stages set open_at='2026-12-01 00:00:00+00',lock_at='2026-12-02 03:45:00+00',first_match_at='2026-12-02 04:00:00+00' where stage=3;
