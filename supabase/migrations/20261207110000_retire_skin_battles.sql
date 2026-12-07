-- Retire only the skin-battle wagering mode, never touch completed rewards.
-- Apply after the release which disables its HTTP routes. Transaction required.
set local lock_timeout='10s';
lock table public.rewards_skin_battles, public.rewards_skin_battle_entries in access exclusive mode;
do $$
declare bad bigint; refunded bigint; rooms bigint;
begin
 select count(*) into bad
 from public.rewards_skin_battle_entries e
 join public.rewards_skin_battles b on b.id=e.battle_id
 left join public.rewards_wins w on w.id=e.source_win_id
 where e.status='reserved' and (b.status<>'waiting' or w.id is null
  or w.user_id is distinct from e.user_id or w.prize_id is distinct from e.prize_id
  or w.choice_status is distinct from 'contracted'
  or w.delivery_status is null or w.delivery_status not in ('pending','awaiting_choice')
  or w.delivered_at is not null);
 if bad<>0 then raise exception 'skin_battle_reservation_mismatch: %',bad;end if;
 update public.rewards_wins w set choice_status='awaiting_choice',choice_at=null
 from public.rewards_skin_battle_entries e join public.rewards_skin_battles b on b.id=e.battle_id
 where b.status='waiting' and e.status='reserved' and w.id=e.source_win_id;
 get diagnostics refunded=row_count;
 update public.rewards_skin_battle_entries e set status='returned'
 from public.rewards_skin_battles b where b.id=e.battle_id and b.status='waiting' and e.status='reserved';
 update public.rewards_skin_battles set status='cancelled',resolved_at=clock_timestamp() where status='waiting';
 get diagnostics rooms=row_count;
 raise notice 'Skin battles retired: % waiting rooms cancelled, % reserved skins returned',rooms,refunded;
end $$;
revoke execute on function public.rewards_skin_battle_create(uuid,uuid,integer,uuid),public.rewards_skin_battle_join(uuid,uuid,uuid) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
