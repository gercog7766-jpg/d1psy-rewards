import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {JSDOM} from 'jsdom';
import {irlConfig,irlDefaults,irlSteps,normalizeIrlDonation,createIrlDonliCollector,installIrlCollection} from '../src/irl-donli-collection.ts';
import {irlPreviewHtml} from '../src/irl-chat-control-preview.ts';
import {irlSettingsJs} from '../src/irl-settings-ui.ts';

const id='0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d10',eventId='0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d11',other='0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d12';
const now=Date.parse('2026-12-07T22:00:00Z'),at='2026-12-07T21:59:54.789123Z';
const paid={id:eventId,streamerId:id,createdAt:at,amount:2.49,currency:'RUB',donorName:'alice',status:'MODERATION'};

test('IRL uses cumulative integer kopecks, accepts paid status independent of display, rejects wrong profile and unsafe settings',()=>{
 assert.equal(irlSteps(0,250),0);assert.equal(irlSteps(249,250),0);assert.equal(irlSteps(250,250),1);assert.equal(irlSteps(65000,250),260);
 for(const status of ['MODERATION','DELAYED','QUEUED','STARTED','SHOWN','SKIPPED','BLOCKED'])assert.equal(normalizeIrlDonation({...paid,status},id).p_amount,249);
 assert.equal(normalizeIrlDonation({...paid,amount:.01},id).p_amount,1);
 for(const change of [{streamerId:other},{amount:1.234},{currency:'USD'},{status:'UNKNOWN'}])assert.equal(normalizeIrlDonation({...paid,...change},id),null);
 assert(irlConfig.safeParse(irlDefaults).success);
 assert(!irlConfig.safeParse({...irlDefaults,streamUrl:'javascript:alert(1)'}).success);
 assert(!irlConfig.safeParse({...irlDefaults,donationUrl:'https://donli.gg.evil.test/d/foo'}).success);
 assert(!irlConfig.safeParse({...irlDefaults,stepKopecks:0}).success);
 const p={item_id:id,variant_id:null};assert(!irlConfig.safeParse({...irlDefaults,prizes:[p,p,null]}).success);
});

test('IRL capture starts at zero, rejects pre-start and foreign profile, accumulates once, closes without reset and is private',async()=>{
 const d=new PGlite();try{
 await d.exec('create role anon;create role authenticated;create role service_role bypassrls;');
 await d.exec(await readFile(new URL('../supabase/migrations/20261208000000_irl_donli_collection.sql',import.meta.url),'utf8'));
 const row=async()=>(await d.query('select * from rewards_irl_event')).rows[0];
 const capture=async(e,streamer=id,time='clock_timestamp()',amount=249)=>(await d.query('select rewards_irl_capture($1,$2,'+time+',$3,\'alice\') ok',[e,streamer,amount])).rows[0].ok;
 await d.exec('set role service_role');
 assert.equal(Number((await row()).total_kopecks),0);assert.equal(await capture(eventId),false);
 await d.query('select rewards_irl_begin(0,$1)',[id]);await assert.rejects(d.query('select rewards_irl_begin(1,$1)',[id]),/irl_conflict/);
 assert.equal(await capture(eventId,id,"clock_timestamp()-interval '1 day'"),false);assert.equal(await capture(eventId,other),false);
 assert.equal(await capture(eventId),true);assert.equal(await capture(eventId),false);assert.equal(await capture(other,id,'clock_timestamp()',1),true);
 assert.equal(Number((await row()).total_kopecks),250);assert.equal(Number((await row()).payment_count),2);
 await d.query('select rewards_irl_close(1)');await assert.rejects(d.query('select rewards_irl_close(2)'),/irl_conflict/);
 assert.equal(await capture('0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d13',id,'(select closed_at from rewards_irl_event)'),false);
 assert.equal(Number((await row()).total_kopecks),250);
 await d.exec('reset role;set role authenticated');await assert.rejects(d.query('select * from rewards_irl_donations'),/permission denied/);await assert.rejects(d.query('select rewards_irl_begin(0,$1)',[id]),/permission denied/);
 }finally{await d.close()}
});

test('IRL collector does not import history before start, checks profile, retains exact cursor and retries failed writes',async()=>{
 let clock=now,failed=true;const urls=[],calls=[],row={revision:0,config:irlDefaults,streamer_id:null,started_at:null,closed_at:null,total_kopecks:0,payment_count:0};
 const db={from(){const q={select(){return q},eq(){return q},single:async()=>({data:row,error:null})};return q},rpc:async(name,args)=>{calls.push({name,args});if(failed){failed=false;return {error:{message:'failure'}}}return {error:null}}};
 const request=async(url,options)=>{urls.push(url);assert.equal(options.headers.Authorization,'Bearer key');assert.equal(options.redirect,'error');const u=new URL(url);if(u.pathname.endsWith('/profiles/me'))return Response.json({id,nickname:'owner'});
 if(!u.searchParams.get('lastId'))return Response.json({content:[paid,{...paid,streamerId:other}],hasNext:true,nextCursor:{id:eventId,at}});
 return Response.json({content:[],hasNext:false});
 };
 const poll=createIrlDonliCollector(db,'key',{request,now:()=>clock,expectedId:id});await poll.tick();assert.equal(urls.length,1);assert.equal(poll.status().status,'ready');
 row.started_at='2026-12-07T21:00:00Z';row.streamer_id=other;await poll.tick();assert.equal(poll.status().status,'profile_mismatch');assert.equal(calls.length,0);
 row.streamer_id=id;await poll.tick();assert.equal(calls.length,1);assert.equal(poll.status().status,'unavailable');
 clock+=16000;await poll.tick();assert.equal(calls.length,2);assert.equal(calls[1].name,'rewards_irl_capture');assert.equal(calls[1].args.p_paid_at,at);
 const last=new URL(urls.find(x=>x.includes('lastId')));assert.equal(last.searchParams.get('lastAt'),at);assert.equal(last.searchParams.get('from'),row.started_at.replace('00Z','00.000Z'));assert.equal(poll.status().status,'collecting');
});

test('IRL state and mutations require owner session and same-origin JSON',async()=>{
 const app=express();app.use(express.json());const admin=(q,r,n)=>{if(!q.get('x-actor'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-actor')};n()};
 const row={revision:0,config:irlDefaults,streamer_id:null,started_at:null,closed_at:null,total_kopecks:0,payment_count:0};
 const db={from(){const q={select(){return q},eq(){return q},single:async()=>({data:row,error:null})};return q}};
 installIrlCollection(app,db,admin,'123','https://dropso.test');
 const s=await new Promise(r=>{const x=app.listen(0,'127.0.0.1',()=>r(x))});const base='http://127.0.0.1:'+s.address().port;
 try{
 assert.equal((await fetch(base+'/api/admin/irl/state')).status,401);
 assert.equal((await fetch(base+'/api/admin/irl/state',{headers:{'x-actor':'456'}})).status,403);
 const r=await fetch(base+'/api/admin/irl/state',{headers:{'x-actor':'123'}});assert.equal(r.status,200);assert.equal((await r.json()).steps,0);
 const post=(path,origin,actor='123')=>fetch(base+'/api/admin/irl/'+path,{method:'POST',headers:{'x-actor':actor,Origin:origin,'Content-Type':'application/json'},body:'{}'});
 assert.equal((await post('settings','https://evil.test')).status,403);assert.equal((await post('begin','https://dropso.test','456')).status,403);assert.equal((await post('settings','https://dropso.test')).status,400);
 assert.equal((await fetch(base+'/api/irl')).status,404);
 }finally{s.closeAllConnections();await new Promise(r=>s.close(r))}
});

test('IRL owner UI displays real collected totals and saved rules without enabling payment or drawing',async()=>{
 const dom=new JSDOM(irlPreviewHtml,{url:'https://dropso.test/admin/irl/preview',runScripts:'outside-only'}),w=dom.window,d=w.document;const calls=[];
 try{
 const state={revision:1,config:{...irlDefaults,date:'Дата теста',stepKopecks:250},prizes:[null,null,null],totalKopecks:65000,steps:260,paymentCount:2,startedAt:'2026-12-07T21:00:00Z',closedAt:null,donli:{status:'collecting',nickname:'owner',profileId:id}};
 w.fetch=async(path,opts)=>{calls.push([path,opts]);return {ok:true,json:async()=>state}};
 w.eval(irlSettingsJs);await new Promise(r=>setTimeout(r,25));
 assert.equal(d.getElementById('irlTotal').textContent,'650');assert.equal(d.getElementById('irlSteps').textContent,'260');assert.equal(d.getElementById('irlMetres').textContent,'260');
 assert.equal(d.getElementById('irlRateInput').disabled,true);assert.equal(d.getElementById('irlBegin').disabled,true);assert.equal(d.getElementById('irlClose').disabled,false);
 assert.equal(d.querySelectorAll('.irl-prize-slot').length,3);assert.equal(d.querySelectorAll('.hero button:not(:disabled),.support button:not(:disabled)').length,0);
 assert(calls.every(x=>!x[1]?.method));
 }finally{w.close()}
});
