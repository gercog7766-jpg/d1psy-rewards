import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {withHomeProfile} from '../src/home-profile.ts';
import {withSiteNavigation} from '../src/site-navigation.ts';
import {withMobileBottomBar} from '../src/mobile-bottom-bar.ts';
import {withDropsoRedesign} from '../src/dropso-redesign.ts';
import {cacheDecorativeArtwork,installDecorativeArtwork} from '../src/decorative-artwork.ts';
import express from 'express';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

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
 for(const path of ['/upgrader','/shop','/vault','/games/three-doors','/membership','/bosses/partners','/streamers']){
  const decorated=withDropsoRedesign(withSiteNavigation(source,path),path);
  const html=withHomeProfile(decorated,path);
  assert.equal(withHomeProfile(html,path),html);
  const dom=new JSDOM(html);try{const d=dom.window.document;
   assert.equal(d.querySelectorAll('.ds-new-header').length,1,path);
   assert.equal(d.querySelector('#dropsoSiteSidebar'),null,path);
   assert.equal(d.querySelector('.ds-header-avatar').getAttribute('href'),'/account?view=profile');
   assert.deepEqual([...d.querySelectorAll('.ds-header-right>a')].map(a=>a.getAttribute('href')),['/notifications','/account?view=profile','/streamer','/account?view=profile']);
   assert.equal(d.querySelectorAll('.ds-new-header a[href="/streamer"]').length,1);
   assert(d.querySelector('.ds-new-header nav>a[href="/bonuses"]'));for(const href of ['/games','/winterfest','/streamers','/most-wanted'])assert(!d.querySelector(`.ds-new-header nav a[href="${href}"]`));
   for(const href of ['/bosses','/bosses/partners','/bonuses','/games','/statistics','/referrals','/streamers','/notifications'])assert(!d.querySelector(`.ds-more-panel a[href="${href}"]`),path+' '+href);
   assert(d.querySelector('#gameAction'));
   assert(!d.querySelector('#dsHomeProfileStyle'));
   assert(!d.getElementById('dsSharedHeaderStyle').textContent.includes('data:image/'));
  }finally{dom.window.close()}
 }
});
test('implicit-head pages such as challenges receive complete shared header styles',()=>{
 const source='<!doctype html><html lang="ru"><meta charset="utf-8"><title>Челленджи</title><style>body{margin:0}</style><body><main><h1>Челленджи</h1></main></body></html>';
 const html=withHomeProfile(withDropsoRedesign(withSiteNavigation(source,'/challenges'),'/challenges'),'/challenges');
 const dom=new JSDOM(html);try{const d=dom.window.document;assert(d.head.querySelector('#dsSharedHeaderStyle'));assert.match(d.head.querySelector('#dsSharedHeaderStyle').textContent,/\.dropso-site-header\{display:none!important\}/);assert.equal(d.querySelector('.ds-brand img').getAttribute('width'),'39');assert.equal(d.querySelector('main h1').textContent,'Челленджи');assert.equal(d.querySelectorAll('.ds-new-header').length,1)}finally{dom.window.close()}
});
const fixture='<!doctype html><html><head></head><body data-account-design="neon"><main><a id="s2PreorderPromo" href="/battle-pass/season-2">S2</a><section class="dashboard-live-strip">Live</section><div id="levelWidget">LVL 24</div><section class="card"><h2>Выигрыши</h2><div id="inventory"><button id="claim">Забрать</button></div></section><div class="top"><b id="coinBalance">42 монет</b></div></main></body></html>';
test('home cards use distinct cached artwork and the existing MOST WANTED illustration',async()=>{
 const dom=new JSDOM(withHomeProfile(fixture,'/account',false,Date.parse('2026-12-14T18:00Z'))),app=express();installDecorativeArtwork(app);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 try{const d=dom.window.document,css=d.getElementById('dsHomeProfileStyle').textContent,urls=new Set();for(const tile of d.querySelectorAll('.ds-home-tile')){const name=tile.dataset.art;if(name==='wanted'){assert(css.includes('url(/most-wanted/art.webp)'));continue}if(name==='winterfest'){assert(css.includes('url(/winterfest/art.webp)'));continue}if(['streamers','games'].includes(name)){const rule=css.split('\n').find(l=>l.includes('[data-art='+name+']:before'));const url=rule.match(/url\((\/artwork\/[a-f0-9]{64}\.svg\+xml)\)/)[1];assert(!urls.has(url));urls.add(url);const response=await fetch(base+url);assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/immutable/);assert.match(response.headers.get('content-type'),/image\/svg\+xml/);assert.match(await response.text(),/<svg/);continue}const body=await readFile(new URL('../assets/home/'+name+'-v2.webp',import.meta.url));assert.equal(body.toString('ascii',12,16),'VP8 ');assert(body.readUInt16LE(26)>=750);assert(body.readUInt16LE(28)>=500);const url='/artwork/'+createHash('sha256').update(body).digest('hex')+'.webp';assert(css.includes(url));urls.add(url);const response=await fetch(base+url);assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/immutable/);assert.deepEqual(Buffer.from(await response.arrayBuffer()),body)}assert.equal(urls.size,14)}finally{dom.window.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('home uses a single uniform 4-by-3 desktop grid and two equal mobile columns',()=>{
 const dom=new JSDOM(withHomeProfile(fixture,'/account',false,Date.parse('2026-12-14T18:00Z')));try{const d=dom.window.document,grid=d.querySelector('.ds-home-grid'),css=d.getElementById('dsHomeProfileStyle').textContent;assert.equal(grid.children.length,16);assert.equal(grid.children[7].getAttribute("href"),"/winterfest");assert.equal(d.querySelectorAll('.ds-new-home a[href="/winterfest"]').length,1);assert.equal(new Set([...grid.children].map(n=>n.getAttribute('href'))).size,16);for(const href of ['/games','/winterfest','/streamers','/most-wanted'])assert.equal(grid.querySelectorAll(`a[href="${href}"]`).length,1);assert(!d.querySelector('#dsLiveStreamers'));assert(!d.querySelector('#dsMostWantedPreview'));assert.match(css,/\.ds-home-tile\{[^}]*border:1px solid var\(--chosen-frame/);assert.match(css,/\.ds-home-tile\{[^}]*box-shadow:var\(--chosen-glow/);assert([...grid.children].every(n=>n.classList.contains('ds-home-tile')));assert.match(css,/\.ds-home-grid\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\);grid-auto-rows:/);assert.match(css,/\.ds-home-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);grid-auto-rows:/);assert(!css.includes('.ds-home-tile:last-child'));assert(!grid.querySelector('#s2PreorderPromo'))}finally{dom.window.close()}
});
test('active boss and partner raids are promoted above the home banners, inactive raids disappear',async()=>{
 const source=fixture.replace('<main>','<main><a id="bossAccountHero" href="/bosses" data-state="active">LIVE BOSS</a>');
 const dom=new JSDOM(withHomeProfile(source,'/account'),{url:'https://dropso.test/account',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,d=w.document;let rows=[{login:'streamer',status:'active',hp:50,max_hp:100,coins:42},{login:'paused',status:'paused',hp:50,max_hp:100,coins:42}];w.fetch=async path=>({ok:true,json:async()=>path==='/api/public/partner-bosses'?rows:{}});
 try{w.eval(d.getElementById('dsHomeProfileScript').textContent);d.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,25));const root=d.getElementById('dsActiveRaids');assert.equal(d.querySelector('.ds-new-home').firstElementChild,root);assert(!root.hidden);assert(!d.getElementById('dsMainBossSlot').hidden);assert.equal(root.querySelector('#bossAccountHero').dataset.state,'active');assert.equal(root.querySelectorAll('.ds-partner-raid').length,1);assert.match(root.querySelector('.ds-partner-raid').textContent,/streamer/);d.getElementById('bossAccountHero').dataset.state='paused';rows=[];d.dispatchEvent(new w.Event('visibilitychange'));await new Promise(r=>setTimeout(r,25));assert(root.hidden);assert(d.querySelector('.ds-home-tile[href="/bosses"]'));}finally{w.close()}
});
test('own inventory profile restores equipped PLUS frame, background and Advent snowflake',async()=>{
 const style={frame:'gold',background:'nebula',bio:'Привет!',title:'Легенда',advent:['snowflake','cold_blood','advent_drops_2026'],stars:{frame:'plus_frame',background:'plus_background',badge:'plus_badge',title:'plus_title'}};
 const dom=new JSDOM(withHomeProfile(fixture,'/account',false,Date.parse('2026-12-14T18:00Z')),{url:'https://dropso.test/account?view=profile',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,d=w.document;const calls=[];
 w.fetch=async path=>{calls.push(path);return {ok:true,json:async()=>path==='/api/me/profile-style'?{style}:path==='/membership/state'?{stars:{entitlements:{tier:'plus'}}}:{twitch_login:'Viewer',twitch_user_id:'42'}}};
 try{w.eval(d.getElementById('dsHomeProfileScript').textContent);d.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,25));const hero=d.querySelector('.ds-profile-hero'),avatar=d.querySelector('.ds-profile-avatar');assert.equal(hero.dataset.starsBackground,'plus_background');assert.equal(avatar.dataset.starsFrame,'plus_frame');assert.equal(d.querySelector('.ds-header-avatar').dataset.starsFrame,'plus_frame');assert.match(hero.dataset.advent,/snowflake/);assert.match(d.getElementById('dsHomeProfileStyle').textContent,/data-advent~="snowflake"/);assert(d.querySelector('.stars-badge.plus'));assert(d.querySelector('.stars-title.plus'));assert.equal(d.querySelector('.cosmetic-title').textContent,'Легенда');assert.equal(d.querySelector('.advent-profile-title').textContent,'COLD BLOOD');assert(d.querySelector('.advent-profile-medal'));assert.equal(d.getElementById('dsProfileBio').textContent,'Привет!');assert.equal(calls.filter(p=>p==='/api/me/profile-style').length,1)}finally{w.close()}
});
test('Trade URL form is moved intact below inventory and keeps existing save action',async()=>{
 const original=fixture.replace('</body>','<div id="profileModal"><section class="trade-card"><div class="trade-title">Steam Trade URL</div><input id="trade" value="saved-link"><button id="saveBtn">Сохранить</button><p id="saveState"></p></section></div></body>');
 for(const view of ['/account','/account?view=profile','/account?view=profile#trade-settings']){
  const dom=new JSDOM(withHomeProfile(original,'/account'),{url:'https://dropso.test'+view,runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,d=w.document;const input=d.getElementById('trade'),save=d.getElementById('saveBtn');let saved=0;save.onclick=()=>saved++;w.fetch=async()=>({ok:true,json:async()=>({})});
  try{w.eval(d.getElementById('dsHomeProfileScript').textContent);d.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,20));const settings=d.getElementById('trade-settings');assert.equal(settings.previousElementSibling,d.querySelector('.ds-inventory-panel'));assert.equal(settings.hasAttribute('data-ds-section-hidden'),view==='/account');assert.equal(d.getElementById('trade'),input);assert.equal(input.value,'saved-link');assert.equal(d.getElementById('saveBtn'),save);save.click();assert.equal(saved,1);assert.equal(d.querySelectorAll('#trade').length,1)}finally{w.close()}
 }
});
for(const view of ['home','profile'])test('Reference account '+view+' preserves actual inventory and exposes routes',async()=>{let html=withHomeProfile(fixture,'/account',false,Date.parse('2026-12-14T18:00Z'));assert.equal(withHomeProfile(html,'/account'),html);const dom=new JSDOM(html,{url:'https://dropso.test/account'+(view==='profile'?'?view=profile':''),runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window,d=w.document;const original=d.getElementById('claim');let calls=0;original.onclick=()=>calls++;w.fetch=async()=>({ok:true,json:async()=>({twitch_login:'Viewer',twitch_user_id:'42',stars:{entitlements:{tier:'plus'}}})});try{w.eval(d.getElementById('dsHomeProfileScript').textContent);d.dispatchEvent(new w.Event('DOMContentLoaded'));await new Promise(r=>setTimeout(r,20));assert.equal(d.body.dataset.dsHomeProfile,view);assert.equal(d.querySelectorAll('.ds-home-tile').length,16);assert.equal(d.querySelector('.ds-new-home #s2PreorderPromo').getAttribute('href'),'/battle-pass/season-2');assert.equal(d.querySelector('.ds-profile-level #levelWidget').textContent,'LVL 24');assert.equal(d.querySelector('.ds-inventory-panel').hasAttribute('data-ds-section-hidden'),view==='home');assert.equal(d.getElementById('claim'),original);original.click();assert.equal(calls,1);assert.equal(d.getElementById('dsProfileName').textContent,'Viewer');assert.equal(d.getElementById('dsTier').textContent,'DROPSO PLUS');assert(d.querySelector('.ds-new-header nav>a[href="/bonuses"]'));for(const href of ['/games','/winterfest','/streamers','/most-wanted'])assert(!d.querySelector(`.ds-new-header nav a[href="${href}"]`));for(const href of ['/statistics','/referrals'])assert(d.querySelector('.ds-profile-tabs a[href="'+href+'"]'));assert(!d.querySelector('.ds-new-header nav>a[href="/streamers"]'));assert(!d.querySelector('.ds-profile-tabs a[href="/streamers"]'));assert(d.querySelector('.ds-home-tile[href="/streamers"]'));const more=[...d.querySelectorAll('.ds-more-panel a')].map(a=>a.getAttribute('href'));assert.equal(new Set(more).size,more.length);assert([...d.querySelectorAll('.ds-more-panel section')].every(s=>s.querySelector('a')));assert.equal(d.getElementById('dsWallet').textContent,'42 монет')}finally{w.close()}});

test('contracts appear in the desktop header and phone Menu, never as a bottom tab or duplicate More link',()=>{
 for(const path of ['/account','/shop','/contracts']){
 const source=path==='/account'?fixture:'<!doctype html><html><head></head><body><main>Page</main></body></html>';
 const decorated=path==='/account'?withSiteNavigation(source,path):withDropsoRedesign(withSiteNavigation(source,path),path);
 const dom=new JSDOM(withMobileBottomBar(withHomeProfile(decorated,path),path),{runScripts:'outside-only',url:'https://dropso.test'+path});
 const w=dom.window,d=w.document;try{const header=d.querySelector('.ds-new-header')||d.querySelector('.dropso-site-header');assert(header.querySelector('nav>a[href="/contracts"]'),path);assert.equal(d.querySelectorAll('.ds-more-panel a[href="/contracts"]').length,0);assert(d.querySelector('#dropsoMobileMenu a[href="/contracts"]'));assert(!d.querySelector('#dropso-mobile-bar a[href="/contracts"]'));assert(!d.querySelector('a[href="/games/battles"]'));const css=d.getElementById('dropso-mobile-bar-style').textContent;assert.match(css,/@media\(max-width:760px\)/);assert.match(css,/\.ds-new-header>nav[^{]*\{display:none!important\}/);
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};w.eval(d.getElementById('dropsoMobileMenuScript').textContent);d.getElementById('dropsoMobileMenuToggle').click();assert(d.getElementById('dropsoMobileMenu').open);assert.equal(d.querySelector('#dropsoMobileMenu a[href="/contracts"] span').textContent,'Контракты');d.getElementById('dropsoMobileMenuClose').click();assert(!d.getElementById('dropsoMobileMenu').open);
 }finally{w.close()}
 }
});

test('profile and inventory deep links select their view before deferred scripts or API calls',()=>{
 for(const [suffix,serverProfile,view] of [['',false,'home'],['?view=profile',true,'profile'],['#inventory',false,'profile'],['#trade-settings',false,'profile']]){
  const dom=new JSDOM(withHomeProfile(fixture,'/account',serverProfile),{url:'https://dropso.test/account'+suffix,runScripts:'outside-only'});
  try{
   const w=dom.window,d=w.document;
   assert.equal(d.body.dataset.dsHomeProfile,serverProfile?'profile':'home');
   w.eval(d.getElementById('dsInitialView').textContent);
   assert.equal(d.body.dataset.dsHomeProfile,view);
   const other=d.querySelector(view==='home'?'.ds-new-profile':'.ds-new-home');
   assert.equal(w.getComputedStyle(other).display,'none');
  }finally{dom.window.close()}
 }
});

test('Moscow cutoff swaps both retired events and promotes season two into the first of fifteen tiles',()=>{
 const cutoff=Date.parse('2026-12-14T20:59:59Z');
 for(const offset of [-1,0,1]){
  const dom=new JSDOM(withHomeProfile(fixture,'/account',false,cutoff+offset));
  try{
   const d=dom.window.document;
   const arts=[...d.querySelectorAll('.ds-home-grid a')].map(a=>a.dataset.art);
   assert.equal(arts.length,offset<0?16:15);
   if(offset<0){assert(arts.includes('major'));assert(d.querySelector('#s2PreorderPromo'));continue}
   assert.deepEqual(arts,['season2','winterfest','vault','boss','advent','wanted','doors','games','black','streamers','challenges','clans','users','level','savings']);
   assert.deepEqual([...d.querySelectorAll('.ds-home-grid h2')].map(h=>h.textContent),['События','Игры и аукционы','Сообщество']);
   assert.equal(d.querySelector('.ds-home-grid a[href="/games/red-button"]'),null);
   assert.equal(d.querySelectorAll('.ds-home-grid img.ds-designer-art').length,15);
   assert.equal(d.querySelectorAll('.ds-home-stats [data-stat]').length,4);
   assert.doesNotMatch(d.querySelector('.ds-home-stats').textContent,/Лайв-статистика|Обновлено в|За всё время/);
   assert.equal(d.querySelector('#s2PreorderPromo'),null);
   assert.equal(d.querySelector('[data-art=season2]').getAttribute('href'),'/battle-pass/season-2');
   assert.equal(d.querySelector('[data-art=doors]').getAttribute('href'),'/games/three-doors');
  }finally{dom.window.close()}
 }
});
