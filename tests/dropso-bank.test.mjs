import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {bankPage,bankScript} from '../src/bank-ui.ts';
const req='10000000-0000-4000-8000-000000000001',req2='10000000-0000-4000-8000-000000000002',req3='10000000-0000-4000-8000-000000000003';
test('Bank atomic lifecycle, entitlements, delivery guard, debt and server privileges',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text unique,twitch_login text,banned boolean default false,tier text default 'free');
 create table rewards_admins(twitch_user_id text primary key);
 create table rewards_coin_transactions(user_id uuid,amount int,transaction_type text,note text);
 create table rewards_orders(id uuid primary key default gen_random_uuid(),user_id uuid,status text);
 create table rewards_wins(id uuid primary key default gen_random_uuid(),user_id uuid,choice_status text,delivery_status text);
 create function rewards_stars_entitlements(p_actor text) returns jsonb language sql as $$select jsonb_build_object('tier',tier) from public.rewards_users where twitch_user_id=p_actor$$;
 insert into rewards_users(twitch_user_id,twitch_login,tier) values('lite','Lite','lite'),('plus','Plus','plus'),('free','Free','free'),('admin','Admin','free');
 insert into rewards_admins values('admin');
 grant select,update on rewards_users to service_role;grant select on rewards_admins to service_role;
 grant select,insert,update on rewards_coin_transactions,rewards_orders,rewards_wins to service_role;
 `);
 await db.exec(await readFile(new URL('../supabase/migrations/20261203120000_dropso_bank.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261203153513_bank_negative_balance_delivery_guard.sql',import.meta.url),'utf8'));
 const action=async(a,op,amount=null,id=null)=>(await db.query('select rewards_bank_action($1,$2,$3,$4) as v',[a,op,amount,id])).rows[0].v;
 const admin=async(op,id=null,enabled=null)=>(await db.query('select rewards_bank_admin($1,$2,$3,$4) as v',['admin',op,id,enabled])).rows[0].v;
 const balance=async a=>(await action(a,'state')).balance;
 await db.exec('set role service_role');
 await assert.rejects(action('lite','request',100,req),/bank_closed/);
 await admin('toggle',null,true);
 await assert.rejects(action('free','request',1,req),/bank_membership_required/);
 const first=await action('lite','request',100,req);assert.equal(first.loan.interest,30);assert.equal(first.balance,100);
 assert.equal((await action('lite','request',100,req)).balance,100);
 await assert.rejects(action('lite','request',1,req2),/bank_open_loan/);
 await assert.rejects(db.exec("insert into rewards_orders(user_id,status) select id,'pending' from rewards_users where twitch_user_id='lite'"),/bank_delivery_blocked/);
 await db.exec("insert into rewards_wins(user_id,choice_status,delivery_status) select id,'awaiting_choice','pending' from rewards_users where twitch_user_id='lite'");
 await assert.rejects(db.exec("update rewards_wins set choice_status='claimed'"),/bank_delivery_blocked/);
 await assert.rejects(action('lite','repay',null,first.loan.id),/bank_insufficient_balance/);
 await db.exec("insert into rewards_coin_transactions select id,30,'adjustment','earned' from rewards_users where twitch_user_id='lite';update rewards_users set tier='free' where twitch_user_id='lite'");
 assert.equal((await action('lite','repay',null,first.loan.id)).balance,0);
 assert.equal((await action('lite','repay',null,first.loan.id)).balance,0);
 const pending=await action('plus','request',250,req2);assert.equal(pending.loan.status,'pending');assert.equal(pending.balance,0);
 await admin('approve',pending.loan.id);assert.equal(await balance('plus'),250);
 await assert.rejects(admin('approve',pending.loan.id),/bank_loan_unavailable/);
 await admin('toggle',null,false);
 await db.exec("update rewards_bank_loans set due_at=now()-interval '1 second' where status='active'");
 assert.equal((await db.query('select rewards_bank_settle_due() as v')).rows[0].v,1);
 assert.equal((await db.query('select rewards_bank_settle_due() as v')).rows[0].v,0);
 assert.equal(await balance('plus'),-50);
 await assert.rejects(db.exec("insert into rewards_orders(user_id,status) select id,'pending' from rewards_users where twitch_user_id='plus'"),/bank_delivery_negative_balance/);
 await db.exec("insert into rewards_coin_transactions select id,50,'adjustment','earned' from rewards_users where twitch_user_id='plus'");
 await db.exec("insert into rewards_orders(user_id,status) select id,'pending' from rewards_users where twitch_user_id='plus'");
 const stats=await admin('state');assert.equal(stats.stats.issued,350);assert.equal(stats.stats.interest,80);assert.equal(stats.stats.repaid,430);
 await admin('toggle',null,true);
 await assert.rejects(action('plus','request',200,req3),/bank_pending_delivery/);
 // A negative balance blocks delivery even on an account with no loan history.
 await db.exec("insert into rewards_coin_transactions select id,-25,'adjustment','debt' from rewards_users where twitch_user_id='free'");
 await db.exec("insert into rewards_wins(user_id,choice_status,delivery_status) select id,'awaiting_choice','pending' from rewards_users where twitch_user_id='free'");
 await assert.rejects(db.exec("update rewards_wins set choice_status='claimed' where user_id=(select id from rewards_users where twitch_user_id='free')"),/bank_delivery_negative_balance/);
 await assert.rejects(db.exec("insert into rewards_orders(user_id,status) select id,'pending' from rewards_users where twitch_user_id='free'"),/bank_delivery_negative_balance/);
 await assert.rejects(db.exec("insert into rewards_wins(user_id,choice_status,delivery_status) select id,'claimed','pending' from rewards_users where twitch_user_id='free'"),/bank_delivery_negative_balance/);
 await db.exec("insert into rewards_coin_transactions select id,25,'adjustment','earned' from rewards_users where twitch_user_id='free'");
 assert.equal(await balance('free'),0);
 await db.exec("update rewards_wins set choice_status='claimed' where user_id=(select id from rewards_users where twitch_user_id='free');insert into rewards_orders(user_id,status) select id,'pending' from rewards_users where twitch_user_id='free'");
 await db.exec('reset role;set role authenticated');
 await assert.rejects(action('plus','state'),/permission denied/);
 }finally{await db.close()}
});
test('Bank UI shows actual tier and calculates rounded total; no fake tier selection',async()=>{
 const dom=new JSDOM(bankPage(),{runScripts:'outside-only',url:'https://dropso.test/bank'}),w=dom.window,d=w.document;
 try{w.fetch=async()=>({ok:true,json:async()=>({tier:'plus',enabled:true,balance:0,loan:null,history:[]})});w.eval(bankScript);await new Promise(r=>setTimeout(r,20));assert.equal(d.querySelector('[data-tier=plus]').dataset.selected,'true');assert.equal(d.getElementById('total').textContent,'120');d.getElementById('amount').value='201';d.getElementById('amount').dispatchEvent(new w.Event('input'));assert.equal(d.getElementById('total').textContent,'242');assert.equal(d.getElementById('submit').textContent,'Запросить одобрение');}finally{w.close()}
});

import {withSiteNavigation} from '../src/site-navigation.ts';
import {withDropsoDashboard} from '../src/dropso-dashboard.ts';
test('Bank is removed from legacy account header while Battle Pass remains',()=>{const html=withDropsoDashboard(withSiteNavigation('<!doctype html><html><head></head><body><main><b id="coinBalance">0</b></main></body></html>','/account'),'/account');const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://dropso.test/account',pretendToBeVisual:true});try{const d=dom.window.document;assert.equal(d.querySelector('.dropso-site-shortcuts a[href="/bank"]'),null);assert(d.querySelector('.dropso-site-shortcuts a[href="/battle-pass/season-2"]'));dom.window.matchMedia=()=>({matches:false,addEventListener(){}});dom.window.eval(d.getElementById('dropsoDashboardScript').textContent);d.dispatchEvent(new dom.window.Event('DOMContentLoaded'));assert.equal([...d.querySelectorAll('.dropso-site-shortcuts a')].filter(a=>a.textContent==='Battle Pass').length,1);assert.equal(d.querySelector('.dropso-site-shortcuts a[href="/bank"]'),null)}finally{dom.window.close()}});

test('Bank uses branded confirmation before issuing and repaying, cancellation is harmless',async()=>{const dom=new JSDOM(bankPage(),{runScripts:'outside-only',url:'https://dropso.test/bank'}),w=dom.window,d=w.document;const calls=[],dialogs=[];let accept=false,state={tier:'plus',enabled:true,balance:500,loan:null,history:[]};try{w.confirm=()=>{throw Error('native dialog')};w.dropsoConfirm=async(message,options)=>{dialogs.push({message,options});return accept};w.fetch=async(_path,opts)=>{if(opts?.method==='POST'){let b=JSON.parse(opts.body);calls.push(b);state={...state,loan:b.action==='request'?{id:req,status:'active',tier:'plus',principal:100,interest:20}:null}}return{ok:true,json:async()=>state}};w.eval(bankScript);await new Promise(r=>setTimeout(r,20));await d.getElementById('request').onsubmit({preventDefault(){}});assert.equal(calls.length,0);accept=true;await d.getElementById('request').onsubmit({preventDefault(){}});await new Promise(r=>setTimeout(r,20));assert.equal(calls[0].action,'request');assert.equal(dialogs.at(-1).options.title,'Подтверждение кредита');await d.getElementById('repay').onclick();await new Promise(r=>setTimeout(r,20));assert.equal(calls[1].action,'repay');assert.match(dialogs.at(-1).message,/120 монет/);assert.equal(dialogs.at(-1).options.accept,'Погасить')}finally{w.close()}});
