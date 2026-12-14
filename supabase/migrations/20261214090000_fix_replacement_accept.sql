-- Replacement offers are optional and installed by scripts/sql/order-replacement-offers.sql.
-- Preserve the installed resolver and its grants, removing only the retired loan operation.
do $$
declare
 resolver regprocedure := to_regprocedure('public.rewards_order_replacement_resolve(text,uuid,text)');
 definition text;
begin
 if resolver is null then return; end if;
 definition := pg_get_functiondef(resolver);
 if strpos(definition, 'perform public.rewards_bank_settle_user(u.id,false);') > 0 then
  execute replace(definition, 'perform public.rewards_bank_settle_user(u.id,false);', '');
 end if;
end $$;
