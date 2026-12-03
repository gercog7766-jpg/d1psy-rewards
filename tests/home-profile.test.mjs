import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {withHomeProfile} from '../src/home-profile.ts';
import {withSiteNavigation} from '../src/site-navigation.ts';
import {withDropsoRedesign} from '../src/dropso-redesign.ts';
import {cacheDecorativeArtwork,installDecorativeArtwork} from '../src/decorative-artwork.ts';
import express from 'express';

test('decorative graphics are content-addressed and cached separately from private HTML',async()=>{
 const encoded='UklGRgAAAABXRUJQ';
 const css=cacheDecorativeArtwork(`a{background:url(data:image/webp;base64,${encoded})}`);
 const path=css.match(/url\((\/artwork\/[a-f0-9]{64}\.webp)\)/)[1];
 assert.equal(cacheDecorativeArtwork(`a{background:url(data:image/webp;base64,${encoded})}`),css);
 const app=express();installDecorativeArtwork(app);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{const response=await fetch('http://127.0.0.1:'+server.address().port+path);
  assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/webp');
  assert.match(response.headers.get('cache-control'),/immutable/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),Buffer.from(encoded,'base64'));
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('redesigned player pages use the home header and direct inventory link without home artwork',()=>{
 const source='<!doctype html><html><head></head><body><main><button id="gameAction">Play</button></main></body></html>';
 for(const path of ['/upgrader','/shop','/vault','/games/three-doors','/membership','/bank','/bosses/partners','/streamers']){
  const decorated=withDropsoRedesign(withSiteNavigation(source,path),path);
  const html=withHomeProfile(decorated,path);
  assert.equal(withHomeProfile(html,path),html);
  const dom=new JSDOM(html);try{const d=dom.window.document;
   assert.equal(d.querySelectorAll('.ds-new-header').length,1,path);
   assert.equal(d.querySelector('#dropsoSiteSidebar'),null,path);
   assert.equal(d.querySelector('.ds-header-avatar').getAttribute('href'),'/account?view=profile');
   assert(d.querySelector('.ds-more-panel a[href="/bosses"]'));
   assert(d.querySelector('#gameAction'));
   assert(!d.querySelector('#dsHomeProfileStyle'));
   assert(!d.getElementById('dsSharedHeaderStyle').textContent.includes('data:image/'));
  }finally{dom.window.close()}
 }
});
const fixture='<!doctype html><html><head></head><body data-account-design="neon"><main><a id="s2PreorderPromo" href="/battle-pass/season-2">S2</a><section class="dashboard-live-strip">Live</section><div id="levelWidget">LVL 24</div><section class="card"><h2>Выигрыши</h2><div id="inventory"><button id="claim">Забрать</button></div></section><div class="top"><b id="coinBalance">42 монет</b></div></main></body></html>';
test('Trade URL form is moved intact below inventory and keeps existing save action',async()=>{
 const original=fixture.replace('</body>','<div id="profileModal"><section class="trade-card"><div class="trade-title">Steam Trade URL</div><input id="trade" value="saved-link"><button id="saveBtn">Сохранить</button><p id="saveState"></p></section></div></body>');
 for(const view of ['/account','/account?view=profile','/account?view=profile#trade-settings']){
  const dom=new JSDOM(withHomeProfile(original,'/account'),{url:'https://dropso.test'+view,runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,d=w.document;const input=d.getElementById('trade'),save=d.getElementById('saveBtn');let saved=0;save.onclick=()=>saved++;w.fetch=async()=>({ok:true,json:async()=>({})});
  try{w.eval(d.getElementById('dsHomeProfileScript').textContent);d.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,20));const settings=d.getElementById('trade-settings');assert.equal(settings.previousElementSibling,d.querySelector('.ds-inventory-panel'));assert.equal(settings.hasAttribute('data-ds-section-hidden'),view==='/account');assert.equal(d.getElementById('trade'),input);assert.equal(input.value,'saved-link');assert.equal(d.getElementById('saveBtn'),save);save.click();assert.equal(saved,1);assert.equal(d.querySelectorAll('#trade').length,1)}finally{w.close()}
 }
});
for(const view of ['home','profile'])test('Reference account '+view+' preserves actual inventory and exposes routes',async()=>{let html=withHomeProfile(fixture,'/account');assert.equal(withHomeProfile(html,'/account'),html);const dom=new JSDOM(html,{url:'https://dropso.test/account'+(view==='profile'?'?view=profile':''),runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,d=w.document;const original=d.getElementById('claim');let calls=0;original.onclick=()=>calls++;w.fetch=async()=>({ok:true,json:async()=>({twitch_login:'Viewer',twitch_user_id:'42',stars:{entitlements:{tier:'plus'}}})});try{w.eval(d.getElementById('dsHomeProfileScript').textContent);d.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,20));assert.equal(d.body.dataset.dsHomeProfile,view);assert.equal(d.querySelectorAll('.ds-home-tile').length,12);assert.equal(d.querySelector('.ds-new-home #s2PreorderPromo').getAttribute('href'),'/battle-pass/season-2');assert.equal(d.querySelector('.ds-profile-level #levelWidget').textContent,'LVL 24');assert.equal(d.querySelector('.ds-inventory-panel').hasAttribute('data-ds-section-hidden'),view==='home');assert.equal(d.getElementById('claim'),original);original.click();assert.equal(calls,1);assert.equal(d.getElementById('dsProfileName').textContent,'Viewer');assert.equal(d.getElementById('dsTier').textContent,'DROPSO PLUS');assert(d.querySelector('.ds-more-panel a[href="/bonuses"]'));assert(d.querySelector('.ds-more-panel a[href="/games"]'));assert.equal(d.getElementById('dsWallet').textContent,'42 монет')}finally{w.close()}});
