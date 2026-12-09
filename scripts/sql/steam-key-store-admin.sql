-- Closed Steam game catalog. No public catalog or purchase endpoint is installed.
create table public.rewards_steam_games(
 id uuid primary key default gen_random_uuid(),title text not null check(length(btrim(title)) between 1 and 150),
 price_coins int not null check(price_coins between 1 and 1000000),
 cover_jpeg text check(length(cover_jpeg)<=800000),
 archived boolean not null default false,revision int not null default 0,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp()
);
create table public.rewards_steam_vault_config(id boolean primary key default true check(id),fingerprint text not null check(fingerprint~'^[0-9a-f]{64}
 id uuid primary key,game_id uuid not null references public.rewards_steam_games(id),
 digest text not null unique check(digest~'^[0-9a-f]{64}$'),
 ciphertext text not null check(length(ciphertext) between 40 and 512),
 created_at timestamptz not null default clock_timestamp(),
 issued_to uuid references public.rewards_users(id),issued_at timestamptz,issue_request uuid unique,issued_by text,
 check((issued_to is null and issued_at is null and issue_request is null and issued_by is null) or
 (issued_to is not null and issued_at is not null and issue_request is not null and issued_by is not null))
);
create index rewards_steam_keys_stock on public.rewards_steam_keys(game_id,created_at,id) where issued_to is null;
create index rewards_steam_keys_recipient on public.rewards_steam_keys(issued_to,issued_at desc,id);
alter table public.rewards_steam_games enable row level security;
alter table public.rewards_steam_keys enable row level security;
revoke all on public.rewards_steam_games,public.rewards_steam_keys from public,anon,authenticated;
grant select,insert,update on public.rewards_steam_games,public.rewards_steam_keys to service_role;
create policy steam_games_service on public.rewards_steam_games for all to service_role using(true) with check(true);
create policy steam_keys_service on public.rewards_steam_keys for all to service_role using(true) with check(true);
-- An issued key can never be reassigned, changed or returned to stock.
create function public.rewards_steam_key_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'steam_key_immutable';end if;
 if old.issued_to is not null or new.id<>old.id or new.game_id<>old.game_id or new.digest<>old.digest or new.ciphertext<>old.ciphertext or new.created_at<>old.created_at then raise exception 'steam_key_immutable';end if;
 return new;
end$$;
create trigger rewards_steam_key_guard before update or delete on public.rewards_steam_keys for each row execute function public.rewards_steam_key_guard();

create function public.rewards_steam_admin_catalog(p_actor text) returns table(id uuid,title text,price_coins int,archived boolean,revision int,has_cover boolean,total bigint,available bigint,issued bigint)
language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_admins a where a.twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 return query select g.id,g.title,g.price_coins,g.archived,g.revision,g.cover_jpeg is not null,count(k.id),count(k.id) filter(where k.issued_to is null),count(k.id) filter(where k.issued_to is not null)
 from public.rewards_steam_games g left join public.rewards_steam_keys k on k.game_id=g.id group by g.id order by g.archived,g.created_at desc,g.id;
end$$;
create function public.rewards_steam_vault_matches(p_fingerprint text) returns boolean language sql stable set search_path='' as $
 select coalesce(p_fingerprint~'^[0-9a-f]{64} returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 if not coalesce(p_fingerprint~'^[0-9a-f]{64} select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid,p_fingerprint text) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if not public.rewards_steam_vault_matches(p_fingerprint) then raise exception 'vault_mismatch';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
));
alter table public.rewards_steam_vault_config enable row level security;
revoke all on public.rewards_steam_vault_config from public,anon,authenticated;
grant select,insert on public.rewards_steam_vault_config to service_role;
create policy steam_vault_service on public.rewards_steam_vault_config for all to service_role using(true) with check(true);
create table public.rewards_steam_keys(
 id uuid primary key,game_id uuid not null references public.rewards_steam_games(id),
 digest text not null unique check(digest~'^[0-9a-f]{64}$'),
 ciphertext text not null check(length(ciphertext) between 40 and 512),
 created_at timestamptz not null default clock_timestamp(),
 issued_to uuid references public.rewards_users(id),issued_at timestamptz,issue_request uuid unique,issued_by text,
 check((issued_to is null and issued_at is null and issue_request is null and issued_by is null) or
 (issued_to is not null and issued_at is not null and issue_request is not null and issued_by is not null))
);
create index rewards_steam_keys_stock on public.rewards_steam_keys(game_id,created_at,id) where issued_to is null;
create index rewards_steam_keys_recipient on public.rewards_steam_keys(issued_to,issued_at desc,id);
alter table public.rewards_steam_games enable row level security;
alter table public.rewards_steam_keys enable row level security;
revoke all on public.rewards_steam_games,public.rewards_steam_keys from public,anon,authenticated;
grant select,insert,update on public.rewards_steam_games,public.rewards_steam_keys to service_role;
create policy steam_games_service on public.rewards_steam_games for all to service_role using(true) with check(true);
create policy steam_keys_service on public.rewards_steam_keys for all to service_role using(true) with check(true);
-- An issued key can never be reassigned, changed or returned to stock.
create function public.rewards_steam_key_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'steam_key_immutable';end if;
 if old.issued_to is not null or new.id<>old.id or new.game_id<>old.game_id or new.digest<>old.digest or new.ciphertext<>old.ciphertext or new.created_at<>old.created_at then raise exception 'steam_key_immutable';end if;
 return new;
end$$;
create trigger rewards_steam_key_guard before update or delete on public.rewards_steam_keys for each row execute function public.rewards_steam_key_guard();

create function public.rewards_steam_admin_catalog(p_actor text) returns table(id uuid,title text,price_coins int,archived boolean,revision int,has_cover boolean,total bigint,available bigint,issued bigint)
language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_admins a where a.twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 return query select g.id,g.title,g.price_coins,g.archived,g.revision,g.cover_jpeg is not null,count(k.id),count(k.id) filter(where k.issued_to is null),count(k.id) filter(where k.issued_to is not null)
 from public.rewards_steam_games g left join public.rewards_steam_keys k on k.game_id=g.id group by g.id order by g.archived,g.created_at desc,g.id;
end$$;
create function public.rewards_steam_import(p_actor text,p_game uuid,p_keys jsonb) returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
,false) and not exists(select 1 from public.rewards_steam_vault_config where fingerprint<>p_fingerprint)
$;
create function public.rewards_steam_import(p_actor text,p_game uuid,p_keys jsonb,p_fingerprint text) returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
));
alter table public.rewards_steam_vault_config enable row level security;
revoke all on public.rewards_steam_vault_config from public,anon,authenticated;
grant select,insert on public.rewards_steam_vault_config to service_role;
create policy steam_vault_service on public.rewards_steam_vault_config for all to service_role using(true) with check(true);
create table public.rewards_steam_keys(
 id uuid primary key,game_id uuid not null references public.rewards_steam_games(id),
 digest text not null unique check(digest~'^[0-9a-f]{64}$'),
 ciphertext text not null check(length(ciphertext) between 40 and 512),
 created_at timestamptz not null default clock_timestamp(),
 issued_to uuid references public.rewards_users(id),issued_at timestamptz,issue_request uuid unique,issued_by text,
 check((issued_to is null and issued_at is null and issue_request is null and issued_by is null) or
 (issued_to is not null and issued_at is not null and issue_request is not null and issued_by is not null))
);
create index rewards_steam_keys_stock on public.rewards_steam_keys(game_id,created_at,id) where issued_to is null;
create index rewards_steam_keys_recipient on public.rewards_steam_keys(issued_to,issued_at desc,id);
alter table public.rewards_steam_games enable row level security;
alter table public.rewards_steam_keys enable row level security;
revoke all on public.rewards_steam_games,public.rewards_steam_keys from public,anon,authenticated;
grant select,insert,update on public.rewards_steam_games,public.rewards_steam_keys to service_role;
create policy steam_games_service on public.rewards_steam_games for all to service_role using(true) with check(true);
create policy steam_keys_service on public.rewards_steam_keys for all to service_role using(true) with check(true);
-- An issued key can never be reassigned, changed or returned to stock.
create function public.rewards_steam_key_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'steam_key_immutable';end if;
 if old.issued_to is not null or new.id<>old.id or new.game_id<>old.game_id or new.digest<>old.digest or new.ciphertext<>old.ciphertext or new.created_at<>old.created_at then raise exception 'steam_key_immutable';end if;
 return new;
end$$;
create trigger rewards_steam_key_guard before update or delete on public.rewards_steam_keys for each row execute function public.rewards_steam_key_guard();

create function public.rewards_steam_admin_catalog(p_actor text) returns table(id uuid,title text,price_coins int,archived boolean,revision int,has_cover boolean,total bigint,available bigint,issued bigint)
language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_admins a where a.twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 return query select g.id,g.title,g.price_coins,g.archived,g.revision,g.cover_jpeg is not null,count(k.id),count(k.id) filter(where k.issued_to is null),count(k.id) filter(where k.issued_to is not null)
 from public.rewards_steam_games g left join public.rewards_steam_keys k on k.game_id=g.id group by g.id order by g.archived,g.created_at desc,g.id;
end$$;
create function public.rewards_steam_import(p_actor text,p_game uuid,p_keys jsonb) returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
,false) then raise exception 'vault_mismatch';end if;
 insert into public.rewards_steam_vault_config(id,fingerprint) values(true,p_fingerprint) on conflict(id) do nothing;
 if not public.rewards_steam_vault_matches(p_fingerprint) then raise exception 'vault_mismatch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
));
alter table public.rewards_steam_vault_config enable row level security;
revoke all on public.rewards_steam_vault_config from public,anon,authenticated;
grant select,insert on public.rewards_steam_vault_config to service_role;
create policy steam_vault_service on public.rewards_steam_vault_config for all to service_role using(true) with check(true);
create table public.rewards_steam_keys(
 id uuid primary key,game_id uuid not null references public.rewards_steam_games(id),
 digest text not null unique check(digest~'^[0-9a-f]{64}$'),
 ciphertext text not null check(length(ciphertext) between 40 and 512),
 created_at timestamptz not null default clock_timestamp(),
 issued_to uuid references public.rewards_users(id),issued_at timestamptz,issue_request uuid unique,issued_by text,
 check((issued_to is null and issued_at is null and issue_request is null and issued_by is null) or
 (issued_to is not null and issued_at is not null and issue_request is not null and issued_by is not null))
);
create index rewards_steam_keys_stock on public.rewards_steam_keys(game_id,created_at,id) where issued_to is null;
create index rewards_steam_keys_recipient on public.rewards_steam_keys(issued_to,issued_at desc,id);
alter table public.rewards_steam_games enable row level security;
alter table public.rewards_steam_keys enable row level security;
revoke all on public.rewards_steam_games,public.rewards_steam_keys from public,anon,authenticated;
grant select,insert,update on public.rewards_steam_games,public.rewards_steam_keys to service_role;
create policy steam_games_service on public.rewards_steam_games for all to service_role using(true) with check(true);
create policy steam_keys_service on public.rewards_steam_keys for all to service_role using(true) with check(true);
-- An issued key can never be reassigned, changed or returned to stock.
create function public.rewards_steam_key_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'steam_key_immutable';end if;
 if old.issued_to is not null or new.id<>old.id or new.game_id<>old.game_id or new.digest<>old.digest or new.ciphertext<>old.ciphertext or new.created_at<>old.created_at then raise exception 'steam_key_immutable';end if;
 return new;
end$$;
create trigger rewards_steam_key_guard before update or delete on public.rewards_steam_keys for each row execute function public.rewards_steam_key_guard();

create function public.rewards_steam_admin_catalog(p_actor text) returns table(id uuid,title text,price_coins int,archived boolean,revision int,has_cover boolean,total bigint,available bigint,issued bigint)
language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_admins a where a.twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 return query select g.id,g.title,g.price_coins,g.archived,g.revision,g.cover_jpeg is not null,count(k.id),count(k.id) filter(where k.issued_to is null),count(k.id) filter(where k.issued_to is not null)
 from public.rewards_steam_games g left join public.rewards_steam_keys k on k.game_id=g.id group by g.id order by g.archived,g.created_at desc,g.id;
end$$;
create function public.rewards_steam_import(p_actor text,p_game uuid,p_keys jsonb) returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
,false) and not exists(select 1 from public.rewards_steam_vault_config where fingerprint<>p_fingerprint)
$;
create function public.rewards_steam_import(p_actor text,p_game uuid,p_keys jsonb,p_fingerprint text) returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
));
alter table public.rewards_steam_vault_config enable row level security;
revoke all on public.rewards_steam_vault_config from public,anon,authenticated;
grant select,insert on public.rewards_steam_vault_config to service_role;
create policy steam_vault_service on public.rewards_steam_vault_config for all to service_role using(true) with check(true);
create table public.rewards_steam_keys(
 id uuid primary key,game_id uuid not null references public.rewards_steam_games(id),
 digest text not null unique check(digest~'^[0-9a-f]{64}$'),
 ciphertext text not null check(length(ciphertext) between 40 and 512),
 created_at timestamptz not null default clock_timestamp(),
 issued_to uuid references public.rewards_users(id),issued_at timestamptz,issue_request uuid unique,issued_by text,
 check((issued_to is null and issued_at is null and issue_request is null and issued_by is null) or
 (issued_to is not null and issued_at is not null and issue_request is not null and issued_by is not null))
);
create index rewards_steam_keys_stock on public.rewards_steam_keys(game_id,created_at,id) where issued_to is null;
create index rewards_steam_keys_recipient on public.rewards_steam_keys(issued_to,issued_at desc,id);
alter table public.rewards_steam_games enable row level security;
alter table public.rewards_steam_keys enable row level security;
revoke all on public.rewards_steam_games,public.rewards_steam_keys from public,anon,authenticated;
grant select,insert,update on public.rewards_steam_games,public.rewards_steam_keys to service_role;
create policy steam_games_service on public.rewards_steam_games for all to service_role using(true) with check(true);
create policy steam_keys_service on public.rewards_steam_keys for all to service_role using(true) with check(true);
-- An issued key can never be reassigned, changed or returned to stock.
create function public.rewards_steam_key_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'steam_key_immutable';end if;
 if old.issued_to is not null or new.id<>old.id or new.game_id<>old.game_id or new.digest<>old.digest or new.ciphertext<>old.ciphertext or new.created_at<>old.created_at then raise exception 'steam_key_immutable';end if;
 return new;
end$$;
create trigger rewards_steam_key_guard before update or delete on public.rewards_steam_keys for each row execute function public.rewards_steam_key_guard();

create function public.rewards_steam_admin_catalog(p_actor text) returns table(id uuid,title text,price_coins int,archived boolean,revision int,has_cover boolean,total bigint,available bigint,issued bigint)
language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_admins a where a.twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 return query select g.id,g.title,g.price_coins,g.archived,g.revision,g.cover_jpeg is not null,count(k.id),count(k.id) filter(where k.issued_to is null),count(k.id) filter(where k.issued_to is not null)
 from public.rewards_steam_games g left join public.rewards_steam_keys k on k.game_id=g.id group by g.id order by g.archived,g.created_at desc,g.id;
end$$;
create function public.rewards_steam_import(p_actor text,p_game uuid,p_keys jsonb) returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('added',n,'duplicates',jsonb_array_length(p_keys)-n);
end$$;
create function public.rewards_steam_issue(p_actor text,p_game uuid,p_user uuid,p_request uuid) returns jsonb language plpgsql set search_path='' as $$
declare k public.rewards_steam_keys;g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if p_game is null or p_user is null or p_request is null then raise exception 'invalid_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>p_user or k.issued_by<>p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
 end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
