-- One primary purchase per account and limited release; no limit on secondary ownership.
-- Preserve drafts and issued instances; normalize any previously configured caps.
update public.rewards_collection_items set per_user_limit=1 where kind='limited' and per_user_limit is distinct from 1;
alter table public.rewards_collection_items drop constraint if exists rewards_collection_limited_single_primary;
alter table public.rewards_collection_items add constraint rewards_collection_limited_single_primary check(kind<>'limited' or per_user_limit is not distinct from 1);
create index if not exists rewards_collection_receipts_user_item on public.rewards_collection_purchase_receipts(user_id,item_id);

create or replace function public.rewards_collection_purchase(p_user uuid,p_item uuid,p_request uuid,p_expected_price integer) returns uuid
language plpgsql security invoker set search_path='' as $$
declare item public.rewards_collection_items; prior public.rewards_collection_purchase_receipts; balance bigint; owned bigint; minted uuid;
begin
 if p_user is null or p_item is null or p_request is null or p_expected_price is null or p_expected_price<1 then raise exception 'invalid_request';end if;
 perform 1 from public.rewards_users where id=p_user and not coalesce(banned,false) for update;
 if not found then raise exception 'user_not_found';end if;
 select * into prior from public.rewards_collection_purchase_receipts where user_id=p_user and request_id=p_request;
 if found then
  if prior.item_id<>p_item or prior.expected_price<>p_expected_price then raise exception 'request_conflict';end if;
  return prior.instance_id;
 end if;
 if not exists(select 1 from public.rewards_collections_config where id and sales_enabled) then raise exception 'collections_not_launched';end if;
 select * into item from public.rewards_collection_items where id=p_item for update;
 if not found or item.status<>'ready' or item.starts_at>now() then raise exception 'item_not_available';end if;
 if item.price_coins<>p_expected_price then raise exception 'price_changed';end if;
 if item.edition_size is not null and item.issued>=item.edition_size then raise exception 'sold_out';end if;
 -- Primary purchase entitlement is lifetime per release, not current ownership.
 -- Receipts record the payer independently of later transfers or gifts.
 if item.kind='limited' then
  if exists(select 1 from public.rewards_collection_purchase_receipts where user_id=p_user and item_id=p_item)
     or exists(select 1 from public.rewards_collection_instances where first_owner_id=p_user and item_id=p_item) then
   raise exception 'purchase_limit';
  end if;
 elsif item.per_user_limit is not null then
  select count(*) into owned from public.rewards_collection_instances where first_owner_id=p_user and item_id=p_item;
  if owned>=item.per_user_limit then raise exception 'purchase_limit';end if;
 end if;
 select coalesce(sum(amount),0) into balance from public.rewards_coin_transactions where user_id=p_user;
 if balance<item.price_coins then raise exception 'insufficient_coins';end if;
 insert into public.rewards_collection_instances(item_id,serial,owner_id,first_owner_id,primary_price)
 values(p_item,case when item.kind='limited' then item.issued+1 else null end,p_user,p_user,item.price_coins) returning id into minted;
 update public.rewards_collection_items set issued=issued+1 where id=p_item;
 insert into public.rewards_coin_transactions(user_id,amount,transaction_type,note)
 values(p_user,-item.price_coins,'adjustment','Коллекции · покупка '||minted::text);
 insert into public.rewards_collection_events(instance_id,action,to_user,price_coins) values(minted,'issue',p_user,item.price_coins);
 insert into public.rewards_collection_purchase_receipts(user_id,request_id,item_id,expected_price,instance_id) values(p_user,p_request,p_item,p_expected_price,minted);
 return minted;
end $$;
revoke all on function public.rewards_collection_purchase(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.rewards_collection_purchase(uuid,uuid,uuid,integer) to service_role;
notify pgrst,'reload schema';
