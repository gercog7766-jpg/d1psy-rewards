import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const migration=name=>readFile(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');

async function setupButton(db){
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table rewards_users(id uuid primary key default gen_random_uuid(), twitch_user_id text unique, twitch_login text, twitch_display_name text, banned boolean default false, participation_restricted boolean default false);
      create table rewards_shop_items(id uuid primary key default gen_random_uuid(), name text, image_url text, status text, stock integer);
      create table rewards_shop_item_variants(shop_item_id uuid, variant_kind text, wear text, price_coins integer, available boolean);
      create table rewards_prizes(id uuid primary key default gen_random_uuid(), name text, image_url text, status text, unlimited boolean, draw_weight integer, sell_price_coins integer);
      create table rewards_wins(id uuid primary key default gen_random_uuid(), user_id uuid, prize_id uuid, delivery_status text, choice_status text, item_wear text, item_variant_kind text, source_type text);
      create table rewards_coin_transactions(user_id uuid,amount integer,transaction_type text,note text);
      create table rewards_admins(twitch_user_id text primary key);
      grant select on rewards_admins to service_role;
      create table rewards_ttt_rooms(id uuid primary key,host_id uuid,guest_id uuid);
      create table rewards_checkers_rooms(id uuid primary key,host_id uuid,guest_id uuid);
      create table rewards_live_chat(id bigint generated always as identity primary key,room_id uuid,sender_id uuid,nick text,message text,created_at timestamptz default clock_timestamp());
      grant select,update on rewards_users to service_role;
      grant select on rewards_shop_items,rewards_shop_item_variants,rewards_ttt_rooms,rewards_checkers_rooms to service_role;
      grant select,insert on rewards_coin_transactions,rewards_prizes,rewards_wins to service_role;
      grant select,insert,delete on rewards_live_chat to service_role;
      grant usage on sequence rewards_live_chat_id_seq to service_role;
      insert into rewards_users(twitch_user_id,twitch_login) values('a','Alice'),('b','Bob'),('c','Carol');
      insert into rewards_admins values('c');
      insert into rewards_coin_transactions select id,100,'adjustment','fixture' from rewards_users;
      insert into rewards_shop_items(name,image_url,status) values('Skin A','https://example.com/a.png','available'),('Skin B','https://example.com/b.png','available');
      insert into rewards_shop_item_variants select id,'normal','FT',100,true from rewards_shop_items;
    `);
}

test('retirement refunds the full paid registration exactly once, freezes writes and skips previous awards',async()=>{
 const db=new PGlite();
 try{
 await setupButton(db);
 await db.exec("set test.rb_clock='2026-12-14T05:30:00Z'");
 for(const name of ["20261115133000_red_button","20261119170000_red_button_nov20_rules","20261120170000_red_button_48h","20261122090000_red_button_jackpot","20261122210000_red_button_skin_jackpot","20261123120000_red_button_press_limit","20261211120000_red_button_weekly","20261211150000_red_button_16h"])
  await db.exec((await migration(name)).replaceAll('clock_timestamp()', "current_setting('test.rb_clock')::timestamptz"));
 const round=async()=> (await db.query("select rewards_red_button('a') data")).rows[0].data.round.id;
 const join=(id,actor)=>db.query('select rewards_red_button_week($1,$2,$3,0,8)',[actor,id,randomUUID()]);
 await join(await round(),'c');
 await db.exec("set test.rb_clock='2026-12-21T05:30:00Z'");
 const id=await round();await join(id,'a');await join(id,'b');
 const sql=await migration('20261221100000_retire_red_button');
 await db.exec('begin;'+sql+'commit;');await db.exec('begin;'+sql+'commit;');
 assert.equal((await db.query('select * from dropso_button_refunds')).rows.length,2);
 assert.equal((await db.query("select sum(amount)::int n from rewards_coin_transactions where amount=50 and note like '%возврат взноса%'")).rows[0].n,100);
 await assert.rejects(join(id,'c'),/round_closed/);
 await db.exec("set test.rb_clock='2026-12-28T05:30:00Z';select rewards_red_button_tick()");
 assert.equal((await db.query("select count(*)::int n from rewards_red_button_rounds where weekly and winner is not null")).rows[0].n,1);
 }finally{await db.close()}
});
