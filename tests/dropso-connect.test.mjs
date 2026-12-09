import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {validConnectConfig,validConnectSnapshot,installDropsoConnect} from '../src/dropso-connect.ts';
import {connectHtml,connectJs} from '../src/dropso-connect-ui.ts';
import express from 'express';

const rule=(enabled=false,type='coins',coinMin=5,coinMax=5,min=2,max=20)=>({enabled,type,coinMin,coinMax,min,max});
const config={enabled:true,events:{kill1:rule(),kill2:rule(true),kill3:rule(),kill4:rule(),ace:rule(),win:rule(true,'skin')},modes:['competitive'],cooldown:0,lookback:300,minViewers:1,maxAwards:20,budget:100,tradeRequired:true,excludePrevious:false};
const snapshot=(session,seq,kills=0,extra={})=>({session,seq,kills,at:Math.floor(Date.now()/1000),steamId:'76561198000000001',map:'de_mirage',mode:'competitive',round:0,phase:'live',team:'CT',winner:'',live:true,...extra});

async function fixture(configure=true){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean);insert into rewards_streamers values('100',true,true),('200',false,true);create table rewards_admins(twitch_user_id text primary key);create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text,twitch_display_name text,banned boolean default false,participation_restricted boolean default false,steam_trade_url_valid boolean default true);create table rewards_prizes(id uuid primary key default gen_random_uuid(),name text,status text,sell_price_coins int);create table rewards_wins(id uuid primary key default gen_random_uuid(),user_id uuid,prize_id uuid,source_type text,delivery_status text,choice_status text);create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid,amount int,transaction_type text,note text);create function rewards_crypto_index(n int) returns int language sql as 'select 0';grant select,insert,update on all tables in schema public to service_role;insert into rewards_users(twitch_user_id,twitch_display_name) values('200','Viewer');insert into rewards_prizes(name,status,sell_price_coins) values('Test skin 10','available',10),('Test skin 4','available',4);`);
 for(const name of ['20261111080955_dropso_connect.sql','20261111083625_connect_round_kills.sql','20261111092039_connect_independent_events.sql','20261111095514_connect_event_default.sql','20261111100504_connect_coin_ranges.sql','20261111101406_connect_coin_compat.sql','20261111112000_connect_program_config.sql']) await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
 const exclusion=await readFile(new URL('../supabase/migrations/20261114114824_exclude_admins_from_stream_drops.sql',import.meta.url),'utf8');
 await db.exec(`set check_function_bodies=off; ${exclusion} reset check_function_bodies;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261207150000_connect_exact_round_rewards.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261207190000_connect_round_boundary_fix.sql',import.meta.url),'utf8'));
 // Install the real shared catalog picker and inventory trigger. Skip the
 // unrelated primary/partner finalize-function rewrites in this Connect fixture.
 await db.exec(`alter table rewards_prizes add column image_url text, add column unlimited boolean default true, add column draw_weight int;
 alter table rewards_wins add column item_wear text,add column item_variant_kind text;
 create table rewards_shop_items(id uuid primary key default gen_random_uuid(),name text,image_url text,price_coins int,status text,stock int);
 create table rewards_shop_item_variants(id uuid primary key default gen_random_uuid(),shop_item_id uuid,wear text,variant_kind text,price_coins int,available boolean);
 create table rewards_streamer_live_rounds(id uuid primary key);
 grant select,insert,update on rewards_shop_items,rewards_shop_item_variants to service_role;`);
 const catalog=await readFile(new URL('../supabase/migrations/20261124210000_drop_shop_catalog.sql',import.meta.url),'utf8');
 const marker='-- Keep the existing winner selection, eligibility, and payment logic unchanged.';
 assert(catalog.includes(marker));await db.exec(catalog.slice(0,catalog.indexOf(marker)));
 await db.exec(catalog.slice(catalog.indexOf('revoke all on function public.rewards_drop_shop_search')));
 await db.exec(await readFile(new URL('../supabase/migrations/20261207200000_connect_shop_drop_catalog.sql',import.meta.url),'utf8'));

 await db.exec('set role service_role');
 const call=async(fn,args)=>(await db.query('select '+fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') d',args.map(v=>v&&typeof v==='object'?JSON.stringify(v):v))).rows[0].d;
 const admin=(action,body={})=>call('rewards_connect_admin',['100',action,body]);
 const key='a'.repeat(64);if(configure){await admin('configure',{config});await admin('key',{hash:key})}
 const start=async()=>(await call('rewards_connect_ingest',[key,'start',{version:'1.0.1'}])).session;
 const session=configure?await start():null;const ingest=b=>call('rewards_connect_ingest',[key,'snapshot',b]);
 const chat=async(user='200',at=new Date().toISOString())=>call('rewards_connect_chat_record',['100',user,at]);
 return {db,call,admin,key,start,session,ingest,chat};
}

test('first admin visit receives six inactive default event rules',async()=>{
 const f=await fixture(false);try{const d=await f.admin('state');assert.equal(d.config.enabled,false);assert.deepEqual(Object.keys(d.config.events).sort(),['ace','kill1','kill2','kill3','kill4','win']);assert(Object.values(d.config.events).every(x=>x.enabled===false));const legacy={...d.config,events:Object.fromEntries(Object.entries(d.config.events).map(([k,v])=>{const{coinMin,...rest}=v;const{coinMax,...old}=rest;return[k,{...old,coins:coinMin}]}))};await f.admin('configure',{config:legacy});const saved=await f.admin('state');assert.equal(saved.config.events.ace.coinMin,5);assert.equal(saved.config.events.ace.coinMax,5);assert.equal(saved.config.events.ace.coins,5);assert.equal((await f.db.query("select config->'events'->'ace'->'coins' coins from rewards_connect_settings")).rows[0].coins,null);}finally{await f.db.close()}
});

test('Windows program config key can only read or update the owner settings while valid',async()=>{
 const f=await fixture(false);try{const{db,call,admin}=f;const key='c'.repeat(64);await admin('key',{hash:key});let d=await call('rewards_connect_program_config',[key,'state',{}]);assert.deepEqual(Object.keys(d.config.events).sort(),['ace','kill1','kill2','kill3','kill4','win']);const cfg={...config,events:{...config.events,win:rule(true)}};d=await call('rewards_connect_program_config',[key,'configure',{config:cfg}]);assert.equal(d.config.events.win.enabled,true);await db.query("update rewards_connect_settings set key_expires=now()-interval '1 second'");await assert.rejects(call('rewards_connect_program_config',[key,'state',{}]),/invalid_key/)}finally{await f.db.close()}
});

test('first snapshot is a baseline; independent kill and round-win events award through existing coin and skin flows',async()=>{
 const f=await fixture();try{const{session,ingest,chat,db,admin}=f;await ingest(snapshot(session,1));await chat();await ingest(snapshot(session,2,2));await ingest(snapshot(session,3,2,{phase:'over',winner:'CT'}));await ingest(snapshot(session,4,2,{phase:'over',winner:'CT'}));
  assert.equal((await db.query('select count(*) n from rewards_coin_transactions')).rows[0].n,1);assert.equal((await db.query('select count(*) n from rewards_wins')).rows[0].n,1);
  const d=await admin('state');assert.equal(d.session.kills,2);assert.equal(d.session.wins,1);assert.equal(d.session.awards,2);assert([9,15].includes(d.session.spent));assert.equal(d.history.length,2);assert(!JSON.stringify(d).includes(f.key));
 }finally{await f.db.close()}
});

test('exact kill tier settles only at round end, with independent win and distinct reward bands',async()=>{
 const f=await fixture();try{const{session,ingest,chat,db,admin}=f;const events={kill1:rule(true,'skin',5,5,4,4),kill2:rule(true,'coins',7,9,2,20),kill3:rule(true,'coins',13,13),kill4:rule(true,'coins',15,15),ace:rule(true,'skin',5,5,10,10),win:rule(true,'coins',11,11,2,20)};await admin('configure',{config:{...config,events}});await db.exec("reset role;create or replace function rewards_crypto_index(n int) returns int language sql as 'select greatest(0,n-1)';set role service_role");
 let seq=0;for(let kills=0;kills<=5;kills++){await ingest(snapshot(session,++seq,0,{round:kills}));await chat();const before=(await admin('state')).session.awards;for(let k=1;k<=kills;k++){await ingest(snapshot(session,++seq,k,{round:kills}));assert.equal((await admin('state')).session.awards,before,'no awards before end');}const winner=kills===3?'CT':'T';await ingest(snapshot(session,++seq,kills,{round:kills,phase:'over',winner}));const after=(await admin('state')).session.awards;assert.equal(after,before+(kills>0?1:0)+(kills===3?1:0));await ingest(snapshot(session,++seq,kills,{round:kills,phase:'over',winner}));assert.equal((await admin('state')).session.awards,after);}
 const d=await admin('state');assert.equal(d.session.awards,6);assert.equal(d.session.spent,62);assert.deepEqual(d.history.map(x=>x.kind).sort(),['ace','kill1','kill2','kill3','kill4','win']);assert.deepEqual((await db.query("select amount from rewards_coin_transactions order by amount")).rows.map(x=>x.amount),[9,11,13,15]);assert(d.history.find(x=>x.kind==='kill1').prize_name==='Test skin 4');assert(d.history.find(x=>x.kind==='ace').prize_name==='Test skin 10');assert.equal((await db.query('select count(*) n from rewards_wins')).rows[0].n,2);
 }finally{await f.db.close()}
});

test('disabled exact tier never falls back; rounds do not combine; SteamID remains pinned',async()=>{
 const f=await fixture();try{const{admin,session,ingest,chat,db}=f;await admin('configure',{config:{...config,events:{...config.events,kill1:rule(true),kill2:rule(true),kill3:rule(),win:rule()}}});await ingest(snapshot(session,1));await chat();await ingest(snapshot(session,2,3));await ingest(snapshot(session,3,3,{phase:'over',winner:'T'}));assert.equal((await admin('state')).session.awards,0);
 await admin('configure',{config:{...config,events:{...config.events,kill2:rule(),kill3:rule(true),win:rule()}}});await ingest(snapshot(session,4,0,{round:1}));await chat();await ingest(snapshot(session,5,2,{round:1}));await ingest(snapshot(session,6,2,{round:1,phase:'over',winner:'T'}));await ingest(snapshot(session,7,1,{round:2}));await ingest(snapshot(session,8,1,{round:2,phase:'over',winner:'T'}));assert.equal((await admin('state')).session.awards,0,'2+1 across rounds is not 3');await ingest(snapshot(session,9,0,{round:3}));await chat();await ingest(snapshot(session,10,3,{round:3,steamId:'76561198000000002',phase:'over',winner:'T'}));assert.equal((await admin('state')).session.awards,0);await ingest(snapshot(session,11,3,{round:3}));await ingest(snapshot(session,12,3,{round:3,phase:'over',winner:'T'}));assert.equal((await admin('state')).session.awards,1);await ingest(snapshot(session,13,3,{round:3,phase:'live'}));await ingest(snapshot(session,14,3,{round:3,phase:'over',winner:'T'}));assert.equal((await admin('state')).session.awards,1,'late live frame cannot reopen completed round');assert.equal((await db.query('select count(*) n from rewards_coin_transactions')).rows[0].n,1);
 }finally{await f.db.close()}
});

test('duplicate snapshots, warmup, map changes, inactive modes and stale timestamps cannot replay a reward',async()=>{
 const f=await fixture();try{const{session,ingest,chat,db,admin,call}=f;await admin('configure',{config:{...config,events:{...config.events,win:rule()}}});await ingest(snapshot(session,1));await chat();await ingest(snapshot(session,2,2));await ingest(snapshot(session,2,2));await ingest(snapshot(session,3,0,{map:'de_dust2'}));await ingest(snapshot(session,4,5,{map:'de_dust2',live:false}));await ingest(snapshot(session,5,2,{map:'de_dust2',phase:'over',winner:'T'}));await ingest(snapshot(session,6,2,{mode:'casual',phase:'over',winner:'T'}));assert.equal((await db.query('select count(*) n from rewards_coin_transactions')).rows[0].n,0);await assert.rejects(ingest(snapshot(session,7,2,{at:1})),/stale_snapshot/);await call('rewards_connect_chat_record',['200','200',new Date().toISOString()]);
 }finally{await f.db.close()}
});

test('event payout, history, session limits and key rotation are atomic and owner scoped',async()=>{
 const f=await fixture();try{const{db,session,chat,ingest,call,admin,key}=f;await admin('configure',{config:{...config,maxAwards:1,budget:5,events:{...config.events,win:rule()}}});await ingest(snapshot(session,1));await chat();await db.exec("reset role;create function fail_connect_reward() returns trigger language plpgsql as $$begin raise exception 'forced_reward_failure';end$$;create trigger fail_connect before insert on rewards_coin_transactions for each row execute function fail_connect_reward();set role service_role");await assert.rejects(ingest(snapshot(session,2,2,{phase:'over',winner:'T'})),/forced_reward_failure/);let d=await admin('state');assert.equal(d.session.seq,1);assert.equal(d.session.awards,0);assert.equal(d.history.length,0);await db.exec('reset role;drop trigger fail_connect on rewards_coin_transactions;set role service_role');await ingest(snapshot(session,2,2,{phase:'over',winner:'T'}));await ingest(snapshot(session,2,2,{phase:'over',winner:'T'}));assert.equal((await db.query('select count(*) n from rewards_coin_transactions')).rows[0].n,1);await chat();await ingest(snapshot(session,3,0,{round:1}));await ingest(snapshot(session,4,2,{round:1,phase:'over',winner:'T'}));d=await admin('state');assert(d.history.some(x=>x.status==='limit_reached'));await assert.rejects(call('rewards_connect_admin',['200','key',{hash:key}]),/owner_required/);await call('rewards_connect_ingest',[key,'stop',{session}]);await assert.rejects(ingest(snapshot(session,5,6)),/session_closed/);const next=await f.start();await admin('key',{hash:'b'.repeat(64)});await assert.rejects(call('rewards_connect_ingest',['a'.repeat(64),'snapshot',snapshot(next,1)]),/invalid_key/);for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(admin('state'),/permission denied/);await assert.rejects(db.query('select * from rewards_connect_settings'),/permission denied/)}
 }finally{await f.db.close()}
});

test('configuration validation requires exactly six separate event rules; admin download is owner protected',async()=>{
 assert(validConnectConfig(config));for(const c of [{...config,budget:0},{...config,modes:['training']},{...config,extra:true},{...config,events:{...config.events,kill2:{...config.events.kill2,coinMax:1}}},{...config,events:{...config.events,kill2:{...config.events.kill2,extra:true}}},{...config,events:{kill1:config.events.kill1}}])assert(!validConnectConfig(c));assert(validConnectSnapshot(snapshot(randomUUID(),1)));for(const b of [{...snapshot(randomUUID(),1),seq:0},{...snapshot(randomUUID(),1),steamId:'bad'},{...snapshot(randomUUID(),1),live:'true'},{...snapshot(randomUUID(),1),extra:1}])assert(!validConnectSnapshot(b));
 const app=express();app.use(express.json());const db={rpc:async()=>({data:{ok:true},error:null}),from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:actor==='100'?{twitch_broadcaster_id:'100'}:null,error:null})})};let actor='100';const admin=(q,r,n)=>{if(q.get('X-Test-Admin')!=='yes')return r.sendStatus(401);r.locals.session={twitchUserId:q.get('X-Test-User')||'100'};actor=r.locals.session.twitchUserId;n()};installDropsoConnect(app,admin,db);app.get('/admin',(_q,r)=>r.send('<html><body><div class="tabs"></div></body></html>'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port;try{assert.equal((await fetch(url+'/admin/connect')).status,401);assert.equal((await fetch(url+'/admin/connect/download')).status,401);const ownerHeaders={'X-Test-Admin':'yes'};const download=await fetch(url+'/admin/connect/download',{headers:ownerHeaders});assert.equal(download.status,200);assert(download.headers.get('content-disposition').includes('DropsoConnect.exe'));const bytes=Buffer.from(await download.arrayBuffer());assert.equal(bytes.subarray(0,2).toString(),'MZ');const manifest=JSON.parse(await readFile(new URL('../public/downloads/DropsoConnect.json',import.meta.url),'utf8'));assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.sha256);const otherHeaders={'X-Test-Admin':'yes','X-Test-User':'200'};assert.equal((await fetch(url+'/admin/connect',{headers:otherHeaders})).status,403);assert.equal((await fetch(url+'/admin/connect/download',{headers:otherHeaders})).status,403);assert.equal((await fetch(url+'/api/connect/start',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401);assert.equal((await fetch(url+'/api/admin/connect/key',{method:'POST',headers:{...ownerHeaders,'Content-Type':'application/json',Origin:'https://evil.test'},body:'{}'})).status,403);assert.equal((await fetch(url+'/api/admin/connect/bogus',{method:'POST',headers:{...ownerHeaders,'Content-Type':'application/json'},body:'{}'})).status,400);const adminHtml=await(await fetch(url+'/admin')).text();assert(adminHtml.includes('/api/admin/connect'));assert(!adminHtml.includes('<a id="connectAdminLink"'))}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('web admin restores all six rules and saves browser settings without desktop writes',async()=>{
 const dom=new JSDOM(connectHtml,{url:'https://dropso.site/admin/connect',runScripts:'outside-only'}),w=dom.window,d=w.document;const calls=[];try{w.fetch=async(url,options)=>{calls.push({url,options});const saved=options?.body?JSON.parse(options.body).config:null;return {ok:true,json:async()=>({config:saved||config,history:[{created_at:new Date().toISOString(),kind:'kill2',status:'awarded',winner_name:'<img src=x>',prize_name:'<script>bad</script>'}]})}};w.eval(connectJs);await new Promise(r=>setTimeout(r,30));assert.equal(d.querySelectorAll('#history img,#history script').length,0);assert(d.querySelector('#history').textContent.includes('<img'));assert(connectHtml.includes('3.1'));assert(!connectHtml.includes('Создать ключ на 24 часа'));assert(connectHtml.includes('/admin/connect/download'));for(const id of ['kill1Enabled','kill2Enabled','kill3Enabled','kill4Enabled','aceEnabled','winEnabled','settings'])assert(d.getElementById(id));assert.equal(d.getElementById('kill2Enabled').checked,true);assert.equal(d.getElementById('settingsFields').disabled,false);d.getElementById('kill2CoinMin').value='8';d.getElementById('kill2CoinMax').value='9';d.getElementById('kill2CoinMin').dispatchEvent(new w.Event('input',{bubbles:true}));d.getElementById('settings').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));await new Promise(r=>setTimeout(r,30));const save=calls.find(x=>x.url.endsWith('/configure'));assert(save);const payload=JSON.parse(save.options.body).config;assert(validConnectConfig(payload));assert.equal(payload.events.kill2.coinMin,8);assert.equal(payload.events.kill2.coinMax,9);assert.equal(payload.events.win.type,'skin');assert(d.getElementById('settingsStatus').textContent.includes('сохранены'));}finally{w.close()}
});
test('admin UI safely upgrades a legacy kills/wins config while reading state',async()=>{
 const legacy={enabled:false,kills:{enabled:true,every:5,type:'coins',coins:5,min:2,max:20},wins:{enabled:false,every:1,type:'skin',coins:5,min:2,max:20},modes:['competitive'],cooldown:15,lookback:300,minViewers:1,maxAwards:100,budget:1000,tradeRequired:true,excludePrevious:false};
 const dom=new JSDOM(connectHtml,{url:'https://dropso.site/admin/connect',runScripts:'outside-only'}),w=dom.window;try{w.fetch=async()=>({ok:true,json:async()=>({config:legacy,history:[]})});w.eval(connectJs);await new Promise(r=>setTimeout(r,30));assert.equal(w.document.getElementById('message').textContent,'');assert.equal(w.document.getElementById('aceEnabled').checked,true);assert.equal(w.document.getElementById('winEnabled').checked,false);assert.equal(w.document.getElementById('enabled').checked,false);assert.equal(w.document.getElementById('lookback').value,'300');assert.equal(w.document.getElementById('maxAwards').value,'100');}finally{w.close()}
});

test('Dropso Connect excludes admins before entry and after promotion',async()=>{
 const f=await fixture();try{
  const {session,ingest,chat,db,admin}=f;
  await db.exec("reset role;insert into rewards_admins values('200');set role service_role");
  await ingest(snapshot(session,1));await chat();
  assert.equal((await db.query('select count(*) n from rewards_connect_chat')).rows[0].n,0);
  await db.exec('reset role;delete from rewards_admins;set role service_role');await chat();
  await db.exec("reset role;insert into rewards_admins values('200');set role service_role");
  await ingest(snapshot(session,2,2,{phase:'over',winner:'T'}));
  assert.equal((await admin('state')).session.awards,0);
  assert.equal((await db.query('select count(*) n from rewards_coin_transactions')).rows[0].n,0);
 }finally{await f.db.close()}
});

test('Connect OBS returns only recent awarded events with reward details and no internal identifiers',async()=>{
 const now=new Date().toISOString(),win=randomUUID(),coin=randomUUID(),session=randomUUID(),a=randomUUID(),b=randomUUID();const tables={
 rewards_connect_settings:[{enabled:true,config,broadcaster:'100'}],rewards_connect_sessions:[{id:session,last_seen:now,ended_at:null,broadcaster:'100'}],
 rewards_connect_awards:[{id:a,kind:'kill2',winner_name:'Alice',created_at:now,prize_name:'Test skin',win_id:win,coin_id:null,cost:10,session_id:session,status:'awarded'},{id:b,kind:'win',winner_name:'Bob',created_at:now,prize_name:'5 монет',win_id:null,coin_id:coin,cost:5,session_id:session,status:'awarded'},{id:randomUUID(),kind:'kill1',winner_name:'Ignored',created_at:now,session_id:session,status:'cooldown'},{id:randomUUID(),kind:'kill1',winner_name:'Old',created_at:new Date(Date.now()-60000).toISOString(),session_id:session,status:'awarded'}],
 rewards_wins:[{id:win,rewards_prizes:{image_url:'https://dropso.site/skin.webp'}}]};
 const db={from(name){let rows=tables[name].slice();const q={select(){return q},eq(k,v){rows=rows.filter(x=>x[k]===v);return q},is(k,v){return q.eq(k,v)},gte(k,v){rows=rows.filter(x=>x[k]>=v);return q},in(k,vs){rows=rows.filter(x=>vs.includes(x[k]));return q},order(){return q},limit(n){rows=rows.slice(0,n);return q},maybeSingle:async()=>({data:rows[0]||null,error:null}),then(resolve){return Promise.resolve({data:rows,error:null}).then(resolve)}};return q}};
 const app=express();installDropsoConnect(app,(_q,_r,n)=>n(),db);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port+'/api/public/connect/state';
 try{const response=await fetch(url),d=await response.json();assert.equal(d.visible,true);assert.equal(d.items.length,2);const skin=d.items.find(x=>x.id===a),money=d.items.find(x=>x.id===b);assert.equal(skin.image,'https://dropso.site/skin.webp');assert.equal(skin.prize,'Test skin');assert.equal(money.rewardType,'coins');assert.equal(money.prize,'5 монет');assert(!JSON.stringify(d).includes(win));assert(!JSON.stringify(d).includes(coin));tables.rewards_connect_sessions[0].last_seen=new Date(Date.now()-60000).toISOString();assert.equal((await(await fetch(url)).json()).visible,false);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('CS2 increments map.round on round over, then starts next round at same count',async()=>{
 const f=await fixture();try{const {session,ingest,chat,admin,db}=f;await admin('configure',{config:{...config,events:{...config.events,kill3:rule(true),kill4:rule(true),win:rule(true,'coins')}}});
 let seq=0;const at=Math.floor(Date.now()/1000)-15;const frame=(round,kills,phase,winner='',offset=0)=>snapshot(session,++seq,kills,{round,phase,winner,at:at+offset});
 await ingest(frame(0,0,'live','',0));await chat();await ingest(frame(0,2,'live','',1));await ingest(frame(0,3,'live','',2));assert.equal((await admin('state')).session.awards,0);
 await ingest(frame(1,3,'over','CT',3));let d=await admin('state');assert.equal(d.session.awards,2);assert.equal(d.session.kills,3);assert.equal(d.session.wins,1);
 await ingest(frame(1,3,'over','CT',4));assert.equal((await admin('state')).session.awards,2);
 await ingest(frame(1,0,'freezetime','',5));await ingest(frame(1,0,'live','',6));await chat();await ingest(frame(1,4,'live','',7));assert.equal((await admin('state')).session.awards,2);
 await ingest(frame(2,4,'over','',8));assert.equal((await admin('state')).session.awards,2);
 await ingest(frame(2,4,'over','T',9));d=await admin('state');assert.equal(d.session.awards,3);assert.equal(d.session.kills,7);assert.equal(d.session.wins,1);
 await ingest(frame(2,4,'live','',10));await ingest(frame(2,4,'over','T',11));d=await admin('state');assert.equal(d.session.awards,3);assert.deepEqual(d.history.map(x=>x.kind).sort(),['kill3','kill4','win']);assert.equal((await db.query('select count(*) n from rewards_coin_transactions')).rows[0].n,3);
 assert(d.session.event_state._round_trace.some(x=>x.finished));assert(d.session.event_state._round_trace.length<=12);
 }finally{await f.db.close()}
});

test('Connect ace uses the real shared shop catalog, preserves variant and budget, ignores disabled snapshots and unavailable stock',async()=>{
 const f=await fixture();try{const {db,session,ingest,chat,admin}=f;
 await db.query("update rewards_prizes set status='disabled'");
 const shop=randomUUID(),finite=randomUUID(),off=randomUUID(),variant=randomUUID();
 await db.query("insert into rewards_shop_items(id,name,image_url,price_coins,status,stock) values($1,'Catalog ACE','https://dropso.site/ace.webp',100,'available',null),($2,'Finite item',null,12,'available',1),($3,'Disabled item',null,12,'disabled',null)",[shop,finite,off]);
 await db.query("insert into rewards_shop_item_variants(id,shop_item_id,wear,variant_kind,price_coins,available) values($1,$2,'FT','normal',19,true),($3,$2,'FN','normal',12,false),($4,$2,'MW','normal',30,true)",[variant,shop,randomUUID(),randomUUID()]);
 await admin('configure',{config:{...config,budget:25,events:{...config.events,kill2:rule(),win:rule(),ace:rule(true,'skin',5,5,10,25)}}});
 let seq=0;await ingest(snapshot(session,++seq,0));await chat();await ingest(snapshot(session,++seq,5));await ingest(snapshot(session,++seq,5,{phase:'over',winner:'T'}));
 let d=await admin('state');assert.equal(d.session.awards,1);assert.equal(d.session.spent,19);assert.equal(d.history[0].kind,'ace');assert.equal(d.history[0].prize_name,'Catalog ACE · FT');
 const w=(await db.query("select w.item_wear,w.item_variant_kind,w.source_type,p.sell_price_coins,p.status,p.drop_shop_variant_id,p.image_url from rewards_wins w join rewards_prizes p on p.id=w.prize_id")).rows;
 assert.deepEqual(w,[{item_wear:'FT',item_variant_kind:'normal',source_type:'streamer',sell_price_coins:19,status:'disabled',drop_shop_variant_id:variant,image_url:'https://dropso.site/ace.webp'}]);
 await ingest(snapshot(session,++seq,5,{phase:'over',winner:'T'}));assert.equal((await admin('state')).session.awards,1);
 await ingest(snapshot(session,++seq,0,{round:1}));await chat();await ingest(snapshot(session,++seq,5,{round:1,phase:'over',winner:'T'}));d=await admin('state');assert.equal(d.session.awards,1);assert.equal(d.session.spent,19);assert.equal(d.history[0].status,'no_prize');
 assert.equal((await db.query('select count(*) n from rewards_wins')).rows[0].n,1);
 assert.equal((await db.query('select stock from rewards_shop_items where id=$1',[finite])).rows[0].stock,1);
 }finally{await f.db.close()}
});

test('Connect partner device keys and rewards are channel scoped and wallet funded; legacy owner behavior remains',async()=>{
 const f=await fixture();const {db,call,admin,key,session,ingest,chat}=f;try{
 await db.exec("reset role;create table public.rewards_streamer_live_profiles(broadcaster_id text primary key,status text not null);insert into public.rewards_streamer_live_profiles values('300','approved'),('400','pending');create table public.rewards_streamer_live_ledger(broadcaster_id text,amount bigint,kind text,request_id uuid,actor text);insert into public.rewards_streamer_live_ledger values('300',5,'topup',gen_random_uuid(),'owner');grant select,insert,update on public.rewards_streamer_live_profiles,public.rewards_streamer_live_ledger to service_role;insert into rewards_users(twitch_user_id,twitch_display_name) values('300','Partner');");
 const migration=await readFile(new URL('../supabase/migrations/20261124160000_partner_live_budget.sql',import.meta.url),'utf8'),start=migration.indexOf('create function public.rewards_partner_live_reserve('),end=migration.indexOf('grant execute on function public.rewards_partner_live_reserve(text,bigint,uuid,text) to service_role;');
 assert(start>=0&&end>start);await db.exec(migration.slice(start,end+'grant execute on function public.rewards_partner_live_reserve(text,bigint,uuid,text) to service_role;'.length));
 const patch=await readFile(new URL('../scripts/sql/connect-partner-device.sql',import.meta.url),'utf8');await db.exec(patch);await db.exec('set role service_role');
 const partner=(action,body={})=>call('rewards_connect_admin',['300',action,body]),pkey='b'.repeat(64),pc={...config,events:{...config.events,win:rule()}};
 assert.equal((await admin('state')).session.id,session);await assert.rejects(call('rewards_connect_admin',['400','state',{}]),/owner_required/);
 await partner('configure',{config:pc});await partner('device_key',{hash:pkey});assert.equal((await db.query("select device_authorized from rewards_connect_settings where broadcaster='300'")).rows[0].device_authorized,true);assert.equal((await db.query("select device_authorized from rewards_connect_settings where broadcaster='100'")).rows[0].device_authorized,false);
 const ps=(await call('rewards_connect_ingest',[pkey,'start',{version:'1.0.1'}])).session,push=b=>call('rewards_connect_ingest',[pkey,'snapshot',b]);
 await assert.rejects(push(snapshot(session,1)),/session_closed/);
 await push(snapshot(ps,1));await call('rewards_connect_chat_record',['300','300',new Date().toISOString()]);await push(snapshot(ps,2,2,{phase:'over',winner:'T'}));assert.equal((await partner('state')).history[0].status,'no_participants');
 await push(snapshot(ps,3,0,{round:1}));await call('rewards_connect_chat_record',['300','200',new Date().toISOString()]);await push(snapshot(ps,4,2,{round:1,phase:'over',winner:'T'}));await push(snapshot(ps,4,2,{round:1,phase:'over',winner:'T'}));assert.equal((await partner('state')).session.awards,1);assert.equal(Number((await db.query("select sum(amount) n from rewards_streamer_live_ledger where broadcaster_id='300'")).rows[0].n),0);
 await push(snapshot(ps,5,0,{round:2}));await call('rewards_connect_chat_record',['300','200',new Date().toISOString()]);await push(snapshot(ps,6,2,{round:2,phase:'over',winner:'T'}));assert.equal((await partner('state')).history[0].status,'insufficient_budget');assert.equal((await partner('state')).session.awards,1);
 await ingest(snapshot(session,1));await chat();await ingest(snapshot(session,2,2,{phase:'over',winner:'T'}));assert.equal((await admin('state')).session.awards,1);assert.equal((await db.query("select count(*) n from rewards_coin_transactions")).rows[0].n,2);
 await db.query("update rewards_connect_settings set key_expires=now()+interval '1 day' where broadcaster='300'");await push(snapshot(ps,7,0,{round:3}));assert.equal((await db.query("select key_expires>now()+interval '80 days' renewed from rewards_connect_settings where broadcaster='300'")).rows[0].renewed,true);
 await db.query("update rewards_streamer_live_profiles set status='pending' where broadcaster_id='300'");await assert.rejects(push(snapshot(ps,8,2,{round:3,phase:'over',winner:'T'})),/invalid_key/);await call('rewards_connect_device_revoke',[pkey]);await assert.rejects(call('rewards_connect_ingest',[pkey,'start',{version:'1.0.1'}]),/invalid_key/);await assert.rejects(call('rewards_connect_device_revoke',[key]),/invalid_key/);
 }finally{await db.close()}
});
