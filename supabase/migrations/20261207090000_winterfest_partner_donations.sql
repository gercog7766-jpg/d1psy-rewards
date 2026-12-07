-- Preserve the existing main-channel ledger, including globally unique provider events.
-- Partner intake is limited to the currently enabled Winterfest roster and approved channels.
create or replace function public.rewards_winterfest_partner_allowed(p_owner text,p_channel text)
returns boolean language sql stable set search_path='' as $$
 select coalesce(p_owner<>p_channel and exists(
   select 1 from public.rewards_streamers s where s.twitch_broadcaster_id=p_owner and s.is_primary and s.enabled
 ) and exists(
   select 1 from public.rewards_streamer_live_profiles p where p.broadcaster_id=p_channel and p.status='approved'
 ) and exists(
   select 1 from public.rewards_s2_test_profiles d
   cross join lateral jsonb_array_elements(case when jsonb_typeof(d.state->'partners')='array' then d.state->'partners' else '[]'::jsonb end) p
   where d.actor='winterfest:2026:'||p_owner and d.sample=1 and p->>'id'=p_channel and p->'enabled'='true'::jsonb
 ),false);
$$;
create or replace function public.rewards_winterfest_partner_donation_capture(p_owner text,p_provider text,p_event text,p_channel text,p_rub numeric,p_donor text,p_code uuid,p_at timestamptz,p_provider_timestamp boolean)
returns boolean language plpgsql set search_path='' as $$
begin
 if not public.rewards_winterfest_partner_allowed(p_owner,p_channel) then return false;end if;
 perform public.rewards_winterfest_donation_capture(p_provider,p_event,p_channel,p_rub,p_donor,p_code,p_at,p_provider_timestamp);
 -- A globally duplicate provider event may already belong to another channel.
 return exists(select 1 from public.rewards_winterfest_donations where provider=p_provider and event_id=p_event and broadcaster=p_channel);
end $$;
create or replace function public.rewards_winterfest_partner_donation_review(p_provider text,p_event text,p_channel text,p_actor text,p_action text,p_login text,p_paid_at timestamptz)
returns jsonb language plpgsql set search_path='' as $$
declare outcome jsonb;
begin
 -- Only the actual organizer may review an enabled approved partner's record.
 if p_actor is null or p_channel is null or p_actor=p_channel or not exists(select 1 from public.rewards_streamers s where s.twitch_broadcaster_id=p_actor and s.is_primary and s.enabled) or (p_action is distinct from 'reject' and not public.rewards_winterfest_partner_allowed(p_actor,p_channel)) then raise exception 'invalid_review';end if;
 -- Reuse the existing timestamp, stream-window, identity and settlement checks.
 outcome:=public.rewards_winterfest_donation_review(p_provider,p_event,p_channel,p_channel,p_action,p_login,p_paid_at);
 update public.rewards_winterfest_donations set reviewed_by=p_actor where provider=p_provider and event_id=p_event and broadcaster=p_channel;
 return outcome;
end $$;
revoke all on function public.rewards_winterfest_partner_allowed(text,text),public.rewards_winterfest_partner_donation_capture(text,text,text,text,numeric,text,uuid,timestamptz,boolean),public.rewards_winterfest_partner_donation_review(text,text,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rewards_winterfest_partner_allowed(text,text),public.rewards_winterfest_partner_donation_capture(text,text,text,text,numeric,text,uuid,timestamptz,boolean),public.rewards_winterfest_partner_donation_review(text,text,text,text,text,text,timestamptz) to service_role;
notify pgrst,'reload schema';
