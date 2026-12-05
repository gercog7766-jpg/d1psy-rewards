-- Partner challenges extend the existing journal without changing legacy owner receipts.
alter table public.rewards_challenges add column partner_flow boolean not null default false,
 add column stream_id text, add column accepted_at timestamptz, add column streamer_result boolean,
 add column viewer_result boolean, add column vod_url text, add column resolved_by text;
alter table public.rewards_challenges drop constraint rewards_challenges_status_check;
alter table public.rewards_challenges add constraint rewards_challenges_status_check check(status in ('pending','accepted','declined','completed','failed','disputed','cancelled'));
create index rewards_challenges_partner_idx on public.rewards_challenges(owner_twitch_id,created_at desc);

create function public.rewards_partner_challenge_rpc(p_actor text,p_action text,p_body jsonb default '{}'::jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare u public.rewards_users; recipient public.rewards_users; c public.rewards_challenges; owner_id text; is_owner boolean; target text; rid uuid; amount integer; description_text text; balance bigint; rows jsonb; channels jsonb; outcome boolean; stamp timestamptz:=clock_timestamp(); active_stream text; risky boolean; resolution text;
begin
 select twitch_broadcaster_id into owner_id from public.rewards_streamers where is_primary and enabled limit 1;
 if owner_id is null then raise exception 'challenge_unavailable';end if;
 is_owner:=coalesce(p_actor=owner_id,false) and exists(select 1 from public.rewards_admins where twitch_user_id=p_actor);
 select * into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);
 if not found then raise exception 'user_required';end if;
 if p_action='state' then
  select coalesce(sum(t.amount),0) into balance from public.rewards_coin_transactions t where t.user_id=u.id;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.login),'[]') into channels from (select p.broadcaster_id as id,p.login from public.rewards_streamer_live_profiles p join public.rewards_users r on r.twitch_user_id=p.broadcaster_id where p.status='approved' and p.broadcaster_id<>p_actor and p.broadcaster_id<>owner_id and not coalesce(r.banned,false) and not coalesce(r.participation_restricted,false))x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into rows from (select ch.*,coalesce(p.login,ru.twitch_login,ch.owner_twitch_id) streamer from public.rewards_challenges ch left join public.rewards_streamer_live_profiles p on p.broadcaster_id=ch.owner_twitch_id left join public.rewards_users ru on ru.twitch_user_id=ch.owner_twitch_id where ch.user_id=u.id order by ch.created_at desc limit 200)x;
  return jsonb_build_object('rows',rows,'balance',balance,'streamers',channels,'ownerId',owner_id,'owner',(select twitch_login from public.rewards_users where twitch_user_id=owner_id));
 end if;
 if p_action in ('recipient_state','admin_state') then
  if p_action='admin_state' and not is_owner then raise exception 'owner_required';end if;
  if p_action='recipient_state' and not exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_actor and status='approved') then raise exception 'owner_required';end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into rows from (select ch.*,v.twitch_login,coalesce(p.login,ch.owner_twitch_id) streamer from public.rewards_challenges ch join public.rewards_users v on v.id=ch.user_id left join public.rewards_streamer_live_profiles p on p.broadcaster_id=ch.owner_twitch_id where ch.partner_flow and (p_action='admin_state' or ch.owner_twitch_id=p_actor) order by ch.created_at desc limit 200)x;
  return jsonb_build_object('rows',rows);
 end if;
 rid:=(p_body->>'id')::uuid;
 if p_action='create' then
  target:=p_body->>'streamer';amount:=(p_body->>'stake')::integer;description_text:=trim(p_body->>'description');
  if rid is null or target is null or target=p_actor or target=owner_id or amount is null or amount not between 5 and 1000 or description_text is null or char_length(description_text) not between 1 and 140 then raise exception 'invalid_request';end if;
  if not exists(select 1 from public.rewards_streamer_live_profiles p join public.rewards_users r on r.twitch_user_id=p.broadcaster_id where p.broadcaster_id=target and p.status='approved' and not coalesce(r.banned,false) and not coalesce(r.participation_restricted,false)) then raise exception 'invalid_streamer';end if;
  perform 1 from public.rewards_users where id=u.id for update;
  select * into c from public.rewards_challenges where id=rid;
  if found then if not c.partner_flow or c.user_id<>u.id or c.owner_twitch_id<>target or c.stake<>amount or c.description<>description_text then raise exception 'request_conflict';end if;return to_jsonb(c);end if;
  select coalesce(sum(t.amount),0) into balance from public.rewards_coin_transactions t where t.user_id=u.id;
  if balance<amount then raise exception 'insufficient_coins';end if;
  if (select count(*) from public.rewards_challenges where user_id=u.id and partner_flow and status='pending')>=10 then raise exception 'too_many_pending';end if;
  insert into public.rewards_challenges(id,user_id,owner_twitch_id,description,stake,partner_flow) values(rid,u.id,target,description_text,amount,true) returning * into c;
  return to_jsonb(c);
 end if;
 select * into c from public.rewards_challenges where id=rid and partner_flow for update;
 if not found then raise exception 'challenge_not_found';end if;
 if p_action in ('accept','decline','report') then
  if c.owner_twitch_id<>p_actor or not exists(select 1 from public.rewards_streamer_live_profiles where broadcaster_id=p_actor and status='approved') then raise exception 'owner_required';end if;
 elsif p_action='viewer_report' then if c.user_id<>u.id then raise exception 'owner_required';end if;
 elsif p_action='resolve' then if not is_owner then raise exception 'owner_required';end if;
 else raise exception 'invalid_request';end if;
 if p_action='accept' then
  if c.status='accepted' then return to_jsonb(c);end if;
  if c.status<>'pending' then raise exception 'invalid_status';end if;
  select s.stream_id into active_stream from public.rewards_vault_streams s where s.broadcaster=p_actor and s.ended_at is null and s.last_seen_at>stamp-interval '10 minutes' order by s.started_at desc limit 1;
  if active_stream is null then raise exception 'stream_offline';end if;
  perform 1 from public.rewards_users where id=c.user_id and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
  if not found then raise exception 'user_required';end if;
  select coalesce(sum(t.amount),0) into balance from public.rewards_coin_transactions t where t.user_id=c.user_id;
  if balance<c.stake then raise exception 'insufficient_coins';end if;
  if not public.rewards_partner_live_reserve(p_actor,c.stake,c.id,p_actor) then raise exception 'insufficient_streamer_coins';end if;
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(c.user_id,-c.stake,'adjustment','Челлендж · резерв · '||c.id);
  update public.rewards_challenges set status='accepted',stream_id=active_stream,accepted_at=stamp,updated_at=stamp where id=c.id returning * into c;return to_jsonb(c);
 elsif p_action='decline' then
  if c.status='declined' then return to_jsonb(c);end if;
  if c.status<>'pending' then raise exception 'invalid_status';end if;
  update public.rewards_challenges set status='declined',updated_at=stamp where id=c.id returning * into c;return to_jsonb(c);
 end if;
 if p_action in ('report','viewer_report') then
  if c.status not in ('accepted','disputed') then raise exception 'invalid_status';end if;
  if jsonb_typeof(p_body->'result') is distinct from 'boolean' then raise exception 'invalid_request';end if;
  outcome:=(p_body->>'result')::boolean;
  if p_action='report' then
   if coalesce(p_body->>'vod','') !~ '^https://(www\.)?twitch\.tv/videos/[0-9]+(\?t=[0-9hms]+)?$' or length(p_body->>'vod')>200 then raise exception 'invalid_vod';end if;
   if c.streamer_result is not null then if c.streamer_result is distinct from outcome or c.vod_url is distinct from p_body->>'vod' then raise exception 'invalid_status';end if;return to_jsonb(c);end if;
   update public.rewards_challenges set streamer_result=outcome,vod_url=p_body->>'vod',updated_at=stamp where id=c.id returning * into c;
  else
   if c.viewer_result is not null then if c.viewer_result is distinct from outcome then raise exception 'invalid_status';end if;return to_jsonb(c);end if;
   update public.rewards_challenges set viewer_result=outcome,updated_at=stamp where id=c.id returning * into c;
  end if;
  if c.streamer_result is null or c.viewer_result is null then return to_jsonb(c);end if;
  risky:=c.stake>=500 or (select count(*) from public.rewards_challenges where partner_flow and user_id=c.user_id and owner_twitch_id=c.owner_twitch_id and accepted_at>stamp-interval '7 days')>=3;
  -- The confirmed stream must be the same stream; late or uncertain reporting requires owner review.
  if not exists(select 1 from public.rewards_vault_streams where broadcaster=c.owner_twitch_id and stream_id=c.stream_id and (ended_at is null or ended_at>=stamp-interval '24 hours')) then risky:=true;end if;
  if c.streamer_result<>c.viewer_result or risky then update public.rewards_challenges set status='disputed',updated_at=stamp where id=c.id returning * into c;return to_jsonb(c);end if;
  resolution:=case when c.streamer_result then 'streamer' else 'viewer' end;
 else
  if c.status not in ('accepted','disputed') then raise exception 'invalid_status';end if;
  resolution:=p_body->>'resolution';if resolution not in ('streamer','viewer','refund') or resolution is null then raise exception 'invalid_request';end if;
 end if;
 -- One locked challenge and one transaction protect both reserves and payouts.
 select * into recipient from public.rewards_users where twitch_user_id=c.owner_twitch_id;
 if recipient.id is null then raise exception 'user_required';end if;
 perform 1 from public.rewards_users where id in(c.user_id,recipient.id) order by id for update;
 if resolution='streamer' then
  insert into public.rewards_streamer_live_ledger(broadcaster_id,amount,kind,request_id,actor) values(c.owner_twitch_id,c.stake,'refund',c.id,p_actor);
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(recipient.id,c.stake,'adjustment','Челлендж · выигрыш · '||c.id);
 elsif resolution='viewer' then
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(c.user_id,c.stake,'adjustment','Челлендж · возврат · '||c.id),(c.user_id,c.stake,'adjustment','Челлендж · выигрыш · '||c.id);
 else
  insert into public.rewards_streamer_live_ledger(broadcaster_id,amount,kind,request_id,actor) values(c.owner_twitch_id,c.stake,'refund',c.id,p_actor);
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(c.user_id,c.stake,'adjustment','Челлендж · возврат · '||c.id);
 end if;
 update public.rewards_challenges set status=case resolution when 'streamer' then 'completed' when 'viewer' then 'failed' else 'cancelled' end,resolved_by=case when p_action='resolve' then p_actor else 'agreement' end,updated_at=stamp where id=c.id returning * into c;
 return to_jsonb(c);
end$$;
revoke all on function public.rewards_partner_challenge_rpc(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.rewards_partner_challenge_rpc(text,text,jsonb) to service_role;
notify pgrst,'reload schema';
