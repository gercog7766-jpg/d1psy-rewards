import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {JSDOM} from 'jsdom';
import {installIrlPreview,irlPreviewHtml,irlPreviewSample,irlPreviewSteps} from '../src/irl-chat-control-preview.ts';

test('IRL preview is read-only and restricted to the configured admin owner',async()=>{
 const app=express();const admin=(q,r,n)=>{const actor=q.get('x-test-admin');if(!actor)return r.sendStatus(401);if(actor==='viewer')return r.sendStatus(403);r.locals.session={twitchUserId:actor};n()};
 installIrlPreview(app,admin,'123');
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const [actor,status] of [['',401],['456',403],['viewer',403],['123',200]]){
   const response=await fetch(base+'/admin/irl/preview',{headers:actor?{'x-test-admin':actor}:{}});assert.equal(response.status,status);assert.match(response.headers.get('cache-control'),/no-store/);
   if(status===200){assert.match(response.headers.get('x-robots-tag'),/noindex/);assert.match(await response.text(),/data-irl-preview="draft"/)}
  }
  for(const path of ['/irl','/irl/chat-control','/api/irl','/api/admin/irl/start','/api/admin/irl/publish']){
   for(const method of ['GET','POST'])assert.equal((await fetch(base+path,{method,headers:{'x-test-admin':'123'}})).status,404);
  }
  assert.equal((await fetch(base+'/admin/irl/preview',{method:'POST',headers:{'x-test-admin':'123'}})).status,404);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});

test('IRL design includes every reference panel but cannot perform a payment or award',()=>{
 const dom=new JSDOM(irlPreviewHtml),d=dom.window.document;
 try{
  assert.equal(d.querySelector('meta[name=robots]').content,'noindex,nofollow');
  assert.match(d.querySelector('h1').textContent,/CHAT CONTROL/);
  assert.match(d.querySelector('.notice').textContent,/Закрытая подготовка/);
  assert.equal(d.querySelectorAll('.panel').length,7);
  assert.equal(d.querySelectorAll('.prize').length,3);
  assert.equal(d.querySelectorAll('.stat-row').length,4);
  assert.equal(d.querySelectorAll('.route-examples .example').length,3);
  assert.equal(d.querySelectorAll('.rules li').length,3);
  assert.equal(d.querySelectorAll('.hero button:not(:disabled),.support button:not(:disabled),iframe').length,0);assert(d.querySelector('#irlConfig'));assert(d.querySelector('#irlBegin').disabled);assert(d.querySelector('#irlClose').disabled);assert(d.querySelector('#irlSave').disabled);assert.equal(d.querySelector('script').getAttribute('src'),'/admin/irl/settings.js');
  assert.deepEqual([...d.querySelectorAll('a')].map(a=>a.getAttribute('href')),['#irlSettings','/admin']);
  assert.equal(d.querySelector('.step-number').textContent,'0');
  assert.match(d.querySelector('.distance').textContent,/0 м/);
  assert.equal(irlPreviewSteps(irlPreviewSample.donations),0);
  assert.deepEqual([100,250,500].map(irlPreviewSteps),[40,100,200]);
  assert.match(d.querySelector('.stat-list').textContent,/0 ₽/);
 }finally{dom.window.close()}
});
