-- Expand the existing opt-in skin notification category to approved external rewards.
-- Preserve old win IDs for deduplication and use a distinct prefix for coin IDs.
create table if not exists public.rewards_tg_reward_scope(
 id boolean primary key default true check(id), started_at timestamptz not null default now()
);
alter table public.rewards_tg_reward_scope enable row level security;
revoke all on public.rewards_tg_reward_scope from public,anon,authenticated;
grant select on public.rewards_tg_reward_scope to service_role;
insert into public.rewards_tg_reward_scope(id) values(true) on conflict do nothing;

create or replace function public.rewards_tg_notice_collect_skins() returns void language sql security invoker set search_path='' as $$
 insert into public.rewards_tg_notice_outbox(user_id,kind,event_key,value,message,path)
 select w.user_id,'skin',w.id::text,1,
 '🎁 Ты получил скин! '||left(p.name,250)||E'\nИсточник: '||
 case when exists(select 1 from public.rewards_admin_shop_grants g where g.win_id=w.id and g.user_id=w.user_id) then 'Начисление администратором'
 when a.kind='win' or a.kind='wins' then 'Dropso Connect · победа в раунде'
 when a.kind='ace' then 'Dropso Connect · эйс'
 when a.kind='kill1' then 'Dropso Connect · 1 убийство за раунд'
 when a.kind in ('kill2','kill3','kill4') then 'Dropso Connect · '||substring(a.kind from 5)||' убийства за раунд'
 when a.win_id is not null then 'Dropso Connect'
 when w.source_type='most_wanted' then 'MOST WANTED'
 else 'Дроп на стриме' end||E'\nНаграда в твоём инвентаре.','/account'
 from public.rewards_wins w join public.rewards_prizes p on p.id=w.prize_id
 join public.rewards_tg_notice_preferences n on n.user_id=w.user_id
 join public.rewards_users u on u.id=w.user_id join public.rewards_bonus_telegram_links l on l.user_id=w.user_id
 left join lateral (select ca.win_id,ca.kind from public.rewards_connect_awards ca where ca.win_id=w.id and ca.winner=w.user_id and ca.status='awarded' order by ca.id limit 1) a on true
 where n.enabled ? 'skin' and w.won_at>=(n.enabled->>'skin')::timestamptz and w.won_at>=now()-interval '24 hours'
 and (w.round_id is not null or w.source_type in ('streamer','most_wanted') or a.win_id is not null
 or (w.won_at>=(select started_at from public.rewards_tg_reward_scope where id) and exists(select 1 from public.rewards_admin_shop_grants g where g.win_id=w.id and g.user_id=w.user_id)))
 and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
 and not exists(select 1 from public.rewards_tg_notice_outbox o where o.user_id=w.user_id and o.kind='skin' and o.event_key=w.id::text and o.value=1)
 order by w.won_at,w.id limit 100 on conflict do nothing;

 insert into public.rewards_tg_notice_outbox(user_id,kind,event_key,value,message,path)
 select t.user_id,'skin','coin:'||t.id::text,1,
 '🪙 Тебе начислено: '||t.amount::text||' '||case when t.amount%100 between 11 and 14 then 'монет' when t.amount%10=1 then 'монета' when t.amount%10 between 2 and 4 then 'монеты' else 'монет' end||'!'||E'\nИсточник: '||
 case when t.note='Начисление администратором' then 'Начисление администратором'
 when t.note like 'LIVE REWARDS · чат · %' then 'Активность в чате стрима'
 when a.kind in ('win','wins') then 'Dropso Connect · победа в раунде'
 when a.kind='ace' then 'Dropso Connect · эйс'
 when a.kind in ('kill1','kill2','kill3','kill4') then 'Dropso Connect · '||substring(a.kind from 5)||' убийств за раунд'
 else 'Dropso Connect' end||E'\nМонеты уже на твоём балансе.','/account'
 from public.rewards_coin_transactions t join public.rewards_tg_notice_preferences n on n.user_id=t.user_id
 join public.rewards_users u on u.id=t.user_id join public.rewards_bonus_telegram_links l on l.user_id=t.user_id
 left join lateral (select ca.coin_id,ca.kind from public.rewards_connect_awards ca where ca.coin_id=t.id and ca.winner=t.user_id and ca.status='awarded' order by ca.id limit 1) a on true
 where n.enabled ? 'skin' and t.amount>0 and t.transaction_type='adjustment'
 and t.created_at>=greatest((n.enabled->>'skin')::timestamptz,(select started_at from public.rewards_tg_reward_scope where id),now()-interval '24 hours')
 and (t.note='Начисление администратором' or t.note like 'LIVE REWARDS · чат · %' or a.kind in ('win','wins'))
 and not coalesce(u.banned,false) and not coalesce(u.participation_restricted,false)
 and not exists(select 1 from public.rewards_tg_notice_outbox o where o.user_id=t.user_id and o.kind='skin' and o.event_key='coin:'||t.id::text and o.value=1)
 order by t.created_at,t.id limit 100 on conflict do nothing
$$;
revoke all on function public.rewards_tg_notice_collect_skins() from public,anon,authenticated;
grant execute on function public.rewards_tg_notice_collect_skins() to service_role;
notify pgrst,'reload schema';
