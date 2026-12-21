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

test('designer PNGs are the original files and all live cards retain accessible text and correct links',async()=>{
 const {createHash}=await import('node:crypto');
 const {designerHomeArt}=await import('../src/home-designer-art.ts');
 const expected={"season2":"0dff193d91b70902ec2c96b459501f2e4be1116f","boss":"05f28acd42363fe0b7f7d764c283d4c816f803d0","winterfest":"1e1e906fafbc2d6e7fedec30a35e14d1fc8cc595","vault":"7b209d3b40fd645f137c641f53f0817236f99fa8","streamers":"37bd3982bccbbfbf3ca61613bbad7a46d20dc92e","stats-streamers":"816275d7f3631792b56770abd88cb99b8e1b5411","wanted":"29322d8702e52985e083c2d4c8193f3b438da161","advent":"592f2bd363af47ff47b0ba23cc68ccaed9995bb2","doors":"e44c3024b19e9bac964a2bcaf672980d00f34181","games":"c2cdc5027f6d70ce0c911fe6005ede2fa9a6e8ab","level":"319321c587ee0827f8dfd67b3c0d843deb1d0c98","clans":"b6e3f831632e833da65f675800038fb98840c04c","red":"e0ce0386fa2d979aad9c83c1240fc175fab1e2df","black":"4b5b2ab5108d147f0e6332eea8ba56211a34186b","savings":"3448c61f6af573069b03196d119d52586861d0d1","users":"85e32c13c04f58d17e80f20d0f27a5cd01205960","challenges":"5283f328470b9e56cc012e99eb653e8865d30f5c","stats-drops":"c58904621c6f8ee595e77a4bc6c68516027f50b9","stats-connect":"f91c9f3fadb0a7a12d9ef32990a049797d47f683","stats-winners":"68acef99d338075a58bf7242cd9d4102a115329d"};
 const fixture='<!doctype html><html><head></head><body data-account-design="neon"><main><section><div id="inventory"></div></section></main></body></html>';
 const dom=new JSDOM(withHomeProfile(fixture,'/account',false,Date.parse('2026-12-15T00:00:00Z')));
 try{const d=dom.window.document;
  const cards=[...d.querySelectorAll('.ds-home-tile[data-designer]')];assert.equal(cards.length,16);assert.equal(cards[2].getAttribute('href'),'/irl');
  assert.deepEqual(cards.map(a=>a.dataset.art),['season2','winterfest','irl','vault','boss','advent','wanted','doors','games','black','streamers','challenges','clans','users','level','savings']);
  for(const a of cards){const key=a.dataset.art,img=a.querySelector('img');assert.equal(img.getAttribute('src'),designerHomeArt(key));assert.equal(img.getAttribute('width'),'406');assert.equal(img.getAttribute('height'),'211');assert(a.querySelector('strong').textContent);assert(a.querySelector('.ds-tile-copy span').textContent);assert(a.getAttribute('href').startsWith('/'))}
  for(const card of d.querySelectorAll('.ds-stat-card')){assert.equal(card.querySelector('img').getAttribute('src'),designerHomeArt('stats-'+card.dataset.stat));assert.equal(card.querySelector('strong').textContent,'—');assert(!card.querySelector('svg'))}
  for(const [key,sha] of Object.entries(expected)){const bytes=await readFile(new URL('../assets/home/designer/'+key+'.png',import.meta.url));assert.equal(bytes.readUInt32BE(16),406);assert.equal(bytes.readUInt32BE(20),key.startsWith('stats-')?150:211);assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),sha);assert.equal(designerHomeArt(key),'/artwork/'+createHash('sha256').update(bytes).digest('hex')+'.png')}
 }finally{dom.window.close()}
});
