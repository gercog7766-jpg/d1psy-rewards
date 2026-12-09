import assert from 'node:assert/strict';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import express from 'express';
import {installIrlPublic} from '../src/irl-event-public.ts';
import {irlPublicHtml,irlPublicJs} from '../src/irl-event-public-ui.ts';
import {withHomeProfile} from '../src/home-profile.ts';

const config={broadcaster:'456',starts_at:'2026-12-25T11:00:00Z',ends_at:'2026-12-25T17:00:00Z',enabled:true,ticket_rub:100,ticket_count:2,prizes:[{name:'Gloves',wear:'FT',image_url:'https://example.test/skin.png',price:1234,item_id:'secret'},null,null],revision:99};
const viewer={user_id:'u1',login:'viewer',seconds:5700,messages:237,kopecks:17500,watch_tickets:1,chat_tickets:1,donation_tickets:2};
const other={user_id:'u2',login:'other',seconds:0,messages:150,kopecks:0,watch_tickets:0,chat_tickets:1,donation_tickets:0};
test('IRL banner is between Winterfest and activities and uses the selected frame and glow',()=>{
 const now=Date.now;Date.now=()=>Date.parse('2026-12-09T12:00:00Z');
 try{const html=withHomeProfile('<html><head></head><body data-account-design="neon"><main><div id="inventory"></div></main></body></html>','/account'),d=new JSDOM(html).window.document;
 const banner=d.querySelector('#dsIrl');assert.equal(banner.previousElementSibling.id,'dsWinterfest');assert(banner.nextElementSibling.classList.contains('ds-home-grid'));assert.equal(banner.getAttribute('href'),'/irl');assert(banner.querySelector('svg.route-art'));assert.match(html,/#dsIrl\{[^}]*border:1px solid var\(--chosen-frame/);assert.match(html,/#dsIrl\{[^}]*box-shadow:var\(--chosen-glow/);
 }finally{Date.now=now}
});
test('public page excludes admin controls and displays progress based on confirmed ledger',async()=>{
 new Function(irlPublicJs);const dom=new JSDOM(irlPublicHtml,{url:'https://dropso.site/irl',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
 try{assert.equal(d.querySelector('#irlAdmin'),null);assert.equal(d.querySelector('script[src="/admin/irl/event.js"]'),null);assert.equal(d.querySelector('a[href="/admin"]'),null);assert.equal(d.querySelector('meta[name=robots]'),null);assert.equal(d.querySelector('.middle .donation'),null);assert(d.querySelector('#irlMyTickets'));
 w.fetch=async p=>({ok:true,status:200,json:async()=>p.endsWith('/state')?{startsAt:config.starts_at,endsAt:config.ends_at,enabled:true,ticketRub:100,ticketCount:2,prizes:config.prizes,participants:2,tasks:3,amountKopecks:17500}:{eligible:true,seconds:5700,messages:237,kopecks:17500,watchTickets:1,chatTickets:1,donationTickets:2,tickets:4}});
 w.eval(irlPublicJs);await new Promise(r=>setTimeout(r,40));assert.equal(d.querySelector('#irlMyTickets').textContent,'4');assert.equal(d.querySelector('#irlProgress-watch b').textContent,'35 / 60 мин');assert.equal(d.querySelector('#irlProgress-chat b').textContent,'87 / 150');assert.equal(d.querySelector('#irlProgress-donation b').textContent,'75 / 100 ₽');assert.equal(d.querySelector('#irlProgress-donation .meter').getAttribute('aria-valuenow'),'75');assert.equal(d.querySelector('.step-number').textContent,'70');assert.match(d.querySelector('.prizes .prize').textContent,/Gloves/);
 }finally{w.close()}
});
test('public API exposes only aggregate and selected prize data; personal data is signed-session scoped',async()=>{
 const users={'777':{id:'u1',banned:false,participation_restricted:false},'888':{id:'u2',banned:false,participation_restricted:false},'123':{id:'u3',banned:false,participation_restricted:false},'456':{id:'u4',banned:false,participation_restricted:false},'999':{id:'u5',banned:true,participation_restricted:false}};
 const db={from(table){let filter;const q={select(){return q},eq(_k,v){filter=v;return q},async single(){return {data:config,error:null}},async maybeSingle(){return {data:users[filter]||null,error:null}}};return q},rpc(name){if(name==='rewards_irl_paid_total')return Promise.resolve({data:17500,error:null});let id;const q={order(){return q},async range(a,b){return {data:[viewer,other].slice(a,b+1),error:null}},eq(_k,v){id=v;return q},async maybeSingle(){return {data:[viewer,other].find(x=>x.user_id===id)||null,error:null}}};return q}};
 const app=express();installIrlPublic(app,db,(q,r,n)=>{const a=q.get('x-user');if(!a)return r.sendStatus(401);r.locals.session={twitchUserId:a};n()},'123');const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 try{const pub=await(await fetch(base+'/api/irl/state')).json();assert.equal(pub.total,5);assert.equal(pub.participants,2);assert.equal(pub.tasks,3);assert.equal(pub.amountKopecks,17500);assert.deepEqual(pub.prizes[0],{name:'Gloves',image_url:'https://example.test/skin.png',wear:'FT'});for(const field of ['viewer','other','u1','revision','secret','broadcaster','price'])assert(!JSON.stringify(pub).includes(field));assert.equal((await fetch(base+'/api/irl/me')).status,401);
 const mine=async a=>(await(await fetch(base+'/api/irl/me?user_id=u2',{headers:{'x-user':a}})).json());assert.equal((await mine('777')).tickets,4);assert.equal((await mine('888')).tickets,1);for(const a of ['123','456','999','unknown'])assert.equal((await mine(a)).eligible,false);assert.equal((await fetch(base+'/api/irl/state',{method:'POST'})).status,404);assert.equal((await fetch(base+'/irl')).status,200);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
