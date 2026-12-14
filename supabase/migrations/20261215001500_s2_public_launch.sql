-- Public season launch: keep the current ledger and all authorization checks except the closed-pilot admin membership.
-- No catalog, season dates, profiles, payments, grants, or balances are modified.
do $migration$
declare
 d text;
 a text := 'join public.rewards_admins a on a.twitch_user_id=u.twitch_user_id ';
 b text := $s$if me is null then raise exception 'admin_required';end if;$s$;
begin
 d:=pg_get_functiondef('public.rewards_s2_live_claim(text,text,text,integer)'::regprocedure);
 if strpos(d,'public.rewards_s2_manual_grants')=0 or strpos(d,'approved_at>=greatest(s.starts_at-interval')=0 then
  raise exception 's2_preorder_or_manual_grants_migration_missing';
 end if;
 if strpos(d,a)=0 then
  if strpos(d,$s$if me is null then raise exception 'user_unavailable';end if;$s$)=0 then raise exception 'unexpected_claim_definition';end if;
  return;
 end if;
 if strpos(d,b)=0 or strpos(d,'participation_restricted')=0 or strpos(d,'rewards_s2_live_level')=0 or strpos(d,'premium_required')=0 then
  raise exception 'unexpected_claim_definition';
 end if;
 d:=replace(d,a,'');
 d:=replace(d,b,$s$if me is null then raise exception 'user_unavailable';end if;$s$);
 execute d;
end $migration$;
revoke all on function public.rewards_s2_live_claim(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.rewards_s2_live_claim(text,text,text,integer) to service_role;
notify pgrst,'reload schema';
