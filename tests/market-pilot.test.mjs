import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purchase,outcome,reviewReason,allowedRecipient} from '../src/market-pilot.ts';
const job={partner:'123',hash_name:'AK-47 | Slate (Field-Tested)',cap:4166,order_id:'abc'};
const url='https://steamcommunity.com/tradeoffer/new/?partner=123&token=abcd_13-';
test('exact recipient, maximum kopecks, no alpha and stable custom id',()=>{
 assert.deepEqual(purchase(job,url),{partner:'123',token:'abcd_13-',hash_name:job.hash_name,price:'4166',chance_to_transfer:'95',buy_alfaskin:'0',custom_id:'abc'});
 for(const invalid of [url+'x',url.replace('123','124'),url.replace('.com','.com.evil')])assert.equal(purchase(job,invalid),null);
 for(const cap of [0,5001,1.5])assert.equal(purchase({...job,cap},url),null);
});
test('delivery requires matching final trade',()=>{
 const check=patch=>outcome(job,{success:true,data:{currency:'RUB',stage:'2',settlement:0,paid:41.66,for:'123',market_hash_name:job.hash_name,...patch}});
 assert.equal(check({}),'sent');
 for(const patch of [{stage:1},{settlement:123},{paid:55}])assert.equal(check(patch),'checking');
 for(const patch of [{stage:5},{causer:'buyer'},{currency:'USD'},{for:'124'},{market_hash_name:'wrong'}])assert.equal(check(patch),'review');
 assert.equal(outcome(job,null),'checking');
});
test('self purchase requires explicit opt-in, tracks trade through protection and rollback',()=>{
 const check=(patch={},partner='123',reason=null)=>outcome({...job,reason},{success:true,data:{
  market_hash_name:job.hash_name,stage:1,paid:7,for:null,currency:'RUB',trade_id:9556386431,settlement:1798383600,...patch
 }},partner);
 assert.equal(check({trade_id:0,settlement:0}),'checking');
 assert.equal(check(),'protected');
 assert.equal(check({},'124'),'review');
 assert.equal(check({for:'124'}),'review');
 const reason='settlement:9556386431';
 assert.equal(check({stage:5},'123',reason),'review');
 assert.equal(check({stage:2,settlement:0},'123',reason),'sent');
 assert.equal(check({stage:2,settlement:0,trade_id:42},'123',reason),'review');
 assert.equal(check({stage:2,settlement:0}),'checking');
});
test('recipient gate and cancellation causes never imply a refund',()=>{
 const other={...job,actor:'22',partner:'456'};
 assert.equal(allowedRecipient(other,'11','123',false),false);
 assert.equal(allowedRecipient(other,'11','123',true),true);
 assert.equal(allowedRecipient({...other,partner:'123'},'11','123',true),false);
 assert.equal(allowedRecipient({...other,actor:'11'},'11','123',true),false);
 for(const [causer,reason] of [['buyer','buyer_reversal'],['seller','seller_reversal'],[null,'expired_or_cancelled']]){
  const data={stage:5,causer,currency:'RUB',for:'456',market_hash_name:other.hash_name};
  assert.equal(outcome(other,{success:true,data}),'review');
  assert.equal(reviewReason(data),reason);
 }
 assert.equal(purchase({...other,partner:'4294967296'},url.replace('123','4294967296')),null);
});
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
test('pilot routes new orders only, locks dispatch, limits five per rolling day',async()=>{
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
 insert into rewards_shop_item_variants select id,'FT','normal','hash',true,now(),40 from rewards_shop_items;
 insert into rewards_users values(gen_random_uuid(),'11',false,false,true,'${url}');
 `);
 const add=(price=50)=>db.exec('insert into rewards_orders(user_id,price_coins) select id,'+price+' from rewards_users');
 const count=async()=> (await db.query('select * from dropso_market_jobs')).rows.length;
 await add();
 await db.exec(await readFile(new URL('../supabase/migrations/20261220180000_market_pilot.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261220190000_market_settlement.sql',import.meta.url),'utf8'));
 await add();
 await db.exec("insert into dropso_market_pilot values(true,'11','123',now()+interval '1 hour')");
 await add(51);await add(0);
 await db.exec("update dropso_market_pilot set actor='22'");await add();
 await db.exec("update dropso_market_pilot set actor='11'");
 assert.equal(await count(),0);
 for(let i=1;i<=5;i++){
  await add();assert.equal(await count(),i);
  if(i===1){
   assert.equal((await db.query('select cap from dropso_market_jobs')).rows[0].cap,4166);
   await assert.rejects(db.exec("update rewards_orders set status='cancelled'"),/market_order_locked/);
   await assert.rejects(db.exec('insert into rewards_order_replacements select order_id from dropso_market_jobs'),/market_order_locked/);
   await add();assert.equal(await count(),1);
  }
  await db.exec("update dropso_market_jobs set state='checking' where state='queued';select dropso_market_finish(order_id) from dropso_market_jobs;");
 }
 await add();assert.equal(await count(),5);
 assert.equal((await db.query('select sum(coins)::int as total from dropso_market_jobs')).rows[0].total,250);
 assert.equal((await db.query("select id from rewards_orders where status='sent'")).rows.length,5);
 await db.exec("update dropso_market_jobs set reserved=now()-interval '25 hours'");
 await add();assert.equal(await count(),6);
 await db.exec("update dropso_market_jobs set state='checking',reason='settlement:123' where state='queued'");
 await add();assert.equal(await count(),7);
 await db.exec(await readFile(new URL('../supabase/migrations/20261220200000_market_recipients.sql',import.meta.url),'utf8'));
 await db.exec("update dropso_market_jobs set state='sent';update rewards_users set twitch_user_id='22',steam_trade_url=replace(steam_trade_url,'123','456')");
 await add();assert.equal(await count(),7);
 await db.exec("update dropso_market_pilot set public_delivery=true");
 await add();assert.equal(await count(),8);
 const routed=(await db.query("select actor,partner from dropso_market_jobs where state='queued'")).rows[0];
 assert.deepEqual(routed,{actor:'22',partner:'456'});
 await db.exec("update dropso_market_jobs set state='review',reason='buyer_reversal' where state='queued';update rewards_users set twitch_user_id='33',steam_trade_url=replace(steam_trade_url,'456','789')");
 await add();assert.equal(await count(),8);
 await db.exec("update dropso_market_jobs set state='sent' where state='review'");
 await add();assert.equal(await count(),9);
 const limits=await readFile(new URL('../supabase/migrations/20261220210000_market_limits.sql',import.meta.url),'utf8');
 await db.exec(limits);
 await db.exec(limits);
 assert.deepEqual((await db.query('select public_delivery,daily_attempts,daily_coins from dropso_market_pilot')).rows[0],
  {public_delivery:true,daily_attempts:9,daily_coins:450});
 // Four recent reservations already exist. Keep them across migration.
 await db.exec("update dropso_market_jobs set state='sent'");
 await add(51);assert.equal(await count(),9);
 for(let i=1;i<=5;i++){
  await add();assert.equal(await count(),9+i);
  await db.exec("update dropso_market_jobs set state='sent'");
 }
 await add();assert.equal(await count(),14);
 assert.equal((await db.query("select sum(coins)::int as total from dropso_market_jobs where reserved>now()-interval '24 hours'")).rows[0].total,450);
 await db.exec("update dropso_market_pilot set daily_attempts=10");
 await add();assert.equal(await count(),14);
 await db.exec("update dropso_market_jobs set reserved=now()-interval '25 hours'");
 await add();assert.equal(await count(),15);
 }finally{await db.close()}
});

import {marketLabel,marketAdminHtml,marketAdminJs} from '../src/market-tracking.ts';
import {JSDOM} from 'jsdom';
test('admin history renders protected trade, amounts and untrusted strings as text',async()=>{
 const dom=new JSDOM(marketAdminHtml,{runScripts:'outside-only',pretendToBeVisual:true});
 try{
  const w=dom.window;
  w.document.querySelector('details').getClientRects=()=>[{}];
  const job={state:'checking',reason:'settlement:2345',hash_name:'<img src=x>',trade_id:'2345',coins:9,paid_kopecks:700,cap:750};
  assert.equal(marketLabel(job),'Получен');
  assert.equal(marketLabel({...job,state:'review'}),'На проверке');
  w.fetch=async()=>({ok:true,json:async()=>({active:true,count:1,coins:9,items:[{...job,actor:'11',partner:'222',recipient:{display:'Игрок',login:'player'},label:marketLabel(job)},{...job,actor:'33',partner:'444',label:marketLabel(job)}]})});
  w.eval(marketAdminJs);
  await new Promise(resolve=>setTimeout(resolve,10));
  const table=w.document.querySelector('tbody');
  assert.equal(table.rows[0].cells[4].querySelector('strong').textContent,'Игрок (@player)');
  assert.equal(table.rows[0].cells[4].querySelector('small').textContent,'Twitch 11 · Steam 222');
  assert.match(table.rows[1].cells[4].textContent,/Ник недоступен.*Twitch 33/);
  assert.match(table.textContent,/Получен/);assert.match(table.textContent,/7.00 ₽/);
  assert.match(table.textContent,/2345/);assert.equal(table.querySelector('img'),null);
 }finally{dom.window.close()}
});
