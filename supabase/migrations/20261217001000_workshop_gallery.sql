-- Community gallery: works are visible immediately, independently of collection selection.
-- Earlier uploads were sent privately to the editor. Do not expose them
-- without the author's new public-gallery consent.
alter table public.rewards_workshop_submissions add column if not exists gallery_visible boolean not null default false;
create table if not exists public.rewards_workshop_votes(
 submission_id uuid not null references public.rewards_workshop_submissions(id) on delete cascade,
 voter_id uuid not null references public.rewards_users(id) on delete cascade,
 value smallint not null check(value in (-1,1)),
 updated_at timestamptz not null default now(),
 primary key(submission_id,voter_id)
);
alter table public.rewards_workshop_votes enable row level security;
revoke all on public.rewards_workshop_votes from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.rewards_workshop_votes to service_role;
create index if not exists rewards_workshop_gallery_recent on public.rewards_workshop_submissions(created_at desc,id) where gallery_visible and status<>'rejected';

create or replace function public.rewards_workshop_gallery(p_actor text,p_author text default null,p_sort text default 'new',p_page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare viewer uuid; author_uid uuid; author_login text; total bigint; entries jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 or p_sort is null or p_sort not in ('new','top') or (p_author is not null and p_author !~ '^[A-Za-z0-9_]{1,25}$') then raise exception 'invalid_request';end if;
 select u.id into viewer from public.rewards_users u where u.twitch_user_id=p_actor and not coalesce(u.banned,false);
 if viewer is null then raise exception 'user_unavailable';end if;
 if p_author is not null then
  select u.id,u.twitch_login into author_uid,author_login from public.rewards_users u where lower(u.twitch_login)=lower(p_author) and not coalesce(u.banned,false);
  if author_uid is null or (author_uid<>viewer and public.rewards_social_blocked(viewer,author_uid)) then raise exception 'workshop_author_unavailable';end if;
 end if;
 select count(*) into total from public.rewards_workshop_submissions s join public.rewards_users u on u.id=s.user_id
 where s.gallery_visible and s.status<>'rejected' and not coalesce(u.banned,false) and (author_uid is null or s.user_id=author_uid)
 and (s.user_id=viewer or not public.rewards_social_blocked(viewer,s.user_id));
 select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'description',q.description,'author',q.login,'mine',q.user_id=viewer,'created',q.created_at,'selected',q.status='accepted','likes',q.likes,'dislikes',q.dislikes,'vote',q.vote) order by case when p_sort='top' then q.likes-q.dislikes else 0 end desc,q.created_at desc,q.id),'[]'::jsonb) into entries
 from (
  select s.id,s.user_id,s.name,s.description,s.created_at,s.status,u.twitch_login login,coalesce(v.likes,0) likes,coalesce(v.dislikes,0) dislikes,coalesce(v.vote,0) vote
  from public.rewards_workshop_submissions s join public.rewards_users u on u.id=s.user_id
  left join lateral (select count(*) filter(where w.value=1 and not coalesce(voter.banned,false)) likes,count(*) filter(where w.value=-1 and not coalesce(voter.banned,false)) dislikes,max(w.value) filter(where w.voter_id=viewer) vote from public.rewards_workshop_votes w join public.rewards_users voter on voter.id=w.voter_id where w.submission_id=s.id) v on true
  where s.gallery_visible and s.status<>'rejected' and not coalesce(u.banned,false) and (author_uid is null or s.user_id=author_uid)
    and (s.user_id=viewer or not public.rewards_social_blocked(viewer,s.user_id))
  order by case when p_sort='top' then coalesce(v.likes,0)-coalesce(v.dislikes,0) else 0 end desc,s.created_at desc,s.id
  offset p_page*24 limit 24
 ) q;
 return jsonb_build_object('author',author_login,'items',entries,'total',total,'page',p_page);
end $$;

create or replace function public.rewards_workshop_gallery_art(p_actor text,p_id uuid)
returns text language plpgsql stable security invoker set search_path='' as $$
declare viewer uuid; contents text;
begin
 select u.id into viewer from public.rewards_users u where u.twitch_user_id=p_actor and not coalesce(u.banned,false);
 if viewer is null then raise exception 'user_unavailable';end if;
 select a.encoded into contents from public.rewards_workshop_submissions s
 join public.rewards_users u on u.id=s.user_id join public.rewards_collection_art a on a.id=s.art_id
 where s.id=p_id and s.gallery_visible and s.status<>'rejected' and not coalesce(u.banned,false) and a.mime='image/png'
 and (s.user_id=viewer or not public.rewards_social_blocked(viewer,s.user_id));
 return contents;
end $$;

create or replace function public.rewards_workshop_vote(p_actor text,p_id uuid,p_value integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare viewer uuid; author_uid uuid; likes bigint; dislikes bigint;
begin
 if p_value is null or p_value not in (-1,0,1) or p_id is null then raise exception 'invalid_request';end if;
 select u.id into viewer from public.rewards_users u where u.twitch_user_id=p_actor and not coalesce(u.banned,false);
 if viewer is null then raise exception 'user_unavailable';end if;
 -- Serialize with moderation so a hidden work cannot receive new votes.
 select s.user_id into author_uid from public.rewards_workshop_submissions s join public.rewards_users u on u.id=s.user_id
 where s.id=p_id and s.gallery_visible and s.status<>'rejected' and not coalesce(u.banned,false) for update of s;
 if author_uid is null or (author_uid<>viewer and public.rewards_social_blocked(viewer,author_uid)) then raise exception 'workshop_work_unavailable';end if;
 if author_uid=viewer then raise exception 'workshop_self_vote';end if;
 if p_value=0 then delete from public.rewards_workshop_votes w where w.submission_id=p_id and w.voter_id=viewer;
 else insert into public.rewards_workshop_votes(submission_id,voter_id,value) values(p_id,viewer,p_value)
 on conflict(submission_id,voter_id) do update set value=excluded.value,updated_at=now();end if;
 select count(*) filter(where w.value=1),count(*) filter(where w.value=-1) into likes,dislikes
 from public.rewards_workshop_votes w join public.rewards_users u on u.id=w.voter_id where w.submission_id=p_id and not coalesce(u.banned,false);
 return jsonb_build_object('likes',likes,'dislikes',dislikes,'vote',p_value);
end $$;

create or replace function public.rewards_workshop_publish_upload(p_actor text,p_request uuid,p_name text,p_description text,p_art_id text,p_encoded text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare submitted jsonb;
begin
 submitted:=public.rewards_workshop_submit(p_actor,p_request,p_name,p_description,p_art_id,p_encoded);
 update public.rewards_workshop_submissions s set gallery_visible=true where s.id=(submitted->>'id')::uuid and s.status<>'rejected';
 return submitted;
end $$;

create or replace function public.rewards_workshop_publish_existing(p_actor text,p_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare viewer uuid;
begin
 select u.id into viewer from public.rewards_users u where u.twitch_user_id=p_actor and not coalesce(u.banned,false);
 if viewer is null then raise exception 'user_unavailable';end if;
 update public.rewards_workshop_submissions s set gallery_visible=true where s.id=p_id and s.user_id=viewer and s.status<>'rejected';
 if not found then raise exception 'workshop_work_unavailable';end if;
 return jsonb_build_object('ok',true);
end $$;

revoke all on function public.rewards_workshop_publish_upload(text,uuid,text,text,text,text),public.rewards_workshop_publish_existing(text,uuid) from public,anon,authenticated;
grant execute on function public.rewards_workshop_publish_upload(text,uuid,text,text,text,text),public.rewards_workshop_publish_existing(text,uuid) to service_role;

-- Keep the existing personal quotas and royalty response intact, adding vote counts only.
create or replace function public.rewards_workshop_personal_gallery(p_actor text,p_page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare base jsonb; rated jsonb; login_name text;
begin
 base:=public.rewards_workshop_state(p_actor,p_page);
 select u.twitch_login into login_name from public.rewards_users u where u.twitch_user_id=p_actor and not coalesce(u.banned,false);
 select coalesce(jsonb_agg(a.entry||jsonb_build_object('likes',coalesce(v.likes,0),'dislikes',coalesce(v.dislikes,0),'visible',coalesce(s.gallery_visible,false)) order by a.position),'[]'::jsonb) into rated
 from jsonb_array_elements(base->'items') with ordinality as a(entry,position) left join public.rewards_workshop_submissions s on s.id=(a.entry->>'id')::uuid
 left join lateral (select count(*) filter(where w.value=1) likes,count(*) filter(where w.value=-1) dislikes from public.rewards_workshop_votes w join public.rewards_users u on u.id=w.voter_id where w.submission_id=(a.entry->>'id')::uuid and not coalesce(u.banned,false)) v on true;
 return base||jsonb_build_object('author',login_name,'items',rated);
end $$;
revoke all on function public.rewards_workshop_personal_gallery(text,integer) from public,anon,authenticated;
grant execute on function public.rewards_workshop_personal_gallery(text,integer) to service_role;

revoke all on function public.rewards_workshop_gallery(text,text,text,integer),public.rewards_workshop_gallery_art(text,uuid),public.rewards_workshop_vote(text,uuid,integer) from public,anon,authenticated;
grant execute on function public.rewards_workshop_gallery(text,text,text,integer),public.rewards_workshop_gallery_art(text,uuid),public.rewards_workshop_vote(text,uuid,integer) to service_role;
notify pgrst,'reload schema';
