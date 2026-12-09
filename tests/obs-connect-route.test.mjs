import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {JSDOM} from 'jsdom';
import {installObsHotfix} from '../src/obs-hotfix.ts';

test('OBS Connect page is registered and serves the transparent winner overlay',async()=>{
 const proto=express.application,original=proto.get;
 let app;
 try{
  installObsHotfix();
  app=express();
  app.get('/health',(_q,r)=>r.json({ok:true}));
  proto.get=original;
  const server=app.listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));
  try{
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/obs/connect');
   assert.equal(response.status,200);
   const html=await response.text();
   assert(html.includes('connectWinner'));
   assert(html.includes('connectEvent'));
   assert(html.includes('connectPrize'));
   assert.match(html,/\.box\{position:relative;width:290px/);
   assert.match(html,/transform:rotate\(-2\.5deg\)/);
   assert.match(html,/id="connectPrize"[\s\S]*?id="connectWinner"[\s\S]*?id="connectEvent"/);
   assert(html.includes('Получил:'));assert(html.includes('За:'));
   assert(html.includes('/api/public/connect/state'));
   assert((response.headers.get('cache-control')||'').includes('no-store'));
   const dom=new JSDOM(html,{url:'https://dropso.site/obs/connect',runScripts:'outside-only'}),w=dom.window,d=w.document;const timeouts=[];let tick;
   try{w.setTimeout=fn=>{timeouts.push(fn);return 1};w.setInterval=fn=>{tick=fn;return 1};
   const items=[{id:'one',winner:'<b>player</b>',event:'3 убийства за раунд',prize:'Skin',image:'https://dropso.site/skin.webp'},{id:'two',winner:'player2',event:'Победа в раунде',prize:'15 монет',image:null}];w.fetch=async()=>({ok:true,json:async()=>({visible:true,items})});w.eval(d.querySelector('script').textContent);await new Promise(r=>setImmediate(r));
   assert(d.getElementById('connectWrap').classList.contains('visible'));assert.equal(d.getElementById('connectWinner').textContent,'<b>player</b>');assert.equal(d.getElementById('connectWinner').children.length,0);assert.equal(d.getElementById('connectEvent').textContent,'3 убийства за раунд');assert.equal(d.getElementById('connectPrize').textContent,'Skin');assert(!d.getElementById('connectImage').hidden);assert(d.getElementById('connectIcon').hasAttribute('hidden'));assert.equal(w.getComputedStyle(d.getElementById('connectIcon')).display,'none');d.getElementById('connectImage').dispatchEvent(new w.Event('error'));assert(d.getElementById('connectImage').hidden);assert(!d.getElementById('connectIcon').hasAttribute('hidden'));
   timeouts.shift()();assert.equal(d.getElementById('connectWinner').textContent,'player2');assert.equal(d.getElementById('connectPrize').textContent,'15 монет');assert(d.getElementById('connectImage').hidden);assert(!d.getElementById('connectIcon').hasAttribute('hidden'));timeouts.shift()();assert(!d.getElementById('connectWrap').classList.contains('visible'));await tick();assert(!d.getElementById('connectWrap').classList.contains('visible'));
   }finally{w.close()}
   const partner=new JSDOM(html,{url:'https://dropso.site/obs/connect?channel=22',runScripts:'outside-only'});try{const w=partner.window,d=w.document,timers=[],delays=[];let awarded=false;w.setInterval=(fn,ms)=>{timers.push({fn,ms});return 1};w.setTimeout=fn=>{delays.push(fn);return 1};w.fetch=async(path)=>({ok:true,json:async()=>path.includes('partner-widget-theme')?{theme:{accent:'#22aa88',accent2:'#55ffee',background:'#112233',text:'#ffffff',angle:5,opacity:80}}:awarded?{visible:true,items:[{id:'confirmed',winner:'Partner viewer',event:'Эйс · 5 убийств',prize:'100 монет'}]}:{visible:false,items:[]}});w.eval(d.querySelector('script').textContent);await new Promise(r=>setImmediate(r));assert.equal(d.getElementById('connectWrap').classList.contains('visible'),false);assert.equal(d.documentElement.style.getPropertyValue('--pw-accent'),'#22aa88');awarded=true;await timers.find(t=>t.ms===500).fn();assert(d.getElementById('connectWrap').classList.contains('visible'));assert.equal(d.getElementById('connectPrize').textContent,'100 монет');delays.shift()();assert.equal(d.getElementById('connectWrap').classList.contains('visible'),false);await timers.find(t=>t.ms===500).fn();assert.equal(d.getElementById('connectWrap').classList.contains('visible'),false)}finally{partner.window.close()}
   const demo=new JSDOM(html,{url:'https://dropso.site/obs/connect?preview=1',runScripts:'outside-only'});try{demo.window.fetch=()=>{throw Error('preview must not contact server')};demo.window.eval(demo.window.document.querySelector('script').textContent);assert.equal(demo.window.document.getElementById('connectWinner').textContent,'DROPSO · ТЕСТ');assert(demo.window.document.getElementById('connectPrize').textContent.includes('демонстрация'));}finally{demo.window.close()}
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
 }finally{proto.get=original}
});
