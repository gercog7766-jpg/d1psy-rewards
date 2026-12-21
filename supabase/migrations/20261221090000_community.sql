-- Public chat and its moderation. Existing private conversations stay in rewards_messages.
create table public.dropso_chat_profiles(
 uid uuid primary key references public.rewards_users on delete cascade,
 moderator boolean not null default false, muted_until timestamptz, banned boolean not null default false,
 tone text not null default 'lilac', alerts boolean not null default true,
 preview boolean not null default true, last_notice bigint not null default 0
);
create table public.dropso_chat_log(
 id bigint generated always as identity primary key,
 actor uuid not null, target uuid, action text not null, reason text not null,
 message_id bigint, excerpt text, resolved boolean not null default false,
 at timestamptz not null default clock_timestamp()
);
create index dropso_chat_target on public.dropso_chat_log(target,id desc);
create unique index dropso_chat_report on public.dropso_chat_log(actor,message_id) where action='report';
create table public.dropso_chat_config(
 singleton boolean primary key default true check(singleton),
 slow integer not null default 2 check(slow between 2 and 120),
 links boolean not null default false, closed boolean not null default false
);
insert into public.dropso_chat_config default values;
alter table public.dropso_chat_profiles enable row level security;
alter table public.dropso_chat_log enable row level security;
alter table public.dropso_chat_config enable row level security;
revoke all on public.dropso_chat_profiles,public.dropso_chat_log,public.dropso_chat_config from public,anon,authenticated;
grant select,insert,update on public.dropso_chat_profiles,public.dropso_chat_log,public.dropso_chat_config to service_role;
grant usage on sequence public.dropso_chat_log_id_seq to service_role;
alter table public.rewards_live_chat drop constraint rewards_live_chat_message_check;
alter table public.rewards_live_chat add constraint rewards_live_chat_message_check
 check(char_length(message) between 1 and (case when room_id is null then 250 else 140 end));
-- Validate writes only. Acknowledging older long messages must still work.
create function public.dropso_dm_size() returns trigger language plpgsql set search_path=pg_catalog as $dm$
begin
 if char_length(new.body)>500 then raise exception 'invalid_message';end if;
 return new;
end $dm$;
create trigger dropso_dm_size before insert or update of body on public.rewards_messages for each row execute function public.dropso_dm_size();
alter table public.rewards_live_chat add column chat_tone text, add column chat_reply bigint;
create index dropso_chat_public on public.rewards_live_chat(id desc) where room_id is null;
do $cron$
begin
 if exists(select from pg_extension where extname='pg_cron') then
  perform cron.schedule('dropso-live-chat-expiry','* * * * *',
   'delete from public.rewards_live_chat where room_id is not null and created_at <= now()-interval ''2 hours''');
 end if;
end $cron$;
-- Keep room permissions and behavior intact, including game-specific moderator rules.
alter function public.rewards_live_chat_feed(text,uuid,text) rename to dropso_room_feed_v1;
revoke all on function public.dropso_room_feed_v1(text,uuid,text) from public,anon,authenticated,service_role;

create function public.dropso_chat_role(u uuid) returns text language sql stable set search_path=pg_catalog,public as $$
 select case
 when exists(select from rewards_streamers where is_primary and twitch_broadcaster_id=a.twitch_user_id) then 'owner'
 when exists(select from rewards_admins where twitch_user_id=a.twitch_user_id) then 'admin'
 when exists(select from dropso_chat_profiles where uid=u and moderator) then 'mod'
 else 'user' end from rewards_users a where a.id=u
$$;
create function public.dropso_chat(p_actor text,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 me rewards_users; pref dropso_chat_profiles; cfg dropso_chat_config;
 who text; staff boolean; boss boolean; dest uuid; msg rewards_live_chat; note text;
 ref bigint; premium boolean; stamp timestamptz:=clock_timestamp(); incoming jsonb; alerts jsonb;
 rows_out jsonb; body text; minutes int;
begin
 select * into me from rewards_users where twitch_user_id=p_actor and not coalesce(banned,false);
 if not found then raise exception 'forbidden'; end if;
 if p_action in ('post','warn','mute','ban','restore','delete','report','grant','revoke','config','announce','resolve') then
  perform pg_advisory_xact_lock(hashtextextended('dropso-community-public',0));
 end if;
 who:=dropso_chat_role(me.id); staff:=who in ('owner','admin','mod'); boss:=who in ('owner','admin');
 select * into pref from dropso_chat_profiles where uid=me.id;
 select * into cfg from dropso_chat_config where singleton;
 if p_action in ('state','settings','post') then
  premium:=coalesce(rewards_stars_entitlements(p_actor)->>'tier' in ('premium','plus'),false);
 end if;
 if p_action='state' then
  select coalesce(jsonb_agg(x),'[]') into incoming from (
   select m.id::text id,u.twitch_login login,coalesce(u.twitch_display_name,u.twitch_login) name,
    case when coalesce(pref.preview,true) then left(m.body,120) end preview,m.created_at at
   from rewards_messages m join rewards_users u on u.id=m.sender_id
   where m.recipient_id=me.id and m.read_at is null and not rewards_social_blocked(me.id,m.sender_id)
   order by m.id desc limit 20) x;
  select coalesce(jsonb_agg(x),'[]') into alerts from (
   select id::text id,action,reason,at from dropso_chat_log where
    (target=me.id and action in ('warn','mute','ban','restore','grant','revoke') or action='announce' and (target is null or target=me.id))
    and id>coalesce(pref.last_notice,0) order by dropso_chat_log.id desc limit 15) x;
  return jsonb_build_object('login',me.twitch_login,'role',who,'premium',premium,'tone',coalesce(pref.tone,'lilac'),
   'alerts',coalesce(pref.alerts,true),'preview',coalesce(pref.preview,true),'incoming',incoming,'notices',alerts,
   'banned',coalesce(pref.banned,false),'until',pref.muted_until,'closed',cfg.closed,'slow',cfg.slow);
 elsif p_action='archive' then
  return (select coalesce(jsonb_agg(x),'[]') from (
   select id::text id,action,reason,at,id>coalesce(pref.last_notice,0) unread from dropso_chat_log
   where (target=me.id and action in ('warn','mute','ban','restore','grant','revoke')) or (action='announce' and (target is null or target=me.id))
   order by dropso_chat_log.id desc limit 50) x);
 elsif p_action='settings' then
  if coalesce(p_data->>'tone','') not in ('lilac','mint','gold','rose','ice') or
   (not premium and p_data->>'tone'<>'lilac') then raise exception 'forbidden'; end if;
  insert into dropso_chat_profiles(uid,tone,alerts,preview) values(me.id,p_data->>'tone',(p_data->>'alerts')::boolean,(p_data->>'preview')::boolean)
   on conflict(uid) do update set tone=excluded.tone,alerts=excluded.alerts,preview=excluded.preview;
 elsif p_action='seen' then
  select max(id) into ref from dropso_chat_log where id<=(p_data->>'id')::bigint and (target=me.id or action='announce' and target is null);
  if ref is not null then
   insert into dropso_chat_profiles(uid,last_notice) values(me.id,ref) on conflict(uid)
    do update set last_notice=greatest(dropso_chat_profiles.last_notice,excluded.last_notice);
  end if;
 elsif p_action in ('feed','post') then
  if p_action='post' then
   if pref.banned or pref.muted_until>stamp or me.participation_restricted or (cfg.closed and not staff) then raise exception 'restricted';end if;
   body:=btrim(p_data->>'message');ref:=(p_data->>'reply')::bigint;
   if body is null or char_length(body) not between 1 and 250 or body~'[[:cntrl:]]' or body!~'[^[:space:]]' then raise exception 'invalid_message';end if;
   if not staff and not cfg.links and body~*'(https?://|www[.]|[[:alnum:]_-]+[.](ru|com|net|gg|org|io|me|xyz|site|click|top|link|gift|рф)\M)' then raise exception 'links';end if;
   if (select count(*) from regexp_matches(body,'@[a-zA-Z0-9_]+','g'))>3 or
    exists(select from rewards_live_chat where sender_id=me.id and room_id is null
     and (created_at>stamp-make_interval(secs=>cfg.slow) or (lower(message)=lower(body) and created_at>stamp-interval '60 seconds')))
    then raise exception 'chat_rate_limit';end if;
   if ref is not null and not exists(select from rewards_live_chat where id=ref and room_id is null and not rewards_social_blocked(me.id,sender_id)) then raise exception 'gone';end if;
   insert into rewards_live_chat(room_id,sender_id,nick,message,chat_tone,chat_reply)
    values(null,me.id,coalesce(nullif(me.twitch_display_name,''),me.twitch_login),body,case when premium then coalesce(pref.tone,'lilac') end,ref);
   delete from rewards_live_chat where room_id is null and id in(select id from rewards_live_chat where room_id is null order by id desc offset 150);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id::text,'nick',m.nick,'login',u.twitch_login,'avatar',u.twitch_avatar_url,'message',m.message,
   'tone',m.chat_tone,'at',m.created_at,'role',dropso_chat_role(m.sender_id),
   'quote',case when q.id is not null and not rewards_social_blocked(me.id,q.sender_id) then left(q.nick||' · '||q.message,90) end)
   order by m.id),'[]') into rows_out from (select * from rewards_live_chat where room_id is null order by id desc limit 150) m
   join rewards_users u on u.id=m.sender_id left join rewards_live_chat q on q.id=m.chat_reply and q.room_id is null
   where staff or not rewards_social_blocked(me.id,m.sender_id);
  return rows_out;
 elsif p_action='panel' then
  if not staff then raise exception 'forbidden';end if;
  return jsonb_build_object('total',(select count(*) from rewards_live_chat where room_id is null),'authors',(select count(distinct sender_id) from rewards_live_chat where room_id is null),'reports',(select count(*) from dropso_chat_log where action='report' and not resolved),'config',to_jsonb(cfg),'log',(select coalesce(jsonb_agg(x),'[]') from (
   select l.id::text id,l.action,l.at,l.reason,l.excerpt,l.resolved,l.message_id::text message_id,a.twitch_login actor,b.twitch_login target
   from dropso_chat_log l left join rewards_users a on a.id=l.actor left join rewards_users b on b.id=l.target
   where boss or l.action<>'announce' or l.target is null or l.target=me.id
   order by (l.action='report' and not l.resolved) desc,l.id desc limit 100) x),
   'members',(select coalesce(jsonb_agg(x),'[]') from (select u.twitch_login login,p.moderator,p.banned,p.muted_until
    from dropso_chat_profiles p join rewards_users u on u.id=p.uid where p.moderator or p.banned or p.muted_until>stamp) x));
 else
  note:=left(btrim(coalesce(p_data->>'reason','')),300);
  if not staff and p_action<>'report' then raise exception 'forbidden';end if;
  if p_action in ('grant','revoke') and who<>'owner' then raise exception 'forbidden';end if;
  if p_action in ('announce','config') and not boss then raise exception 'forbidden';end if;
  if p_action='config' then
   update dropso_chat_config set slow=(p_data->>'slow')::int,links=(p_data->>'links')::boolean,closed=(p_data->>'closed')::boolean;
  elsif p_action='resolve' then
   update dropso_chat_log set resolved=true where id=(p_data->>'id')::bigint and action='report' and not resolved returning target into dest;
   if not found then raise exception 'gone';end if;
  else
   if p_action not in ('report','delete','warn','mute','ban','restore','grant','revoke','announce') then raise exception 'invalid_message';end if;
   if p_action in ('report','delete') or p_data->>'id' is not null then
    select * into msg from rewards_live_chat where room_id is null and id=(p_data->>'id')::bigint;
    if not found then raise exception 'gone';end if;
    dest:=msg.sender_id;
   elsif p_action<>'announce' or nullif(p_data->>'login','') is not null then
    select id into dest from rewards_users where lower(twitch_login)=lower(p_data->>'login');
    if not found then raise exception 'gone';end if;
   end if;
   if p_action in ('warn','mute','ban','report','announce') and note='' then raise exception 'reason_required';end if;
   if p_action not in ('announce','report') and (dest=me.id or dropso_chat_role(dest) in ('owner','admin') or
    (dropso_chat_role(dest)='mod' and who<>'owner')) then raise exception 'forbidden';end if;
   if p_action='report' then
    if dest=me.id or (select count(*) from dropso_chat_log where actor=me.id and action='report' and at>stamp-interval '1 hour')>=8 then raise exception 'chat_rate_limit';end if;
   elsif p_action='delete' then delete from rewards_live_chat where id=msg.id;
   elsif p_action in ('mute','ban','restore','grant','revoke') then
    minutes:=coalesce((p_data->>'minutes')::int,10);
    if minutes not in (1,5,10,15,30,60,1440,10080) then raise exception 'invalid_message';end if;
    insert into dropso_chat_profiles(uid) values(dest) on conflict do nothing;
    update dropso_chat_profiles set
     moderator=case when p_action in ('grant','revoke') then p_action='grant' else moderator end,
     muted_until=case when p_action='mute' then stamp+make_interval(mins=>minutes) when p_action='restore' then null else muted_until end,
     banned=case when p_action in ('ban','restore') then p_action='ban' else banned end where uid=dest;
   end if;
  end if;
  insert into dropso_chat_log(actor,target,action,reason,message_id,excerpt)
   values(me.id,dest,p_action,note,msg.id,case when p_action in ('report','delete') then msg.message end);
 end if;
 return '{"ok":true}'::jsonb;
end $$;

create function public.rewards_live_chat_feed(p_actor text,p_room uuid,p_message text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if p_room is not null then return dropso_room_feed_v1(p_actor,p_room,p_message); end if;
 return dropso_chat(p_actor,case when p_message is null then 'feed' else 'post' end,jsonb_build_object('message',p_message));
end $$;
revoke all on function public.dropso_chat_role(uuid),public.dropso_chat(text,text,jsonb),public.rewards_live_chat_feed(text,uuid,text) from public,anon,authenticated;
grant execute on function public.dropso_chat(text,text,jsonb),public.rewards_live_chat_feed(text,uuid,text) to service_role;
notify pgrst,'reload schema';
