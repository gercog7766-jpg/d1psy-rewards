import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {JSDOM} from 'jsdom';
import {collectionsCss} from '../src/collections-ui.ts';
import {collectionsHtml,collectionsJs,collectionShowcaseJs} from '../src/collections-ui.ts';
import {installCollections} from '../src/collections.ts';
const migrations=['20261215110000_collections_admin.sql','20261215130000_collections_single_primary.sql','20261215140000_collections_configurable_primary.sql','20261215160000_collections_market_release.sql'];
test('Collections UI has all tabs and command endpoints require auth and Origin',async()=>{
 new Function(collectionsJs);new Function(collectionShowcaseJs);for(const tab of ['catalog','market','mine','offers','history','showcase'])assert(collectionsHtml.includes('data-tab="'+tab+'"'));
 const app=express();app.use(express.json());const user=(q,r,next)=>{if(!q.get('x-user'))return r.sendStatus(401);r.locals.session={twitchUserId:'1'};next()};
 installCollections(app,{},user,'https://dropso.test');
 const s=app.listen(0,'127.0.0.1');await new Promise(r=>s.once('listening',r));const base='http://127.0.0.1:'+s.address().port;
 try{assert.equal((await fetch(base+'/collections')).status,401);assert.equal((await fetch(base+'/collections',{headers:{'x-user':'1'}})).status,200);assert.equal((await fetch(base+'/api/me/collections',{method:'POST',headers:{'x-user':'1','Content-Type':'application/json'},body:'{}'})).status,403);assert.equal((await fetch(base+'/api/me/collections',{method:'POST',headers:{'x-user':'1',Origin:'https://dropso.test','Content-Type':'application/json'},body:'{}'})).status,400)}finally{await new Promise(r=>s.close(r))}
});
test('Collections economy: closed gate, gifts, market/direct/bid/swap, showcase and atomic ledger',async()=>{
 const db=new PGlite();try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create table rewards_users(id uuid primary key,twitch_user_id text,twitch_login text,banned boolean default false,profile_private boolean default false);create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid references rewards_users(id),amount int,transaction_type text,note text);create table rewards_messages(id bigint generated always as identity primary key,sender_id uuid,recipient_id uuid,request_id uuid,body text,unique(sender_id,request_id));create table rewards_social_blocks(user_id uuid,blocked_id uuid);create table rewards_admins(twitch_user_id text primary key);grant select,update on rewards_users to service_role;grant select,insert on rewards_coin_transactions,rewards_messages to service_role;grant usage,select on sequence rewards_messages_id_seq to service_role;grant select on rewards_social_blocks,rewards_admins to service_role;");
 await db.exec("create function public.rewards_stars_entitlements(text) returns jsonb language sql security invoker set search_path='' as $$select jsonb_build_object('tier','free')$$;create function public.rewards_social_peer(p_user uuid,p_login text) returns uuid language sql security invoker set search_path='' as $$select id from public.rewards_users where twitch_login=p_login and id<>p_user and not banned$$;create function public.rewards_social_blocked(a uuid,b uuid) returns boolean language sql security invoker set search_path='' as $$select exists(select 1 from public.rewards_social_blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a))$$;");
 for(const file of migrations){const sql=await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8');assert(!/(?:as|end) \$(?=;?\r?$)/m.test(sql),file+': malformed dollar quote');await db.exec(sql)}
 const a=randomUUID(),b=randomUUID(),c=randomUUID(),g=randomUUID(),i=randomUUID(),j=randomUUID(),u=randomUUID(),art='a'.repeat(64);
 await db.query("insert into rewards_users(id,twitch_user_id,twitch_login) values($1,'1','alice'),($2,'2','bob'),($3,'3','carol')",[a,b,c]);await db.exec("insert into rewards_admins values('1')");
 await db.query("insert into rewards_coin_transactions(user_id,amount,transaction_type) values($1,1000,'adjustment'),($2,1000,'adjustment'),($3,1000,'adjustment')",[a,b,c]);
 await db.query("insert into rewards_collection_groups(id,name) values($1,'Genesis')",[g]);
 await db.query("insert into rewards_collection_art(id,mime,encoded) values($1,'image/png','eA==')",[art]);
 await db.query("insert into rewards_collection_items(id,group_id,art_id,name,rarity,kind,edition_size,price_coins,per_user_limit,status,updated_by,resale_allowed,gift_allowed,direct_allowed,swap_allowed,purchase_gift_allowed) values($1,$2,$3,'Crown','legendary','limited',20,100,1,'ready','owner',true,true,true,true,true),($4,$2,$3,'Skull','rare','limited',20,100,1,'ready','owner',true,true,true,true,true),($5,$2,$3,'Rose','common','unlimited',null,10,null,'ready','owner',false,true,false,false,true)",[i,g,art,j,u]);
 const prize=randomUUID();await db.query("insert into rewards_collection_items(id,group_id,art_id,name,rarity,kind,edition_size,price_coins,per_user_limit,status,updated_by,distribution) values($1,$2,$3,'Trophy','legendary','limited',5,1,1,'ready','owner','award')",[prize,g,art]);
 const run=async(user,action,args,request=randomUUID())=>(await db.query('select rewards_collection_command($1,$2,$3,$4::jsonb) v',[user,request,action,JSON.stringify(args)])).rows[0].v;
 const read=async(user,tab,peer=null)=>(await db.query("select rewards_collection_view($1,$2,0,'','','new',$3) v",[user,tab,peer])).rows[0].v;
 const balance=async user=>Number((await db.query('select sum(amount) v from rewards_coin_transactions where user_id=$1',[user])).rows[0].v);
 await db.exec('set role service_role');await assert.rejects(run(a,'purchase',{item:i,price:100}),/collections_not_launched/);
 const awardKey=randomUUID(),award=async(actor,key)=>(await db.query('select rewards_collection_award($1,$2,$3,$4) v',[actor,'carol',prize,key])).rows[0].v;
 await assert.rejects(award(b,randomUUID()),/admin_required/);const awarded=await award(a,awardKey);assert.deepEqual(await award(a,awardKey),awarded);assert.equal(await balance(c),1000);await assert.rejects(award(a,randomUUID()),/purchase_limit/);
 await db.exec('reset role;update rewards_collections_config set sales_enabled=true,public_enabled=true;set role service_role');
 await assert.rejects(run(a,'purchase',{item:prize,price:1}),/item_not_available/);
 const key=randomUUID(),first=await run(a,'purchase',{item:i,price:100},key);
 assert.deepEqual(await run(a,'purchase',{item:i,price:100},key),first);assert.equal(await balance(a),900);
 await assert.rejects(run(a,'purchase',{item:i,price:100}),/purchase_limit/);
 await run(a,'pin',{instance:first.id});assert.equal((await read(b,'showcase','alice')).items.length,1);
 await db.exec('reset role');await db.query('update rewards_users set profile_private=true where id=$1',[a]);await db.exec('set role service_role');assert.equal((await read(b,'showcase','alice')).items.length,0);assert.equal((await read(a,'showcase')).items.length,1);await db.exec('reset role');await db.query('update rewards_users set profile_private=false where id=$1',[a]);await db.exec('set role service_role');
 const listed=await run(a,'list',{instance:first.id,price:200});assert.equal((await read(b,'market')).total,1);
 await assert.rejects(run(a,'gift',{instance:first.id,peer:'bob',fee:5}),/item_locked/);
 await run(b,'accept',{offer:listed.id,price:200});assert.equal(await balance(a),1090);assert.equal(await balance(b),800);assert.equal((await read(b,'showcase','alice')).items.length,0);
 const detail=(await db.query('select rewards_collection_details($1,$2,$3) v',[b,i,first.id])).rows[0].v;assert.equal(detail.lastPrice,200);assert.equal(detail.history.length,2);assert.equal(detail.prices.length,1);
 await assert.rejects(run(a,'purchase',{item:i,price:100}),/purchase_limit/);
 const second=await run(b,'purchase',{item:i,price:100});assert.equal((await read(b,'mine')).total,2);
 const direct=await run(b,'list',{instance:second.id,price:150,peer:'alice'});
 await assert.rejects(run(c,'accept',{offer:direct.id,price:150}),/offer_unavailable/);
 await run(a,'accept',{offer:direct.id,price:150});assert.equal(await balance(a),940);assert.equal(await balance(b),842);
 const bid=await run(c,'bid',{instance:second.id,price:120,peer:'alice'});await run(a,'accept',{offer:bid.id,price:120});assert.equal(await balance(a),1054);assert.equal(await balance(c),880);
 const skull=await run(b,'purchase',{item:j,price:100});const sw=await run(b,'swap',{instance:skull.id,other:second.id,peer:'carol'});await run(c,'accept',{offer:sw.id,price:0});assert.equal(await balance(b),737);assert.equal(await balance(c),875);
 const rose=await run(a,'purchase',{item:u,price:10,peer:'bob',message:'Привет'});assert.equal((await read(b,'mine')).items.find(x=>x.id===rose.id).owner,'bob');
 await assert.rejects(run(b,'list',{instance:rose.id,price:10}),/resale_disabled/);
 await run(b,'gift',{instance:rose.id,peer:'carol',fee:0});assert.equal((await read(c,'mine')).items.find(x=>x.id===rose.id).owner,'carol');
 await assert.rejects(run(c,'purchase',{item:i,price:100,peer:'alice'}),/purchase_limit/);
 await db.exec('reset role;update rewards_collections_config set sales_enabled=false;set role service_role');assert.equal((await read(b,'mine')).salesEnabled,false);await assert.rejects(run(b,'purchase',{item:u,price:10}),/sales_paused/);await run(b,'pin',{instance:first.id});
 const messages=await db.query('select count(*) n from rewards_messages');assert(Number(messages.rows[0].n)>0);
 await db.exec('reset role;set role anon');await assert.rejects(run(a,'purchase',{item:u,price:10}),/permission denied/);await assert.rejects(db.query('select * from rewards_collection_offers'),/permission denied/);
 }finally{await db.close()}
});

test('Collections reference layout: rarity controls, separate grids and full-width purchase actions',async()=>{
 const dom=new JSDOM(collectionsHtml,{url:'https://dropso.test/collections',runScripts:'outside-only'}),w=dom.window,d=w.document;
 const item={id:randomUUID(),art:'a'.repeat(64),name:'Crown',group:'Genesis',rarity:'legendary',kind:'limited',edition:10,issued:2,price:75,limit:1,purchased:0,starts:'2020-01-01T00:00:00Z',distribution:'shop',purchaseGift:true};
 const rows=[item,{...item,id:randomUUID(),name:'Rose',kind:'unlimited',edition:null,limit:null,rarity:'common'}];let requests=[];
 w.fetch=async url=>{requests.push(String(url));return {ok:true,json:async()=>({items:rows,total:2,balance:123,salesEnabled:true,login:'alice',slots:6})}};
 try{
  w.eval(collectionsJs);for(let n=0;n<30&&!d.querySelector('.collect-card');n++)await new Promise(r=>setTimeout(r,5));
  assert.equal(d.querySelectorAll('.collect-grid[data-kind=limited] .collect-card').length,1);assert.equal(d.querySelectorAll('.collect-grid[data-kind=unlimited] .collect-card').length,1);
  const c=d.querySelector('.collect-card');assert.equal(c.querySelector('.collect-actions .collect-primary').textContent,'Купить');assert.equal(c.querySelectorAll('.collect-actions button').length,3);assert.equal(c.querySelector('.collect-stock span').style.width,'20%');assert.equal(c.querySelector('.collect-group').textContent,'Genesis');assert.equal(d.querySelector('#collectBalance').textContent,'123');
  assert.match(collectionsCss,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);assert.match(collectionsCss,/\.collect-actions \.collect-primary,[^{]+\{grid-column:1\/-1\}/);
  d.querySelector('[data-rarity=rare]').click();await new Promise(r=>setTimeout(r,5));assert(requests.some(r=>r.includes('rarity=rare')));assert.equal(d.querySelector('[data-rarity=rare]').getAttribute('aria-pressed'),'true');
 }finally{w.close()}
});

test('Collection filters include later pages, keep limits and link directly to the workshop',async()=>{
 const dom=new JSDOM(collectionsHtml,{url:'https://dropso.test/collections',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 const rows=Array.from({length:38},(_,i)=>({id:randomUUID(),art:'a'.repeat(64),name:'Gift '+i,group:i<36?'First':'Last',rarity:'epic',kind:'limited',edition:5,issued:i===36?5:1,limit:1,purchased:i===0?1:0,price:25,distribution:'shop',purchaseGift:true,starts:'2020-01-01'}));
 w.fetch=async url=>{
  const offset=Number(new URL(url,'https://dropso.test').searchParams.get('page'))*36;
  return {ok:true,json:async()=>({items:rows.slice(offset,offset+36),total:rows.length,balance:100,salesEnabled:true})};
 };
 try{
  w.eval(collectionsJs);
  for(let n=0;n<40&&!d.querySelector('.collect-card');n++)await new Promise(r=>setTimeout(r,5));
  const get=id=>d.getElementById(id);
  assert.equal(d.querySelector('.collect-tabs a').getAttribute('href'),'/workshop');
  assert.equal(d.querySelectorAll('.collect-card').length,36);
  assert(d.querySelector('.collect-card .collect-primary').disabled);
  get('collectNext').click();
  assert.equal(get('collectPage').textContent,'Страница 2 из 2');
  assert(get('collectNext').disabled);
  assert.equal(d.querySelector('.collect-card .collect-primary').textContent,'Распродано');
  get('collectGroup').value='Last';get('collectGroup').dispatchEvent(new w.Event('change'));
  assert.equal(get('collectCount').textContent,'2');
  assert(get('collectPrev').disabled);
  get('collectAvailable').click();
  assert.equal(get('collectCount').textContent,'1');
  assert.equal(d.querySelector('.collect-card h3').textContent,'Gift 37');
  assert(!d.querySelector('.collect-gift').disabled);
 }finally{w.close()}
});
