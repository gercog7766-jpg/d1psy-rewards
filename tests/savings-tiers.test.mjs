import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
import {savingsPage,savingsScript} from '../src/savings-ui.ts';
import {installSavings} from '../src/savings.ts';
import express from 'express';

const migration=name=>readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
test('new savings tiers pay atomically, honor cooldown and preserve existing legacy cycles',async()=>{
 const db=new PGlite();const old=randomUUID(),user=randomUUID(),dates=randomUUID(),repeat=randomUUID();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create table rewards_users(id uuid primary key,twitch_user_id text unique,twitch_login text,twitch_display_name text,banned boolean default false);
   create table rewards_admins(twitch_user_id text primary key);
   create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid references rewards_users(id),amount integer,transaction_type text,note text);`);
  for(const [id,actor] of [[old,'101'],[user,'102'],[dates,'103'],[repeat,'104']]){await db.query('insert into rewards_users(id,twitch_user_id) values($1,$2)',[id,actor]);await db.query("insert into rewards_coin_transactions(user_id,amount,transaction_type) values($1,100000,'adjustment')",[id]);}
  await db.exec(await migration('20261113080312_personal_savings_manual_only_v1.sql'));
  await db.exec(await migration('20261113081359_personal_savings_color_guard_fix.sql'));
  const rpc=async(actor,action,body={})=>(await db.query('select rewards_personal_savings_rpc($1,$2,$3::jsonb) r',[actor,action,JSON.stringify(body)])).rows[0].r;
  const start=(actor,amount,requestId=randomUUID())=>rpc(actor,'start',{goalType:'amount',amount:String(amount),requestId});
  const deposit=(actor,amount,requestId=randomUUID())=>rpc(actor,'deposit',{amount:String(amount),requestId});
  const balance=async id=>Number((await db.query('select sum(amount) n from rewards_coin_transactions where user_id=$1',[id])).rows[0].n);
  await start('101',500);await deposit('101',500);
  await start('104',500);await deposit('104',500);await rpc('104','break',{requestId:randomUUID()});await start('104',500);
  assert.equal((await rpc('101','state')).status,'ready');
  await db.exec(await migration('20261203152501_savings_tiers_auto_payout.sql'));
  assert.equal((await rpc('101','state')).rulesVersion,1);
  assert.equal((await rpc('101','state')).commissionBps,500);
  assert.equal((await db.query('select rewards_savings_settle_due() n')).rows[0].n,0);
  assert.equal((await rpc('101','break',{requestId:randomUUID()})).payout,'475');
  assert.equal((await rpc('104','state')).commissionBps,350);await deposit('104',500);assert.equal((await rpc('104','state')).status,'ready');assert.equal((await rpc('104','break',{requestId:randomUUID()})).payout,'483');
  const oldBalance=await balance(old);await start('101',1500);assert.equal(await balance(old),oldBalance);
  assert.equal((await rpc('101','state')).rulesVersion,2);
  for(const [target,commission,bonus,payout] of [[1499,500,0,1425],[1500,0,0,1500],[2999,0,0,2999],[3000,0,300,3090],[3000,0,300,3000]]){
   const before=await balance(user),startId=randomUUID(),depositId=randomUUID();await start('102',target,startId);
   const state=await rpc('102','state');assert.equal(state.commissionBps,commission);assert.equal(state.bonusBps,bonus);assert.equal(state.goalAmount,String(target));assert.equal(state.nextActivationFee,0);assert(!('savedCoins' in state));
   await deposit('102',target-1);assert.equal((await rpc('102','state')).status,'active');
   const result=await deposit('102',1,depositId);assert.equal(result.completed,true);assert.equal((await rpc('102','state')).status,'idle');assert.equal(await balance(user),before-target+payout);
   assert.deepEqual(await deposit('102',1,depositId),result);assert.equal(await balance(user),before-target+payout);assert.equal((await start('102',target,startId)).ok,true);assert.equal((await rpc('102','state')).status,'idle');
  }
  assert.equal((await rpc('102','state')).bonusAvailable,false);
  await db.query("update rewards_personal_savings_cycles set ended_at=clock_timestamp()-interval '31 days' where user_id=$1 and bonus_paid>0",[user]);
  assert.equal((await rpc('102','state')).bonusAvailable,true);
  const before=await balance(user);await start('102',3000);await deposit('102',3000);assert.equal(await balance(user),before+90);
  for(const [days,fee,bonus,payout] of [[29,500,0,950],[60,0,0,1000],[92,0,300,1030]]){
   const goalAt=new Date(Date.now()+days*86400000).toISOString();const b=await balance(dates);await rpc('103','start',{goalType:'date',goalAt,requestId:randomUUID()});const state=await rpc('103','state');assert.equal(state.commissionBps,fee);assert.equal(state.bonusBps,bonus);await deposit('103',1000);
   await db.query("update rewards_personal_savings set goal_at=clock_timestamp()-interval '1 second',status=$2 where user_id=$1",[dates,days===60?'ready':'active']);
   assert.equal((await db.query('select rewards_savings_settle_due() n')).rows[0].n,1);assert.equal((await db.query('select rewards_savings_settle_due() n')).rows[0].n,0);assert.equal(await balance(dates),b-1000+payout);
  }
  const perms=(await db.query("select has_function_privilege('authenticated','public.rewards_personal_savings_rpc(text,text,jsonb)','execute') as rpc,has_function_privilege('authenticated','public.rewards_savings_settle_due()','execute') as worker")).rows[0];assert.deepEqual(perms,{rpc:false,worker:false});
 }finally{await db.close()}
});

test('player savings API exposes only goal and terms, not stored amounts or history',async()=>{
 const db={rpc:async()=>({data:{status:'active',goalType:'amount',goalAmount:'3000',rulesVersion:2,newRulesAvailable:true,colors:{pig:'#a5a5a9'},savedCoins:'777',saved_coins:'777',deposited:'777',history:[{payout:777}]}}),from:name=>name==='rewards_users'?{select(){return this},eq(){return this},maybeSingle:async()=>({data:{id:'test-user'}})}:{select(){return this},eq(){return this},order(){return this},range:async()=>({data:[{id:'one',amount:42}]})}};
 const app=express();installSavings(app,db,(_q,r,next)=>{r.locals.session={twitchUserId:'102'};next()},(_q,r)=>r.sendStatus(403),'https://test.local');
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/savings');assert.equal(response.status,200);const d=await response.json();assert.equal(d.goalAmount,'3000');assert.equal(d.balance,42);for(const field of ['savedCoins','saved_coins','deposited','history'])assert(!Object.hasOwn(d,field),field);for(const file of ['pig-stage-v2.webp','vault-header-v2.webp']){const image=await fetch('http://127.0.0.1:'+server.address().port+'/savings/assets/'+file);assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/webp');assert((await image.arrayBuffer()).byteLength>1000)}}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('new savings UI shows the selected goal, never the saved total, and previews rates without a projected payout',async()=>{
 const state={status:'active',balance:42,goalType:'amount',goalAmount:'3000',commissionBps:0,bonusBps:300,rulesVersion:2,newRulesAvailable:true,bonusAvailable:true,colors:{pig:'#a5a5a9'},savedCoins:'999999'};
 const dom=new JSDOM(savingsPage(),{url:'https://test.local/savings',runScripts:'outside-only'});const w=dom.window,d=w.document;w.fetch=async()=>({ok:true,json:async()=>state});
 try{w.eval(savingsScript);await new Promise(r=>setTimeout(r,25));assert.match(d.getElementById('goalLabel').textContent,/3\s*000/);assert.match(d.getElementById('activeTerms').textContent,/\+3%/);assert(!d.body.textContent.includes('999999'));assert(d.getElementById('readyActions').hidden);assert(d.getElementById('setup').hidden);assert(!d.getElementById('savingsRules').hidden);assert.equal(d.querySelectorAll('.savings-rule').length,3);assert.match(d.getElementById('savingsRules').textContent,/500–1 499 монет/);assert.match(d.getElementById('savingsRules').textContent,/30–89 дней/);assert.match(d.getElementById('savingsRules').textContent,/От 90 дней/);assert.match(d.getElementById('savingsRules').textContent,/раза в 30 дней/)}finally{w.close()}
});
test('new savings design keeps previous rules explicit when migration is unavailable',async()=>{
 const state={status:'idle',balance:42,colors:{pig:'#a5a5a9'},nextActivationFee:50,nextCommissionBps:500};const dom=new JSDOM(savingsPage(),{url:'https://test.local/savings',runScripts:'outside-only'});const w=dom.window,d=w.document;w.fetch=async()=>({ok:true,json:async()=>state});
 try{w.eval(savingsScript);await new Promise(r=>setTimeout(r,25));assert(!d.getElementById('savingsRules').hidden);assert(!d.getElementById('savingsOldRules').hidden);assert(!d.getElementById('setup').hidden);assert.match(d.querySelector('.savings-hero h1').textContent,/Накопления/);assert(d.querySelector('.savings-page'));assert(!savingsPage(true).includes('id="savingsRules"'))}finally{w.close()}
});
