import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {steamPage} from '../src/steam-topups-ui.ts';

test('Steam wallet quotes, durable debit, replay and refund use one ledger',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text,banned boolean,tier text);
   insert into rewards_users(twitch_user_id,tier) values('42','free');
   create table rewards_admins(twitch_user_id text);insert into rewards_admins values('123');
   create table rewards_coin_transactions(user_id uuid,amount int,transaction_type text,note text);
   insert into rewards_coin_transactions select id,1000,'adjustment','start' from rewards_users;
   create function rewards_stars_gift_tier(uid uuid) returns text language sql as $$select tier from public.rewards_users where id=uid$$;
   create table rewards_faceit_widget(id boolean);create table rewards_partner_faceit_widgets(broadcaster_id text);`);
  const sql=await readFile(new URL('../supabase/migrations/20261213200000_steam_topups.sql',import.meta.url),'utf8');
  await db.exec(sql);await db.exec(sql);
  await db.exec(await readFile(new URL('../supabase/migrations/20261213210000_steam_minimums.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261213220000_steam_maximums.sql',import.meta.url),'utf8'));
  const quote=async(c,a)=>(await db.query("select rewards_steam_quote('42',$1,$2) q",[c,a])).rows[0].q;
  assert.equal((await quote('KZT',1000)).coins,225);assert.equal((await quote('USD',1)).coins,129);assert.equal((await quote('RUB',100)).coins,135);
  await db.exec("update rewards_users set tier='lite'");assert.equal((await quote('RUB',1000)).coins,1337);
  await db.exec("update rewards_users set tier='plus'");assert.equal((await quote('RUB',1000)).coins,1330);
  await db.exec("update rewards_users set tier='free'");
  for(const [currency,minimum] of [['RUB',50],['KZT',300],['USD',0.65]]){
   const below=(minimum-.01).toFixed(2);
   await assert.rejects(quote(currency,below),/below_minimum/);
   const request=crypto.randomUUID(),cost=(await quote(currency,minimum)).coins;
   const send=amount=>db.query("select rewards_steam_submit('42',$1,'example',$2,$3,$4) id",[request,currency,amount,cost]);
   await assert.rejects(send(below),/below_minimum/);
   const {rows}=await send(minimum);await db.query("select rewards_steam_review('123',$1,'cancelled')",[rows[0].id]);
  }
  await db.exec("insert into rewards_coin_transactions select id,7000,'adjustment','max tests' from rewards_users");
  for(const [currency,max] of [['RUB',5000],['KZT',28000],['USD',50]]){
   const cost=(await quote(currency,max)).coins,above=(max+.01).toFixed(2);
   const send=amount=>db.query("select rewards_steam_submit('42',$1,'example',$2,$3,$4) id",[crypto.randomUUID(),currency,amount,cost]);
   await assert.rejects(quote(currency,above),/above_maximum/);
   await assert.rejects(send(above),/above_maximum/);
   assert.equal((await quote(currency,max)).balance,8000);
   const {rows}=await send(max);await db.query("select rewards_steam_review('123',$1,'cancelled')",[rows[0].id]);
  }
  await db.exec("insert into rewards_coin_transactions select id,-7000,'adjustment','end max tests' from rewards_users");
  const debit=(id,amount,expected)=>db.query("select rewards_steam_submit('42',$1,'example',$2,$3,$4) id",[id,'RUB',amount,expected]);
  const request=crypto.randomUUID();
  await assert.rejects(debit(request,100,130),/price_changed/);
  await assert.rejects(debit(request,1000,1350),/insufficient_coins/);
  const id=(await debit(request,100,135)).rows[0].id;
  assert.equal((await debit(request,100,135)).rows[0].id,id);assert.equal((await quote('RUB',50)).balance,865);
  const review=(status,actor='123')=>db.query('select rewards_steam_review($1,$2,$3)',[actor,id,status]);
  await assert.rejects(review('cancelled','42'),/admin_required/);
  await db.exec("update rewards_steam_rates set fee=50 where currency='RUB'");
  await review('cancelled');await review('cancelled');await assert.rejects(review('sent'),/already_reviewed/);
  assert.equal((await quote('RUB',50)).balance,1000);
  const sent=(await debit(crypto.randomUUID(),100,150)).rows[0].id;
  await db.query("select rewards_steam_review('123',$1,'sent')",[sent]);
  await assert.rejects(db.query("select rewards_steam_review('123',$1,'cancelled')",[sent]),/already_reviewed/);
  assert.equal((await quote('RUB',50)).balance,850);
 }finally{await db.close()}
});
test('player sees three currencies, private rate editor belongs to admin page',()=>{
 for(const admin of [true,false]){
  const dom=new JSDOM(steamPage(admin));const d=dom.window.document;
  try{new Function(d.querySelector('script').textContent);assert.equal(!!d.querySelector('#rates'),admin);
   if(!admin){assert.equal(d.querySelectorAll('#currencies button').length,3);assert.doesNotMatch(d.body.textContent,/комиссия/i)}
  }finally{dom.window.close()}
 }
});

test('Steam presets follow currency and manual amounts, and quote uses server price',async()=>{
 const dom=new JSDOM(steamPage(false),{url:'https://dropso.test/steam-topup',runScripts:'outside-only'});
 const w=dom.window,d=w.document,requests=[];
 w.fetch=async(path,options)=>{
  if(path.endsWith('/history'))return {ok:true,json:async()=>[]};
  const payload=JSON.parse(options.body);requests.push(payload);
  return {ok:true,json:async()=>({data:{coins:129,balance:5000,discount:0}})};
 };
 try{
  w.eval(d.querySelector('script').textContent);
  const guide=d.querySelector('dialog');
  // jsdom does not implement native modal methods.
  guide.showModal=()=>guide.setAttribute('open','');
  guide.close=()=>{guide.removeAttribute('open');guide.dispatchEvent(new w.Event('close'))};
  for(const id of ['guide-x','guide-close']){
   d.getElementById('loginHelp').click();assert(guide.open);
   assert.equal(guide.querySelector('a').href,'https://store.steampowered.com/account/');
   d.getElementById(id).click();assert(!guide.open);assert.equal(d.activeElement.id,'login');
  }
  d.querySelector('[data-value="USD"]').click();d.querySelector('#presets button[value="5"]').click();
  assert.equal(d.getElementById('amount').value,'5');
  assert.equal(d.querySelector('#presets [aria-pressed="true"]').value,'5');
  const amount=d.getElementById('amount');amount.value='1';amount.dispatchEvent(new w.Event('input'));
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.deepEqual(requests.at(-1),{amount:1,currency:'USD'});
  assert.equal(d.getElementById('cost').textContent,'129 монет');
  assert.equal(d.querySelector('#presets [aria-pressed="true"]'),null);
 }finally{w.close()}
});
