import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {JSDOM} from 'jsdom';
import {pilotHtml} from '../src/streamer-live-ui.ts';
import {installPartnerLive} from '../src/partner-live.ts';
import {installDropsoConnect} from '../src/dropso-connect.ts';
import {connectHtml,connectJs} from '../src/dropso-connect-ui.ts';

const auth=(q,r,n)=>{const a=q.get('x-actor');if(!a)return r.sendStatus(401);r.locals.session={twitchUserId:a};n()};
async function serve(app,fn){const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));try{await fn('http://127.0.0.1:'+server.address().port)}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}}
test('streamer overview has nine distinct tabs and keeps all former anchor sections',()=>{
 const dom=new JSDOM(pilotHtml(false));try{const d=dom.window.document,links=[...d.querySelectorAll('.streamer-tabs a')];assert.equal(links.length,10);assert.deepEqual(links.map(a=>a.textContent),['Обзор','MOST WANTED','Челленджи','LIVE BOSS','LIVE CENTER','DROPSO Connect','Интеграции','DROPSO BOT','Баллы Twitch','FACEIT · OBS']);assert(d.querySelector('.streamer-tabs a[href="/streamer/twitch-rewards"]'));assert.equal(links.filter(a=>a.hasAttribute('aria-current')).length,1);for(const id of ['dropPanel','promoPanel','obsPanel','historyPanel','streamMaterials'])assert(d.getElementById(id));assert(!d.querySelector('.streamer-tabs a[href^="#"]'));assert(!d.querySelector('#dashboard .sn-hero'));assert(d.querySelector('#connect').closest('[hidden]'))}finally{dom.window.close()}
});
test('LIVE tabs retain distinct sections and integrations retain all five providers plus EventSub',async()=>{
 const app=express();installPartnerLive(app,{},auth,'https://dropso.site');
 await serve(app,async base=>{for(const tab of ['boss','center','integrations']){const res=await fetch(base+'/streamer/live?tab='+tab,{headers:{'x-actor':'200'}});assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);const dom=new JSDOM(await res.text());try{const d=dom.window.document;assert.equal(d.body.dataset.liveTab,tab);assert.equal(d.querySelectorAll('.streamer-tabs [aria-current]').length,1);assert.equal(d.querySelector('#kind').closest('section').dataset.livePanel,'boss');assert.equal(d.querySelector('#enabled').closest('section').dataset.livePanel,'center');assert.equal(d.querySelector('#providers').closest('section').dataset.livePanel,'integrations');for(const id of ['pilotTwitchState','authorization','twitchProvider','daProvider','ihaqProvider','donliProvider'])assert(d.getElementById(id));assert.equal(d.querySelector('section a[href="/streamer/connect"]'),null)}finally{dom.window.close()}}});
});
test('Connect browser-only sign-in and partner authorization never grant owner routes',async()=>{
 const app=express();app.use(express.json());const calls=[];
 const db={from(table){const filters={};const q={select(){return q},eq(k,v){filters[k]=v;return q},async maybeSingle(){return {data:table==='rewards_streamers'?{twitch_broadcaster_id:'100'}:filters.broadcaster_id==='200'?{broadcaster_id:'200'}:null,error:null}}};return q},async rpc(name,args){calls.push({name,args});return {data:name==='rewards_connect_channel_allowed'?args.p_actor==='200'||args.p_actor==='100':{ok:true},error:null}}};
 // Even a user passing the generic admin middleware must pass the owner check.
 installDropsoConnect(app,auth,db,auth,'100');
 new Function(connectJs);assert.doesNotMatch(connectHtml,/Создать ключ на 24 часа|id="keyBox"|id="key"/);assert.match(connectHtml,/Войти через DROPSO/);
 await serve(app,async base=>{const h={'x-actor':'200'},owner={'x-actor':'100'},post=(path,headers,body={})=>fetch(base+path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await fetch(base+'/connect/settings',{headers:h,redirect:'manual'})).headers.get('location'),'/streamer/connect');
 assert.equal((await fetch(base+'/connect/settings',{headers:owner,redirect:'manual'})).headers.get('location'),'/admin/connect');
 for(const path of ['/admin/connect','/admin/connect/download','/api/admin/connect'])assert.equal((await fetch(base+path,{headers:h})).status,403);
 assert.equal((await post('/api/admin/connect/revoke',h)).status,403);
 assert.equal((await post('/api/admin/connect/key',owner)).status,410);
 assert.equal((await post('/api/streamer/connect/key',h)).status,410);
 assert.equal((await fetch(base+'/streamer/connect',{headers:{'x-actor':'300'}})).status,403);
 const r=await fetch(base+'/streamer/connect',{headers:h});assert.equal(r.status,200);const dom=new JSDOM(await r.text());try{const d=dom.window.document;assert.equal(d.querySelector('.streamer-tabs [aria-current]').textContent,'DROPSO Connect');assert.equal(d.querySelector('a[href="/admin"]'),null);assert.equal(d.querySelector('#key'),null);assert(d.querySelector('a[href="/streamer/connect/download"]'))}finally{dom.window.close()}
 assert.equal((await post('/api/streamer/connect/revoke',h,{broadcaster:'100'})).status,400);
 assert.equal((await post('/api/streamer/connect/revoke',h)).status,200);assert.equal(calls.at(-1).args.p_actor,'200');assert.equal(calls.at(-1).args.p_action,'revoke');
 assert(!calls.some(x=>x.args?.p_action==='key'));
 });
});

