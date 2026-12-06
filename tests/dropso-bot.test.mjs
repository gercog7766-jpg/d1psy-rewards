import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {installDropsoBot,parseBotCommands} from '../src/dropso-bot.ts';
import {defaults,validateSettings,roleSet,violated,timerReady,fill} from '../src/dropso-bot-settings.ts';

test('settings preserve previous commands and timer, validate changes and require both timer conditions',()=>{
 const s=defaults({commands:{'!dropso':'site'},timer_text:'hello',timer_minutes:15});assert.equal(s.commands[0].name,'!dropso');assert.equal(s.timers[0].text,'hello');assert.deepEqual(validateSettings(s),s);const t={...s.timers[0],messages:20,liveOnly:true};assert.equal(timerReady(t,900000,19,true),false);assert.equal(timerReady(t,899999,20,true),false);assert.equal(timerReady(t,900000,20,false),false);assert.equal(timerReady(t,900000,20,true),true);s.commands.push({...s.commands[0]});assert.throws(()=>validateSettings(s));
});
test('moderation respects group and nickname exceptions and rules are disabled by default',()=>{
 const s=defaults({}),event={chatter_user_id:'22',chatter_user_login:'Viewer',badges:[],message:{text:'LOUD LOUD LOUD'}},roles=roleSet(event,'11');assert.equal(violated(s,event,roles,[],0),null);s.moderation.rules.caps.enabled=true;assert.equal(violated(s,event,roles,[],0),'caps');s.moderation.rules.caps.users=['viewer'];assert.equal(violated(s,event,roles,[],0),null);s.moderation.rules.caps.users=[];event.badges=[{set_id:'vip'}];assert.equal(violated(s,event,roleSet(event,'11'),[],0),null);assert.equal(fill(s.alerts.follow.text,{user:'test'}),'💜 Спасибо за фоллоу, @test! Загляни на dropso.site, там много интересного!');
});

test('commands accept normalized Cyrillic names and reject malformed input',()=>{
 assert.equal(parseBotCommands({'!БОСС':'  привет {user}  '})['!босс'],'привет {user}');
 assert.throws(()=>parseBotCommands({'!a':'a','!A':'b'}));assert.throws(()=>parseBotCommands({'a':'b'}));
});
test('bot tables are private, persistent and deduplicate entries',async()=>{
 const db=new PGlite();try{await db.exec('create role anon; create role authenticated; create role service_role;');await db.exec(await readFile(new URL('../supabase/migrations/20261206150000_dropso_bot.sql',import.meta.url),'utf8'));await db.exec(await readFile(new URL('../supabase/migrations/20261206160000_dropso_bot_settings.sql',import.meta.url),'utf8'));assert.equal((await db.query('select settings from rewards_dropso_bot')).rows[0].settings,null);assert.equal((await db.query("select has_table_privilege('authenticated','rewards_dropso_bot_alert_receipts','INSERT') as allowed")).rows[0].allowed,false);const {rows}=await db.query("select enabled, has_table_privilege('anon','rewards_dropso_bot','SELECT') as anon_read from rewards_dropso_bot");assert.equal(rows[0].enabled,false);assert.equal(rows[0].anon_read,false);await db.exec("insert into rewards_dropso_bot_entries(round_id,actor,login) values ('11111111-1111-1111-1111-111111111111','22','viewer') on conflict do nothing; insert into rewards_dropso_bot_entries(round_id,actor,login) values ('11111111-1111-1111-1111-111111111111','22','viewer') on conflict do nothing;");assert.equal((await db.query('select count(*)::int as n from rewards_dropso_bot_entries')).rows[0].n,1)}finally{await db.close()}
});
test('bot admin and OAuth require owner and state',async()=>{
 const app=express();app.use(express.json());const auth=(q,r,n)=>{r.locals.session={twitchUserId:q.get('x-actor')||'22'};n()};installDropsoBot(app,{},auth,{origin:'https://test.local',clientId:'client',clientSecret:'secret',key:'key',broadcaster:'11'});const server=app.listen(0);try{const base='http://127.0.0.1:'+server.address().port;assert.equal((await fetch(base+'/admin/dropso-bot')).status,403);assert.equal((await fetch(base+'/auth/twitch/dropso-bot/callback?state=bad&code=x',{headers:{'x-actor':'11'}})).status,400);const r=await fetch(base+'/auth/twitch/dropso-bot',{headers:{'x-actor':'11'},redirect:'manual'});assert.equal(r.status,302);const url=new URL(r.headers.get('location'));assert.ok(url.searchParams.get('scope').includes('user:write:chat'));assert.ok(url.searchParams.get('scope').includes('moderator:read:followers'));assert.equal(url.searchParams.get('redirect_uri'),'https://test.local/auth/twitch/dropso-bot/callback');assert.equal((await fetch(base+'/api/admin/dropso-bot',{method:'POST',headers:{'x-actor':'11','Content-Type':'application/json',Origin:'https://wrong.local'},body:'{}'})).status,403)}finally{server.close()}
});
