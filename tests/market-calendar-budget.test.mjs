import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';

test('calendar budget: unlimited count, 500 RUB ceiling, local midnight reset',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
  create table rewards_users(id uuid,twitch_user_id text,banned boolean,participation_restricted boolean,steam_trade_url_valid boolean,steam_trade_url text);
  create table rewards_orders(id uuid primary key default gen_random_uuid(),user_id uuid,win_id uuid,shop_item_id uuid,item_name text default 'skin',item_wear text default 'FT',item_variant_kind text default 'normal',item_stattrak boolean default false,price_coins int,status text default 'pending',sent_at timestamptz);
  create table rewards_admin_order_procurement(order_id uuid);
  create table rewards_order_replacements(order_id uuid);
  create table rewards_wins(id uuid,delivery_status text,delivered_at timestamptz);
  create view rewards_admin_order_queue as select id from rewards_orders;
  create table rewards_shop_items(id uuid,name text);
  create table rewards_shop_item_variants(shop_item_id uuid,wear text,variant_kind text,market_hash_name text,available boolean,market_seen_at timestamptz,market_rub numeric);
  create table rewards_market_catalog_settings(id int,markup int);
  insert into rewards_market_catalog_settings values(1,20);
  insert into rewards_shop_items values(gen_random_uuid(),'skin');
  insert into rewards_shop_item_variants select id,'FT','normal','hash',true,now(),0.5 from rewards_shop_items;
  insert into rewards_users values(gen_random_uuid(),'11',false,false,true,'https://steamcommunity.com/tradeoffer/new/?partner=123&token=abcd_13-');`);
  for(const name of ['20261220180000_market_pilot.sql','20261220190000_market_settlement.sql','20261220200000_market_recipients.sql','20261220210000_market_limits.sql','20261222150000_market_calendar_budget.sql','20261226101000_market_routing_audit.sql']){
   await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
  }
  await db.exec("insert into dropso_market_pilot(singleton,actor,partner,expires,public_delivery,daily_attempts,daily_coins) values(true,'11','123',now()+interval '1 hour',true,1,1)");
  const add=()=>db.exec("insert into rewards_orders(user_id,price_coins) select id,1 from rewards_users");
  // No attempt count or coin limit, but wallet must have no outstanding queued purchase.
  for(let i=0;i<15;i++){
   await add();
   assert.equal((await db.query('select count(*)::int as n from dropso_market_jobs')).rows[0].n,i+1);
   await db.exec("update dropso_market_jobs set state='sent',paid_kopecks=100 where state='queued'");
  }
  // Every original decision is recorded, without changing its eligibility.
  const reason=async()=>(await db.query("select reason from dropso_market_routing_audit order by decided_at desc limit 1")).rows[0].reason;
  assert.equal(await reason(),'queued');
  await db.exec("update dropso_market_jobs set state='review' where order_id=(select order_id from dropso_market_jobs limit 1)");
  await add();assert.equal(await reason(),'wallet_review');
  await db.exec("update dropso_market_jobs set state='checking',reason='pending' where state='review'");
  await add();assert.equal(await reason(),'wallet_unaccepted');
  await db.exec("update dropso_market_jobs set reason='settlement:123' where state='checking'");
  await add();assert.equal(await reason(),'recipient_protected');
  await db.exec("update dropso_market_jobs set state='manual' where state='checking'");
  await add();assert.equal(await reason(),'recipient_recent_manual');
  await db.exec("update dropso_market_jobs set state='sent' where state='manual'");
  await db.exec("update rewards_shop_item_variants set market_seen_at=now()-interval '4 hours'");
  await add();assert.equal(await reason(),'catalog_unavailable');
  await db.exec("update rewards_shop_item_variants set market_seen_at=now()");
  await db.exec("update rewards_users set steam_trade_url_valid=false");
  await add();assert.equal(await reason(),'recipient_invalid');
  await db.exec("update rewards_users set steam_trade_url_valid=true");
  await db.exec("update dropso_market_pilot set expires=now()-interval '1 second'");
  await add();assert.equal(await reason(),'lease_inactive');
  await db.exec("update dropso_market_pilot set expires=now()+interval '1 hour'");
  await db.exec("insert into rewards_orders(user_id,price_coins) select id,51 from rewards_users");
  assert.equal(await reason(),'price_limit');
  // Existing purchases count by local calendar day, not rolling 24 hours.
  const day=(await db.query("select (now() at time zone 'Europe/Berlin')::date as d")).rows[0].d;
  assert.ok(day);
  await db.exec("update dropso_market_jobs set paid_kopecks=49950 where order_id=(select order_id from dropso_market_jobs limit 1)");
  await add();
  assert.equal((await db.query('select count(*)::int as n from dropso_market_jobs')).rows[0].n,15);
  assert.equal(await reason(),'daily_budget');
  await db.exec("update dropso_market_jobs set reserved=reserved-interval '1 day'");
  await add();
  assert.equal((await db.query('select count(*)::int as n from dropso_market_jobs')).rows[0].n,16);
  assert.equal(await reason(),'queued');
  await db.exec('set role anon');await assert.rejects(db.query('select * from dropso_market_routing_audit'),/permission denied/);
 }finally{await db.close()}
});
