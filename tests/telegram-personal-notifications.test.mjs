import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createRelay} from '../scripts/telegram-relay.mjs';
import {wantedNoticeMilestone,installTelegramPersonalNotifications} from '../src/telegram-personal-notifications.ts';
import express from 'express';

test('private opt-in notifications deduplicate, baseline tickets, lease delivery and preserve eligibility',async()=>{
 const db=new PGlite(),uid=randomUUID(),other=randomUUID(),prize=randomUUID(),win=randomUUID(),boss=randomUUID();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key,banned boolean default false,participation_restricted boolean default false);
 create table rewards_bonus_telegram_links(user_id uuid primary key references rewards_users,telegram_id text unique);
 create table rewards_prizes(id uuid primary key,name text);
 create table rewards_wins(id uuid primary key,user_id uuid,prize_id uuid,round_id uuid,source_type text,won_at timestamptz);
 create table rewards_boss_runs(id uuid primary key,status text,hidden boolean);
 create table rewards_boss_cooldowns(run_id uuid,user_id uuid,remaining_seconds bigint,last_attack_at timestamptz);
 create function rewards_boss_presence_eligible(uuid) returns boolean language sql as 'select true';
 grant select,insert,update on all tables in schema public to service_role;`);
 await db.query('insert into rewards_users(id) values($1),($2)',[uid,other]);await db.query("insert into rewards_bonus_telegram_links values($1,'123'),($2,'456')",[uid,other]);await db.query("insert into rewards_prizes values($1,'Skin')",[prize]);
 const sql=await readFile(new URL('../supabase/migrations/20261207180000_telegram_personal_notifications.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 const fn=async(name,args=[])=>{const r=await db.query('select '+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') d',args);return r.rows[0].d};
 const observe=(kind,key,value,baseline=false)=>fn('rewards_tg_notice_observe',[uid,kind,key,value,'Notice','/winterfest',baseline]);
 await db.exec('set role service_role');
 assert.equal((await fn('rewards_tg_notice_settings',['999'])).linked,false);
 assert.deepEqual((await fn('rewards_tg_notice_settings',['123'])).enabled,{});
 assert.equal(await observe('winterfest','2026',3,true),false);
 await db.query("insert into rewards_wins values($1,$2,$3,null,'streamer',now()-interval '1 day')",[randomUUID(),uid,prize]);
 for(const k of ['skin','winterfest','boss','wanted'])await fn('rewards_tg_notice_settings',['123',k,true]);
 assert.equal(await observe('winterfest','2026',3,true),false);
 assert.equal(await observe('winterfest','2026',4,true),true);assert.equal(await observe('winterfest','2026',4,true),false);assert.equal(await observe('winterfest','2026',2,true),false);
 assert.equal(await observe('wanted','contract:new',1),true);assert.equal(await observe('wanted','contract:new',1),false);
 assert.equal(await observe('wanted','contract:progress',0,true),false);assert.equal(await observe('wanted','contract:progress',50,true),true);
 await db.query("insert into rewards_wins values($1,$2,$3,null,'streamer',now())",[win,uid,prize]);
 await db.query("insert into rewards_wins values($1,$2,$3,null,'shop',now())",[randomUUID(),uid,prize]);
 await db.query("insert into rewards_wins values($1,$2,$3,null,'streamer',now())",[randomUUID(),other,prize]);
 await fn('rewards_tg_notice_collect_skins');await fn('rewards_tg_notice_collect_skins');
 const stamp='2026-12-07T10:00:00Z';await db.query("insert into rewards_boss_runs values($1,'active',false)",[boss]);await db.query('insert into rewards_boss_cooldowns values($1,$2,0,$3)',[boss,uid,stamp]);
 assert.equal(await observe('boss',boss+':'+Math.floor(Date.parse(stamp)/1000),1),true);
 let items=(await db.query('select * from rewards_tg_notice_claim()')).rows;assert.equal(items.length,5);assert(items.every(i=>i.telegram_id==='123'));
 assert.equal((await db.query('select * from rewards_tg_notice_claim()')).rows.length,0);
 const first=items[0];assert.equal(await fn('rewards_tg_notice_ack',[first.id,randomUUID(),'sent']),false);assert.equal(await fn('rewards_tg_notice_ack',[first.id,first.lease,'sent']),true);
 await fn('rewards_tg_notice_settings',['123','wanted',false]);assert.equal((await db.query("select count(*)::int n from rewards_tg_notice_outbox where kind='wanted' and finished_at is null")).rows[0].n,0);
 assert.equal(await observe('wanted','another',1),false);
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from rewards_tg_notice_outbox'),/permission denied/);await assert.rejects(db.query('select * from rewards_tg_notice_claim()'),/permission denied/);
 }finally{await db.close()}
});
test('Most Wanted milestones are bounded and based on real tasks',()=>{
 const t=[{id:'watch',target:100},{id:'chat',target:100}];assert.equal(wantedNoticeMilestone(t,{}),0);assert.equal(wantedNoticeMilestone(t,{watch:50}),25);assert.equal(wantedNoticeMilestone(t,{watch:999,chat:50}),75);assert.equal(wantedNoticeMilestone(t,{watch:100,chat:100}),100);
});
test('relay requires the shared secret; callback changes only the private linked chat',async()=>{
 const secret='a'.repeat(40),old=process.env.BONUS_TELEGRAM_RELAY_SECRET;process.env.BONUS_TELEGRAM_RELAY_SECRET=secret;
 const calls=[],app=express();app.use(express.json());const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{linked:true,enabled:{boss:'now'}},error:null}}};installTelegramPersonalNotifications(app,db,async()=>({rows:[]}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 try{const base='http://127.0.0.1:'+server.address().port+'/api/telegram/notifications/relay';const post=(body,s='')=>fetch(base,{method:'POST',headers:{'Content-Type':'application/json','X-Dropso-Relay-Secret':s},body:JSON.stringify(body)});
 assert.equal((await post({action:'settings',telegramId:'123'})).status,403);assert.equal(calls.length,0);assert.equal((await post({action:'set',telegramId:'123',kind:'boss',enabled:true,userId:randomUUID()},secret)).status,400);assert.equal((await post({action:'set',telegramId:'123',kind:'boss',enabled:true},secret)).status,200);assert.equal(calls[0].args.p_telegram,'123');
 }finally{if(old===undefined)delete process.env.BONUS_TELEGRAM_RELAY_SECRET;else process.env.BONUS_TELEGRAM_RELAY_SECRET=old;server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('Telegram menu preserves payments and delivers claimed notices with acknowledgement',async()=>{
 const calls=[],id=randomUUID(),lease=randomUUID(),enabled={};
 const relay=createRelay({token:'123:abc',webhookSecret:'a'.repeat(40),relaySecret:'b'.repeat(40),webhookUrl:'https://test.onrender.com/telegram-webhook',fetcher:async(url,opts)=>{
 const body=JSON.parse(opts.body);calls.push({url,body});
 if(url.includes('/api/telegram/notifications/relay')){
  if(body.action==='set')enabled[body.kind]=body.enabled?'now':undefined;
  return {ok:true,json:async()=>body.action==='collect'?{ok:true,items:[{id,lease,telegram_id:'123',message:'Notice',path:'/bosses'}]}:{ok:true,linked:true,enabled}};
 }
 return {ok:true,json:async()=>({ok:true,result:{}})};
 }});
 const m={chat:{type:'private',id:123},from:{id:123},text:'/start'};await relay.process({message:m});assert(calls.at(-1).body.reply_markup.keyboard.flat().some(x=>x.text==='🔔 Уведомления'));
 await relay.process({message:{...m,text:'🔔 Уведомления'}});assert.equal(calls.at(-1).body.reply_markup.inline_keyboard.length,5);assert(calls.at(-1).body.text.includes('DROPSO\n\nВыбери'));assert(!calls.at(-1).body.text.includes('\\n'));assert(calls.at(-1).body.reply_markup.inline_keyboard.flat().some(x=>x.callback_data==='notice:all:1'));
 await relay.process({callback_query:{id:'cb',from:{id:456},message:{chat:m.chat,message_id:42},data:'notice:boss:1'}});assert(!calls.some(x=>x.body.action==='set'));
 await relay.process({callback_query:{id:'cb',from:m.from,message:{chat:m.chat,message_id:42},data:'notice:boss:1'}});assert(calls.some(x=>x.body.action==='set'&&x.body.telegramId==='123'&&x.body.enabled===true));
 assert(calls.at(-1).url.endsWith('/editMessageReplyMarkup'));assert.equal(calls.at(-1).body.message_id,42);assert(calls.at(-1).body.reply_markup.inline_keyboard.flat().some(x=>x.callback_data==='notice:boss:0'));
 const sentBefore=calls.filter(x=>x.url.endsWith('/sendMessage')).length;
 const click=data=>relay.process({callback_query:{id:'cb',from:m.from,message:{chat:m.chat,message_id:42},data}});
 await click('notice:all:1');assert(['skin','winterfest','boss','wanted'].every(k=>enabled[k]));assert.equal(calls.at(-1).body.reply_markup.inline_keyboard.length,5);assert(calls.at(-1).body.reply_markup.inline_keyboard.flat().some(x=>x.callback_data==='notice:all:0'));
 assert.equal(calls.filter(x=>x.body.action==='set'&&x.body.kind==='boss'&&x.body.enabled===true).length,1);
 await click('notice:all:0');assert(Object.values(enabled).every(x=>!x));assert(calls.at(-1).body.reply_markup.inline_keyboard.flat().some(x=>x.callback_data==='notice:all:1'));
 await Promise.all([click('notice:skin:1'),click('notice:wanted:1')]);assert(enabled.skin&&enabled.wanted);assert.equal(calls.filter(x=>x.url.endsWith('/sendMessage')).length,sentBefore);

 await relay.pollNotices();assert(calls.some(x=>x.url.endsWith('/sendMessage')&&x.body.text==='Notice'&&x.body.chat_id===123));assert(calls.some(x=>x.body.action==='ack'&&x.body.id===id&&x.body.lease===lease&&x.body.result==='sent'));
});

test('reward notifications allow only requested sources and never replay previous grants',async()=>{
 const db=new PGlite(),uid=randomUUID(),other=randomUUID(),prize=randomUUID();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key,banned boolean default false,participation_restricted boolean default false);
 create table rewards_bonus_telegram_links(user_id uuid primary key references rewards_users,telegram_id text unique);
 create table rewards_prizes(id uuid primary key,name text);
 create table rewards_wins(id uuid primary key,user_id uuid,prize_id uuid,round_id uuid,source_type text,won_at timestamptz);
 create table rewards_coin_transactions(id uuid primary key,user_id uuid,amount int,transaction_type text,note text,created_at timestamptz);
 create table rewards_connect_awards(id uuid primary key,win_id uuid,coin_id uuid,winner uuid,kind text,status text);
 create table rewards_admin_shop_grants(win_id uuid,user_id uuid);
 create table rewards_boss_runs(id uuid primary key,status text,hidden boolean);
 create table rewards_boss_cooldowns(run_id uuid,user_id uuid,remaining_seconds bigint,last_attack_at timestamptz);
 create function rewards_boss_presence_eligible(uuid) returns boolean language sql as 'select true';
 grant select,insert,update on all tables in schema public to service_role;`);
 await db.query('insert into rewards_users(id) values($1),($2)',[uid,other]);await db.query("insert into rewards_bonus_telegram_links values($1,'123'),($2,'456')",[uid,other]);await db.query("insert into rewards_prizes values($1,'Skin')",[prize]);
 await db.exec(await readFile(new URL('../supabase/migrations/20261207180000_telegram_personal_notifications.sql',import.meta.url),'utf8'));
 await db.query("select rewards_tg_notice_settings('123','skin',true)");
 const skin=async(source,round=null,user=uid,old=false)=>{const id=randomUUID();await db.query("insert into rewards_wins values($1,$2,$3,$4,$5,now()-case when $6::boolean then interval '1 minute' else interval '0' end)",[id,user,prize,round,source,old]);return id};
 const coin=async(note,amount=5,type='adjustment',user=uid,old=false)=>{const id=randomUUID();await db.query("insert into rewards_coin_transactions values($1,$2,$3,$4,$5,now()-case when $6::boolean then interval '1 minute' else interval '0' end)",[id,user,amount,type,note,old]);return id};
 const receipt=async(w,c,kind,status='awarded',user=uid)=>db.query('insert into rewards_connect_awards values($1,$2,$3,$4,$5,$6)',[randomUUID(),w,c,user,kind,status]);
 const oldGrant=await skin(null);await db.query('insert into rewards_admin_shop_grants values($1,$2)',[oldGrant,uid]);const oldCoin=await coin('Начисление администратором');const previouslySent=await skin('streamer');await db.query("select rewards_tg_notice_collect_skins()");await db.query("update rewards_tg_notice_outbox set finished_at=now()");
 const migration=await readFile(new URL('../supabase/migrations/20261207193000_telegram_reward_notice_scope.sql',import.meta.url),'utf8');await db.exec(migration);await db.exec(migration);
 await db.exec('set role service_role');
 const ordinary=await skin(null,randomUUID()),wanted=await skin('most_wanted'),kill=await skin('streamer'),win=await skin('streamer'),gift=await skin(null);
 await receipt(kill,null,'kill3');await receipt(win,null,'win');await db.query('insert into rewards_admin_shop_grants values($1,$2)',[gift,uid]);
 const chat=await coin('LIVE REWARDS · чат · 123'),winCoin=await coin('Dropso Connect · win · session'),admin=await coin('Начисление администратором',10);await receipt(null,winCoin,'win');
 for(const src of ['upgrade','contract','shop','market','promo_upgrade'])await skin(src);
 await skin('streamer',null,other);await coin('Начисление администратором',-5);await coin('Списание администратором',5);await coin('LIVE REWARDS · эфир · 123');await coin('LIVE STREAK · 3');await coin('Начисление администратором',5,'shop_purchase');await coin('LIVE REWARDS · чат · 123',5,'adjustment',other);
 const killCoin=await coin('Dropso Connect · kill2 · session');await receipt(null,killCoin,'kill2');const failedCoin=await coin('Dropso Connect · win · session');await receipt(null,failedCoin,'win','cooldown');await coin('Начисление администратором',5,'adjustment',uid,true);
 await db.query('select rewards_tg_notice_collect_skins()');await db.query('select rewards_tg_notice_collect_skins()');
 const rows=(await db.query('select event_key,message from rewards_tg_notice_outbox where finished_at is null order by event_key')).rows;
 assert.deepEqual(rows.map(x=>x.event_key).sort(),[ordinary,wanted,kill,win,gift,'coin:'+chat,'coin:'+winCoin,'coin:'+admin].sort());
 const msg=key=>rows.find(x=>x.event_key===key).message;
 assert(msg(kill).includes('3 убийства'));assert(msg(win).includes('победа в раунде'));assert(msg(wanted).includes('MOST WANTED'));assert(msg(gift).includes('администратором'));assert(msg('coin:'+chat).includes('чате'));assert(msg('coin:'+admin).includes('10 монет'));
 assert(!rows.some(x=>x.event_key===oldGrant||x.event_key==='coin:'+oldCoin||x.event_key===previouslySent));
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select rewards_tg_notice_collect_skins()'),/permission denied/);
 }finally{await db.close()}
});
