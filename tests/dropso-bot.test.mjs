import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {installDropsoBot,parseBotCommands} from '../src/dropso-bot.ts';

test('commands accept normalized Cyrillic names and reject malformed input',()=>{
 assert.equal(parseBotCommands({'!БОСС':'  привет {user}  '})['!босс'],'привет {user}');
 assert.throws(()=>parseBotCommands({'!a':'a','!A':'b'}));assert.throws(()=>parseBotCommands({'a':'b'}));
});
test('bot tables are private, persistent and deduplicate entries',async()=>{
 const db=new PGlite();try{await db.exec('create role anon; create role authenticated; create role service_role;');await db.exec(await readFile(new URL('../supabase/migrations/20261206150000_dropso_bot.sql',import.meta.url),'utf8'));const {rows}=await db.query("select enabled, has_table_privilege('anon','rewards_dropso_bot','SELECT') as anon_read from rewards_dropso_bot");assert.equal(rows[0].enabled,false);assert.equal(rows[0].anon_read,false);await db.exec("insert into rewards_dropso_bot_entries(round_id,actor,login) values ('11111111-1111-1111-1111-111111111111','22','viewer') on conflict do nothing; insert into rewards_dropso_bot_entries(round_id,actor,login) values ('11111111-1111-1111-1111-111111111111','22','viewer') on conflict do nothing;");assert.equal((await db.query('select count(*)::int as n from rewards_dropso_bot_entries')).rows[0].n,1)}finally{await db.close()}
});
test('bot admin and OAuth require owner and state',async()=>{
 const app=express();app.use(express.json());const auth=(q,r,n)=>{r.locals.session={twitchUserId:q.get('x-actor')||'22'};n()};installDropsoBot(app,{},auth,{origin:'https://test.local',clientId:'client',clientSecret:'secret',key:'key',broadcaster:'11'});const server=app.listen(0);try{const base='http://127.0.0.1:'+server.address().port;assert.equal((await fetch(base+'/admin/dropso-bot')).status,403);assert.equal((await fetch(base+'/auth/twitch/dropso-bot/callback?state=bad&code=x',{headers:{'x-actor':'11'}})).status,400);const r=await fetch(base+'/auth/twitch/dropso-bot',{headers:{'x-actor':'11'},redirect:'manual'});assert.equal(r.status,302);const url=new URL(r.headers.get('location'));assert.equal(url.searchParams.get('scope'),'user:write:chat');assert.equal(url.searchParams.get('redirect_uri'),'https://test.local/auth/twitch/dropso-bot/callback');assert.equal((await fetch(base+'/api/admin/dropso-bot',{method:'POST',headers:{'x-actor':'11','Content-Type':'application/json',Origin:'https://wrong.local'},body:'{}'})).status,403)}finally{server.close()}
});
