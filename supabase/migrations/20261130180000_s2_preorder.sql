-- S2 preorder: Moscow midnight December 1, active LITE/PLUS only before season start.
create or replace function public.rewards_s2_preorder_allowed(p_actor text,p_season text) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.rewards_stars_seasons s where s.season=p_season
 and statement_timestamp()>=greatest(s.starts_at-interval '14 days',timestamptz '2026-12-01 00:00:00+03')
 and statement_timestamp()<s.ends_at
 and public.rewards_s2_live_ready(s.season)
 and (statement_timestamp()>=s.starts_at or public.rewards_stars_entitlements(p_actor)->>'tier' in ('lite','plus')));
$$;
revoke all on function public.rewards_s2_preorder_allowed(text,text) from public,anon,authenticated;
grant execute on function public.rewards_s2_preorder_allowed(text,text) to service_role;
do $migration$
declare d text; a text := $s$product_key in ('lite','plus')$s$; b text := $s$o.product in ('lite','plus')$s$;
begin
 d:=pg_get_functiondef('public.rewards_stars_pilot_action(text,text,jsonb)'::regprocedure);
 if strpos(d,a)=0 or strpos(d,b)=0 then raise exception 'unexpected_checkout_definition';end if;
 d:=replace(d,a,$s$(product_key in ('lite','plus') or (product_key='battlePass' and public.rewards_s2_preorder_allowed(actor_id,cfg->>'season')))$s$);
 d:=replace(d,b,$s$(o.product in ('lite','plus') or (o.product='battlePass' and public.rewards_s2_preorder_allowed(actor_id,o.season)))$s$);
 execute d;
 d:=pg_get_functiondef('public.rewards_stars_freeze_season()'::regprocedure);
 a:='starts_at<=clock_timestamp()';
 if strpos(d,a)=0 then raise exception 'unexpected_season_freeze_definition';end if;
 d:=replace(d,a,$s$public.rewards_s2_preorder_allowed(new.actor,new.season)$s$);
 execute d;
 d:=pg_get_functiondef('public.rewards_s2_live_claim(text,text,text,integer)'::regprocedure);
 a:='approved_at>=s.starts_at';
 if strpos(d,a)=0 then raise exception 'unexpected_claim_definition';end if;
 d:=replace(d,a,$s$approved_at>=greatest(s.starts_at-interval '14 days',timestamptz '2026-12-01 00:00:00+03')$s$);
 execute d;
end $migration$;
notify pgrst,'reload schema';
