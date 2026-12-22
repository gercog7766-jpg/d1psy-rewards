import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {sprintActive,sprintBanner} from '../src/referral-sprint.ts';
import {referralHtml} from '../src/referral-ui.ts';
test('Moscow boundaries and referral copy',()=>{
 assert.equal(sprintActive(Date.parse('2026-12-21T21:00Z')),true);
 assert.equal(sprintActive(Date.parse('2026-12-27T21:00Z')),false);
 assert.ok(referralHtml.includes(sprintBanner(true)));assert.ok(sprintBanner().includes('/referrals'));
});
test('referral sprint: new registrations only, accepted trades, replay, eligibility, fallback prices',async()=>{
 const db=new PGlite();
 try{
 const sql=(await readFile(new URL('../supabase/migrations/20261222013000_referral_new_only.sql',import.meta.url),'utf8')).replace('greatest(clock_timestamp()',"greatest(timestamptz '2026-12-22 01:00+03'");
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table rewards_users(id uuid primary key default gen_random_uuid(),banned boolean,participation_restricted boolean,n serial);
 create table rewards_registration_identities(twitch_user_id text,first_user_id uuid,first_seen_at timestamptz);
 alter table rewards_users add column twitch_user_id text,add column created_at timestamptz default '2026-12-22 01:01+03';
 create table rewards_referrals(referred_user_id uuid,referrer_user_id uuid,created_at timestamptz);
 create table rewards_prizes(id uuid default gen_random_uuid(),name text,image_url text,status text,unlimited boolean,draw_weight int,sell_price_coins int);
 create table rewards_shop_items(id uuid default gen_random_uuid(),name text,image_url text,status text);
 create table rewards_shop_item_variants(id uuid,shop_item_id uuid,price_coins int,available boolean);
 create table rewards_orders(id uuid default gen_random_uuid(),user_id uuid,created_at timestamptz,price_coins integer,status text,win_id uuid default gen_random_uuid(),shop_item_id uuid);
 create table dropso_market_jobs(order_id uuid,state text,trade_id text,reason text,protected_until timestamptz);
 create table rewards_wins(id uuid default gen_random_uuid(),user_id uuid,prize_id uuid,won_at timestamptz,delivery_status text,choice_status text,source_type text);
 insert into rewards_users(banned) select false from generate_series(1,15);
 update rewards_users set twitch_user_id=n::text;
 update rewards_users set created_at='2026-12-22 00:59+03' where n in(12,13);
 insert into rewards_registration_identities select twitch_user_id,case when n=14 then gen_random_uuid() else id end,created_at from rewards_users;
 insert into rewards_referrals select u.id,a.id,case when u.n in(12,15) then timestamptz '2026-12-01' else timestamptz '2026-12-22 01:01+03' end from rewards_users u cross join rewards_users a where a.n=1 and u.n between 2 and 15 and u.n<>11;
 update rewards_users set banned=true where n=10;
 insert into rewards_prizes(name,status,sell_price_coins) select 'skin','available',n from generate_series(39,41)n;
 insert into rewards_orders(user_id,created_at,price_coins,status) select id,'2026-12-22 01:02+03',10,'sent' from rewards_users where n in (2,12,13,14,15);
 grant insert,select,update on rewards_orders,dropso_market_jobs,rewards_users to service_role;`);
 const prices=async()=> (await db.query('select price from dropso_referral_sprint_202612 where win_id is not null order by price')).rows.map(x=>x.price);
 await db.exec(sql);await db.exec(sql.replace('01:00+03','04:00+03'));assert.equal((await oneLaunch()).starts_at.toISOString(),'2026-12-21T22:00:00.000Z');async function oneLaunch(){return (await db.query('select starts_at from dropso_sprint_launch')).rows[0]}assert.deepEqual(await prices(),[40]);
 await db.exec(`set role service_role;
 insert into rewards_orders(user_id,created_at,price_coins,status)
 select id,'2026-12-27 23:59+03',case n when 4 then 9 when 5 then 41 else 40 end,case when n=3 then 'pending' else 'sent' end from rewards_users where n in(2,3,4,5,10,11);
 insert into rewards_orders(user_id,created_at,price_coins,status) select id,'2026-12-28 00:00+03',40,'sent' from rewards_users where n=6;
 insert into dropso_market_jobs select id,'checking','345','confirmed:345',now() from rewards_orders where status='pending';reset role;`);
 assert.deepEqual(await prices(),[40]);
 await db.exec("set role service_role;update dropso_market_jobs set reason='settlement:345';reset role");
 assert.deepEqual(await prices(),[40,40]);
 await db.exec("update dropso_market_jobs set state='review';update rewards_orders set status='sent';");
 assert.deepEqual(await prices(),[40,40]);
 for(const n of [7,8,9]){
 await db.exec("delete from rewards_prizes where status='available' and sell_price_coins="+({7:40,8:39,9:41}[n])+";insert into rewards_orders(user_id,created_at,price_coins,status) select id,'2026-12-23',20,'sent' from rewards_users where n="+n);
 }
 assert.deepEqual(await prices(),[39,40,40,41]);
 await db.exec("insert into rewards_shop_items(name,status) values('shop','available');insert into rewards_shop_item_variants select gen_random_uuid(),id,40,true from rewards_shop_items");
 await db.exec(sql);assert.deepEqual(await prices(),[39,40,40,40,41]);
 assert.equal((await db.query("select * from rewards_wins where source_type='promo_upgrade' and user_id=(select id from rewards_users where n=1)")).rows.length,5);
 }finally{await db.close()}
});
