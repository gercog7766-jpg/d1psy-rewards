import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import {start,play} from '../src/chess.ts';
test('moves, promotion, mate and repetition',()=>{
 assert.throws(()=>play(start(),'e2e5'));
 function line(s){let position=start(),result;for(const m of s.split(' ')){result=play(position,m);position=result.position}return result}
 assert.equal(line('f2f3 e7e5 g2g4 d8h4').outcome,'mate');
 assert.equal(line('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8').outcome,'repetition');
 assert.match(line('e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1').position.san,/O-O/);
 assert.match(play({...start(),fen:'7k/P7/8/8/8/8/8/7K w - - 0 1'},'a7a8r').position.fen,/^R/);
});
test('chess escrow and clocks',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table rewards_users(id uuid primary key default gen_random_uuid(), twitch_user_id text unique,
        twitch_login text, twitch_display_name text, banned boolean default false, participation_restricted boolean default false);
      create table rewards_prizes(id uuid primary key default gen_random_uuid(), name text, sell_price_coins integer);
      create table rewards_wins(id uuid primary key default gen_random_uuid(), user_id uuid, prize_id uuid, choice_status text, delivery_status text);
      create table rewards_coin_transactions(user_id uuid,amount integer,transaction_type text,note text);
      create table rewards_ttt_rooms(id uuid primary key,host_id uuid,guest_id uuid);
      create table rewards_live_chat(id bigint generated always as identity primary key,room_id uuid references rewards_ttt_rooms,
        sender_id uuid,nick text,message text,created_at timestamptz default clock_timestamp());
      create function rewards_sell_win(win uuid, player uuid) returns integer language plpgsql as $$
      declare price integer;
      begin
        select p.sell_price_coins into strict price from public.rewards_wins w join public.rewards_prizes p on p.id=w.prize_id where w.id=win and w.user_id=player;
        update public.rewards_wins set choice_status='sold' where id=win;
        insert into public.rewards_coin_transactions values(player,price,'win_sale','fixture');
        return price;
      end; $$;
      grant select,update on rewards_users,rewards_wins to service_role;
      grant select on rewards_prizes,rewards_ttt_rooms to service_role;
      grant select,insert on rewards_coin_transactions to service_role;
      grant select,insert,delete on rewards_live_chat to service_role;
      grant usage on sequence rewards_live_chat_id_seq to service_role;
      insert into rewards_users(twitch_user_id,twitch_login) values('a','Alice'),('b','Bob'),('c','Carol');
      insert into rewards_coin_transactions select id,100,'adjustment','fixture' from rewards_users;
      insert into rewards_prizes(name,sell_price_coins) values('Skin',30);
      insert into rewards_wins(user_id,prize_id,choice_status,delivery_status)
        select u.id,p.id,'awaiting_choice','pending' from rewards_users u cross join rewards_prizes p where u.twitch_user_id='b';
    `);
 await db.exec((await readFile(new URL('../supabase/migrations/20261221101000_chess.sql',import.meta.url),'utf8')).replaceAll('clock_timestamp()', "current_setting('test.clock')::timestamptz"));
 await db.exec('set role service_role');
 const time=s=>db.query("select set_config('test.clock',$1,false)",[new Date(1800000000000+s*1000).toISOString()]);
 let id=randomUUID();
 const call=async(actor,action,p={},room=id)=>(await db.query("select dropso_chess_action($1,$2,$3,$4) as g",[actor,room,action,JSON.stringify(p)])).rows[0].g;
 const lobby=a=>call(a,'state',{},null);
 const create=(mode='blitz',stake=100)=>call('a','create',{position:start(),mode,stake,proof:'pass'});
 const join=(stake=100,data={})=>call('b','join',{stake,proof:'pass',...data});
 await time(0);
 await assert.rejects(create('blitz',201),/invalid_stake/);
 await create();
 assert.equal((await lobby('b')).rooms.length,0);
 await assert.rejects(join(100,{proof:'bad'}),/wrong_password/);
 let g=await join();
 await time(12);
 const move={revision:1,...play(g.position,'e2e4')};
 await assert.rejects(call('b','move',move),/not_your_turn/);
 g=await call('a','move',move);
 assert.equal(g.whiteMs,288000);
 await assert.rejects(call('a','move',move),/stale_move/);
 await time(30);
 g=await call('b','move',{revision:2,...play(g.position,'e7e5')});
 assert.equal(g.blackMs,282000);
 assert.equal(Date.parse(g.deadline)-Date.parse(g.serverNow),288000);
 await time(318);
 await db.exec('select dropso_chess_expire();select dropso_chess_expire()');
 assert.equal((await call('b','state')).winner,'b');
 assert.equal((await lobby('b')).balance,180);
 await db.exec("insert into rewards_coin_transactions select id,230,'adjustment','fixture' from rewards_users");
 id=randomUUID();await create('classic',30);
 await join(30,{skin:(await lobby('b')).skins[0].id});
 await time(408);
 assert.equal((await call('a','state')).reason,'timeout');
 id=randomUUID();await create('classic',200);await join(200);
 await db.exec("update dropso_chess set started=deadline-interval '1 hour' where state='active'");
 await time(498);
 assert.equal((await call('a','state')).reason,'hour');
 assert.equal((await lobby('a')).balance,200);
 id=randomUUID();await create('classic',10);await join(10);
 await call('a','draw',{revision:1});
 assert.equal((await call('b','draw',{revision:2})).state,'draw');
 id=randomUUID();await create('classic',10);
 await time(1400);await db.exec('select dropso_chess_expire()');
 assert.equal((await lobby('a')).balance,200);
 }finally{await db.close()}
});
