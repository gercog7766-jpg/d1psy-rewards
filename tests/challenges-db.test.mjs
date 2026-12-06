import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {JSDOM} from 'jsdom';
import {installChallenges} from '../src/challenges.ts';

test('challenge administration links appear only for the primary owner',async()=>{
 const app=express(),auth=(q,r,n)=>{r.locals.session={twitchUserId:q.get('x-test-actor')||'22'};n()};
 const db={from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{twitch_broadcaster_id:'11'},error:null})})};
 installChallenges(app,db,auth,auth,'https://test.local');const server=app.listen(0);
 try{const base='http://127.0.0.1:'+server.address().port;
 for(const actor of ['11','22']){const html=await(await fetch(base+'/challenges',{headers:{'x-test-actor':actor}})).text();const dom=new JSDOM(html);try{for(const path of ['/admin/challenges','/admin/challenges/partners'])assert.equal(!!dom.window.document.querySelector(`a[href="${path}"]`),actor==='11')}finally{dom.window.close()}}
 assert.equal((await fetch(base+'/admin/challenges')).status,403);
 const ownerPage=await fetch(base+'/streamer/challenges',{headers:{'x-test-actor':'11'},redirect:'manual'});assert.equal(ownerPage.status,200);const ownerDom=new JSDOM(await ownerPage.text());try{assert.ok(ownerDom.window.document.querySelector('a[href="/streamer/oversight/challenges"]'));assert.equal(ownerDom.window.document.getElementById('invite'),null);assert.equal(ownerDom.window.document.body.dataset.admin,'true')}finally{ownerDom.window.close()}
 }finally{server.close()}
});

test('viewer can select an approved partner and the create request preserves the signed recipient',async()=>{
 const calls=[],app=express();app.use(express.json());const auth=(_q,r,n)=>{r.locals.session={twitchUserId:'22'};n()};const db={rpc:async(name,body)=>{calls.push({name,body});return {data:body.p_action==='state'?{rows:[],balance:1000,owner:'owner',streamers:[{id:'33',login:'partner'}]}:{ok:true},error:null}}};installChallenges(app,db,auth,auth,'https://test.local');const server=app.listen(0);
 try{const base='http://127.0.0.1:'+server.address().port,html=await(await fetch(base+'/challenges')).text(),js=await(await fetch(base+'/challenges.js')).text();const dom=new JSDOM(html,{url:'https://test.local/challenges',runScripts:'outside-only'}),w=dom.window,d=w.document;const wait=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}assert(fn(),'UI timed out')};let stateReads=0,releaseRefresh;w.fetch=async(path,options)=>{if(path.endsWith('/state')&&++stateReads===2)await new Promise(r=>releaseRefresh=r);return fetch(base+path,options)};try{w.eval(js);await wait(()=>d.querySelector('#streamer option[value="33"]'));assert.equal(d.getElementById('streamer').disabled,false);d.getElementById('streamer').value='33';d.getElementById('streamer').dispatchEvent(new w.Event('input'));d.getElementById('description').value='Test challenge';d.getElementById('description').dispatchEvent(new w.Event('input'));assert.equal(d.getElementById('send').disabled,false);d.getElementById('create').dispatchEvent(new w.Event('submit',{cancelable:true}));await wait(()=>calls.some(c=>c.body.p_action==='create'));const c=calls.find(c=>c.body.p_action==='create');assert.equal(c.name,'rewards_partner_challenge_rpc');assert.equal(c.body.p_actor,'22');assert.equal(c.body.p_body.streamer,'33');await wait(()=>typeof releaseRefresh==='function');assert.notEqual(d.getElementById('feedback').textContent,'Готово');releaseRefresh();await wait(()=>d.getElementById('feedback').textContent==='Готово')}finally{w.close()}const closing=new JSDOM(html,{url:'https://test.local/challenges',runScripts:'outside-only'}),cw=closing.window;let finish;cw.fetch=()=>new Promise(r=>finish=r);cw.eval(js);assert.equal(typeof finish,'function');cw.close();finish({ok:true,json:async()=>({rows:[],balance:0,streamers:[]})});await new Promise(r=>setImmediate(r))}finally{server.close()}
});

test('partner challenges reserve both wallets, scope recipients and resolve agreed or disputed outcomes once',async()=>{
 const db=new PGlite(),owner=randomUUID(),player=randomUUID(),partner=randomUUID(),other=randomUUID();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table rewards_users(id uuid primary key,twitch_user_id text unique,twitch_login text,banned boolean default false,participation_restricted boolean default false);create table rewards_admins(twitch_user_id text primary key);create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean);create table rewards_streamer_live_profiles(broadcaster_id text primary key,login text,status text);create table rewards_coin_transactions(user_id uuid,amount int,transaction_type text,note text);create table rewards_vault_streams(broadcaster text,stream_id text,started_at timestamptz,last_seen_at timestamptz,ended_at timestamptz,primary key(broadcaster,stream_id));create table rewards_streamer_live_ledger(broadcaster_id text,amount bigint,kind text,request_id uuid,actor text,unique(broadcaster_id,request_id,kind));`);
  await db.query("insert into rewards_users(id,twitch_user_id,twitch_login) values($1,'1','owner'),($2,'2','viewer'),($3,'3','partner'),($4,'4','other')",[owner,player,partner,other]);await db.exec("insert into rewards_admins values('1');insert into rewards_streamers values('1',true,true);insert into rewards_streamer_live_profiles values('3','partner','approved'),('4','other','pending');insert into rewards_streamer_live_ledger values('3',1000,'topup',gen_random_uuid(),'1');grant select,insert,update on all tables in schema public to service_role;");await db.query("insert into rewards_coin_transactions values($1,1000,'adjustment','seed')",[player]);
  for(const name of ['20261127190000_owner_challenges_pilot.sql','20261127202000_open_owner_challenges_to_players.sql'])await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
  const budget=await readFile(new URL('../supabase/migrations/20261124160000_partner_live_budget.sql',import.meta.url),'utf8');const start=budget.indexOf('create function public.rewards_partner_live_reserve('),end=budget.indexOf('end$$;',start)+6;await db.exec(budget.slice(start,end));await db.exec('revoke all on function rewards_partner_live_reserve(text,bigint,uuid,text) from public;grant execute on function rewards_partner_live_reserve(text,bigint,uuid,text) to service_role');
  await db.exec(await readFile(new URL('../supabase/migrations/20261205230000_partner_challenges.sql',import.meta.url),'utf8'));
  await db.exec('set role service_role');const call=async(actor,action,body={})=>(await db.query('select rewards_partner_challenge_rpc($1,$2,$3) r',[actor,action,JSON.stringify(body)])).rows[0].r;const balance=async(id)=>Number((await db.query('select coalesce(sum(amount),0) n from rewards_coin_transactions where user_id=$1',[id])).rows[0].n);const sb=async()=>Number((await db.query("select sum(amount) n from rewards_streamer_live_ledger where broadcaster_id='3'")).rows[0].n);
  assert.deepEqual((await call('2','state')).streamers,[{id:'3',login:'partner'}]);await assert.rejects(call('2','create',{id:randomUUID(),streamer:'4',stake:100,description:'Test'}),/invalid_streamer/);await assert.rejects(call('3','create',{id:randomUUID(),streamer:'3',stake:100,description:'Test'}),/invalid_request/);
  const create=async()=>{const body={id:randomUUID(),streamer:'3',stake:100,description:'Test'};const a=await call('2','create',body);assert.equal((await call('2','create',body)).id,a.id);return a.id};const id=await create();assert.equal((await call('3','recipient_state')).rows.length,1);await assert.rejects(call('4','recipient_state'),/owner_required/);await assert.rejects(call('2','accept',{id}),/owner_required/);await assert.rejects(call('3','accept',{id}),/stream_offline/);
  await db.exec("insert into rewards_vault_streams values('3','stream',now(),now(),null)");await call('3','accept',{id});await call('3','accept',{id});assert.equal(await balance(player),900);assert.equal(await sb(),900);const vod='https://www.twitch.tv/videos/123?t=1h2m';await call('3','report',{id,result:true,vod});assert.equal(await balance(partner),0);assert.equal((await call('2','viewer_report',{id,result:true})).status,'completed');assert.equal(await balance(partner),100);assert.equal(await sb(),1000);await assert.rejects(call('1','resolve',{id,resolution:'refund'}),/invalid_status/);
  const id2=await create();await call('3','accept',{id:id2});await call('3','report',{id:id2,result:true,vod});assert.equal((await call('2','viewer_report',{id:id2,result:false})).status,'disputed');assert.equal(await balance(player),800);assert.equal(await sb(),900);await assert.rejects(call('3','resolve',{id:id2,resolution:'viewer'}),/owner_required/);assert.equal((await call('1','resolve',{id:id2,resolution:'viewer'})).status,'failed');assert.equal(await balance(player),1000);assert.equal(await sb(),900);assert.equal((await call('1','admin_state')).rows.length,2);
  await db.exec('reset role;set role anon');await assert.rejects(call('2','state'),/permission denied/);
 }finally{await db.close()}
});

test('challenge pilot reserves once, settles both outcomes and excludes uninvited users',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
  create table rewards_users(id uuid primary key,twitch_user_id text,twitch_login text,banned boolean default false);
  create table rewards_admins(twitch_user_id text primary key);
  create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean);
  create table rewards_coin_transactions(user_id uuid,amount integer,transaction_type text,note text);`);
  const owner=randomUUID(),player=randomUUID(),outsider=randomUUID();
  await db.query("insert into rewards_users values($1,'1','owner',false),($2,'2','player',false),($3,'3','outsider',false)",[owner,player,outsider]);
  await db.exec("insert into rewards_admins values('1');insert into rewards_streamers values('1',true,true)");
  await db.query("insert into rewards_coin_transactions values($1,500,'adjustment','seed')",[player]);
  await db.exec(await readFile(new URL('../supabase/migrations/20261127190000_owner_challenges_pilot.sql',import.meta.url),'utf8'));
  const call=async(actor,action,body={})=>(await db.query('select rewards_challenges_rpc($1,$2,$3) result',[actor,action,JSON.stringify(body)])).rows[0].result;
  const balance=async()=>Number((await db.query('select sum(amount) amount from rewards_coin_transactions where user_id=$1',[player])).rows[0].amount);
  await assert.rejects(call('2','state'),/pilot_closed/);
  await call('1','invite',{login:'player'});
  await assert.rejects(call('3','state'),/pilot_closed/);
  const create=async()=>{const body={id:randomUUID(),description:'15 kills',stake:100};const a=await call('2','create',body);assert.deepEqual(await call('2','create',body),a);return a.id};
  const declined=await create();await call('1','decline',{id:declined});assert.equal(await balance(),500);
  const completed=await create();await assert.rejects(call('2','accept',{id:completed}),/owner_required/);
  await call('1','accept',{id:completed});await call('1','accept',{id:completed});assert.equal(await balance(),400);
  await call('1','complete',{id:completed});assert.equal(await balance(),400);await assert.rejects(call('1','fail',{id:completed}),/invalid_status/);
  const failed=await create();await call('1','accept',{id:failed});assert.equal(await balance(),300);
  await call('1','fail',{id:failed});await call('1','fail',{id:failed});assert.equal(await balance(),500);
  assert.equal((await call('1','admin_state')).rows.length,3);
  assert.equal((await call('2','state')).rows.find(r=>r.id===failed).status,'failed');
  await db.exec(await readFile(new URL('../supabase/migrations/20261127202000_open_owner_challenges_to_players.sql',import.meta.url),'utf8'));
  assert.equal((await call('3','state')).owner,'owner');
  await assert.rejects(call('3','admin_state'),/owner_required/);
 }finally{await db.close()}
});
