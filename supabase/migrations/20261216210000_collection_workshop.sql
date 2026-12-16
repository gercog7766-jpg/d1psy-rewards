-- Player creative workshop and author royalties on completed collection sales.
create table if not exists public.rewards_workshop_submissions(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.rewards_users(id),
 request_id uuid not null,
 art_id text not null references public.rewards_collection_art(id),
 name text not null check(char_length(btrim(name)) between 1 and 120),
 description text not null default '' check(char_length(description)<=500),
 status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 review_note text not null default '' check(char_length(review_note)<=500),
 created_at timestamptz not null default now(), reviewed_at timestamptz,
 unique(user_id,request_id), unique(user_id,art_id)
);
create index if not exists rewards_workshop_user_week on public.rewards_workshop_submissions(user_id,created_at desc);
create index if not exists rewards_workshop_review_queue on public.rewards_workshop_submissions(status,created_at desc);
alter table public.rewards_workshop_submissions enable row level security;
revoke all on public.rewards_workshop_submissions from public,anon,authenticated,service_role;
grant select,insert,update on public.rewards_workshop_submissions to service_role;

alter table public.rewards_collection_items add column if not exists author_id uuid references public.rewards_users(id);
alter table public.rewards_collection_items add column if not exists workshop_submission_id uuid references public.rewards_workshop_submissions(id);
create unique index if not exists rewards_workshop_unique_release on public.rewards_collection_items(workshop_submission_id) where workshop_submission_id is not null;
create index if not exists rewards_workshop_author_items on public.rewards_collection_items(author_id) where author_id is not null;

create table if not exists public.rewards_workshop_royalty_balances(
 author_id uuid primary key references public.rewards_users(id),
 remainder_hundredths integer not null default 0 check(remainder_hundredths between 0 and 99)
);
create table if not exists public.rewards_workshop_royalties(
 event_id uuid primary key references public.rewards_collection_events(id),
 author_id uuid not null references public.rewards_users(id),
 item_id uuid not null references public.rewards_collection_items(id),
 source text not null check(source in ('primary','secondary')),
 price_coins integer not null check(price_coins>0),
 rate integer not null check(rate in (1,3,5)),
 earned_hundredths bigint not null check(earned_hundredths>=0),
 paid_coins integer not null check(paid_coins>=0),
 created_at timestamptz not null default now()
);
create index if not exists rewards_workshop_author_royalties on public.rewards_workshop_royalties(author_id,created_at desc);
create index if not exists rewards_workshop_item_royalties on public.rewards_workshop_royalties(item_id,author_id);
alter table public.rewards_workshop_royalty_balances enable row level security;
alter table public.rewards_workshop_royalties enable row level security;
revoke all on public.rewards_workshop_royalty_balances,public.rewards_workshop_royalties from public,anon,authenticated,service_role;
grant select,insert,update on public.rewards_workshop_royalty_balances to service_role;
grant select,insert on public.rewards_workshop_royalties to service_role;

create or replace function public.rewards_workshop_week_start() returns timestamptz
language sql stable security invoker set search_path='' as $$
 select date_trunc('week',now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow'
$$;
create or replace function public.rewards_workshop_limit(p_user uuid) returns integer
language sql stable security invoker set search_path='' as $$
 select case public.rewards_stars_gift_tier(p_user) when 'plus' then 7 when 'lite' then 3 else 1 end
$$;
create or replace function public.rewards_workshop_rate(p_user uuid) returns integer
language sql stable security invoker set search_path='' as $$
 select case public.rewards_stars_gift_tier(p_user) when 'plus' then 5 when 'lite' then 3 else 1 end
$$;

create or replace function public.rewards_workshop_submit(p_actor text,p_request uuid,p_name text,p_description text,p_art_id text,p_encoded text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare uid uuid; prior public.rewards_workshop_submissions; new_id uuid; used integer;
begin
 if p_request is null or p_name is null or char_length(btrim(p_name)) not between 1 and 120
    or p_description is null or char_length(p_description)>500 or p_art_id is null or p_art_id !~ '^[0-9a-f]{64}$'
    or p_encoded is null or char_length(p_encoded) not between 1 and 2796204 then raise exception 'invalid_workshop_image';end if;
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

create or replace function public.rewards_workshop_state(p_actor text,p_page integer default 0) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare uid uuid; v_tier text; start_at timestamptz; used integer; total integer; entries jsonb; published jsonb; earnings jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 then raise exception 'invalid_request';end if;
 select u.id into uid from public.rewards_users u where u.twitch_user_id=p_actor and not coalesce(u.banned,false);
 if uid is null then raise exception 'user_unavailable';end if;
 v_tier:=public.rewards_stars_gift_tier(uid);start_at:=public.rewards_workshop_week_start();
 select count(*) into used from public.rewards_workshop_submissions s where s.user_id=uid and s.created_at>=start_at;
 select count(*) into total from public.rewards_workshop_submissions s where s.user_id=uid;
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'art',s.art_id,'name',s.name,'description',s.description,'status',s.status,'note',s.review_note,'created',s.created_at,'published',i.status='ready','item',i.id) order by s.created_at desc,s.id),'[]'::jsonb) into entries
 from (select * from public.rewards_workshop_submissions x where x.user_id=uid order by x.created_at desc,x.id offset p_page*24 limit 24) s
 left join public.rewards_collection_items i on i.workshop_submission_id=s.id;
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'art',i.art_id,'kind',i.kind,'issued',i.issued,'edition',i.edition_size,'primarySales',coalesce(st.primary_sales,0),'secondarySales',coalesce(st.secondary_sales,0),'earnedHundredths',coalesce(st.earned,0),'paid',coalesce(st.paid,0)) order by i.created_at desc),'[]'::jsonb) into published
 from (select * from public.rewards_collection_items x where x.author_id=uid and (x.status='ready' or x.issued>0) order by x.created_at desc limit 50) i
 left join lateral (select count(*) filter(where r.source='primary') primary_sales,count(*) filter(where r.source='secondary') secondary_sales,sum(r.earned_hundredths) earned,sum(r.paid_coins) paid from public.rewards_workshop_royalties r where r.item_id=i.id and r.author_id=uid) st on true;
 select jsonb_build_object('primarySales',count(*) filter(where r.source='primary'),'secondarySales',count(*) filter(where r.source='secondary'),'earnedHundredths',coalesce(sum(r.earned_hundredths),0),'paid',coalesce(sum(r.paid_coins),0))
 into earnings from public.rewards_workshop_royalties r where r.author_id=uid;
 return jsonb_build_object('tier',coalesce(v_tier,'free'),'limit',public.rewards_workshop_limit(uid),'used',used,'rate',public.rewards_workshop_rate(uid),'reset',((start_at at time zone 'Europe/Moscow')+interval '7 days') at time zone 'Europe/Moscow','items',entries,'total',total,'page',p_page,'published',published,'earnings',earnings,'remainder',coalesce((select b.remainder_hundredths from public.rewards_workshop_royalty_balances b where b.author_id=uid),0));
end $$;

-- Admin selects a submitted image in the existing collection editor.
-- Linking it is atomic with saving the item, and cannot be detached or reused.
create or replace function public.rewards_workshop_item_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
declare sub public.rewards_workshop_submissions;
begin
 if tg_op='UPDATE' then
  if old.workshop_submission_id is not null and new.workshop_submission_id is distinct from old.workshop_submission_id then raise exception 'workshop_link_locked';end if;
 end if;
 if new.workshop_submission_id is not null then
  select * into sub from public.rewards_workshop_submissions s where s.id=new.workshop_submission_id for update;
  if not found or sub.status='rejected' or sub.art_id<>new.art_id then raise exception 'workshop_submission_unavailable';end if;
 end if;
 if new.author_id is not null and not exists(select 1 from public.rewards_users u where u.id=new.author_id and not coalesce(u.banned,false)) then raise exception 'workshop_author_unavailable';end if;
 if new.author_id is not null and (new.resale_allowed or new.direct_allowed) and exists(select 1 from public.rewards_collections_config c where c.id and c.market_fee_bps<500) then raise exception 'workshop_fee_too_low';end if;
 return new;
end $$;
create or replace function public.rewards_workshop_item_linked() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.workshop_submission_id is not null then
  update public.rewards_workshop_submissions s set status='accepted',reviewed_at=coalesce(s.reviewed_at,now()),review_note='' where s.id=new.workshop_submission_id and s.status='pending';
 end if;
 return new;
end $$;
drop trigger if exists rewards_workshop_item_guard on public.rewards_collection_items;
create trigger rewards_workshop_item_guard before insert or update of workshop_submission_id,art_id,author_id,resale_allowed,direct_allowed on public.rewards_collection_items for each row execute function public.rewards_workshop_item_guard();
drop trigger if exists rewards_workshop_item_linked on public.rewards_collection_items;
create trigger rewards_workshop_item_linked after insert or update of workshop_submission_id on public.rewards_collection_items for each row execute function public.rewards_workshop_item_linked();

create or replace function public.rewards_workshop_fee_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.market_fee_bps<500 and exists(select 1 from public.rewards_collection_items i where i.author_id is not null and (i.resale_allowed or i.direct_allowed)) then raise exception 'workshop_fee_too_low';end if;
 return new;
end $$;
drop trigger if exists rewards_workshop_fee_guard on public.rewards_collections_config;
create trigger rewards_workshop_fee_guard before update of market_fee_bps on public.rewards_collections_config for each row execute function public.rewards_workshop_fee_guard();
create or replace function public.rewards_workshop_offer_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.kind in ('market','direct','bid') and new.fee_bps<500 and exists(select 1 from public.rewards_collection_instances x join public.rewards_collection_items i on i.id=x.item_id where x.id=new.instance_id and i.author_id is not null) then raise exception 'workshop_fee_too_low';end if;
 return new;
end $$;
drop trigger if exists rewards_workshop_offer_guard on public.rewards_collection_offers;
create trigger rewards_workshop_offer_guard before insert on public.rewards_collection_offers for each row execute function public.rewards_workshop_offer_guard();

-- Called only by successful transaction events, in the same DB transaction as
-- the debit and seller credit. No royalties on free awards, swaps or gifts.
-- A paid primary gift is still an original sale. Secondary rewards can NEVER
-- exceed the actual fee. Existing low-fee offers keep their original price/fee.
create or replace function public.rewards_workshop_credit_sale() returns trigger
language plpgsql security invoker set search_path='' as $$
declare aid uuid; iid uuid; v_rate integer; v_earned bigint; v_remainder integer; v_paid integer; v_source text;
begin
 if new.action not in ('issue','sale') or new.price_coins<=0 then return new;end if;
 select i.author_id,i.id into aid,iid from public.rewards_collection_instances x join public.rewards_collection_items i on i.id=x.item_id join public.rewards_users u on u.id=i.author_id where x.id=new.instance_id and not coalesce(u.banned,false);
 if aid is null then return new;end if;
 v_rate:=public.rewards_workshop_rate(aid);
 v_source:=case when new.action='issue' then 'primary' else 'secondary' end;
 v_earned:=new.price_coins::bigint*v_rate;
 if v_source='secondary' then v_earned:=least(v_earned,new.fee_coins::bigint*100);end if;
 if v_earned<=0 then return new;end if;
 insert into public.rewards_workshop_royalty_balances(author_id) values(aid) on conflict(author_id) do nothing;
 select b.remainder_hundredths into v_remainder from public.rewards_workshop_royalty_balances b where b.author_id=aid for update;
 v_paid:=((v_remainder+v_earned)/100)::integer;
 insert into public.rewards_workshop_royalties(event_id,author_id,item_id,source,price_coins,rate,earned_hundredths,paid_coins)
 values(new.id,aid,iid,v_source,new.price_coins,v_rate,v_earned,v_paid) on conflict(event_id) do nothing;
 if not found then return new;end if;
 update public.rewards_workshop_royalty_balances b set remainder_hundredths=((v_remainder+v_earned)%100)::integer where b.author_id=aid;
 if v_paid>0 then
  insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note) values(aid,v_paid,'adjustment','Мастерская · авторский процент '||new.id::text);
 end if;
 return new;
end $$;
drop trigger if exists rewards_workshop_credit_sale on public.rewards_collection_events;
create trigger rewards_workshop_credit_sale after insert on public.rewards_collection_events for each row execute function public.rewards_workshop_credit_sale();

create or replace function public.rewards_collection_card(p_item uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',i.id,'name',i.name,'description',i.description,'group',g.name,'art',i.art_id,'rarity',i.rarity,'kind',i.kind,'edition',i.edition_size,'issued',i.issued,'price',i.price_coins,'limit',i.per_user_limit,'starts',i.starts_at,'status',i.status,'resale',i.resale_allowed,'direct',i.direct_allowed,'swap',i.swap_allowed,'gift',i.gift_allowed,'purchaseGift',i.purchase_gift_allowed,'distribution',i.distribution,'author',u.twitch_login)
 from public.rewards_collection_items i join public.rewards_collection_groups g on g.id=i.group_id left join public.rewards_users u on u.id=i.author_id where i.id=p_item
$$;

-- Moderation signal only; never block or award anything based on this flag.
create or replace function public.rewards_workshop_repeat_sales(p_events uuid[]) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(e.id),'[]'::jsonb) from public.rewards_collection_events e
 where coalesce(cardinality(p_events),0)<=50 and e.id=any(p_events) and e.action='sale' and e.from_user is not null
 and (select count(*) from (select 1 from public.rewards_collection_events x
  where x.action='sale' and x.created_at between e.created_at-interval '24 hours' and e.created_at
    and ((x.from_user=e.from_user and x.to_user=e.to_user) or (x.from_user=e.to_user and x.to_user=e.from_user)) limit 3) repeated)>=3
$$;
revoke all on function public.rewards_workshop_repeat_sales(uuid[]) from public,anon,authenticated;
grant execute on function public.rewards_workshop_repeat_sales(uuid[]) to service_role;

revoke all on function public.rewards_workshop_week_start(),public.rewards_workshop_limit(uuid),public.rewards_workshop_rate(uuid),public.rewards_workshop_submit(text,uuid,text,text,text,text),public.rewards_workshop_state(text,integer),public.rewards_workshop_item_guard(),public.rewards_workshop_item_linked(),public.rewards_workshop_fee_guard(),public.rewards_workshop_offer_guard(),public.rewards_workshop_credit_sale() from public,anon,authenticated;
grant execute on function public.rewards_workshop_week_start(),public.rewards_workshop_limit(uuid),public.rewards_workshop_rate(uuid),public.rewards_workshop_submit(text,uuid,text,text,text,text),public.rewards_workshop_state(text,integer),public.rewards_workshop_item_guard(),public.rewards_workshop_item_linked(),public.rewards_workshop_fee_guard(),public.rewards_workshop_offer_guard(),public.rewards_workshop_credit_sale() to service_role;
notify pgrst,'reload schema';
