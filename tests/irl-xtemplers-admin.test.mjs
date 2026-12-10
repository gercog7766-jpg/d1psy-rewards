import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
import express from 'express';
import {installIrlAdmin,irlStartsAt} from '../src/irl-event-admin.ts';
import {irlAdminHtml,irlAdminJs} from '../src/irl-event-admin-ui.ts';

const user='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',streamer='20000000-0000-4000-8000-000000000001',receipt1='30000000-0000-4000-8000-000000000001',receipt2='30000000-0000-4000-8000-000000000002',receipt3='30000000-0000-4000-8000-000000000003';
test('IRL is isolated, starts disabled, accepts only the configured channel/time, deduplicates messages and manually confirmed paid receipts',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table rewards_users(id uuid primary key,twitch_user_id text,twitch_login text,banned boolean default false,participation_restricted boolean default false);
 create table rewards_streamer_live_profiles(broadcaster_id text primary key,login text,status text);
 create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean);
 create table rewards_clan_chat_channels(broadcaster text,authorized_at timestamptz,last_error text);
 create table rewards_live_economy_channels(broadcaster text,live boolean,observed_at timestamptz);
 create table rewards_partner_donli_credentials(broadcaster_id text primary key,streamer_id uuid);
 create table legacy_calls(kind text);
 create function rewards_live_economy_sample(timestamptz,jsonb) returns void language sql as $$insert into public.legacy_calls values('sample')$$;
 create function rewards_live_economy_message(text,text,text,timestamptz) returns void language sql as $$insert into public.legacy_calls values('message')$$;
 insert into rewards_users values('${user}','777','viewer',false,false),('${other}','888','other',false,false);
 insert into rewards_streamer_live_profiles values('456','xtemplers','approved'),('789','different','approved');
 insert into rewards_streamers values('123',true,true);
 insert into rewards_clan_chat_channels values('456',clock_timestamp(),null),('789',clock_timestamp(),null);
 insert into rewards_live_economy_channels values('456',true,clock_timestamp()),('789',true,clock_timestamp());
 insert into rewards_partner_donli_credentials values('456','${streamer}');`);
 const realSql=await readFile(new URL('../scripts/sql/irl-xtemplers-admin.sql',import.meta.url),'utf8');
 // Shift only the literal fixed start in this disposable database to exercise a live event.
 const now=Date.now(),start=new Date(now-7200000).toISOString(),end=new Date(now+7200000).toISOString();
 assert.match(realSql,/2026-12-25T11:00:00Z/);
 await db.exec(realSql.replaceAll('2026-12-25T11:00:00Z',start));
 const q=(s,p=[])=>db.query(s,p);
 const snapshot=async()=> (await q('select * from rewards_irl_ticket_rows()')).rows;
 assert.equal((await q('select enabled from rewards_irl_event')).rows[0].enabled,false);
 await q("select rewards_live_economy_message('456','777','disabled',clock_timestamp())");
 assert.equal((await snapshot()).length,0);
 const config=await q("select rewards_irl_configure(0,$1,true,100,5,'[null,null,null]'::jsonb) v",[end]);
 assert.equal(config.rows[0].v.broadcaster,'456');
 await assert.rejects(q("select rewards_irl_configure(0,$1,true,100,5,'[null,null,null]'::jsonb)",[end]),/stale_revision/);
 const sample=JSON.stringify([{broadcaster:'456',live:true,viewers:['777']},{broadcaster:'789',live:true,viewers:['888']}]);
 const a=new Date(Date.now()-60000).toISOString(),b=new Date(Date.parse(a)+60000).toISOString();
 await q('select rewards_live_economy_sample($1,$2)',[a,sample]);await q('select rewards_live_economy_sample($1,$2)',[b,sample]);await q('select rewards_live_economy_sample($1,$2)',[b,sample]);
 await q("select rewards_live_economy_message('789','888','wrong',clock_timestamp())");
 await q("select rewards_live_economy_message('456','777','once',clock_timestamp())");await q("select rewards_live_economy_message('456','777','once',clock_timestamp())");
 let rows=await snapshot();assert.equal(rows.length,1);assert.equal(Number(rows[0].seconds),60);assert.equal(Number(rows[0].messages),1);assert.equal(rows[0].login,'viewer');
 await q("update rewards_irl_activity set seconds=3599,messages=149 where user_id=$1",[user]);
 rows=await snapshot();assert.equal(Number(rows[0].watch_tickets),0);assert.equal(Number(rows[0].chat_tickets),0);
 await q("update rewards_irl_activity set seconds=3600,messages=150 where user_id=$1",[user]);
 const paidAt=new Date(Date.now()-10000).toISOString(),receipts=[{event_id:receipt1,streamer_id:streamer,donor:'One',amount_kopecks:6000,paid_at:paidAt},{event_id:receipt2,streamer_id:streamer,donor:'Two',amount_kopecks:4000,paid_at:paidAt},{event_id:receipt3,streamer_id:streamer,donor:'Rejected',amount_kopecks:10000,paid_at:paidAt}];
 const imp=()=>q('select rewards_irl_import(1,$1,$2) n',[streamer,JSON.stringify(receipts)]);
 await assert.rejects(q('select rewards_irl_import(1,$1,$2)',[other,JSON.stringify(receipts)]),/donli_wrong_profile/);
 await assert.rejects(q('select rewards_irl_import(1,$1,$2)',[streamer,JSON.stringify([{...receipts[0],paid_at:new Date(Date.parse(start)-1).toISOString()}])]),/invalid_receipts/);
 assert.equal((await imp()).rows[0].n,3);assert.equal((await imp()).rows[0].n,0);
 rows=await snapshot();assert.equal(Number(rows[0].watch_tickets),1);assert.equal(Number(rows[0].chat_tickets),1);assert.equal(Number(rows[0].donation_tickets),0);
 await assert.rejects(q("select rewards_irl_review($1,'789','confirm','viewer')",[receipt1]),/owner_required/);
 await q("select rewards_irl_review($1,'123','confirm','viewer')",[receipt1]);assert.equal(Number((await snapshot())[0].donation_tickets),0);
 await q("select rewards_irl_review($1,'123','confirm','viewer')",[receipt2]);assert.equal(Number((await snapshot())[0].donation_tickets),5);
 await q("select rewards_irl_review($1,'123','reject',null)",[receipt3]);assert.equal(Number((await snapshot())[0].donation_tickets),5);
 await assert.rejects(q("select rewards_irl_review($1,'123','confirm','other')",[receipt1]),/donation_not_pending/);
 assert.equal(Number((await q('select rewards_irl_paid_total() n')).rows[0].n),20000);
 await assert.rejects(q("select rewards_irl_configure(1,$1,true,100,6,'[null,null,null]'::jsonb)",[end]),/irl_event_locked/);
 await q("select rewards_irl_configure(1,$1,false,100,5,'[null,null,null]'::jsonb)",[end]);
 await q("select rewards_live_economy_message('456','777','after-disable',clock_timestamp())");assert.equal(Number((await snapshot())[0].messages),150);
 assert.equal((await q('select count(*) n from legacy_calls')).rows[0].n,8);
 await db.exec('set role anon');await assert.rejects(q('select * from rewards_irl_donations'),/permission denied/);await assert.rejects(q('select * from rewards_irl_ticket_rows()'),/permission denied/);await db.exec('reset role');
 await q('update rewards_irl_event set enabled=true where id');
 const migration=await readFile(new URL('../supabase/migrations/20261210220000_irl_collection_start.sql',import.meta.url),'utf8');
 await db.exec(migration);
 const event=(await q('select starts_at,collection_starts_at,ticket_rub,ticket_count,revision from rewards_irl_event')).rows[0];
 assert.equal(+new Date(event.starts_at),+new Date(start));
 assert.equal(event.ticket_rub,100);
 assert.equal(event.ticket_count,1);
 await q("select rewards_live_economy_message('456','777','before-collection',$1)",[paidAt]);
 await q("select rewards_live_economy_message('456','777','during-collection',clock_timestamp())");
 assert.equal(Number((await snapshot())[0].messages),151);
 await db.exec(migration);
 const repeated=(await q('select collection_starts_at,revision from rewards_irl_event')).rows[0];
 assert.equal(+new Date(repeated.collection_starts_at),+new Date(event.collection_starts_at));
 assert.equal(repeated.revision,event.revision);
 }finally{await db.close()}
});

test('owner-only admin displays corrected date, fixed links, three editable prizes and no progress donation panel',async()=>{
 assert.equal(irlStartsAt,'2026-12-25T11:00:00Z');
 new Function(irlAdminJs);
 const dom=new JSDOM(irlAdminHtml);try{const d=dom.window.document;assert.match(d.querySelector('.meta').textContent,/25 декабря/);assert.doesNotMatch(d.querySelector('.meta').textContent,/января/);assert.equal(d.querySelector('.middle .donation'),null);assert.equal(d.querySelector('.cta-line a').href,'https://www.twitch.tv/xtemplers');assert.equal(d.querySelector('.support a').href,'https://donli.gg/d/xtemplers');assert.equal(d.querySelectorAll('.prizes .prize').length,3);assert.equal(d.querySelector('#irlSlot').options.length,3);assert.equal(d.querySelector('#irlCount').value,'0');assert(d.querySelector('#irlSettings').disabled);assert.match(d.querySelector('.rules').textContent,/150 сообщений/);assert.doesNotMatch(d.querySelector('.rules').textContent,/5 билетов/)}finally{dom.window.close()}
 const app=express();app.use(express.json());const auth=(q,r,n)=>{const a=q.get('x-user');if(!a)return r.sendStatus(401);r.locals.session={twitchUserId:a};n()};
 installIrlAdmin(app,{},auth,{ownerId:'123',origin:'https://dropso.test',encryptionKey:''});
 app.get('/admin',auth,(_q,r)=>r.send('<html><div class="tabs"></div></html>'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 try{for(const path of ['/admin/irl','/admin/irl/preview','/admin/irl/event.js','/api/admin/irl/event','/api/admin/irl/event/tickets','/api/admin/irl/event/donations']){assert.equal((await fetch(base+path)).status,401);assert.equal((await fetch(base+path,{headers:{'x-user':'456'}})).status,403)}
 assert.match(await(await fetch(base+'/admin',{headers:{'x-user':'123'}})).text(),/href="\/admin\/irl"/);assert.doesNotMatch(await(await fetch(base+'/admin',{headers:{'x-user':'456'}})).text(),/irlAdminNav/);const res=await fetch(base+'/admin/irl/preview',{headers:{'x-user':'123'}});assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);assert.match(res.headers.get('x-robots-tag'),/noindex/);
 for(const path of ['/irl','/irl/chat-control','/api/irl','/api/admin/irl/publish','/api/admin/irl/start'])assert.equal((await fetch(base+path,{headers:{'x-user':'123'}})).status,404);
 assert.equal((await fetch(base+'/api/admin/irl/event',{method:'POST',headers:{'x-user':'123','content-type':'application/json',origin:'https://evil.test'},body:'{}'})).status,403);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('closed IRL editor works before Donli connection and saves a chosen prize',async()=>{
 const dom=new JSDOM(irlAdminHtml,{url:'https://dropso.site/admin/irl',runScripts:'outside-only'}),w=dom.window,d=w.document;const prize={item_id:user,variant_id:null,name:'Test skin',image_url:'https://example.test/skin.png',price:42,wear:'FN',kind:'normal'};let state={revision:0,ends_at:null,enabled:false,ticket_rub:100,ticket_count:0,prizes:[null,null,null]},posted;
 try{
 w.fetch=async(path,opts)=>{if(path.startsWith('/api/admin/winterfest/prizes'))return {ok:true,json:async()=>({items:[prize],hasMore:false})};
 if(path.includes('/donations'))return {ok:true,json:async()=>({rows:[],amountKopecks:0})};
 if(path.includes('/tickets'))return {ok:true,json:async()=>({rows:[],total:0,participants:0,tasks:0})};
 if(opts?.method==='POST'){posted=JSON.parse(opts.body);state={...state,revision:1,ends_at:posted.endsAt,ticket_rub:posted.ticketRub,ticket_count:posted.ticketCount,prizes:[prize,null,null]};return {ok:true,json:async()=>({event:state})}}
 return {ok:true,json:async()=>({event:state,approved:true,connected:false,chatReady:false})}};
 w.eval(irlAdminJs);await new Promise(r=>setTimeout(r,25));
 assert.equal(d.querySelector('#irlSettings').disabled,false);
 assert.equal(d.querySelector('#irlSavePrizes').disabled,false);
 d.querySelector('#irlEnd').value='2026-12-25T18:00';d.querySelector('#irlCount').value='2';
 d.querySelector('#irlFind').click();await new Promise(r=>setTimeout(r,25));d.querySelector('#irlCatalog button').click();
 d.querySelector('#irlSavePrizes').click();await new Promise(r=>setTimeout(r,25));
 assert.equal(posted.endsAt,'2026-12-25T15:00:00.000Z');assert.equal(posted.ticketCount,2);assert.deepEqual(posted.prizes,[{item_id:user,variant_id:null},null,null]);assert.equal(posted.enabled,false);
 assert.match(d.querySelector('.prizes .prize').textContent,/Test skin/);assert.match(d.querySelector('#irlAdminStatus').textContent,/сохранены/);
 }finally{w.close()}
});
