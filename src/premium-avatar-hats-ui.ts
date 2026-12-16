// A single geometry for the profile preview and the generated 128×128 avatar.
// Align the actual opaque brim (the source files have different transparent margins).
// Keep the top and sides inside a circular avatar as well as a rounded square.
export const hatPlacement={
 santa:[27,-14,82,82],
 antlers:[10,7,108,72],
 elf:[28,-10,75,75]
} as const;
const previewHatGeometry=Object.entries(hatPlacement).map(([name,[x,y,w,h]])=>
 '.ds-hat-preview-art[data-hat='+name+']{left:'+x/128*100+'%;top:'+y/128*100+'%;width:'+w/128*100+'%;height:'+h/128*100+'%}'
).join('\n');

export const avatarHatEditorHtml='<section class="panel ds-hat-editor" id="dsHatEditor" hidden><div class="ds-hat-heading"><div><h2>Новогоднее оформление аватарки</h2><p>Выбери украшение для своей аватарки. Оно будет видно другим игрокам по всему Dropso.</p></div><strong class="ds-hat-tier"></strong></div><div class="ds-hat-layout"><div class="ds-hat-preview-area"><div class="ds-hat-preview" data-avatar-hat-ignore><span>DU</span><img class="ds-hat-preview-photo" alt="" hidden><img class="ds-hat-preview-art" alt="" hidden></div><small>Предпросмотр</small></div><div><div class="ds-hat-options" role="group" aria-label="Украшение аватарки"><button type="button" class="ds-hat-choice" data-hat="santa"><img src="/avatar-hats/art/santa" alt=""><span>Колпак Санты</span></button><button type="button" class="ds-hat-choice" data-hat="antlers"><img src="/avatar-hats/art/antlers" alt=""><span>Оленьи рожки</span></button><button type="button" class="ds-hat-choice" data-hat="elf"><img src="/avatar-hats/art/elf" alt=""><span>Колпак эльфа</span></button><button type="button" class="ds-hat-choice ds-hat-none" data-hat=""><span>Без украшения</span></button></div><div class="ds-hat-actions"><button type="button" class="ds-hat-save" disabled>Сохранить</button><span role="status" class="ds-hat-status"></span></div></div></div></section>';

export const avatarHatCss=String.raw`
.ds-hat-editor{margin:16px 0;padding:20px;border:1px solid #8a56c1;border-radius:16px;background:linear-gradient(145deg,#2c1a42,#191123);color:#f4eaff}
.ds-hat-editor[hidden],.ds-hat-editor [hidden]{display:none!important}
.ds-hat-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}.ds-hat-heading h2{margin:0 0 5px;font-size:19px}.ds-hat-heading p{margin:0;color:#ccbddb;font-size:13px}
.ds-hat-tier{border:1px solid #cd9bff;border-radius:8px;padding:5px 11px;color:#edccff;white-space:nowrap;font-size:12px}
.ds-hat-layout{display:grid;grid-template-columns:144px minmax(0,1fr);align-items:center;gap:20px;margin-top:18px}
.ds-hat-preview-area{text-align:center}.ds-hat-preview-area small{display:block;color:#bcabc9;margin-top:8px}
.ds-hat-preview{width:128px;height:128px;margin:auto;display:grid;place-items:center;position:relative;overflow:hidden;border-radius:22px;border:1px solid #b67ceb;background:#573479;color:#f3e5ff;font:bold 44px sans-serif}
.ds-hat-preview-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.ds-hat-preview-art{position:absolute;max-width:none!important;max-height:none!important;object-fit:contain;object-position:center;border:0!important;border-radius:0!important;pointer-events:none}
${previewHatGeometry}
.ds-hat-options{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.ds-hat-editor .ds-hat-choice{display:flex;min-width:0;min-height:110px;flex-direction:column;justify-content:center;align-items:center;gap:5px;border:1px solid #6f508f;background:#20172e;color:#e9def5;border-radius:11px;padding:7px;cursor:pointer;font:600 12px/1.3 system-ui;text-align:center;transition:border-color .15s,background .15s}
.ds-hat-choice img{width:100%;height:76px;object-fit:contain;pointer-events:none}
.ds-hat-editor .ds-hat-choice[aria-pressed=true]{border:2px solid #ca94ff;background:#452665;box-shadow:0 0 12px #a963e844}
.ds-hat-actions{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-top:12px}.ds-hat-editor .ds-hat-save{padding:9px 18px;font:700 13px system-ui;color:#fff;background:#7b37bd;border:1px solid #ba83f4;border-radius:8px;cursor:pointer}.ds-hat-save:disabled{opacity:.5;cursor:default}.ds-hat-status{color:#d8c6e8;font-size:12px}
[data-ds-hat-fallback-host]{position:relative!important;overflow:hidden!important}[data-ds-hat-fallback]{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;object-fit:cover!important;border-radius:inherit!important;pointer-events:none!important;z-index:1!important}
@media(max-width:620px){.ds-hat-editor{padding:14px}.ds-hat-layout{grid-template-columns:1fr;gap:14px}.ds-hat-options{grid-template-columns:repeat(2,minmax(0,1fr))}.ds-hat-heading{flex-wrap:wrap}}
`;

export const avatarHatScript=String.raw`(()=>{
'use strict';
const hats=new Set(['santa','antlers','elf']),records=new WeakMap(),fallbacks=new WeakMap(),bad=new Map();
const normLogin=v=>typeof v==='string'&&/^[a-zA-Z0-9_]{1,25}$/.test(v)?v.toLowerCase():'';
function rawUrl(v){try{const u=new URL(v);return u.protocol==='https:'&&u.hostname==='static-cdn.jtvnw.net'&&!u.username&&!u.password&&!u.port?u.href:''}catch{return ''}}
function loginFor(el){const explicit=el.closest('[data-avatar-login]');if(explicit)return normLogin(explicit.dataset.avatarLogin);const link=el.closest('a[href^="/users/"]');if(link){try{return normLogin(decodeURIComponent(new URL(link.href,location.href).pathname.split('/')[2]))}catch{}}return ''}
function candidates(){
 const out=[],seen=new Set();
 for(const img of document.querySelectorAll('img[src]')){
  if(img.closest('[data-avatar-hat-ignore]')||img.classList.contains('streamer-backdrop')||img.hasAttribute('data-ds-hat-fallback'))continue;
  const previous=records.get(img),src=img.getAttribute('src')||'',raw=previous&&src===previous.decorated?previous.raw:rawUrl(src),login=loginFor(img);
  if(!raw&&!login&&!previous)continue;
  if(img.hidden&&!previous)continue;
  out.push({el:img,raw,login,image:true});const host=img.closest('[data-avatar-login]');if(host)seen.add(host);
 }
 for(const host of document.querySelectorAll('[data-avatar-login]:not(img)')){
  const login=normLogin(host.dataset.avatarLogin);
  if(seen.has(host)){const prev=fallbacks.get(host);if(prev){prev.remove();fallbacks.delete(host);host.removeAttribute('data-ds-hat-fallback-host')}continue}
  if(login&&!host.closest('[data-avatar-hat-ignore]')&&!host.hidden)out.push({el:host,raw:'',login,image:false});
 }
 return out;
}
let lookup=[],signature='',last=0,busy=false,pending=false,timer=0;
function faceUrl(item){return '/avatar-hats/face/'+encodeURIComponent(item.login)+'?hat='+item.hat}
function apply(items){
 const byLogin=new Map(),byPhoto=new Map();
 for(const row of lookup){if(!hats.has(row.hat)||!normLogin(row.login))continue;byLogin.set(row.login,row);if(row.uniqueUrl&&rawUrl(row.url))byPhoto.set(rawUrl(row.url),row)}
 for(const c of items){
  const found=c.login?byLogin.get(c.login):byPhoto.get(c.raw),el=c.el;
  if(c.image){
   const previous=records.get(el),current=el.getAttribute('src')||'';
   if(!found){if(previous&&current===previous.decorated){if(previous.raw)el.setAttribute('src',previous.raw);else el.removeAttribute('src')}records.delete(el);delete el.dataset.dsHatSource;continue}
   const decorated=faceUrl(found);
   if(current===decorated)continue;
   if((bad.get(decorated)||0)>Date.now()||!c.raw&&!previous)continue;
   records.set(el,{raw:c.raw||previous?.raw||'',decorated});
   el.dataset.dsHatSource=c.raw||previous?.raw||'';
   const onerror=event=>{const state=records.get(el);if(!state||el.getAttribute('src')!==decorated)return;event.stopImmediatePropagation();bad.set(decorated,Date.now()+30000);records.delete(el);delete el.dataset.dsHatSource;if(state.raw)el.setAttribute('src',state.raw)};
   el.addEventListener('error',onerror,{once:true,capture:true});el.addEventListener('load',()=>el.removeEventListener('error',onerror,true),{once:true});
   el.setAttribute('src',decorated);
  }else{
   const previous=fallbacks.get(el);
   if(!found){previous?.remove();fallbacks.delete(el);el.removeAttribute('data-ds-hat-fallback-host');continue}
   const decorated=faceUrl(found);
   if(previous&&previous.parentElement===el){if(previous.getAttribute('src')!==decorated)previous.setAttribute('src',decorated);continue}
   const im=document.createElement('img');im.alt='';im.setAttribute('data-ds-hat-fallback','');im.src=decorated;el.setAttribute('data-ds-hat-fallback-host','');el.append(im);fallbacks.set(el,im);
  }
 }
}
async function scan(force=false){
 if(document.hidden&&!force)return;
 if(busy){pending=true;return}
 const items=candidates(),urls=[...new Set(items.map(x=>x.raw).filter(Boolean))].sort(),logins=[...new Set(items.map(x=>x.login).filter(Boolean))].sort(),key=JSON.stringify([urls,logins]);
 if(!items.length)return;
 if(!force&&key===signature&&Date.now()-last<30000){apply(items);return}
 // Bounded requests; each player/login appears in at most one batch.
 busy=true;
 try{
  const result=[];
  for(let i=0;i<Math.max(urls.length,logins.length);i+=80){
   const r=await fetch('/api/avatar-hats/matches',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({urls:urls.slice(i,i+80),logins:logins.slice(i,i+80)})});
   if(!r.ok)throw Error('lookup');const rows=await r.json();if(!Array.isArray(rows))throw Error('lookup');result.push(...rows)
  }
  lookup=result;signature=key;last=Date.now();
 }catch{lookup=[];signature=key;last=Date.now()}
 finally{busy=false;apply(candidates());if(pending){pending=false;schedule()}}
}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>void scan(),90)}
function refresh(){for(const [k,v] of bad)if(v<Date.now())bad.delete(k);last=0;void scan(true)}
function initEditor(){
 const editor=document.getElementById('dsHatEditor');if(!editor)return;
 const photo=editor.querySelector('.ds-hat-preview-photo'),art=editor.querySelector('.ds-hat-preview-art'),initials=editor.querySelector('.ds-hat-preview span'),tier=editor.querySelector('.ds-hat-tier'),save=editor.querySelector('.ds-hat-save'),status=editor.querySelector('.ds-hat-status'),choices=[...editor.querySelectorAll('[data-hat]')].filter(n=>n.tagName==='BUTTON');
 let selected=null,saved=null,saving=false;
 function render(){for(const choice of choices)choice.setAttribute('aria-pressed',String((choice.dataset.hat||null)===selected));art.hidden=!selected;if(selected){art.dataset.hat=selected;art.src='/avatar-hats/art/'+selected}else art.removeAttribute('src');save.disabled=saving||selected===saved}
 for(const choice of choices)choice.addEventListener('click',()=>{if(saving)return;selected=choice.dataset.hat||null;status.textContent='';render()});
 save.addEventListener('click',async()=>{if(saving||selected===saved)return;saving=true;status.textContent='Сохраняем…';render();
  try{const r=await fetch('/api/me/avatar-hat',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({hat:selected})});if(!r.ok){if(r.status===403){editor.hidden=true;refresh();return}throw Error('save')}const data=await r.json();saved=selected=hats.has(data.hat)?data.hat:null;status.textContent='Сохранено';refresh()}catch{status.textContent='Не удалось сохранить. Попробуй ещё раз.'}finally{saving=false;render()}
 });
 fetch('/api/me/avatar-hat',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
  if(!data||!['lite','plus'].includes(data.tier))return;
  tier.textContent='DROPSO '+data.tier.toUpperCase();initials.textContent=Array.from(String(data.name||data.login||'?')).slice(0,2).join('').toUpperCase();
  const url=rawUrl(data.avatar);if(url){photo.src=url;photo.hidden=false;photo.onerror=()=>photo.hidden=true}
  selected=saved=hats.has(data.hat)?data.hat:null;render();editor.hidden=false;
 }).catch(()=>{});
}
function start(){initEditor();schedule();new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['src','data-avatar-login','hidden']});setInterval(refresh,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});window.addEventListener('pageshow',refresh)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();`;
