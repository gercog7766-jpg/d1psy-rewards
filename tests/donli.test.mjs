import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {normalizeDonliPayment,createDonliPoller,donliPageQuery,ingestDonliPayment} from '../src/live-boss-donli.ts';
const id='0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d10',eventId='0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d11',other='0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d12';
const now=Date.parse('2026-12-07T22:00:00Z'),at='2026-12-07T21:59:54.789123Z';
const paid={id:eventId,streamerId:id,createdAt:at,amount:200.25,currency:'RUB',donorName:'alice',content:{type:'TEXT',message:'hello'},status:'MODERATION'};
test('Donli accepts paid show statuses and exact amount and rejects foreign streamer or malformed payment',()=>{
 for(const status of ['MODERATION','DELAYED','QUEUED','STARTED','SHOWN','SKIPPED','BLOCKED'])assert.deepEqual(normalizeDonliPayment({...paid,status},id,now),{p_event:eventId,p_donor:'alice',p_rub:200.25,p_at:at,p_code:null});
 for(const change of [{streamerId:other},{amount:1.234},{currency:'USD'},{status:'UNKNOWN'},{createdAt:'2026-12-08T00:00:00Z'}])assert.equal(normalizeDonliPayment({...paid,...change},id,now),null);
 assert.equal(normalizeDonliPayment({...paid,donorName:null},id,now).p_donor,'');
});
test('Donli pages preserve provider microseconds, retries writes and deduplicates replay',async()=>{
 const requests=[],calls=[];let clock=now,failed=true;
 const db={rpc:async(name,args)=>{calls.push({name,args});if(failed){failed=false;return {error:{message:'unavailable'}}}return {error:null}}};
 const fetcher=async(url,options)=>{requests.push({url,options});const u=new URL(url);if(u.pathname.endsWith('/profiles/me'))return Response.json({id,nickname:'owner'});
  if(!u.searchParams.get('lastId'))return Response.json({content:[paid],hasNext:true,nextCursor:{id:eventId,at}});
  return Response.json({content:[{...paid,status:'SHOWN'},{...paid,id:other,streamerId:other}],hasNext:false});
 };
 const poll=createDonliPoller(db,'123','secret',{request:fetcher,now:()=>clock,bossEnabled:true,expectedStreamerId:id});
 await poll.tick();assert.equal(calls.length,1);assert.equal(calls[0].name,'rewards_winterfest_donation_capture');
 await poll.tick();assert.equal(calls.length,1);clock+=16000;await poll.tick();
 assert.deepEqual(calls.map(x=>x.name),['rewards_winterfest_donation_capture','rewards_winterfest_donation_capture','rewards_boss_donli_event']);
 assert.equal(calls[1].args.p_provider_timestamp,true);assert.equal(calls[1].args.p_at,at);
 const cursored=requests.find(x=>x.url.includes('lastId'));assert.equal(new URL(cursored.url).searchParams.get('lastAt'),at);
 assert(requests.every(x=>x.options.headers.Authorization==='Bearer secret'&&x.options.redirect==='error'));
 assert.equal(new URLSearchParams(donliPageQuery({from:at,to:at,cursor:{at,id}})).get('lastAt'),at);
});
test('Donli honors Retry-After and invalid token stops polling',async()=>{
 let time=now,n=0;const db={rpc:async()=>{throw Error('unexpected write')}};
 const poll=createDonliPoller(db,'123','secret',{now:()=>time,request:async()=>{n++;return new Response('',{status:n===1?429:401,headers:{'Retry-After':'90'}})}});
 await poll.tick();time+=89000;await poll.tick();assert.equal(n,1);time+=1000;await poll.tick();assert.equal(n,2);time+=120000;await poll.tick();assert.equal(n,2);
});
test('historical Donli only enters Winterfest pending; Boss is independently enabled',async()=>{
 const calls=[],db={rpc:async(name,args)=>{calls.push({name,args});return {error:null}}};
 const event=normalizeDonliPayment({...paid,createdAt:'2026-12-07T19:00:00Z'},id,now);
 await ingestDonliPayment(db,'123',event,now,true);
 await ingestDonliPayment(db,'123',normalizeDonliPayment(paid,id,now),now,false);
 assert.equal(calls.length,2);assert(calls.every(x=>x.name==='rewards_winterfest_donation_capture'&&x.args.p_code===null));
});
test('Donli migration preserves provider ledger and consumes Boss events exactly once',async()=>{
 const d=new PGlite();
 try{
  await d.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text,twitch_login text,xp_total int default 0,updated_at timestamptz,banned boolean default false,participation_restricted boolean default false);
 create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean,twitch_login text);
 create table rewards_clan_chat_channels(broadcaster text primary key,authorized_at timestamptz,last_error text);
 create table rewards_coin_transactions(user_id uuid,amount int,transaction_type text,note text);
 create table rewards_xp_history(id uuid primary key default gen_random_uuid(),user_id uuid,amount int,reason text,source_type text,source_id text,unique(user_id,source_type,source_id));
 insert into rewards_streamers values('123',true,true,'owner');
 insert into rewards_users(twitch_user_id,twitch_login) values('33','alice');`);
 const fixture=await readFile(new URL('./fixtures/game-bp-existing.sql',import.meta.url),'utf8');
 await d.exec(fixture.slice(0,fixture.indexOf('CREATE OR REPLACE FUNCTION public.rewards_season_add_task_progress')));
 for(const name of ['20261121100000_live_boost.sql','20261121150000_live_boss.sql','20261121160000_boss_switch.sql','20261121180000_boss_ihaq_events.sql','20261121190000_boss_presence_cooldown.sql','20261121210000_boss_donation_identification.sql','20261122200000_boss_regen_critical_multishot.sql','20261206215000_winterfest_stream_donations.sql','20261207220000_donli_donation_provider.sql']){
  let sql=await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
  // Freeze only Winterfest capture's wall clock in this standalone fixture.
  if(name==='20261206215000_winterfest_stream_donations.sql')sql=sql.replaceAll('clock_timestamp()', "('2026-12-07T22:00:00Z'::timestamptz)");
  if(name==='20261207220000_donli_donation_provider.sql')sql=sql.replace(/(create or replace function public.rewards_winterfest_donation_capture[\s\S]*?end \$\$;)/,m=>m.replaceAll('clock_timestamp()', "('2026-12-07T22:00:00Z'::timestamptz)"));
  await d.exec(sql);
 }
 const capture=()=>d.query("select rewards_winterfest_donation_capture('donli',$1,'123',200.25,'alice',null,$2,true)",[eventId,at]);
 await capture();await capture();
 assert.equal((await d.query("select count(*)::int n from rewards_winterfest_donations where provider='donli' and status='pending'")).rows[0].n,1);
 await d.query("select rewards_winterfest_stream_observe('123','91','2026-12-07T21:00:00Z','2026-12-07T22:00:00Z')");
 await d.query("select rewards_winterfest_donation_review('donli',$1,'123','123','confirm','alice',null)",[eventId]);
 assert.equal((await d.query("select amount_kopecks::int n from rewards_winterfest_donations where status='confirmed'")).rows[0].n,20025);
 const hit=key=>d.query("select rewards_boss_donli_event($1,'alice',100,null,clock_timestamp()) result",[key]);
 assert.equal((await hit(other)).rows[0].result.ignored,'boss_inactive');
 await d.query("select rewards_boss_control('123','start','{\"kind\":\"dropsy\"}')");
 assert.equal((await hit(other)).rows[0].result.duplicate,true);
 assert((await hit(eventId)).rows[0].result.damage>0);
 assert.equal((await hit(eventId)).rows[0].result.duplicate,true);
 const h=(await d.query("select id,confirmed from rewards_boss_hits where source='donli'")).rows;assert.equal(h.length,1);assert.equal(h[0].confirmed,false);
 await d.query("select rewards_boss_control('123','confirm_donation',jsonb_build_object('hitId',$1::uuid))",[h[0].id]);
 assert.equal((await d.query("select confirmed from rewards_boss_hits where id=$1",[h[0].id])).rows[0].confirmed,true);
 await d.exec('set role authenticated');await assert.rejects(hit(eventId),/permission denied/);
 }finally{await d.close()}
});
