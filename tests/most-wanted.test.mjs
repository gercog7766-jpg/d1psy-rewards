import test from 'node:test';
import assert from 'node:assert/strict';
import {wantedDraft,wantedComplete,wantedRecipients,wantedTasks,installMostWanted,wantedPeriod} from '../src/most-wanted.ts';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {scopedLiveMetrics,readWantedProgress} from '../src/most-wanted-progress.ts';
import {wantedPlayerHtml,wantedPlayerJs} from '../src/most-wanted-player-ui.ts';

const prizeId='1a28b1e6-74ae-4d34-a78d-e7b46b3a9c01';
const contract={broadcaster:'511100980',prizeId,tasks:[{id:'chat',target:1300},{id:'watch',target:900}]};
const draft={endDate:'2026-12-05',revision:-1,contracts:[contract]};
test('owner can configure weekly tasks and arbitrary positive targets for up to two distinct channels',()=>{
 assert(wantedDraft.safeParse(draft).success);
 assert(wantedDraft.safeParse({...draft,contracts:[contract,{...contract,broadcaster:'2'}]}).success);
 for(const contracts of [[contract,contract],[contract,{...contract,broadcaster:'2'},{...contract,broadcaster:'3'}],[{...contract,tasks:[]}],[{...contract,tasks:[{id:'raid',target:2}]}],[{...contract,tasks:[{id:'chat',target:0}]}],[{...contract,tasks:[{id:'chat',target:1},{id:'chat',target:2}]}]])assert(!wantedDraft.safeParse({...draft,contracts}).success);
 assert(wantedDraft.safeParse({...draft,endDate:'2026-12-08'}).success);
 assert(!wantedDraft.safeParse({...draft,endDate:'2026-12-32'}).success);
 assert(!wantedTasks.some(t=>['raid','bossWin'].includes(t.id)));
});
test('short contract ends at midnight following the selected date in Moscow and preserves its start',()=>{
 const p=wantedPeriod('2026-12-05','2026-12-04');assert.deepEqual(p,{start:'2026-12-04',endDate:'2026-12-05',days:2,end:'2026-12-05T21:00:00.000Z'});
 assert.deepEqual(wantedPeriod('2026-12-05','2026-12-05',p.start),p);
 assert.deepEqual(wantedPeriod('2026-12-05','2026-12-06',p.start),p);
 assert.equal(wantedPeriod('2026-12-13','2026-12-04').start,'2026-12-07');assert.equal(wantedPeriod('2026-12-13','2026-12-04').days,7);
 assert.throws(()=>wantedPeriod('2026-12-05','2026-12-04','2026-11-28'));
});
test('every successful participant qualifies independently; unavailable data never completes a task',()=>{
 assert.deepEqual(wantedRecipients(contract.tasks,{a:{chat:1300,watch:900},b:{chat:1400,watch:900},c:{chat:1299,watch:900},d:{chat:1300,watch:null}}),['a','b']);
 assert(!wantedComplete([],{}));
});
test('channel-scoped watch, chat and distinct broadcast metrics never mix streamers',()=>{
 const rows=[{broadcaster:'1',seconds:120,messages:12},{broadcaster:'1',seconds:61,messages:3},{broadcaster:'2',seconds:9000,messages:1300}];
 const visits=[{broadcaster:'1',stream_id:'a'},{broadcaster:'1',stream_id:'a'},{broadcaster:'1',stream_id:'b'},{broadcaster:'2',stream_id:'c'}];
 assert.deepEqual(scopedLiveMetrics(rows,visits,'1'),{watch:3,chat:15,streams:2});
 assert.deepEqual(scopedLiveMetrics(rows,visits,'2'),{watch:150,chat:1300,streams:1});
});
test('preview queries channel and week explicitly and refuses incomplete tracking history',async()=>{
 const clauses=[];const data={rewards_live_economy_daily:[{broadcaster:'1',seconds:600,messages:30}],rewards_s2_stream_visits:[{broadcaster:'1',stream_id:'a'}],rewards_s2_stream_tracking:{started_at:'2026-12-08T00:00:00Z'}};
 const db={from(table){const q={};for(const method of ['select','eq','gte','lt','limit','maybeSingle'])q[method]=(...args)=>{clauses.push([table,method,...args]);return q};q.then=(resolve)=>resolve({data:data[table],error:null});return q}};
 assert.deepEqual(await readWantedProgress(db,'user','2026-12-07','1','1',['watch','chat','streams']),{watch:10,chat:30,streams:null});
 for(const table of ['rewards_live_economy_daily','rewards_s2_stream_visits']){assert(clauses.some(x=>x[0]===table&&x[1]==='eq'&&x[2]==='broadcaster'&&x[3]==='1'));assert(clauses.some(x=>x[0]===table&&x[1]==='lt'&&x[3]==='2026-12-14'))}
 clauses.length=0;await readWantedProgress(db,'user','2026-12-04','1','1',['watch','chat','streams'],2);for(const table of ['rewards_live_economy_daily','rewards_s2_stream_visits']){assert(clauses.some(x=>x[0]===table&&x[1]==='gte'&&x[3]==='2026-12-04'));assert(clauses.some(x=>x[0]===table&&x[1]==='lt'&&x[3]==='2026-12-06'))}
});
test('player preview has an isolated demo, guaranteed reward, and completed state',()=>{
 assert.doesNotThrow(()=>new Function(wantedPlayerJs));
 assert.match(wantedPlayerHtml,/mwDemo/);assert.match(wantedPlayerHtml,/награды не начисляются/);assert.match(wantedPlayerJs,/КОНТРАКТ ВЫПОЛНЕН/);assert.match(wantedPlayerJs,/Только у этого стримера/);
});
test('completed contracts display a centered wax seal above tasks, not an extra text strip',async()=>{
 const dom=new JSDOM(wantedPlayerHtml.replace('<body>','<body data-mw-live="true">'),{runScripts:'outside-only',url:'https://dropso.test/most-wanted'}),w=dom.window,d=w.document;
 try{const task={id:'chat',label:'Сообщения',target:100,progress:100},base={name:'Streamer',login:'streamer',tasks:[task],prize:{name:'Skin',coins:50},eligible:true};w.fetch=async()=>({ok:true,json:async()=>({contracts:[{...base,complete:true,paid:true},{...base,tasks:[{...task,progress:20}],complete:false,paid:false}]})});w.eval(wantedPlayerJs);await new Promise(r=>setTimeout(r,20));const cards=d.querySelectorAll('.mw-card');assert.equal(cards.length,2);const seal=cards[0].querySelector('.mw-tasks.mw-sealed img.mw-stamp');assert(seal);assert.equal(seal.getAttribute('src'),'/most-wanted/seal-v1.webp');assert.equal(seal.alt,'КОНТРАКТ ВЫПОЛНЕН');assert.equal(cards[0].querySelector('.mw-guarantee').textContent.includes('Награда получена'),true);assert.equal(cards[1].querySelector('.mw-stamp'),null);assert.equal(cards[0].querySelector('div.mw-stamp'),null);assert.match(wantedPlayerHtml,/pointer-events:none;user-select:none/)}finally{w.close()}
});
test('public player view requires login, while draft preview resources remain owner-only',async()=>{
 const app=express(),auth=(q,r,n)=>{const actor=q.get('x-test-actor');if(!actor)return r.sendStatus(401);r.locals.session={twitchUserId:actor};n()};installMostWanted(app,{},auth,'511100980','http://localhost',auth);
 const server=app.listen(0,'127.0.0.1');try{await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port;for(const path of ['/admin/most-wanted/preview','/admin/most-wanted-preview.js','/api/admin/most-wanted/preview?week=2026-12-07']){assert.equal((await fetch(url+path)).status,401);assert.equal((await fetch(url+path,{headers:{'x-test-actor':'2'}})).status,403)}assert.equal((await fetch(url+'/most-wanted')).status,401);const viewer=await fetch(url+'/most-wanted',{headers:{'x-test-actor':'2'}});assert.equal(viewer.status,200);const h=await viewer.text();assert.match(h,/MOST <em>WANTED/);assert.doesNotMatch(h,/Закрытый тест|mwDemo|награды не начисляются/);assert.equal((await fetch(url+'/most-wanted/art.webp')).status,200)}finally{await new Promise(r=>server.close(r))}
});
test('public view renders a paid receipt with no test controls or preview request',async()=>{
 const html=wantedPlayerHtml.replace('<body>','<body data-mw-live="true">').replace(/<div class="mw-tools">[\s\S]*?<\/div>/,'');const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://dropso.test/most-wanted'});const requests=[];
 try{dom.window.fetch=async(path)=>{requests.push(path);return {ok:true,json:async()=>({start:'2026-12-04',endDate:'2026-12-05',end:'2026-12-05T21:00:00Z',contracts:[{name:'d1psy',login:'d1psy_off',tasks:[{id:'chat',label:'Сообщения',target:10,progress:10}],prize:{name:'Skin',coins:50},paid:true,complete:true,eligible:true}]})}};dom.window.eval(wantedPlayerJs);await new Promise(r=>setTimeout(r,20));assert.deepEqual(requests,['/api/most-wanted']);assert.match(dom.window.document.getElementById('mwCards').textContent,/Награда получена и добавлена в инвентарь/);assert.equal(dom.window.document.querySelector('.mw-card.complete')!==null,true)}finally{dom.window.close()}
});
test('migration publishes the active saved draft and pays all eligible viewers once, even offline',async()=>{
 const db=new PGlite();try{await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text,banned boolean default false,participation_restricted boolean default false);
 create table rewards_prizes(id uuid primary key default gen_random_uuid(),name text,image_url text,status text,unlimited boolean,draw_weight int,sell_price_coins int);
 create table rewards_wins(id uuid primary key default gen_random_uuid(),user_id uuid,prize_id uuid,won_at timestamptz,delivery_status text,choice_status text,source_type text,round_id uuid);
 create table rewards_rounds(id uuid,streamer_id uuid);create table rewards_streamers(id uuid default gen_random_uuid(),is_primary boolean,twitch_broadcaster_id text);
 create table rewards_streamer_live_profiles(broadcaster_id text,status text);create table rewards_s2_test_profiles(actor text,sample int,revision int,state jsonb,updated_at timestamptz default now());
 create table rewards_live_economy_daily(user_id uuid,day date,broadcaster text,seconds bigint,messages bigint);
 create table rewards_s2_stream_visits(user_id uuid,day date,broadcaster text,stream_id text);create table rewards_s2_stream_tracking(id boolean,started_at timestamptz);
 create table rewards_boss_hits(user_id uuid,created_at timestamptz,source text,confirmed bool,rejected bool);create table rewards_partner_boss_runs(id uuid,broadcaster_id text);create table rewards_partner_boss_hits(run_id uuid,user_id uuid,created_at timestamptz,source text,confirmed bool,rejected bool);
 create table rewards_streamer_live_awards(user_id uuid,broadcaster_id text,round_id uuid,created_at timestamptz);create table rewards_bonus_claims(user_id uuid,claimed_at timestamptz);create table rewards_xp_history(user_id uuid,created_at timestamptz,amount bigint,source_type text);create table rewards_wordly_games(user_id uuid,game_day date,answer text,guesses text[]);create table rewards_ms_games(user_id uuid,finished_at timestamptz,status text,difficulty text);create table rewards_defuse_games(user_id uuid,finished_at timestamptz,status text,difficulty text);
 insert into rewards_streamers(is_primary,twitch_broadcaster_id) values(true,'511100980');insert into rewards_users(twitch_user_id) values('511100980'),('a'),('b'),('c'),('d');update rewards_users set banned=true where twitch_user_id='d';insert into rewards_prizes(name,sell_price_coins) values('Skin',50);
 insert into rewards_s2_test_profiles(actor,sample,revision,state) select 'most-wanted:511100980:end:'||((now() at time zone 'Europe/Moscow')::date+1),1,0,jsonb_build_object('start',(now() at time zone 'Europe/Moscow')::date,'contracts',jsonb_build_array(jsonb_build_object('broadcaster','511100980','prizeId',id,'tasks',jsonb_build_array(jsonb_build_object('id','chat','target',10),jsonb_build_object('id','watch','target',5))))) from rewards_prizes;
 insert into rewards_live_economy_daily select id,(now() at time zone 'Europe/Moscow')::date,'511100980',300,case when twitch_user_id='c' then 9 else 10 end from rewards_users;
 insert into rewards_live_economy_daily select id,(now() at time zone 'Europe/Moscow')::date,'other',5000,1000 from rewards_users where twitch_user_id='c';grant select,insert,update on all tables in schema public to service_role;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261204170000_most_wanted_live.sql',import.meta.url),'utf8'));
 assert.equal((await db.query('select count(*)::int n from rewards_most_wanted_contracts')).rows[0].n,1);
 await db.exec('set role service_role');assert.equal((await db.query('select rewards_most_wanted_settle() n')).rows[0].n,2);assert.equal((await db.query('select rewards_most_wanted_settle() n')).rows[0].n,0);
 assert.deepEqual((await db.query('select u.twitch_user_id from rewards_most_wanted_receipts r join rewards_users u on u.id=r.user_id order by u.twitch_user_id')).rows.map(x=>x.twitch_user_id),['a','b']);assert.equal((await db.query('select count(*)::int n from rewards_wins')).rows[0].n,2);
 await db.exec('reset role;set role authenticated');await assert.rejects(db.query('select rewards_most_wanted_settle()'),/permission denied/);
 }finally{await db.close()}
});
test('saving an end date persists the original start and the default selection finds that active draft before the migration',async()=>{
 const today=new Date(Date.now()+3*3600000).toISOString().slice(0,10),endDate=new Date(Date.parse(today)+86400000).toISOString().slice(0,10),records=new Map();
 const db={from(table){let filter=[],mode='select',payload;const q={select(){return q},eq(k,v){filter.push([k,v]);return q},in(k,v){filter.push([k,v]);return q},gt(){return q},gte(){return q},lte(){return q},limit(){return q},order(){return q},maybeSingle(){return q},single(){return q},insert(v){mode='insert';payload=v;return q},update(v){mode='update';payload=v;return q},then(resolve){if(table==='rewards_most_wanted_contracts')return resolve({data:null,error:{code:'PGRST205'}});let data;if(table==='rewards_s2_test_profiles'){const actor=filter.find(([k])=>k==='actor')?.[1];if(mode==='insert'){records.set(payload.actor,payload);data=payload}else if(mode==='update'){data={...records.get(actor),...payload};records.set(actor,data)}else data=Array.isArray(actor)?[...records.values()].filter(r=>actor.includes(r.actor)):records.get(actor)||null}else if(table==='rewards_streamers')data=[{twitch_broadcaster_id:'511100980',twitch_login:'d1psy_off'}];else if(table==='rewards_prizes')data=[{id:prizeId}];else if(table==='rewards_users')data={id:'viewer'};else data=[];return resolve({data,error:null})}};return q}};
 const app=express(),auth=(_q,r,n)=>{r.locals.session={twitchUserId:'511100980'};n()};app.use(express.json());installMostWanted(app,db,auth,'511100980','http://localhost',auth);const server=app.listen(0,'127.0.0.1');try{await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port+'/api/admin/most-wanted';const post=await fetch(url,{method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},body:JSON.stringify({endDate,revision:-1,contracts:[contract]})});assert.equal(post.status,200);assert.equal((await post.json()).start,today);const get=await fetch(url);assert.equal(get.status,200);const d=await get.json();assert.equal(d.endDate,endDate);assert.equal(d.start,today);assert.equal(d.days,2);assert.equal(d.contracts.length,1);assert.equal(d.publicationAvailable,false);assert.equal(d.activationPending,true);const publicView=await fetch(url.replace('/admin/','/'));assert.equal(publicView.status,200);assert.deepEqual(await publicView.json(),{contracts:[],end:null,start:null,endDate:null,pendingActivation:true})}finally{await new Promise(r=>server.close(r))}
});
