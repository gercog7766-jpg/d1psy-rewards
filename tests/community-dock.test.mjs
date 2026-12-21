import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
test('community: boundaries, persistence, authorization, roles, private legacy messages and public retention',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text,twitch_login text,twitch_display_name text,twitch_avatar_url text,banned boolean default false,participation_restricted boolean default false);
 create table rewards_admins(twitch_user_id text);
 create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean);
 create table rewards_messages(id bigserial,sender_id uuid,recipient_id uuid,read_at timestamptz,body text,created_at timestamptz default now());
 create function rewards_social_blocked(uuid,uuid) returns boolean language sql as $$select false$$;
 create function rewards_stars_entitlements(text) returns jsonb language sql as $$select jsonb_build_object('tier',case when $1='a' then 'plus' else 'free' end)$$;
 create table rewards_ttt_rooms(id uuid primary key,host_id uuid,guest_id uuid);
 insert into rewards_users(twitch_user_id,twitch_login) values('a','alice'),('b','bob'),('c','cam');
 insert into rewards_streamers values('a',true);
 insert into rewards_messages(body) values(repeat('a',600));`);
 const migration=async name=>readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
 const legacy=await migration('20261113220000_live_chat_and_gifts.sql');
 await db.exec(legacy.slice(legacy.indexOf('create table public.rewards_live_chat ('),legacy.indexOf('do $$begin',legacy.indexOf('create table public.rewards_live_chat ('))));
 await db.exec(await migration('20261221090000_community.sql'));
 const call=async(actor,action,data={})=>(await db.query('select dropso_chat($1,$2,$3) result',[actor,action,JSON.stringify(data)])).rows[0].result;
 await db.exec("update rewards_messages set read_at=now();insert into rewards_messages(body) values(repeat('😀',500))");
 await assert.rejects(db.exec("insert into rewards_messages(body) values(repeat('x',501))"),/invalid_message/);
 await db.exec("insert into rewards_live_chat(sender_id,nick,message,created_at) select id,'bob','old'||n,now()-interval '30 days' from rewards_users cross join generate_series(1,150) n where twitch_login='bob'");
 assert.equal((await call('a','feed')).length,150);
 await assert.rejects(call('b','post',{message:'x'.repeat(251)}),/invalid_message/);
 await assert.rejects(call('b','post',{message:'https://test.com'}),/links/);
 await assert.rejects(call('b','settings',{tone:'rose',alerts:true,preview:true}),/forbidden/);
 await call('a','settings',{tone:'mint',alerts:true,preview:false});
 const feed=await call('a','post',{message:'😀'.repeat(250)});
 assert.equal(feed.length,150);assert.equal(feed.at(-1).tone,'mint');assert.equal(feed[0].message,'old2');
 assert.equal((await db.query('select count(*)::int n from rewards_live_chat')).rows[0].n,150);
 await assert.rejects(call('b','grant',{login:'cam'}),/forbidden/);
 await call('a','grant',{login:'cam'});
 assert.equal((await call('c','state')).role,'mod');
 await assert.rejects(call('c','ban',{login:'alice',reason:'no'}),/forbidden/);
 const id=feed[1].id;
 await call('a','report',{id,reason:'spam'});
 assert.equal((await call('c','panel')).log[0].action,'report');
 await call('c','warn',{id,reason:'warning'});
 await call('c','mute',{id,reason:'spam',minutes:5});
 const notices=(await call('b','state')).notices;
 assert.equal(notices.length,2);
 await call('b','seen',{id:notices[0].id});
 assert.equal((await call('b','state')).notices.length,0);
 assert.equal((await call('b','archive')).length,2);
 await assert.rejects(call('c','announce',{reason:'bad'}),/forbidden/);
 await call('a','announce',{login:'bob',reason:'hello'});
 assert.equal((await call('b','state')).notices[0].reason,'hello');
 assert.equal((await call('c','archive')).some(x=>x.reason==='hello'),false);
 await assert.rejects(db.query("select rewards_live_chat_feed('b',null,'text')"),/restricted/);
 await call('c','restore',{login:'bob'});
 await call('c','ban',{id,reason:'spam'});
 await assert.rejects(call('b','post',{message:'ok'}),/restricted/);
 await call('c','delete',{id});
 await call('a','revoke',{login:'cam'});
 await assert.rejects(call('c','panel'),/forbidden/);
 await db.exec('set role authenticated');
 await assert.rejects(call('a','panel'),/permission denied/);
 }finally{await db.close()}
});
import {communityClient} from '../src/community-client.ts';
import {JSDOM} from 'jsdom';
test('community panel docks, collapses, replies privately, counts emoji and renders safe text',async()=>{
 const dom=new JSDOM('<body></body>',{url:'https://example.test/account',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,calls=[];
 w.matchMedia=()=>({matches:true,addEventListener(){}});
 const pause=()=>new Promise(r=>setTimeout(r,25));
 w.fetch=async(path,opt)=>{
  calls.push(path);
  const data=path.endsWith('/state')?{login:'alice',role:'owner',preview:true,alerts:true,notices:[],incoming:[]}:
   path.endsWith('/feed')?[{id:'12',nick:'Bob',login:'bob',message:'<img src=x>',at:new Date().toISOString()}]:
   path.includes('thread/')?{canSend:true,messages:[]}:{};
  return {ok:true,json:async()=>data};
 };
 try{
  w.eval(communityClient);await pause();
  const root=w.document.getElementById('dropso-community-root').shadowRoot;
  const $=id=>root.getElementById(id);
  assert.ok(w.document.documentElement.classList.contains('dropso-docked'));
  assert.equal($('list').querySelector('img'),null);
  $('close').click();assert.ok(!w.document.documentElement.classList.contains('dropso-docked'));
  $('toggle').click();await pause();
  const input=$('input');
  input.value='😀'.repeat(250);input.oninput();assert.equal($('counter').textContent,'250 / 250');
  input.value+='x';input.oninput();assert.ok($('form').querySelector('button').disabled);
  $('list').querySelector('button').click();
  assert.ok($('sheet').textContent.includes('Предупредить'));
  [...$('sheet').querySelectorAll('button')].find(x=>x.textContent==='Написать').click();await pause();
  assert.ok(calls.includes('/api/me/social/thread/bob'));
  input.value='ю'.repeat(500);input.oninput();assert.equal($('counter').textContent,'500 / 500');
  input.value+='x';input.oninput();assert.ok($('form').querySelector('button').disabled);
 }finally{w.close()}
});
import express from 'express';
import {installCommunity} from '../src/community-server.ts';
test('community routes validate origin, role action surface, 250 Unicode characters and signed sender',async()=>{
 const app=express();app.use(express.json());const events=[];
 const guard=(_q,r,next)=>{r.locals.session={login:'alice',twitchUserId:'11',exp:Date.now()+60000};next()};
 installCommunity(app,{rpc:async(name,params)=>{events.push(params);return {data:[]}}},guard,guard,'https://dropso.test');
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{
 const base='http://127.0.0.1:'+server.address().port+'/api/me/community/';
 const write=(path,data,origin='https://dropso.test')=>fetch(base+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
 assert.equal((await write('post',{message:'abc'},'https://other.test')).status,403);
 assert.equal((await write('post',{message:'ю'.repeat(251)})).status,400);
 assert.equal((await fetch(base+'ban')).status,405);
 assert.equal(events.length,0);
 assert.equal((await write('post',{message:'😀'.repeat(250),p_actor:'12'})).status,200);
 assert.equal(events[0].p_actor,'11');
 }finally{server.closeAllConnections();server.close()}
});

test('community admin panel loads metrics, owner controls and report history',async()=>{
 const dom=new JSDOM('<body></body>',{url:'https://example.test/admin/community',runScripts:'outside-only'});
 const w=dom.window;
 w.matchMedia=()=>({matches:true,addEventListener(){}});
 w.fetch=async path=>({ok:true,json:async()=>path.endsWith('/state')?{role:'owner',login:'alice'}:
  {total:2,authors:2,reports:0,config:{slow:3},members:[],log:[{action:'warn',actor:'alice',target:'bob',reason:'Тест предупреждения',at:new Date()}]}});
 try{
  w.eval(communityClient);await new Promise(r=>setTimeout(r,25));
  const root=w.document.getElementById('dropso-community-root').shadowRoot;
  const panel=root.getElementById('desk');
  assert.match(panel.textContent,/Тест предупреждения/);
  assert.match(panel.textContent,/Системное уведомление/);
  assert.match(panel.textContent,/Сообщений: 2/);
 }finally{w.close()}
});