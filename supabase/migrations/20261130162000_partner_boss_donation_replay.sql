create or replace function public.rewards_partner_boss_provider_hit(p_channel text,p_source text,p_event text,p_actor text default null,p_donor text default null,p_rub numeric default null,p_gifts int default 1,p_code uuid default null,p_at timestamptz default null) returns void language plpgsql set search_path='' as $$
declare b public.rewards_partner_boss_runs; u uuid; damage int; hit_kind text:='normal';
begin
 if p_source not in ('subscription','gift','donationalerts','ihaq') or p_event is null or length(p_event)>200 or p_at is null or p_at>clock_timestamp()+interval '30 seconds' then raise exception 'invalid_event';end if;
 perform 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_channel and status='approved' for update;
 if not found then return;end if;
 select * into b from public.rewards_partner_boss_runs where broadcaster_id=p_channel and status='active' for update;
 if not found or p_at < (case when p_source='donationalerts' then b.created_at else b.active_since end) then return;end if;
 insert into public.rewards_partner_boss_events values(p_channel,p_source,p_event) on conflict do nothing;
 if not found then return;end if;
 if p_source in ('subscription','gift') then
  if p_gifts not between 1 and 1000 then raise exception 'invalid_event';end if;
  damage:=150*case when p_source='gift' then p_gifts else 1 end;
  select id into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);
 else
  if p_rub is null or p_rub<0.5 or p_rub>10000000 then raise exception 'invalid_event';end if;
  if public.rewards_crypto_index(100)<50 then hit_kind:='critical';damage:=floor(p_rub*(250+public.rewards_crypto_index(151))/100);else damage:=floor(p_rub*2);end if;
  select id into u from public.rewards_users where (id=p_code or (p_code is null and lower(twitch_login)=lower(p_donor))) and not coalesce(banned,false) and not coalesce(participation_restricted,false);
 end if;
 damage:=least(damage,b.hp);
 insert into public.rewards_partner_boss_hits(run_id,user_id,request_id,damage,hit_kind,source,donor,confirmed) values(b.id,u,gen_random_uuid(),damage,hit_kind,p_source,left(p_donor,100),p_source in ('subscription','gift'));
 update public.rewards_partner_boss_runs set hp=hp-damage,status=case when hp=damage then 'review' else status end where id=b.id;
 if b.hp=damage then perform public.rewards_partner_boss_settle(b.id);end if;
end$$;
revoke all on function public.rewards_partner_boss_provider_hit(text,text,text,text,text,numeric,int,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_partner_boss_provider_hit(text,text,text,text,text,numeric,int,uuid,timestamptz) to service_role;
NOTIFY pgrst, 'reload schema';
