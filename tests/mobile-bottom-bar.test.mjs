import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {withMobileBottomBar} from '../src/mobile-bottom-bar.ts';

const page='<!doctype html><html><head></head><body><header class="ds-new-header"><nav></nav></header><main><button id="existing">OK</button></main></body></html>';
test('mobile menu script initializes without matchMedia in nonvisual DOM',()=>{
 const dom=new JSDOM(withMobileBottomBar(page,'/shop'),{runScripts:'outside-only'});
 try{const w=dom.window;assert.doesNotThrow(()=>w.eval(w.document.getElementById('dropsoMobileMenuScript').textContent));}finally{dom.window.close()}
});
test('one mobile bar covers player pages without duplicating home cards, profile or primary navigation',()=>{
 for(const path of ['/account','/games','/games/night-run','/upgrader','/shop','/membership','/winterfest','/most-wanted','/challenges','/savings','/bosses/partners','/battle-pass/season-2','/profile/customize','/notifications','/community']){
  const html=withMobileBottomBar(page,path);assert.equal(withMobileBottomBar(html,path),html);
  const dom=new JSDOM(html);try{const d=dom.window.document;
   assert.equal(d.querySelectorAll('#dropso-mobile-bar').length,1,path);
   assert.deepEqual([...d.querySelectorAll('#dropso-mobile-bar a')].map(a=>a.textContent),['Главная','Игры','Апгрейдер','Магазин']);
   assert.equal(d.querySelector('#dropsoMobileMenuToggle').textContent,'Меню');
   const hrefs=[...d.querySelectorAll('#dropso-mobile-bar a,#dropsoMobileMenu a')].map(a=>a.getAttribute('href'));
   assert.equal(new Set(hrefs).size,hrefs.length);
   assert.deepEqual([...d.querySelectorAll('#dropsoMobileMenu a')].map(a=>a.getAttribute('href')),['/steam-topup','/membership','/bonuses','/collections','/community','/contracts','/games/three-doors','/games/pick','/predict','/suggestions','/account#application']);
   for(const href of ['/most-wanted','/account?view=profile','/bosses/partners','/battle-pass/season-2','/advent','/savings','/statistics','/referrals','/notifications','/users','/level','/vault','/season','/predict/major-pickem'])assert(!hrefs.includes(href),href);
   assert.equal(d.getElementById('existing').textContent,'OK');assert.equal(d.querySelectorAll('#dropso-mobile-bar [aria-current]').length,1);
   assert.match(d.getElementById('dropso-mobile-bar-style').textContent,/safe-area-inset-bottom/);
  }finally{dom.window.close()}
 }
 for(const path of ['/','/admin','/admin/most-wanted/preview','/obs/boss','/streamer/obs','/api/me','/auth/twitch','/desktop'])assert.equal(withMobileBottomBar(page,path),page);
});

test('mobile menu opens and closes, restores focus and closes when switching to desktop',()=>{
 const dom=new JSDOM(withMobileBottomBar(page,'/games/night-run'),{runScripts:'outside-only'}),w=dom.window,d=w.document;
 try{const dialog=d.getElementById('dropsoMobileMenu'),toggle=d.getElementById('dropsoMobileMenuToggle');let onChange;const media={matches:true,addEventListener:(_,fn)=>onChange=fn};w.matchMedia=()=>media;
  dialog.showModal=()=>dialog.open=true;dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new w.Event('close'))};w.eval(d.getElementById('dropsoMobileMenuScript').textContent);
  assert.equal(d.querySelector('#dropso-mobile-bar [aria-current]').getAttribute('href'),'/games');toggle.click();assert(dialog.open);assert.equal(toggle.getAttribute('aria-expanded'),'true');d.getElementById('dropsoMobileMenuClose').click();assert(!dialog.open);assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(d.activeElement,toggle);toggle.click();media.matches=false;onChange();assert(!dialog.open);
 }finally{w.close()}
});

test('mobile installation guide opens on the first tap before PWA initialization',()=>{
 const dom=new JSDOM(withMobileBottomBar(page,'/shop'),{url:'https://dropso.test/shop',runScripts:'outside-only'});
 const w=dom.window,d=w.document;
 try{
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  for(const id of ['dropsoMobileMenuScript','d1PwaDialogScript'])w.eval(d.getElementById(id).textContent);
  const menu=d.getElementById('dropsoMobileMenu'),panel=d.getElementById('d1PwaPanel');
  const toggle=d.getElementById('dropsoMobileMenuToggle'),link=menu.querySelector('[href="/account#application"]');
  for(let i=0;i<2;i++){
   toggle.click();assert(menu.open);
   link.click();assert(panel.open);assert(!menu.open);
   assert.match(panel.textContent,/Поделиться/);assert.match(panel.textContent,/Google Chrome/);
   assert.equal(w.location.href,'https://dropso.test/shop');
   d.getElementById('d1PwaClose').click();assert.equal(d.activeElement,toggle);
  }
 }finally{w.close()}
});
