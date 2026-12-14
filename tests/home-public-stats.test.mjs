import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createHomeStatsReader,homePublicStatsHtml} from '../src/home-public-stats.ts';
import {JSDOM} from 'jsdom';
import {withHomeProfile} from '../src/home-profile.ts';

test('public counters use actual completed awards and unique recipients without double-counting Connect skins',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean);
   create table rewards_streamer_live_profiles(broadcaster_id text,status text);
   create table rewards_rounds(id int,status text,winner_user_id int);
   create table rewards_wins(id int,user_id int,round_id int);
   create table rewards_streamer_live_rounds(id int,status text,winner int);
   create table rewards_streamer_live_awards(user_id int,round_id int,win_id int,coin_transaction_id int);
   create table rewards_connect_awards(status text,winner int,win_id int,coin_id int);
   insert into rewards_streamers values('primary',true,true),('disabled',true,false);
   insert into rewards_streamer_live_profiles values('primary','approved'),('partner','approved'),('pending','pending');
   insert into rewards_rounds values(1,'completed',10),(2,'cancelled',20),(3,'completed',10);
   insert into rewards_wins values(1,10,1),(2,20,2),(3,10,3),(4,30,null),(5,40,null);
   insert into rewards_streamer_live_rounds values(1,'completed',30),(2,'cancelled',40);
   insert into rewards_streamer_live_awards values(30,1,4,null),(40,2,5,null),(90,null,null,1);
   insert into rewards_connect_awards values('awarded',10,null,2),('awarded',50,5,null),('no_eligible',60,null,null),('awarded',70,null,null);
   grant select on all tables in schema public to service_role;`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261215012000_home_public_stats.sql',import.meta.url),'utf8'));
  await db.exec('set role service_role');
  const res=await db.query('select rewards_home_public_stats() as stats');
  assert.deepEqual(res.rows[0].stats,{streamers:2,drops:3,connect:2,winners:3});
  await db.exec('reset role;set role anon');await assert.rejects(db.query('select rewards_home_public_stats()'),/permission denied/);
 }finally{await db.close()}
});
test('public counter cache coalesces requests, expires, and never fabricates zero on error',async()=>{
 let time=0,calls=0,fail=false;
 const db={rpc:async name=>{assert.equal(name,'rewards_home_public_stats');calls++;return fail?{error:{message:'unavailable'}}:{data:{streamers:2,drops:1234,connect:3,winners:7}}}};
 const load=createHomeStatsReader(db,()=>time);
 const [a,b]=await Promise.all([load(),load()]);assert.deepEqual(a,b);assert.equal(calls,1);assert.equal(a.drops,1234);
 time=29999;await load();assert.equal(calls,1);time=30001;fail=true;await assert.rejects(load(),/home_stats_unavailable/);assert.equal(calls,2);
});
test('the real homepage renders sixteen cards, four initially empty public counters, and keeps actual routes',()=>{
 const fixture='<!doctype html><html><head></head><body data-account-design="neon"><main><section><div id="inventory"></div></section></main></body></html>';
 const dom=new JSDOM(withHomeProfile(fixture,'/account',false,Date.parse('2026-12-15T00:00:00Z')));
 try{const d=dom.window.document;assert.equal(d.querySelectorAll('.ds-home-grid a').length,16);assert.equal(d.querySelector('.ds-home-grid a').getAttribute('href'),'/battle-pass/season-2');assert.equal(d.querySelector('.ds-home-grid').nextElementSibling.className,'ds-home-stats');assert.deepEqual([...d.querySelectorAll('.ds-stat-card strong')].map(e=>e.textContent),['—','—','—','—']);assert(d.querySelector('#dsHomeStatsScript'));assert(d.querySelector('#inventory'));assert(homePublicStatsHtml.includes('Уникальных победителей'))}finally{dom.window.close()}
});
