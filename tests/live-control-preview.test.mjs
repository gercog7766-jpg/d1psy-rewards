import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {JSDOM} from 'jsdom';
import {createLiveControlDemo,liveControlAlert,installLiveControlPreview} from '../src/live-control-preview.ts';
import {liveControlPreviewHtml,liveControlPreviewJs,liveControlObsHtml,liveControlObsJs} from '../src/live-control-preview-ui.ts';

const sample={name:'MEME ALERT',viewer:'PlayerOne',price:100,duration:7,volume:35,position:'center',theme:'purple',effect:'meme',message:'Тестовый алерт'};
test('demo validates bounded settings, rejects extra data, expires, rotates and never overlaps',()=>{
 let now=1000000;const demo=createLiveControlDemo(()=>now);
 assert(!demo.trigger(sample));const a=demo.create();assert.match(a.token,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(demo.status().connected,false);assert.equal(demo.poll('wrong'),null);assert.equal(demo.poll(a.token).event,null);assert(demo.status().connected);
 for(const invalid of [{...sample,price:0},{...sample,duration:21},{...sample,volume:101},{...sample,position:'anything'},{...sample,message:'x'.repeat(121)},{...sample,mediaUrl:'https://example.test/a.mp4'}])assert(!liveControlAlert.safeParse(invalid).success);
 const e=demo.trigger(sample);assert(e);assert.equal(demo.trigger(sample),null);assert.equal(demo.poll(a.token).event.id,e.id);
 now+=7001;assert.equal(demo.poll(a.token).event,null);assert.notEqual(demo.trigger(sample).id,e.id);
 demo.stop();assert.equal(demo.poll(a.token).event,null);
 const b=demo.create();assert.notEqual(b.token,a.token);assert.equal(demo.poll(a.token),null);
 now+=30*60000;assert.equal(demo.poll(b.token),null);assert(!demo.status().active);const c=demo.create();demo.revoke();assert.equal(demo.poll(c.token),null);
});
test('preview HTML and scripts are safe, display synthetic alert and clear on stop',async()=>{
 new Function(liveControlPreviewJs);new Function(liveControlObsJs);
 const dom=new JSDOM(liveControlPreviewHtml,{url:'https://dropso.test/admin/live-control-preview',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,d=w.document;const calls=[];w.fetch=async(path,opts)=>{calls.push({path,opts});return {ok:true,json:async()=>({active:false,connected:false})}};
 try{w.eval(liveControlPreviewJs);d.getElementById('viewer').value='<img src=x onerror=alert(1)>';d.getElementById('volume').value='0';d.getElementById('alertForm').dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal(d.querySelector('.viewer').textContent,'<img src=x onerror=alert(1)>');assert.equal(d.querySelector('#stage img'),null);assert.match(d.querySelector('#stage').textContent,/TEST · без списания/);d.getElementById('localStop').click();assert.equal(d.querySelector('#stage').children.length,0);assert(calls.every(c=>c.path==='/api/admin/live-control-preview'));assert(liveControlObsHtml.includes('class="obs"'))}finally{w.close()}
});
test('preview disabled by default, owner-only mutation, same-origin POST and isolated OBS capability',async()=>{
 const app=express();app.use(express.json());const auth=(q,r,n)=>{if(!q.get('x-user'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-user')};n()};
 installLiveControlPreview(app,auth,{origin:'https://dropso.test',ownerId:'99',enabled:false});
 const disabled=app.listen(0,'127.0.0.1');await new Promise(r=>disabled.once('listening',r));
 try{assert.equal((await fetch('http://127.0.0.1:'+disabled.address().port+'/admin/live-control-preview')).status,404)}finally{disabled.closeAllConnections();await new Promise(r=>disabled.close(r))}
 const enabled=express();enabled.use(express.json());installLiveControlPreview(enabled,auth,{origin:'https://dropso.test',ownerId:'99',enabled:true});
 const server=enabled.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const post=(path,body,user='99',origin='https://dropso.test')=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','x-user':user,Origin:origin},body:JSON.stringify(body)});
 try{const p='/api/admin/live-control-preview';assert.equal((await fetch(base+'/admin/live-control-preview')).status,401);assert.equal((await fetch(base+'/admin/live-control-preview',{headers:{'x-user':'88'}})).status,403);assert.equal((await post(p+'/session',{},'88')).status,403);assert.equal((await post(p+'/session',{},'99','https://evil.test')).status,403);const response=await post(p+'/session',{});assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);const token=new URL((await response.json()).url).hash.slice(1);const obs='/api/obs/live-control-demo/poll';assert.equal((await post(obs,{token:'a'.repeat(43)},'')).status,403);assert.equal((await post(p+'/trigger',sample)).status,200);assert.equal((await post(p+'/trigger',sample)).status,409);assert.equal((await(await post(obs,{token},'')).json()).event.alert.name,sample.name);await post(p+'/stop',{});assert.equal((await(await post(obs,{token},'')).json()).event,null);await post(p+'/revoke',{});assert.equal((await post(obs,{token},'')).status,403);assert.equal((await fetch(base+'/live-control')).status,404);assert.equal((await post('/api/me/live-control/buy',{})).status,404)}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
