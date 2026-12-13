-- Closed Steam game catalog. No public catalog or purchase endpoint is installed.
create table public.rewards_steam_games(
 id uuid primary key default gen_random_uuid(),title text not null check(length(btrim(title)) between 1 and 150),
 price_coins int not null check(price_coins between 1 and 1000000),
 genre text not null default '' check(length(genre)<=100),
 cover_jpeg text check(length(cover_jpeg)<=800000),
 archived boolean not null default false,deleted_at timestamptz,revision int not null default 0,
 check(deleted_at is null or archived),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp()
);
create table public.rewards_steam_vault_config(id boolean primary key default true check(id),fingerprint text not null check(fingerprint~'^[0-9a-f]{64}$'));
alter table public.rewards_steam_vault_config enable row level security;
revoke all on public.rewards_steam_vault_config from public,anon,authenticated;
grant select,insert on public.rewards_steam_vault_config to service_role;
create policy steam_vault_service on public.rewards_steam_vault_config for all to service_role using(true) with check(true);
create table public.rewards_steam_keys(
 id uuid primary key,game_id uuid not null references public.rewards_steam_games(id),
 digest text not null unique check(digest~'^[0-9a-f]{64}$'),
 ciphertext text not null check(length(ciphertext) between 40 and 512),
 created_at timestamptz not null default clock_timestamp(),
 issued_to uuid references public.rewards_users(id),issued_at timestamptz,issue_request uuid unique,issued_by text,issued_title text,purchase_price int check(purchase_price between 1 and 1000000),
 check((issued_to is null and issued_at is null and issue_request is null and issued_by is null and issued_title is null) or
 (issued_to is not null and issued_at is not null and issue_request is not null and issued_by is not null and issued_title is not null))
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

create function public.rewards_steam_admin_catalog(p_actor text) returns table(id uuid,title text,price_coins int,archived boolean,deleted_at timestamptz,revision int,genre text,has_cover boolean,total bigint,available bigint,issued bigint)
language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from public.rewards_admins a where a.twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 return query select g.id,g.title,g.price_coins,g.archived,g.deleted_at,g.revision,g.genre,g.cover_jpeg is not null,count(k.id),count(k.id) filter(where k.issued_to is null),count(k.id) filter(where k.issued_to is not null)
 from public.rewards_steam_games g left join public.rewards_steam_keys k on k.game_id=g.id group by g.id order by (g.deleted_at is not null),g.archived,g.created_at desc,g.id;
end$$;
create function public.rewards_steam_vault_matches(p_fingerprint text) returns boolean language sql stable set search_path='' as $$
 select coalesce(p_fingerprint~'^[0-9a-f]{64}$',false) and not exists(select 1 from public.rewards_steam_vault_config where fingerprint<>p_fingerprint)
$$;
create function public.rewards_steam_import(p_actor text,p_game uuid,p_keys jsonb,p_fingerprint text) returns jsonb language plpgsql set search_path='' as $$
declare n int;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) not between 1 and 100 then raise exception 'invalid_batch';end if;
 perform 1 from public.rewards_steam_games where id=p_game and not archived for update;
 if not found then raise exception 'game_unavailable';end if;
 if exists(select 1 from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) where id is null or digest is null or digest!~'^[0-9a-f]{64}$' or ciphertext is null or length(ciphertext) not between 40 and 512) then raise exception 'invalid_batch';end if;
 if not coalesce(p_fingerprint~'^[0-9a-f]{64}$',false) then raise exception 'vault_mismatch';end if;
 insert into public.rewards_steam_vault_config(id,fingerprint) values(true,p_fingerprint) on conflict(id) do nothing;
 if not public.rewards_steam_vault_matches(p_fingerprint) then raise exception 'vault_mismatch';end if;
 insert into public.rewards_steam_keys(id,game_id,digest,ciphertext) select x.id,p_game,x.digest,x.ciphertext from jsonb_to_recordset(p_keys) as x(id uuid,digest text,ciphertext text) on conflict(digest) do nothing;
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
 update public.rewards_steam_keys set issued_to=p_user,issued_at=clock_timestamp(),issue_request=p_request,issued_by=p_actor,issued_title=g.title where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'issued_at',k.issued_at);
end$$;
-- Remove from the catalog without destroying encrypted stock or past entitlements.
create function public.rewards_steam_remove(p_actor text,p_game uuid,p_revision int,p_restore boolean) returns jsonb language plpgsql set search_path='' as $$
declare g public.rewards_steam_games;
begin
 if not exists(select 1 from public.rewards_admins where twitch_user_id=p_actor) then raise exception 'admin_required';end if;
 select * into g from public.rewards_steam_games where id=p_game for update;
 if not found then raise exception 'game_unavailable';end if;
 if g.revision<>p_revision then raise exception 'revision_conflict';end if;
 if p_restore then
  if g.deleted_at is null then raise exception 'game_unavailable';end if;
  update public.rewards_steam_games set deleted_at=null,archived=false,revision=revision+1,updated_at=clock_timestamp() where id=p_game;
 else
  if g.deleted_at is not null then raise exception 'game_unavailable';end if;
  update public.rewards_steam_games set deleted_at=clock_timestamp(),archived=true,revision=revision+1,updated_at=clock_timestamp() where id=p_game;
 end if;
 return jsonb_build_object('ok',true);
end$$;
revoke all on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text),public.rewards_steam_remove(text,uuid,int,boolean) from public,anon,authenticated;
grant execute on function public.rewards_steam_key_guard(),public.rewards_steam_admin_catalog(text),public.rewards_steam_vault_matches(text),public.rewards_steam_import(text,uuid,jsonb,text),public.rewards_steam_issue(text,uuid,uuid,uuid,text),public.rewards_steam_remove(text,uuid,int,boolean) to service_role;
-- Separate release interlock. No public checkout is enabled by this migration.
create table public.rewards_steam_store_state(id boolean primary key default true check(id),enabled boolean not null default false);
insert into public.rewards_steam_store_state(id,enabled) values(true,false);
alter table public.rewards_steam_store_state enable row level security;
revoke all on public.rewards_steam_store_state from public,anon,authenticated;
grant select on public.rewards_steam_store_state to service_role;
create policy steam_store_state_service on public.rewards_steam_store_state for select to service_role using(true);
-- Paid purchase and key assignment happen in the same transaction. The key is permanently
-- owned before Telegram is opened; a timeout or failed delivery cannot release it to stock.
create function public.rewards_steam_purchase(p_actor text,p_game uuid,p_price int,p_request uuid,p_fingerprint text) returns jsonb language plpgsql set search_path='' as $$
declare u public.rewards_users;g public.rewards_steam_games;k public.rewards_steam_keys;
begin
 if p_game is null or p_request is null or p_price is null or p_price<=0 then raise exception 'invalid_request';end if;
 if not public.rewards_steam_vault_matches(p_fingerprint) then raise exception 'vault_mismatch';end if;
 perform pg_advisory_xact_lock(hashtextextended('steam-issue:'||p_request::text,0));
 select * into u from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false) for update;
 if not found then raise exception 'user_unavailable';end if;
 select * into k from public.rewards_steam_keys where issue_request=p_request;
 if found then
  if k.game_id<>p_game or k.issued_to<>u.id or k.purchase_price is distinct from p_price or k.issued_by<>'purchase:'||p_actor then raise exception 'request_conflict';end if;
  return jsonb_build_object('id',k.id,'title',k.issued_title,'price',k.purchase_price,'issued_at',k.issued_at);
 end if;
 if not exists(select 1 from public.rewards_steam_store_state where id and enabled) then raise exception 'store_closed';end if;
 select * into g from public.rewards_steam_games where id=p_game and not archived and deleted_at is null and cover_jpeg is not null for update;
 if not found then raise exception 'game_unavailable';end if;
 if g.price_coins<>p_price then raise exception 'price_changed';end if;
 if public.rewards_bank_balance(u.id)<p_price then raise exception 'insufficient_coins';end if;
 select * into k from public.rewards_steam_keys where game_id=p_game and issued_to is null order by created_at,id limit 1 for update;
 if not found then raise exception 'out_of_keys';end if;
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(u.id,-p_price,'adjustment','STEAM KEYS · '||p_request::text);
 update public.rewards_steam_keys set issued_to=u.id,issued_at=clock_timestamp(),issue_request=p_request,issued_by='purchase:'||p_actor,issued_title=g.title,purchase_price=p_price where id=k.id returning * into k;
 return jsonb_build_object('id',k.id,'title',k.issued_title,'price',k.purchase_price,'issued_at',k.issued_at);
end$$;
-- Short-lived delivery capability, not a second key allocation. Never store plaintext token.
create table public.rewards_steam_delivery_links(
 key_id uuid primary key references public.rewards_steam_keys(id),
 token_hash text not null unique check(token_hash~'^[0-9a-f]{64}$'),
 expires_at timestamptz not null,telegram_id text check(telegram_id~'^[1-9][0-9]{0,15}$')
);
alter table public.rewards_steam_delivery_links enable row level security;
revoke all on public.rewards_steam_delivery_links from public,anon,authenticated;
grant select,insert,update on public.rewards_steam_delivery_links to service_role;
create policy steam_delivery_service on public.rewards_steam_delivery_links for all to service_role using(true) with check(true);
create function public.rewards_steam_delivery_create(p_actor text,p_key uuid,p_hash text) returns boolean language plpgsql set search_path='' as $$
declare uid uuid;
begin
 if not coalesce(p_hash~'^[0-9a-f]{64}$',false) then raise exception 'invalid_request';end if;
 select id into uid from public.rewards_users where twitch_user_id=p_actor and not coalesce(banned,false) and not coalesce(participation_restricted,false);
 if not found then raise exception 'user_unavailable';end if;
 perform 1 from public.rewards_steam_keys where id=p_key and issued_to=uid for update;
 if not found then raise exception 'key_not_found';end if;
 insert into public.rewards_steam_delivery_links(key_id,token_hash,expires_at) values(p_key,p_hash,clock_timestamp()+interval '15 minutes')
 on conflict(key_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at,telegram_id=null;
 return true;
end$$;
create function public.rewards_steam_delivery_claim(p_hash text,p_telegram text) returns jsonb language plpgsql set search_path='' as $$
declare l public.rewards_steam_delivery_links;k public.rewards_steam_keys;
begin
 if not coalesce(p_hash~'^[0-9a-f]{64}$',false) or not coalesce(p_telegram~'^[1-9][0-9]{0,15}$',false) then raise exception 'invalid_request';end if;
 select * into l from public.rewards_steam_delivery_links where token_hash=p_hash and expires_at>clock_timestamp() for update;
 if not found or (l.telegram_id is not null and l.telegram_id<>p_telegram) then raise exception 'delivery_unavailable';end if;
 select * into k from public.rewards_steam_keys where id=l.key_id and issued_to is not null;
 if not found or not exists(select 1 from public.rewards_users where id=k.issued_to and not coalesce(banned,false) and not coalesce(participation_restricted,false)) then raise exception 'delivery_unavailable';end if;
 -- Existing verified bindings cannot be overridden by a delivery link. An unlinked chat
 -- can redeem a private link without joining the Telegram channel or changing account bindings.
 if exists(select 1 from public.rewards_bonus_telegram_links where (user_id=k.issued_to and telegram_id::text<>p_telegram) or (telegram_id::text=p_telegram and user_id<>k.issued_to)) then raise exception 'delivery_unavailable';end if;
 update public.rewards_steam_delivery_links set telegram_id=p_telegram where key_id=l.key_id;
 return jsonb_build_object('id',k.id,'game_id',k.game_id,'ciphertext',k.ciphertext,'title',k.issued_title);
end$$;
revoke all on function public.rewards_steam_purchase(text,uuid,int,uuid,text),public.rewards_steam_delivery_create(text,uuid,text),public.rewards_steam_delivery_claim(text,text) from public,anon,authenticated;
grant execute on function public.rewards_steam_purchase(text,uuid,int,uuid,text),public.rewards_steam_delivery_create(text,uuid,text),public.rewards_steam_delivery_claim(text,text) to service_role;
notify pgrst,'reload schema';

-- The catalog may be provisioned after Steam referral rewards are installed.
do $$begin
 if to_regprocedure('public.rewards_referral_paid_key()') is not null then
  create trigger rewards_referral_paid_key_issued after update of issued_to on public.rewards_steam_keys
  for each row when (old.issued_to is null and new.issued_to is not null and new.issued_by like 'purchase:%' and new.purchase_price>0)
  execute function public.rewards_referral_paid_key();
 end if;
end $$;
