-- The 2 MiB chosen source can expand when decoded and re-encoded as RGBA PNG.
-- Keep strict pixel validation in the service and use the existing 5 MiB
-- collection-art storage envelope for the canonical representation.
create or replace function public.rewards_workshop_submit(p_actor text,p_request uuid,p_name text,p_description text,p_art_id text,p_encoded text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare uid uuid; prior public.rewards_workshop_submissions; new_id uuid; used integer;
begin
 if p_request is null or p_name is null or char_length(btrim(p_name)) not between 1 and 120
    or p_description is null or char_length(p_description)>500 or p_art_id is null or p_art_id !~ '^[0-9a-f]{64}$'
    or p_encoded is null or char_length(p_encoded) not between 1 and 6990508 then raise exception 'invalid_workshop_image';end if;
 -- Serialize quota checks across tabs/devices and make upload retries idempotent.
 select u.id into uid from public.rewards_users u where u.twitch_user_id=p_actor and not coalesce(u.banned,false) for update;
 if uid is null then raise exception 'user_unavailable';end if;
 select * into prior from public.rewards_workshop_submissions s where s.user_id=uid and s.request_id=p_request;
 if found then
  if prior.art_id<>p_art_id or prior.name<>btrim(p_name) or prior.description<>p_description then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',prior.id);
 end if;
 if exists(select 1 from public.rewards_workshop_submissions s where s.user_id=uid and s.art_id=p_art_id) then raise exception 'duplicate_workshop_art';end if;
 select count(*) into used from public.rewards_workshop_submissions s where s.user_id=uid and s.created_at>=public.rewards_workshop_week_start();
 if used>=public.rewards_workshop_limit(uid) then raise exception 'workshop_weekly_limit';end if;
 insert into public.rewards_collection_art(id,mime,encoded) values(p_art_id,'image/png',p_encoded) on conflict(id) do nothing;
 insert into public.rewards_workshop_submissions(user_id,request_id,art_id,name,description) values(uid,p_request,p_art_id,btrim(p_name),p_description) returning id into new_id;
 return jsonb_build_object('id',new_id);
end $$;
revoke all on function public.rewards_workshop_submit(text,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.rewards_workshop_submit(text,uuid,text,text,text,text) to service_role;
notify pgrst,'reload schema';
