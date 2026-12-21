import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {installIrl} from '../src/irl.ts';
import {irlHtml,irlJs} from '../src/irl-ui.ts';
const user='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
test('IRL pizza: isolated event, receipts, chat, eligibility and old callbacks',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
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
 insert into rewards_streamer_live_profiles values('456','vinishk1na','approved'),('789','different','approved');
 insert into rewards_streamers values('123',true,true);
 insert into rewards_clan_chat_channels values('456',clock_timestamp(),null),('789',clock_timestamp(),null);
 insert into rewards_live_economy_channels values('456',true,clock_timestamp()),('789',true,clock_timestamp());

 create table rewards_irl_event(id boolean,ticket_rub integer,ticket_count integer);
 insert into rewards_irl_event values(true,100,1);`);
 const sql=await readFile(new URL('../supabase/migrations/20261221200000_vinishk1na_irl.sql',import.meta.url),'utf8');
 await db.exec(sql);await db.exec(sql);
 const one=async(s,args=[])=>(await db.query(s,args)).rows[0];
 const e=await one('select * from rewards_pizza_event');
 assert.equal(e.broadcaster,'456');assert.equal(e.starts_at.toISOString(),'2026-12-21T21:00:00.000Z');assert.equal(e.stream_at.toISOString(),'2027-01-09T12:00:00.000Z');
 await db.exec("update rewards_pizza_event set starts_at=now()-interval '1 day',ends_at=now()+interval '1 day';grant select on all tables in schema public to service_role;grant insert on legacy_calls to service_role;set role service_role");
 const send=async(ch,id)=>one("select rewards_live_economy_message($1,'777',$2,now())",[ch,id]);
 await send('789','wrong');await send('456','msg');await send('456','msg');
 const sample=t=>one("select rewards_live_economy_sample(now()-$1::interval,$2)",[t,JSON.stringify([{broadcaster:'456',live:true,viewers:['777']}])]);
 await sample('60 seconds');await sample('0 seconds');
 const row=()=>one('select * from rewards_pizza_ticket_rows()');
 assert.equal(Number((await row()).messages),1);assert.ok(Number((await row()).seconds)>=59);
 assert.equal(Number((await one('select count(*) n from legacy_calls')).n),5);
 const pay=ch=>one("select rewards_pizza_import($1,jsonb_build_array(jsonb_build_object('receipt','900','paid',now(),'amount',10000),jsonb_build_object('receipt','800','paid',now()-interval '2 days','amount',10000)))",[ch]);
 await pay('789');assert.equal(Number((await one('select rewards_pizza_paid_total() n')).n),0);
 await pay('456');await pay('456');assert.equal(Number((await one('select rewards_pizza_paid_total() n')).n),10000);
 assert.equal(Number((await row()).donation_tickets),0);
 await db.exec("update rewards_pizza_donations set user_id='"+user+"';update rewards_pizza_activity set seconds=3600,messages=150");
 assert.equal((await one('select rewards_pizza_stats() s')).s.total,3);
 await db.exec("update rewards_pizza_event set ends_at=now()-interval '1 second'");
 await send('456','late');assert.equal(Number((await row()).messages),150);
 await db.exec('reset role;set role anon');await assert.rejects(one('select rewards_pizza_stats()'),/permission denied/);
 }finally{await db.close()}
});
test('IRL public page, announcement, privacy and verified meters',async()=>{
 const app=express(),deny=(_q,r)=>r.sendStatus(401);
 installIrl(app,{},deny,deny,'123','https://example.test');
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{
 const get=path=>fetch('http://127.0.0.1:'+server.address().port+path);
 assert.equal(await (await get('/irl')).text(),irlHtml);
 assert.match(irlHtml,/<\/head><body class="irl-page">/);assert.match(irlHtml,/Ты решаешь, сколько я пройду/);assert.match(irlHtml,/<\/body>/);
 assert.match((await get('/irl/city-v1.webp')).headers.get('content-type'),/webp/);
 assert.match(irlHtml,/9 января 2027 в 15:00/);assert.match(irlHtml,/22 декабря 2026/);
 assert.ok(irlHtml.includes('https://www.donationalerts.com/r/vinishkina_1'));
 assert.ok(irlHtml.includes('https://www.twitch.tv/vinishk1na'));assert.ok(irlHtml.includes('Пицца'));
 assert.ok(irlJs.includes('Math.floor(d.amount/500)'));new Function(irlJs);
 assert.equal((await get('/api/irl/me')).status,401);assert.equal((await get('/admin/irl')).status,401);
 assert.match((await get('/irl/route.svg')).headers.get('content-type'),/svg/);
 }finally{server.close()}
});
