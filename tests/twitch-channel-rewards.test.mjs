import {test} from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {readFile} from 'node:fs/promises';import {JSDOM} from 'jsdom';import {twitchRewardPage,twitchRewardScript} from '../src/twitch-reward-ui.ts';
import {deleteTwitchReward,confirmedMissingReward} from '../src/twitch-reward-delete.ts';
import {parseRewardConfig,rewardRemoteFields,editTwitchReward} from '../src/twitch-reward-config.ts';
test('Twitch rewards grant once, enforce same-channel seven days and remain closed by default',async()=>{const db=new PGlite();try{await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text unique,banned boolean default false,participation_restricted boolean default false);
create table rewards_prizes(id uuid primary key default gen_random_uuid(),name text,image_url text,status text,unlimited boolean,draw_weight int,sell_price_coins int);
create table rewards_wins(id uuid primary key default gen_random_uuid(),user_id uuid,prize_id uuid,won_at timestamptz,delivery_status text,choice_status text,source_type text);
create table rewards_promo_game_credits(user_id uuid,game text,stake int,balance bigint,primary key(user_id,game,stake));
create table rewards_live_economy_daily(user_id uuid,day date,broadcaster text,messages bigint);
insert into rewards_users(twitch_user_id) values('viewer'),('other');insert into rewards_prizes(name,sell_price_coins) values('Skin',50);
grant select,insert,update on all tables in schema public to service_role;`);
await db.exec(await readFile(new URL('../supabase/migrations/20261203150000_twitch_channel_rewards.sql',import.meta.url),'utf8'));
await db.exec(`insert into rewards_twitch_rewards(broadcaster,title,cost,kind,prize_id,min_messages,twitch_id,enabled) select 'owner','Skin',100,'skin',id,20,'10000000-0000-4000-8000-000000000001',true from rewards_prizes;
insert into rewards_twitch_rewards(broadcaster,title,cost,kind,stake,twitch_id,enabled) values('owner','Doors',200,'three_doors',20,'10000000-0000-4000-8000-000000000002',true);
insert into rewards_twitch_rewards(broadcaster,title,cost,kind,twitch_id,enabled) values('owner','Pick',300,'pick','10000000-0000-4000-8000-000000000003',true);
insert into rewards_twitch_rewards(broadcaster,title,cost,kind,prize_id,twitch_id,enabled) select 'owner','Upgrade',100,'upgrade_skin',id,'10000000-0000-4000-8000-000000000004',true from rewards_prizes;
insert into rewards_live_economy_daily select id,(now() at time zone 'Europe/Moscow')::date,'owner',19 from rewards_users where twitch_user_id='viewer';
insert into rewards_live_economy_daily select id,(now() at time zone 'Europe/Moscow')::date,'partner',100 from rewards_users where twitch_user_id='viewer';
insert into rewards_live_economy_daily select id,(now() at time zone 'Europe/Moscow')::date-7,'owner',100 from rewards_users where twitch_user_id='viewer';set role service_role;`);
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');const redeem=async(n,r,actor='viewer')=>(await db.query('select rewards_twitch_reward_redeem($1,$2,$3,$4,now()) v',[id(n),id(r),'owner',actor])).rows[0].v;
assert.equal((await redeem(10,1)).reason,'disabled');await db.exec('update rewards_twitch_reward_control set enabled=true');assert.equal((await redeem(11,1)).reason,'messages_required');await db.exec("insert into rewards_live_economy_daily select id,(now() at time zone 'Europe/Moscow')::date-6,'owner',1 from rewards_users where twitch_user_id='viewer'");
assert.equal((await redeem(12,1)).status,'fulfilled');assert.equal((await redeem(12,1)).status,'fulfilled');assert.equal((await db.query('select count(*)::int n from rewards_wins')).rows[0].n,1);
assert.equal((await redeem(13,2)).status,'fulfilled');assert.equal((await redeem(14,3)).status,'fulfilled');assert.equal((await redeem(15,4)).status,'fulfilled');assert.equal((await db.query("select count(*)::int n from rewards_wins where source_type='promo_upgrade'")).rows[0].n,1);assert.deepEqual((await db.query('select game,stake,balance::int from rewards_promo_game_credits order by game')).rows,[{game:'pick',stake:0,balance:50},{game:'three_doors',stake:20,balance:1}]);assert.equal((await redeem(16,3,'missing')).reason,'user_unavailable');await assert.rejects(redeem(12,2),/redemption_conflict/);await db.exec('reset role;set role authenticated');await assert.rejects(redeem(17,1),/permission denied/);
await db.exec('reset role');await db.exec(await readFile(new URL('../supabase/migrations/20261204180000_twitch_reward_archive.sql',import.meta.url),'utf8'));await db.exec('set role service_role');
await db.query('update rewards_twitch_rewards set enabled=false,deleting_at=now() where twitch_id=$1',[id(1)]);await assert.rejects(db.query('update rewards_twitch_rewards set enabled=true where twitch_id=$1',[id(1)]),/check constraint/);assert.equal((await redeem(19,1)).reason,'disabled');await db.query('update rewards_twitch_rewards set deleted_at=now(),deleting_at=null where twitch_id=$1',[id(1)]);await db.exec("insert into rewards_twitch_rewards(broadcaster,title,cost,kind) values('owner','Skin',100,'pick')");assert.equal((await db.query("select count(*)::int n from rewards_twitch_reward_receipts rr join rewards_twitch_rewards r on r.id=rr.reward_id where r.title='Skin' and r.deleted_at is not null")).rows[0].n,4);assert.equal((await db.query('select count(*)::int n from rewards_wins')).rows[0].n,2);
}finally{await db.close()}});
test('delete disables first, settles pending activations and archives only after remote removal',async()=>{
 const row={id:'local',twitch_id:'remote',deleted_at:null,deleting_at:null},calls=[],pages=[[{id:'one'},{id:'two'}],[]];const deps={now:()=> 'now',update:async(id,patch)=>{calls.push(['update',id,patch])},disable:async id=>calls.push(['disable',id]),pending:async id=>{calls.push(['pending',id]);return pages.shift()||[]},settle:async(id,e)=>calls.push(['settle',id,e.id]),remove:async id=>calls.push(['delete',id])};
 await deleteTwitchReward(row,deps);assert.deepEqual(calls,[['update','local',{enabled:false,deleting_at:'now'}],['disable','remote'],['pending','remote'],['settle','remote','one'],['settle','remote','two'],['pending','remote'],['delete','remote'],['update','local',{enabled:false,deleting_at:null,deleted_at:'now'}]]);
 calls.length=0;await deleteTwitchReward({...row,twitch_id:null},deps);assert.equal(calls.length,2);assert(calls.every(c=>c[0]==='update'));
 calls.length=0;await assert.rejects(deleteTwitchReward({id:'local',twitch_id:'remote'},deps),/migration_required/);assert.equal(calls.length,0);
 calls.length=0;await assert.rejects(deleteTwitchReward(row,{...deps,pending:async()=>[{id:'one'}],settle:async()=>{throw Error('delivery_retry')}}),/delivery_retry/);assert(!calls.some(c=>c[0]==='delete'));assert(!calls.some(c=>c[2]?.deleted_at));
 calls.length=0;await assert.rejects(deleteTwitchReward(row,{...deps,pending:async()=>Array.from({length:21},(_,i)=>({id:i}))}),/redemptions_pending/);assert.equal(calls.filter(c=>c[0]==='settle').length,20);assert(!calls.some(c=>c[0]==='delete'));
});
test('404 only counts as a missing reward after a second reward lookup confirms it',async()=>{
 let calls=0;assert.equal(await confirmedMissingReward(Error('twitch_http_404'),async()=>{calls++;return {data:[{id:'exists'}]}}),false);assert.equal(calls,1);
 assert.equal(await confirmedMissingReward(Error('twitch_http_404'),async()=>{throw Error('twitch_http_404')}),true);
 assert.equal(await confirmedMissingReward(Error('twitch_http_500'),async()=>{throw Error('should_not_lookup')}),false);
 await assert.rejects(confirmedMissingReward(Error('twitch_http_404'),async()=>{throw Error('twitch_http_403')}),/403/);
});
test('a remote deleted card remains removable but cannot be enabled, and stale diagnostics clear',async()=>{
 const dom=new JSDOM(twitchRewardPage,{runScripts:'outside-only',url:'https://dropso.test/admin/twitch-rewards'}),w=dom.window,d=w.document;let error='twitch_http_404';const timers=[];try{Object.defineProperty(d,'hidden',{value:false});w.setInterval=cb=>{timers.push(cb);return 1};w.fetch=async()=>({ok:true,json:async()=>({enabled:true,connected:true,rewards:[{id:'r',title:'Skin',kind:'skin',cost:50,min_messages:0,twitch_id:'t',enabled:false,remote_missing:true}],history:[],lastError:error})});w.eval(twitchRewardScript);await new Promise(r=>setTimeout(r,15));assert.match(d.getElementById('rows').textContent,/Удалена в Twitch/);assert.doesNotMatch(d.getElementById('rows').textContent,/Включить/);assert(!d.querySelector('#rows .danger').disabled);assert.match(d.getElementById('status').textContent,/404/);error='';timers[0]();await new Promise(r=>setTimeout(r,15));assert.equal(d.getElementById('status').textContent,'')}finally{w.close()}
});
test('admin delete action is confirmed and remains available for a disabled reward',async()=>{
 const dom=new JSDOM(twitchRewardPage,{runScripts:'outside-only',url:'https://dropso.test/admin/twitch-rewards'}),w=dom.window,d=w.document,calls=[];let confirm=false,removed=false;try{w.dropsoConfirm=async()=>confirm;w.fetch=async(_p,o)=>{if(o?.method==='POST'){calls.push(JSON.parse(o.body));removed=true}return {ok:true,json:async()=>({enabled:false,connected:false,rewards:removed?[]:[{id:'r',title:'Skin',kind:'skin',cost:50,min_messages:0,twitch_id:'t',enabled:false,deleted_at:null}],history:[{rewards_twitch_rewards:{title:'Skin'},actor:'viewer',status:'fulfilled',weekly_messages:0,twitch_synced_at:'now'}]})}};w.eval(twitchRewardScript);await new Promise(r=>setTimeout(r,15));const button=d.querySelector('#rows .danger');assert.equal(button.textContent,'Удалить');assert(!button.disabled);button.click();await new Promise(r=>setTimeout(r,10));assert.equal(calls.length,0);confirm=true;button.click();await new Promise(r=>setTimeout(r,20));assert.deepEqual(calls,[{action:'delete',id:'r'}]);assert.equal(d.querySelectorAll('#rows .row').length,0);assert.match(d.getElementById('history').textContent,/Skin/)}finally{w.close()}
});
test('editing a Twitch reward preserves its identity and only changes a disabled empty queue',async()=>{
 const config=parseRewardConfig({title:'New',description:'x'.repeat(160),cost:1200,kind:'pick',minMessages:1000000,prizeId:null,stake:null}),row={id:'local',twitch_id:'remote',enabled:false},events=[];
 const remote=rewardRemoteFields(config);assert(remote.prompt.length<=200);assert(remote.prompt.endsWith('Требуется 1000000 сообщений за 7 дней.'));
 const deps={disable:async id=>events.push(['disable',id]),pending:async id=>{events.push(['pending',id]);return []},update:async(id,c)=>events.push(['update',id,c]),patch:async(id,c)=>events.push(['patch',id,c])};
 await editTwitchReward(row,config,deps);assert.deepEqual(events,[['disable','remote'],['pending','remote'],['update','local',config],['patch','remote',remote]]);
 events.length=0;await assert.rejects(editTwitchReward({...row,enabled:true},config,deps),/disable_before_edit/);assert.equal(events.length,0);
 await assert.rejects(editTwitchReward(row,config,{...deps,pending:async()=>[{}]}),/redemptions_pending/);assert(!events.some(x=>x[0]==='update'));
 events.length=0;await editTwitchReward({...row,twitch_id:null},config,deps);assert.deepEqual(events,[['update','local',config]]);
 await assert.rejects(editTwitchReward(row,config,{...deps,patch:async()=>{throw Error('twitch_http_503')}}),/edit_sync_pending/);
 assert.throws(()=>parseRewardConfig({title:'X',kind:'pick',cost:0,minMessages:0}),/invalid_request/);
});
test('edit opens the existing form with values and submits a single edit request',async()=>{
 const dom=new JSDOM(twitchRewardPage,{runScripts:'outside-only',url:'https://dropso.test/admin/twitch-rewards'}),w=dom.window,d=w.document,calls=[];const row={id:'r',title:'Old',description:'desc',kind:'skin',cost:50,min_messages:10,twitch_id:'t',enabled:false,prize_id:'prize'};
 try{w.fetch=async(_p,o)=>{if(o?.method==='POST')calls.push(JSON.parse(o.body));return {ok:true,json:async()=>({enabled:true,connected:true,rewards:[row],history:[]})}};w.eval(twitchRewardScript);await new Promise(r=>setTimeout(r,15));[...d.querySelectorAll('#rows button')].find(b=>b.textContent==='Изменить').click();assert.equal(d.getElementById('formTitle').textContent,'Изменить награду');assert.equal(d.getElementById('prize').value,'prize');d.getElementById('cost').value='75';d.getElementById('minimum').value='50';await d.getElementById('form').onsubmit({preventDefault(){}});assert.deepEqual(calls,[{action:'edit',id:'r',title:'Old',description:'desc',cost:75,kind:'skin',minMessages:50,prizeId:'prize',stake:null}]);assert.equal(d.getElementById('formTitle').textContent,'Создать награду')}finally{w.close()}
});
test('admin constructor sends a draft with configurable minimum messages and does not auto publish',async()=>{const dom=new JSDOM(twitchRewardPage,{runScripts:'outside-only',url:'https://dropso.test/admin/twitch-rewards'}),w=dom.window,d=w.document;const calls=[];try{w.fetch=async(_p,o)=>{if(o?.method==='POST')calls.push(JSON.parse(o.body));return {ok:true,json:async()=>({enabled:false,connected:false,redirect:'https://dropso.test/auth/twitch/rewards/callback',rewards:[],history:[]})}};w.eval(twitchRewardScript);await new Promise(r=>setTimeout(r,10));d.getElementById('kind').value='pick';d.getElementById('kind').onchange();d.getElementById('title').value='PICK';d.getElementById('cost').value='1000';d.getElementById('minimum').value='50';d.getElementById('form').onsubmit({preventDefault(){}});await new Promise(r=>setTimeout(r,20));assert.deepEqual(calls,[{action:'create',title:'PICK',description:'',cost:1000,kind:'pick',minMessages:50,prizeId:null,stake:null}]);assert(d.getElementById('toggle').disabled)}finally{w.close()}});


import express from 'express';
import {partnerTwitchConfig,installPartnerTwitchRewards} from '../src/partner-twitch-rewards.ts';
import {partnerTwitchRewardHtml,partnerTwitchRewardJs} from '../src/partner-twitch-reward-ui.ts';
test('Partner Twitch rewards only allow coins and inventory skins and use the partner budget atomically',async()=>{
 const good={title:'Coins',description:'',cost:500,kind:'coins',coinAmount:30,prizeId:null,minMessages:0};
 assert.equal(partnerTwitchConfig(good).coin_amount,30);assert.throws(()=>partnerTwitchConfig({...good,kind:'pick'}));assert.throws(()=>partnerTwitchConfig({...good,kind:'upgrade_skin'}));assert.throws(()=>partnerTwitchConfig({...good,coinAmount:3001}));
 const dom=new JSDOM(partnerTwitchRewardHtml);try{const d=dom.window.document;assert.deepEqual([...d.querySelectorAll('#trKind option')].map(x=>x.value),['coins','skin']);assert.equal(d.querySelector('.streamer-tabs [aria-current]').textContent,'Баллы Twitch');new Function(partnerTwitchRewardJs)}finally{dom.window.close()}
 const db=new PGlite();try{await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text unique,banned boolean default false,participation_restricted boolean default false);
 create table rewards_prizes(id uuid primary key default gen_random_uuid(),name text,status text,unlimited boolean,sell_price_coins int);
 create table rewards_wins(id uuid primary key default gen_random_uuid(),user_id uuid,prize_id uuid,won_at timestamptz,delivery_status text,choice_status text,source_type text);
 create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid,amount int,transaction_type text,note text);
 create table rewards_live_economy_daily(user_id uuid,day date,broadcaster text,messages bigint);
 create table rewards_streamer_live_profiles(broadcaster_id text primary key,status text);
 create table rewards_streamer_live_ledger(broadcaster_id text,amount bigint,kind text,request_id uuid,actor text,unique(broadcaster_id,request_id,kind));
 insert into rewards_streamer_live_profiles values('one','approved'),('two','approved');
 insert into rewards_users(twitch_user_id) values('one'),('two'),('viewer'),('other');
 insert into rewards_prizes(name,status,unlimited,sell_price_coins) values('Skin','available',true,50);
 insert into rewards_streamer_live_ledger values('one',100,'topup',gen_random_uuid(),'owner'),('two',100,'topup',gen_random_uuid(),'owner');
 grant select,insert,update on all tables in schema public to service_role;`);
 const wallet=await readFile(new URL('../supabase/migrations/20261124160000_partner_live_budget.sql',import.meta.url),'utf8');const reserve=wallet.match(/create function public\.rewards_partner_live_reserve\([\s\S]*?grant execute on function public\.rewards_partner_live_reserve\(text,bigint,uuid,text\) to service_role;/)?.[0];assert(reserve);await db.exec(reserve);
 await db.exec(await readFile(new URL('../supabase/migrations/20261217010000_partner_twitch_rewards.sql',import.meta.url),'utf8'));
 const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
 await db.query("insert into rewards_partner_twitch_channels(broadcaster,enabled) values('one',true),('two',true)");
 await db.query("insert into rewards_partner_twitch_rewards(broadcaster,title,cost,kind,coin_amount,twitch_id,enabled) values('one','Coins',100,'coins',30,$1,true),('two','Coins',100,'coins',40,$2,true)",[id(1),id(2)]);
 await db.query("insert into rewards_partner_twitch_rewards(broadcaster,title,cost,kind,prize_id,twitch_id,enabled) select 'one','Skin',100,'skin',id,$1,true from rewards_prizes",[id(3)]);
 await db.exec('set role service_role');
 const redeem=async(n,r,channel='one',viewer='viewer')=>(await db.query('select public.rewards_partner_twitch_redeem($1,$2,$3,$4,now()) v',[id(n),id(r),channel,viewer])).rows[0].v;
 const balance=async channel=>Number((await db.query('select sum(amount) n from rewards_streamer_live_ledger where broadcaster_id=$1',[channel])).rows[0].n);
 assert.equal((await redeem(10,1)).spent,30);assert.equal((await redeem(10,1)).spent,30);assert.equal(await balance('one'),70);assert.equal(await balance('two'),100);
 assert.equal((await redeem(11,3)).status,'fulfilled');assert.equal(await balance('one'),20);assert.equal((await db.query('select count(*)::int n from rewards_wins')).rows[0].n,1);
 assert.equal((await redeem(12,1)).reason,'insufficient_budget');assert.equal((await redeem(12,1)).status,'canceled');assert.equal(await balance('one'),20);
 assert.equal((await db.query('select sum(amount)::int n from rewards_coin_transactions')).rows[0].n,30);
 await assert.rejects(redeem(13,2,'one'),/unknown_reward/);assert.equal((await redeem(14,2,'two')).spent,40);assert.equal(await balance('two'),60);assert.equal((await redeem(15,2,'two','two')).reason,'broadcaster');
 await db.exec("update rewards_streamer_live_profiles set status='suspended' where broadcaster_id='two'");assert.equal((await redeem(16,2,'two')).reason,'disabled');assert.equal(await balance('two'),60);
 await db.exec('reset role;set role anon');await assert.rejects(redeem(17,1),/permission denied/);await assert.rejects(db.query('select * from rewards_partner_twitch_channels'),/permission denied/);
 }finally{await db.close()}
});

test('Partner Twitch page requires an approved signed-in channel and leaves owner callback untouched',async()=>{
 const app=express();app.use(express.json());
 const db={from(table){let a;const builder={select(){return builder},eq(_key,val){a=val;return builder},async maybeSingle(){return {data:table==='rewards_users'?{banned:a==='banned',participation_restricted:false}:{status:a==='pending'?'pending':'approved'}}}};return builder}};
 const user=(q,r,n)=>{const a=q.get('x-user');if(!a)return r.sendStatus(401);r.locals.session={twitchUserId:a};n()};
 installPartnerTwitchRewards(app,db,user,{origin:'https://dropso.test',clientId:'client',clientSecret:'secret',key:'key',broadcaster:'owner'});
 app.get('/auth/twitch/rewards/callback',(_q,r)=>r.send('owner handler'));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const call=(path,a,opts={})=>fetch(base+path,{...opts,headers:{...(a?{'x-user':a}:{}),...opts.headers}});
 try{
  assert.equal((await call('/streamer/twitch-rewards','')).status,401);
  assert.equal((await call('/streamer/twitch-rewards','pending')).status,403);
  assert.equal((await call('/streamer/twitch-rewards','banned')).status,403);
  assert.equal((await call('/streamer/twitch-rewards','one')).status,200);
  const owner=await call('/streamer/twitch-rewards','owner',{redirect:'manual'});assert.equal(owner.status,302);assert.equal(owner.headers.get('location'),'/admin/twitch-rewards');
  const oauth=await call('/streamer/twitch-rewards/connect','one',{redirect:'manual'});assert.equal(oauth.status,302);const url=new URL(oauth.headers.get('location'));assert.equal(url.searchParams.get('redirect_uri'),'https://dropso.test/auth/twitch/rewards/callback');assert.equal(url.searchParams.get('scope'),'channel:manage:redemptions');
  assert.equal(await (await call('/auth/twitch/rewards/callback?state=unknown','owner')).text(),'owner handler');
  const body=JSON.stringify({action:'create',config:{title:'Invalid',description:'',cost:50,kind:'pick',coinAmount:null,prizeId:null,minMessages:0}});
  assert.equal((await call('/api/streamer/twitch-rewards','one',{method:'POST',headers:{'Content-Type':'application/json'},body})).status,403);
  assert.equal((await call('/api/streamer/twitch-rewards','one',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://dropso.test'},body})).status,409);
 }finally{await new Promise(r=>server.close(r))}
});
