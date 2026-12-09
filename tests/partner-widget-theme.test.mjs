import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {JSDOM} from 'jsdom';
import {installPartnerWidgetThemes,publicPartnerDropState,validWidgetTheme,widgetThemeDefaults} from '../src/partner-widget-theme.ts';
import {partnerWidgetThemeScript} from '../src/partner-widget-render.ts';
import {partnerWidgetEditorHtml,partnerWidgetEditorJs} from '../src/partner-widget-editor.ts';
import {pilotObsHtml,pilotObsJs} from '../src/streamer-live-ui.ts';

const red={...widgetThemeDefaults,accent:'#ff3355',accent2:'#ff9955',angle:8,opacity:70};
const blue={...widgetThemeDefaults,accent:'#1188ff',accent2:'#99eeff',angle:0};
const pause=()=>new Promise(r=>setTimeout(r,25));

test('theme schema has strict safe shape, partner/widget isolation and service-only access',async()=>{
 const db=new PGlite();try{
 await db.exec("create role anon;create role authenticated;create role service_role;create table rewards_streamer_live_profiles(broadcaster_id text primary key);insert into rewards_streamer_live_profiles values('22'),('33');");
 await db.exec(await readFile(new URL('../scripts/sql/partner-widget-theme.sql',import.meta.url),'utf8'));
 await db.exec('set role service_role');
 const put=(actor,kind,theme)=>db.query('insert into rewards_partner_widget_themes(broadcaster_id,kind,theme) values($1,$2,$3) on conflict(broadcaster_id,kind) do update set theme=excluded.theme',[actor,kind,JSON.stringify(theme)]);
 await put('22','drops',red);await put('22','connect',blue);await put('33','drops',blue);await put('22','drops',{...red,angle:12});
 const rows=(await db.query('select broadcaster_id,kind,theme from rewards_partner_widget_themes order by broadcaster_id,kind')).rows;
 assert.deepEqual(rows.map(r=>[r.broadcaster_id,r.kind,r.theme.angle]),[['22','connect',0],['22','drops',12],['33','drops',0]]);
 for(const invalid of [{...red,accent:'url(evil)'},{...red,angle:30},{...red,opacity:100.5},{...red,extra:true}]){assert.equal(validWidgetTheme(invalid),false);await assert.rejects(put('22','drops',invalid))}
 await assert.rejects(put('22','other',red));await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from rewards_partner_widget_themes'),/permission denied/);await db.exec('reset role;set role authenticated');await assert.rejects(db.query('select * from rewards_partner_widget_themes'),/permission denied/);await db.exec('reset role');
 }finally{await db.close()}
});

test('public state retains progress and actual winner only, never active prize fields',()=>{
 const state=publicPartnerDropState({channel:'partner',enabled:true,series:true,secret:'hidden',round:{id:'r',mode:'messages',message_count:8,threshold:10,prize_name:'SECRET',prize_id:'hidden',cost:50,extra:{prize:'SECRET'}},latest:{winner:'Alice',prize:'Last skin',image:'https://example.test/skin',at:'now',secret:'hidden'}});
 assert.equal(state.round.message_count,8);assert.equal(state.round.prize_name,undefined);assert.equal(state.round.cost,undefined);assert.equal(state.latest.prize,'Last skin');assert.equal(state.secret,undefined);assert(!JSON.stringify(state).includes('SECRET'));
 assert.equal(publicPartnerDropState({channel:'partner',latest:{winner:null,prize:'Not awarded'}}).latest,null);
 assert.equal(publicPartnerDropState({round:{prize_name:'SECRET'}}),null);
});

test('HTTP editor enforces approval, same origin, identity and independent save/reset',async()=>{
 const profiles=[{broadcaster_id:'11',login:'owner',status:'approved'},{broadcaster_id:'22',login:'alpha',status:'approved'},{broadcaster_id:'33',login:'beta',status:'approved'},{broadcaster_id:'44',login:'pending',status:'pending'}];
 const themes=[];
 const db={from(table){let op='select',filters=[],rows;const q={select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},in(k,v){filters.push(r=>v.includes(r[k]));return q},upsert(v){op='upsert';rows=v;return q},delete(){op='delete';return q},async maybeSingle(){const r=await q;return {data:r.data?.[0]||null,error:r.error}},then(resolve,reject){try{let data=null;if(op==='select')data=(table==='rewards_streamer_live_profiles'?profiles:themes).filter(r=>filters.every(fn=>fn(r)));if(op==='upsert'){for(const row of rows){const i=themes.findIndex(t=>t.broadcaster_id===row.broadcaster_id&&t.kind===row.kind);if(i>=0)themes[i]=row;else themes.push(row)}}if(op==='delete')for(let i=themes.length-1;i>=0;i--)if(filters.every(fn=>fn(themes[i])))themes.splice(i,1);return Promise.resolve({data,error:null}).then(resolve,reject)}catch(e){return Promise.reject(e).then(resolve,reject)}}};return q}};
 const app=express();app.use(express.json());const auth=(q,r,n)=>{const id=q.get('x-user');if(!id)return r.sendStatus(401);r.locals.session={twitchUserId:id};n()};
 installPartnerWidgetThemes(app,db,auth,'https://dropso.site','11');const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const get=(path,id)=>fetch(base+path,{headers:id?{'x-user':id}:{}});
 const save=(id,body,origin='https://dropso.site')=>fetch(base+'/api/streamer/widgets',{method:'POST',headers:{'x-user':id,'content-type':'application/json',origin},body:JSON.stringify(body)});
 const pub=(kind,channel)=>get('/api/public/partner-widget-theme?kind='+kind+'&channel='+channel).then(r=>r.json());
 try{
 assert.equal((await get('/streamer/widgets')).status,401);assert.equal((await get('/streamer/widgets','11')).status,200);assert.match(await(await get('/streamer/widgets','11')).text(),/Режим владельца/);assert.deepEqual(await(await get('/api/streamer/widgets','11')).json(),{drops:null,connect:null});assert.equal((await save('11',{kind:'both',theme:red})).status,403);assert.equal(themes.length,0);assert.equal((await get('/streamer/widgets','44')).status,403);
 assert.match(await(await get('/streamer/widgets','22')).text(),/Конструктор OBS-виджетов/);
 assert.equal((await save('22',{kind:'drops',theme:red},'https://evil.test')).status,403);
 assert.equal((await save('22',{kind:'drops',theme:red,broadcaster_id:'33'})).status,400);
 assert.equal((await save('22',{kind:'drops',theme:{...red,angle:99}})).status,400);
 assert.equal((await save('22',{kind:'both',theme:red})).status,200);
 assert.equal((await save('33',{kind:'drops',theme:blue})).status,200);
 assert.equal((await save('22',{kind:'connect',theme:blue})).status,200);
 assert.deepEqual(await pub('drops','alpha'),{theme:red});assert.deepEqual(await pub('connect','22'),{theme:blue});assert.deepEqual(await pub('drops','beta'),{theme:blue});assert.deepEqual(await pub('connect','33'),{theme:null});assert.deepEqual(await pub('connect','11'),{theme:null});
 assert.deepEqual(await(await get('/api/streamer/widgets','22')).json(),{drops:red,connect:blue});
 assert.equal((await save('22',{kind:'drops',theme:null})).status,200);assert.deepEqual(await pub('drops','alpha'),{theme:null});assert.deepEqual(await pub('connect','22'),{theme:blue});
 profiles[1].status='pending';assert.equal((await save('22',{kind:'both',theme:red})).status,403);assert.deepEqual(await pub('connect','22'),{theme:null});assert.deepEqual(await pub('drops','beta'),{theme:blue});
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('existing OBS browser hides future prize and applies partner palette without changing progress',async()=>{
 const dom=new JSDOM(pilotObsHtml,{url:'https://dropso.site/streamer/obs?channel=alpha',runScripts:'outside-only'}),w=dom.window,d=w.document;const timers=[];
 let theme=red,win=false;w.setInterval=(fn,ms)=>{timers.push({fn,ms});return 1};w.fetch=async(path)=>({ok:true,json:async()=>path.includes('partner-widget-theme')?{theme}:{channel:'alpha',round:{mode:'messages',message_count:4,threshold:9,prize_name:'SECRET'},latest:win?{winner:'Alice',prize:'Awarded skin',at:new Date().toISOString()}:null}});
 try{w.eval(d.querySelector('script').textContent);await pause();assert(d.documentElement.classList.contains('partner-theme'));assert.equal(d.documentElement.style.getPropertyValue('--pw-accent'),red.accent);assert.equal(d.documentElement.style.getPropertyValue('--pw-angle'),'8deg');assert.equal(d.getElementById('progress').textContent,'4 / 9');assert.equal(d.getElementById('prize').textContent,'');
 win=true;await timers.find(t=>t.ms===1500).fn();await pause();assert.equal(d.getElementById('activityPrize').textContent,'Awarded skin');assert.equal(d.getElementById('activityName').textContent,'Alice');
 theme=null;await timers.find(t=>t.ms===10000).fn();await pause();assert(!d.documentElement.classList.contains('partner-theme'));
 }finally{w.close()}
 const demo=new JSDOM(pilotObsHtml,{url:'https://dropso.site/streamer/obs?preview=1',runScripts:'outside-only'});try{const w=demo.window;w.fetch=()=>{throw Error('preview must never access reward state')};w.eval(pilotObsJs);assert.equal(w.document.getElementById('progress').textContent,'37 / 50');w.dispatchEvent(new w.CustomEvent('dropso-widget-preview-state',{detail:{winner:true}}));assert.match(w.document.getElementById('activityPrize').textContent,/демонстрация/)}finally{demo.window.close()}
 const owner=new JSDOM('<html></html>',{url:'https://dropso.site/obs/connect',runScripts:'outside-only'});try{owner.window.fetch=()=>{throw Error('owner theme must not fetch')};owner.window.setInterval=()=>{throw Error('owner theme must not poll')};owner.window.eval(partnerWidgetThemeScript('connect'));assert(!owner.window.document.documentElement.classList.contains('partner-theme'))}finally{owner.window.close()}
});

test('editor keeps separate drafts and can save the same palette for both widgets',async()=>{
 const dom=new JSDOM(partnerWidgetEditorHtml({id:'22',login:'alpha'}),{url:'https://dropso.site/streamer/widgets',runScripts:'outside-only'}),w=dom.window,d=w.document,calls=[];
 w.fetch=async(path,options)=>{if(options?.method==='POST')calls.push(JSON.parse(options.body));return {ok:true,json:async()=>({drops:red,connect:blue})}};
 try{w.eval(partnerWidgetEditorJs);await pause();assert.equal(d.getElementById('accent').value,red.accent);d.getElementById('angle').value='10';d.getElementById('angle').dispatchEvent(new w.Event('input'));d.getElementById('widgetKind').value='connect';d.getElementById('widgetKind').dispatchEvent(new w.Event('change'));assert.equal(d.getElementById('accent').value,blue.accent);d.getElementById('widgetKind').value='drops';d.getElementById('widgetKind').dispatchEvent(new w.Event('change'));assert.equal(d.getElementById('angle').value,'10');d.getElementById('saveBoth').click();await pause();assert.equal(calls[0].kind,'both');assert.equal(calls[0].theme.angle,10);
 d.getElementById('reset').click();d.getElementById('save').click();await pause();assert.deepEqual(calls[1],{kind:'drops',theme:null});
 }finally{w.close()}
});

test('owner can use both widget demos but never reads or writes production settings',async()=>{const dom=new JSDOM(partnerWidgetEditorHtml({id:'11',login:'preview',demoOnly:true}),{url:'https://dropso.site/streamer/widgets',runScripts:'outside-only'}),w=dom.window,d=w.document;const calls=[];w.fetch=(...args)=>{calls.push(args);throw Error('owner demo must not fetch')};try{w.eval(partnerWidgetEditorJs);await pause();assert.equal(d.getElementById('controls').disabled,false);assert.equal(d.getElementById('dropsUrl').closest('section').hidden,true);d.getElementById('angle').value='10';d.getElementById('angle').dispatchEvent(new w.Event('input'));d.getElementById('saveBoth').click();d.getElementById('widgetKind').value='connect';d.getElementById('widgetKind').dispatchEvent(new w.Event('change'));assert.equal(d.getElementById('angle').value,'10');assert.equal(calls.length,0);assert.match(d.getElementById('status').textContent,/Рабочие виджеты не изменены/)}finally{w.close()}});
