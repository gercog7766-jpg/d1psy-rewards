export const communityClient=String.raw`(()=>{
'use strict';
if(window!==window.top||document.getElementById('dropso-community-root'))return;
const admin=['/admin/community','/community/moderation'].includes(location.pathname),full=location.pathname==='/community';
const root=document.createElement('div');root.id='dropso-community-root';
const box=root.attachShadow({mode:'open'});
const $=id=>box.getElementById(id);
const node=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a};
const button=(text,fn,cls)=>{const a=node('button',text,cls);a.type='button';a.onclick=fn;return a};
const link=(text,href)=>{const a=node('a',text);a.href=href;return a};
const time=t=>new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const errors={links:'Внешние ссылки запрещены',chat_rate_limit:'Слишком часто или повтор сообщения. Попробуй позже.',restricted:'Отправка ограничена',forbidden:'Доступ ограничен',gone:'Сообщение или пользователь недоступны',reason_required:'Укажи причину',duplicate:'Жалоба уже отправлена',message_rate_limit:'Слишком много сообщений',contact_unavailable:'Диалог недоступен',invalid_message:'Проверь текст сообщения'};
async function api(path,body){
 const r=await fetch(path.startsWith('/')?path:'/api/me/community/'+path,{cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){const e=Error(errors[data.error]||'Не удалось выполнить действие. Повтори позже.');e.code=r.status;throw e}
 return data;
}
const social=(path,body)=>api('/api/me/social/'+path,body);
const wide=matchMedia('(min-width: 1280px)');
let me,opened=false,mode='chat',peer='',reply=null,stream,loading=false,pending=false,sending=false,initial=true,revision=0,signature='',lastRead=0,sendKey,focusBefore;
const storage=(k,v)=>{try{const key='dropso:'+me.login+':'+k;if(v===undefined)return localStorage.getItem(key);localStorage.setItem(key,v)}catch{return null}};
const storeDraft=(v)=>{try{const k='dropso-draft:'+me.login+':'+mode+':'+peer;if(v===undefined)return sessionStorage.getItem(k)||'';sessionStorage.setItem(k,v)}catch{return ''}};
const roles={owner:'Владелец',admin:'Админ',mod:'Модератор'};
const verbs={warn:'Предупреждение',mute:'Мут',ban:'Бан в чате',restore:'Ограничения сняты',grant:'Назначен модератор',revoke:'Роль модератора снята',report:'Жалоба',resolve:'Жалоба закрыта',config:'Настройки',announce:'Объявление',delete:'Удаление'};
const tones={lilac:'#c9a7ff',mint:'#60e6c6',rose:'#ff95bc',gold:'#ffd379',ice:'#89cfff'};
const staff=()=>Object.hasOwn(roles,me.role);
function build(){
 box.innerHTML='<style>'+
 ':host{all:initial;font:14px/1.45 system-ui,sans-serif;color:#f6f2ff;color-scheme:dark;--edge:#342945;--dim:#b7abc9;--purple:#c7a6ff}*{box-sizing:border-box} [hidden]{display:none!important}button,input,textarea,select{font:inherit;color:inherit}button,a{cursor:pointer;color:inherit;background:none;border:0;text-decoration:none;padding:7px 10px;border-radius:10px;font-weight:600}button:hover,a:hover{background:#33284c}button:disabled{opacity:.48;cursor:default}button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid #bc9aff;outline-offset:1px}button.primary,.primary{background:#7742df;color:white}button.primary:hover{background:#8c58f1}small,time{color:var(--dim);font-size:11px}h2,h3,p{margin:0}h2{font-size:17px}h3{font-size:14px}input,textarea,select{padding:10px;border-radius:11px;border:1px solid #4d3c62;background:#100e1a;min-width:0;width:100%}input[type=checkbox]{width:auto;accent-color:#9058ef}textarea{resize:none;max-height:120px}#panel,#toggle,#toasts{position:fixed;right:0;z-index:9900}#panel{top:0;width:332px;max-width:100vw;height:100vh;height:100dvh;background:linear-gradient(180deg,#211831,#130f20 21%);border-left:1px solid var(--edge);display:flex;flex-direction:column;box-shadow:-8px 0 34px #06030f33;padding-top:env(safe-area-inset-top)}'+
 '#toggle{right:16px;bottom:calc(18px + env(safe-area-inset-bottom));box-shadow:0 6px 28px #06030f66;border:1px solid #aa87ff;padding:11px 16px;border-radius:24px}#toasts{bottom:calc(76px + env(safe-area-inset-bottom));right:16px;width:min(314px,92vw);display:grid;gap:8px;z-index:12020}#panel:not([hidden])~#toasts{right:346px;bottom:18px}.toast{display:flex;align-items:start;gap:4px;padding:8px;border:1px solid #6f529b;border-radius:16px;box-shadow:0 12px 40px #09041288;background:#251b38}.toast button:first-child{text-align:left;flex:1;overflow-wrap:anywhere;white-space:pre-line}.toast strong{color:var(--purple)}header,nav,.line,.actions{display:flex;align-items:center;gap:5px}header{padding:13px 12px 8px}header h2{flex:1;display:flex;align-items:center;gap:8px}header svg{display:block;width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}header button{padding:7px;color:#ddd3ef}header h2 svg{color:#c6a5ff}#bell{display:flex;align-items:center;gap:3px}nav{margin:4px 12px 10px;background:#100d1c;padding:4px;border-radius:13px}nav button{flex:1;color:#b9adc9;font-size:13px}nav button[aria-pressed=true]{background:#473168;color:#fff}#list{flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#493566 transparent;padding:8px 13px;overflow-wrap:anywhere;min-height:0}'+
 '.entry{padding:9px 2px 9px 38px;position:relative}.entry .avatar{position:absolute;top:11px;left:0;padding:0;width:30px;height:30px;border-radius:50%;overflow:hidden;background:linear-gradient(145deg,#54397c,#342449);color:#e6d4ff;font-size:13px;font-weight:700}.avatar img{width:100%;height:100%;object-fit:cover}.entry .line button:last-child{padding:0 3px;color:#a49ab9;font-size:11px}.entry.mention{padding-left:38px}.entry p{white-space:pre-wrap;line-height:1.48}.line{flex-wrap:wrap;gap:6px;margin-bottom:2px}.entry .line button{padding:0;font-size:13px;max-width:100%;overflow-wrap:anywhere;text-align:left}.line time{margin-left:auto;font-size:10px}.role{font-size:10px;color:#88e8d5}.quote{border-left:2px solid #9265d1;padding:3px 7px;margin:4px 0;color:var(--dim);font-size:12px;background:#211933}.mention{background:#36264d;border-radius:9px;padding:7px}.dm{max-width:89%;width:fit-content;background:#28213a;border-radius:14px 14px 14px 3px;padding:9px 12px;margin:7px 0;white-space:pre-wrap}.mine{margin-left:auto;background:#57389a;border-radius:14px 14px 3px 14px}.dm small,.person small{display:block;margin-top:3px}.person{display:block;width:100%;text-align:left;padding:12px 8px}.person small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.actions{flex-wrap:wrap}.actions>*{background:#33284a;font-size:12px}.danger{color:#ffa0aa}footer{border-top:1px solid var(--edge);padding:10px 12px calc(12px + env(safe-area-inset-bottom))}footer .line{margin:7px 0 0;justify-content:space-between}#status{color:#f4c996;font-size:12px;padding:0 12px;overflow-wrap:anywhere}#extra{padding:0 12px}#extra:empty{display:none}#jump{align-self:center;background:#48306f;margin:6px}'+
 '#sheet{position:absolute;bottom:0;left:0;right:0;max-height:88%;overflow:auto;background:#211a30;border:1px solid #4a395f;border-radius:18px 18px 0 0;box-shadow:0 -16px 70px #080410aa;padding:16px 16px calc(18px + env(safe-area-inset-bottom));display:grid;gap:10px}#sheet label{display:block}#desk{max-width:1060px;margin:10px auto;padding:16px}#desk section,.card{border:1px solid var(--edge);background:#1b1529;border-radius:15px;padding:15px;margin-top:10px;display:grid;gap:10px;overflow-wrap:anywhere}#desk .line{align-items:center}#desk .line input{flex:1;min-width:130px}#desk input[type=checkbox]{min-width:auto}#desk button{background:#422e65}.card{padding:10px;font-size:13px}#desk .card{border-radius:8px;background:#130f20}.muted{color:var(--dim);font-size:13px;padding:10px 0}'+
 '@media(max-width:1279px){#panel{width:min(390px,100vw);box-shadow:-8px 0 40px #0009}#toggle{bottom:calc(78px + env(safe-area-inset-bottom))}#toasts{bottom:138px}}@media(max-width:760px){#panel{width:100vw}#panel:not([hidden])~#toasts{right:12px;bottom:auto;top:calc(10px + env(safe-area-inset-top))}textarea,input,select{font-size:16px}}'+
 '</style><aside id="panel" hidden aria-label="Сообщество"><header><h2><svg viewBox="0 0 24 24"><path d="M4 18V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4zM8 8h8M8 12h5"/></svg>Сообщество</h2><button id="bell" title="Уведомления" aria-label="Уведомления"><svg viewBox="0 0 24 24"><path d="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3zM10 21h4"/></svg><span id="noticeCount"></span></button><button id="prefs" aria-label="Настройки чата" title="Настройки"><svg viewBox="0 0 24 24"><path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg></button><button id="close" title="Скрыть чат" aria-label="Скрыть чат">✕</button></header><nav><button id="chat">Общий чат</button><button id="inbox">Личные</button></nav><div id="extra" class="line"></div><div id="list" tabindex="0"></div><button hidden id="jump">↓ Новые сообщения</button><div id="status" role="status"></div><footer><form id="form"><div id="quote"></div><textarea rows="2" id="input" aria-label="Текст сообщения" placeholder="Написать в чат…"></textarea><div class="line"><small id="counter"></small><button type="submit" class="primary">Отправить ↑</button></div></form></footer><section id="sheet" hidden></section></aside><button id="toggle" hidden class="primary">Чат</button><div id="toasts" aria-live="polite"></div><main id="desk" hidden></main>';
 root.style.display='contents';document.body.append(root);
 const css=node('style','@media(min-width:1280px){html.dropso-docked{box-sizing:border-box!important;padding-right:332px!important}html.dropso-docked body{max-width:100%!important}html.dropso-docked #achievementToastStack{right:348px!important}}@media(min-width:1400px) and (max-width:1731px){html.dropso-docked .account-art-rails{display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:1080px;margin:12px auto;padding:0 28px}html.dropso-docked .account-art{position:relative;inset:auto;width:100%;height:100px;border-radius:12px}html.dropso-docked .account-art img{object-position:center 36%}}@media(min-width:1732px){html.dropso-docked .account-art{width:calc((100vw - 1412px)/2)}html.dropso-docked .account-art-right{right:332px}}');
 document.head.append(css);
 $('close').onclick=()=>open(false);$('toggle').onclick=()=>open(true);
 $('chat').onclick=()=>view('chat');$('inbox').onclick=()=>view('inbox');$('prefs').onclick=settings;$('bell').onclick=()=>view('alerts');
 $('jump').onclick=bottom;$('list').onscroll=()=>{if(atEnd()){$('jump').hidden=true;ack()}};
 $('form').onsubmit=send;
 $('input').oninput=()=>{limit();storeDraft($('input').value)};
 $('input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&wide.matches){e.preventDefault();$('form').requestSubmit()}};
 root.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('sheet').hidden)hide();else open(false)}});
 if(!admin)wide.addEventListener('change',()=>open(wide.matches&&storage('hide')!=='1',false));
}
function open(on,save=true){
 if(admin)return;
 opened=on;$('panel').hidden=!on;$('toggle').hidden=on;
 document.documentElement.classList.toggle('dropso-docked',on&&wide.matches);
 if(save&&wide.matches)storage('hide',on?'0':'1');
 if(on)refresh();else{hide();$('toggle').focus()}
}
function limit(){
 const input=$('input'),max=mode==='dm'?500:250,n=Array.from(input.value).length;
 $('counter').textContent=n+' / '+max;$('counter').style.color=n>max?'#ff929f':'';
 $('form').querySelector('button').disabled=sending||!input.value.trim()||n>max;
}
function view(next,login=''){
 hide();mode=next;peer=login;revision++;signature='';lastRead=0;reply=null;
 $('status').textContent='';$('quote').replaceChildren();$('list').replaceChildren();$('extra').replaceChildren();$('jump').hidden=true;
 $('chat').setAttribute('aria-pressed',String(mode==='chat'));$('inbox').setAttribute('aria-pressed',String(mode==='dm'||mode==='inbox'));
 $('form').parentElement.hidden=!['dm','chat'].includes(mode);
 $('input').value=storeDraft();$('input').placeholder=mode==='dm'?'Личное сообщение…':'Написать в чат…';limit();
 if(mode==='dm')$('extra').append(button('←',()=>view('inbox')),link('@'+peer,'/users/'+encodeURIComponent(peer)),link('Развернуть ↗','/community?to='+encodeURIComponent(peer)),button(storage('silent:'+peer)==='1'?'Включить':'Тише',e=>{
  const muted=storage('silent:'+peer)!=='1';storage('silent:'+peer,muted?'1':'0');e.currentTarget.textContent=muted?'Включить':'Тише';
 }));
 if(mode==='inbox')$('extra').append(link('Все диалоги и друзья ↗','/community'));
 if(mode==='alerts')$('extra').append(link('Все уведомления ↗','/notifications'));
 if(!opened)open(true,false);else refresh();
}
function atEnd(){const l=$('list');return l.scrollHeight-l.scrollTop-l.clientHeight<54}
function bottom(){const l=$('list');l.scrollTop=l.scrollHeight;$('jump').hidden=true;ack()}
function ack(){
 if(!opened||mode!=='dm'||!lastRead||document.hidden||!document.hasFocus()||!atEnd())return;
 const id=lastRead;lastRead=0;
 social('read/'+encodeURIComponent(peer),{through:id}).then(sync).catch(()=>{});
}
function item(m){
 const row=node('div',null,'entry'),head=node('div',null,'line');
 const nick=button(m.nick,()=>profile(m));
 nick.style.color=tones[m.tone]||tones.lilac;
 head.append(nick);
 if(roles[m.role])head.append(node('span',roles[m.role],'role'));
 head.append(node('time',time(m.at)));
 const more=button('•••',()=>profile(m));more.setAttribute('aria-label','Действия · '+m.nick);head.append(more);
 const avatar=button(Array.from(m.nick||'?')[0].toUpperCase(),()=>profile(m),'avatar');
 if(/^https:\/\/[^/]*\.jtvnw\.net\//i.test(m.avatar||'')){
  const img=node('img');img.loading='lazy';img.alt='';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();img.src=m.avatar;avatar.prepend(img);
 }
 avatar.setAttribute('aria-label','Профиль · '+m.nick);row.append(avatar,head);
 if(m.quote)row.append(node('div',m.quote,'quote'));
 if(m.message.toLowerCase().includes('@'+me.login.toLowerCase()))row.classList.add('mention');
 row.append(node('p',m.message));return row;
}
function paint(d){
 const list=$('list'),end=atEnd(),top=list.scrollTop,first=!signature;
 const next=JSON.stringify(d)+(mode==='chat'?String(me.closed)+String(me.banned)+String(Date.parse(me.until)>Date.now()):'');
 if(next===signature)return;
 signature=next;
 const frag=document.createDocumentFragment();
 if(mode==='chat'){
  for(const m of d)frag.append(item(m));
  if(!d.length)frag.append(node('p','Пока тихо. Начни разговор!','muted'));
  $('form').parentElement.hidden=!!(me.banned||Date.parse(me.until)>Date.now()||me.closed&&!staff());
  $('status').textContent='';if($('form').parentElement.hidden)$('status').textContent=me.banned?'Чат заблокирован':me.closed?'Чат временно закрыт':'Мут до '+new Date(me.until).toLocaleString('ru-RU');
 }else if(mode==='inbox'){
  const filter=node('input');filter.type='search';filter.placeholder='Поиск по диалогам';
  filter.oninput=()=>{for(const person of list.querySelectorAll('.person'))person.hidden=!person.textContent.toLowerCase().includes(filter.value.trim().toLowerCase())};
  frag.append(filter);
  for(const p of d.inbox||[]){
   const b=button((p.name||p.login)+(p.unread?' · '+p.unread:''),()=>view('dm',p.login),'person');
   b.append(node('small',p.preview));frag.append(b);
  }
  if(!d.inbox?.length)frag.append(node('p','Нажми на ник в общем чате, чтобы начать диалог.','muted'));
  for(const p of d.people||[])if(p.relationship==='friends'&&!d.inbox?.some(i=>i.login===p.login))
   frag.append(button((p.online?'● ':'')+p.name,()=>view('dm',p.login),'person'));
 }else if(mode==='dm'){
  $('form').parentElement.hidden=!d.canSend;
  if(!d.canSend)$('status').textContent='Отправка недоступна';
  for(const m of d.messages||[]){
   const b=node('div',m.text,'dm'+(m.fromMe?' mine':''));
   const respond=button('↩',()=>{const input=$('input');input.value=('› '+m.text.slice(0,100)+'\n'+input.value);input.oninput();input.focus()});
   respond.title='Цитировать';respond.style.cssText='padding:0 5px;color:#d4bdf1;font-size:12px';b.append(respond);
   b.append(node('small',time(m.createdAt)+(m.fromMe?(m.readAt?' · Прочитано':' · Отправлено'):'')));
   frag.append(b);if(!m.fromMe&&!m.readAt)lastRead=Number(m.id);
  }
  if(!d.messages?.length)frag.append(node('p','Начало переписки с @'+peer,'muted'));
 }else{
  if(d.length)frag.append(button('Отметить прочитанными',async()=>{try{await api('seen',{id:d[0].id});await sync()}catch(e){fail(e)}}));
  for(const n of d){const a=node('div',null,'card');a.append(node('strong',verbs[n.action]),node('p',n.reason),node('small',new Date(n.at).toLocaleString('ru-RU')));frag.append(a)}
  if(!d.length)frag.append(node('p','Новых объявлений и предупреждений нет.','muted'));
 }
 list.replaceChildren(frag);
 if(mode==='chat'||mode==='dm'){
  if(first||end)bottom();else{list.scrollTop=top;$('jump').hidden=false}
 }
}
function fail(e){$('status').textContent=e.message}
async function refresh(){
 if(!opened||document.hidden||admin)return;
 if(loading){pending=true;return}
 const rev=revision;loading=true;
 try{
  const d=await (mode==='chat'?api('feed'):mode==='dm'?social('thread/'+encodeURIComponent(peer)):mode==='inbox'?social('?page=1'):me.notices);
  if(rev===revision)paint(d);
 }catch(e){if(rev===revision)fail(e)}
 finally{loading=false;if(pending){pending=false;refresh()}}
}
async function send(e){
 e.preventDefault();if(sending||$('form').querySelector('button').disabled)return;
 const text=$('input').value.trim(),rev=revision; if(!text)return;
 sending=true;limit();$('status').textContent='';
 try{
  if(mode==='dm'){
   if(!sendKey||sendKey.peer!==peer||sendKey.text!==text)sendKey={text,peer,id:crypto.randomUUID()};
   await social('message/'+encodeURIComponent(peer),{text,requestId:sendKey.id});sendKey=null;
  }else if(mode==='chat')await api('post',{message:text,reply});
  if(rev===revision){
   if($('input').value.trim()===text){$('input').value='';storeDraft('')}
   reply=null;$('quote').replaceChildren();await refresh();bottom();$('input').focus();
  }
 }catch(e){if(rev===revision)fail(e)}finally{sending=false;limit()}
}
function hide(){$('sheet').hidden=true;$('sheet').replaceChildren()}
function sheet(title){
 const s=$('sheet'),h=node('div',null,'line');h.append(node('h3',title),button('Закрыть',hide));s.replaceChildren(h);s.hidden=false;return s;
}
function commandArea(el,data){
 const b=node('div',null,'actions'),note=node('input'),minutes=node('select'),out=node('small');
 note.placeholder='Причина предупреждения или наказания';note.maxLength=300;
 for(const n of [1,5,10,15,30,60,1440,10080])minutes.add(new Option('Мут · '+(n>=1440?n/1440+' дн.':n+' мин.'),n,n===10,n===10));
 async function act(action){
  if(['warn','mute','ban'].includes(action)&&!note.value.trim()){out.textContent='Укажи причину';return}
  if(!confirm((verbs[action]||action)+' · @'+data.login+'?'))return;
  try{await api(action,{...data,reason:note.value.trim(),minutes:Number(minutes.value)});if(admin)desk();else{hide();refresh();$('status').textContent='Готово · '+verbs[action]}}catch(e){out.textContent=e.message}
 }
 for(const action of ['warn','mute','ban','restore',...(data.id?['delete']:[]),...(me.role==='owner'&&!data.id?['grant','revoke']:[])])
  b.append(button(({warn:'Предупредить',mute:'Мут',ban:'Бан в чате',restore:'Снять ограничения',delete:'Удалить',grant:'Назначить модератором',revoke:'Снять роль'})[action],()=>act(action),action==='ban'?'danger':''));
 el.append(note,minutes,b,out);
}
function profile(m){
 const s=sheet(m.nick),a=node('div',null,'actions');
 a.append(link('Профиль','/users/'+encodeURIComponent(m.login)),button('Ответить',()=>{
  hide();reply=m.id;$('quote').replaceChildren(button('↳ '+m.nick+' · отменить ×',()=>{reply=null;$('quote').replaceChildren()}));$('input').focus()
 }));
 s.append(a);
 if(m.login===me.login)return;
 a.append(button('Написать',()=>view('dm',m.login),'primary'),button('Упомянуть',()=>{
  hide();$('input').value+='@'+m.login+' ';$('input').oninput();$('input').focus()
 }));
 const out=node('small');
 const friend=async action=>{try{await social('friend/'+encodeURIComponent(m.login),{action});hide();refresh();$('status').textContent=action==='block'?'Пользователь заблокирован':'Заявка отправлена'}catch(e){out.textContent=e.message}};
 a.append(button('В друзья',()=>friend('request')),button('Заблокировать',()=>{if(confirm('Заблокировать @'+m.login+'?'))friend('block')}),
 button('Жалоба',async()=>{
  const reason=prompt('Что произошло? Модератор увидит это сообщение и причину.');
  if(!reason?.trim())return;
  try{await api('report',{id:m.id,reason});hide();$('status').textContent='Жалоба передана модераторам'}catch(e){out.textContent=e.message}
 }));
 s.append(out);
 if(staff()&&(!roles[m.role]||me.role==='owner'&&m.role==='mod'))commandArea(s,{login:m.login,id:m.id});
}
function check(parent,title,on){
 const label=node('label'),c=node('input');c.type='checkbox';c.checked=on;label.append(c,document.createTextNode(' '+title));parent.append(label);return c;
}
function settings(){
 const s=sheet('Настройки чата'),alerts=check(s,'Всплывающие уведомления',me.alerts),preview=check(s,'Показывать текст личных сообщений',me.preview);
 const colors=node('div',null,'actions');let tone=me.premium?me.tone:'lilac';
 s.append(node('small','Цвет ника · Premium'));
 for(const [key,color] of Object.entries(tones)){
  const b=button('●',()=>{tone=key;for(const child of colors.children)child.style.background='';b.style.background='#554862'});
  b.setAttribute('aria-label',key);b.style.color=color;b.style.fontSize='22px';b.disabled=!me.premium;if(tone===key)b.style.background='#554862';colors.append(b);
 }
 s.append(colors,button('Сохранить',async()=>{
  try{await api('settings',{alerts:alerts.checked,preview:preview.checked,tone});hide();await sync()}catch(e){s.append(node('small',e.message))}
 },'primary'),link('Открыть сообщения','/community'),link('Центр уведомлений','/notifications'));
 if(staff())s.append(link('Управление чатом',me.role==='mod'?'/community/moderation':'/admin/community'));
}
function toast(title,detail,go){
 const t=node('div',null,'toast'),b=button('',()=>{t.remove();go()});
 b.append(node('strong',title),node('p',detail));t.append(b,button('×',()=>t.remove()));$('toasts').prepend(t);
 while($('toasts').children.length>3)$('toasts').lastChild.remove();
 setTimeout(()=>t.remove(),8500);
}
async function renderArchive(){
 const anchor=document.getElementById('activityList');if(!anchor)return;
 try{
  const alerts=await api('archive');
  let list=document.getElementById('communityArchive');
  if(!list){list=node('ul',null,'feed');list.id='communityArchive';anchor.before(list)}
  list.replaceChildren();
  if(me.notices.length)list.append(button('Прочитать уведомления сообщества',async()=>{try{await api('seen',{id:me.notices[0].id});sync()}catch(e){fail(e)}}));
  for(const n of alerts){
   const li=node('li');
   li.append(node('strong',(n.unread?'● ':'')+verbs[n.action]),node('p',n.reason),node('time',new Date(n.at).toLocaleString('ru-RU')));list.append(li);
  }
 }catch{}
}
function notices(){
 const count=me.incoming.length+me.notices.length;
 if(location.pathname==='/notifications')renderArchive();
 const fullLink=document.getElementById('messagesTopLink');if(fullLink)fullLink.title=me.incoming.length?'Новых сообщений: '+me.incoming.length:'Сообщения';
 $('inbox').textContent='Личные'+(me.incoming.length?' · '+me.incoming.length+(me.incoming.length===20?'+':''):'');
 $('toggle').textContent='Чат'+(count?' · '+count:'');
 $('noticeCount').textContent=me.notices.length||'';
 for(const [key,items] of [['msg',me.incoming],['news',me.notices]]){
  const stored=storage(key),prev=/^[0-9]+$/.test(stored||'')?stored:'0';
  if(!items.length){if(!storage(key))storage(key,'0');continue;}
  const fresh=items.filter(x=>!prev||BigInt(x.id)>BigInt(prev));
  if(!fresh.length||!document.hasFocus())continue;
  storage(key,items[0].id);
  if((!me.alerts&&key==='msg')||(!stored&&key==='msg'&&initial))continue;
  for(const x of fresh.slice(0,3).reverse()){
   if(key==='msg'){
    if(storage('silent:'+x.login)==='1'||(opened&&mode==='dm'&&peer===x.login&&atEnd())||(full&&new URLSearchParams(location.search).get('to')===x.login&&!document.getElementById('communityPrivate')?.hidden))continue;
    toast(x.name||x.login,x.preview||'Новое личное сообщение',()=>view('dm',x.login));
   }else if(me.alerts||['warn','mute','ban'].includes(x.action))toast(verbs[x.action],x.reason,()=>view('alerts'));
  }
 }
}
let syncing=false,again=false;
async function sync(){
 if(document.hidden||admin)return;
 if(syncing){again=true;return}
 syncing=true;
 try{
  const fresh=await api('state');
  if(fresh.login!==me.login){location.reload();return}
  me=fresh;notices();if(mode==='alerts'||mode==='chat'){await refresh()}
 }catch(e){if(e.code===401||e.code===403){stream?.close();document.documentElement.classList.remove('dropso-docked');root.remove()}}
 finally{syncing=false;if(again){again=false;sync()}}
}
async function desk(){
 const main=$('desk');main.hidden=false;
 try{
  const d=await api('panel');main.replaceChildren(node('h2','Управление сообществом'),link('Открыть чат ↗','/community?chat=public'),button('Обновить',desk));
  const stats=section('Общий чат · последние 150');
  stats.append(node('p','Сообщений: '+d.total+' · Авторов: '+d.authors+' · Открытых жалоб: '+d.reports));
  function section(title){const el=node('section');el.append(node('h3',title));main.append(el);return el};
  const users=section('Модерация по нику'),login=node('input'),controls=node('div');login.placeholder='Twitch-логин';
  const pick=name=>{login.value=name;controls.replaceChildren();if(/^[a-z0-9_]{1,25}$/i.test(name))commandArea(controls,{login:name})};
  login.oninput=()=>pick(login.value);users.append(login,controls);
  for(const m of d.members)users.append(button('@'+m.login+(m.moderator?' · Модератор':'')+(m.banned?' · Бан':Date.parse(m.muted_until)>Date.now()?' · Мут до '+new Date(m.muted_until).toLocaleString('ru-RU'):''),()=>pick(m.login)));
  if(me.role!=='mod'){
   const cfg=section('Настройки общего чата'),slow=node('input');slow.type='number';slow.min=2;slow.max=120;slow.value=d.config.slow;
   cfg.append(node('small','Интервал сообщений в секундах · 2–120'),slow);
   const links=check(cfg,'Разрешить ссылки',d.config.links),closed=check(cfg,'Только модераторы могут писать',d.config.closed);
   cfg.append(button('Сохранить',async()=>{try{await api('config',{slow:Number(slow.value),links:links.checked,closed:closed.checked});await desk()}catch(e){alert(e.message)}}));
   const send=section('Системное уведомление'),to=node('input'),text=node('textarea');
   to.placeholder='Twitch-логин или пусто для всех';text.placeholder='Текст до 300 символов';text.maxLength=300;
   send.append(to,text,button('Отправить уведомление',async e=>{
    const login=to.value.trim(),reason=text.value.trim();if(!reason||!confirm('Отправить '+(login?'@'+login:'всем пользователям')+'?'))return;
    e.target.disabled=true;try{await api('announce',{login,reason});await desk()}catch(err){alert(err.message);e.target.disabled=false}
   }));
  }
  const log=section('Жалобы и журнал · последние 100 действий');
  for(const x of d.log){
   const b=node('div',null,'card');
   b.append(node('strong',verbs[x.action]+' · @'+x.actor+(x.target?' → @'+x.target:'')),node('small',new Date(x.at).toLocaleString('ru-RU')));
   if(x.excerpt)b.append(node('p',x.excerpt,'quote'));if(x.reason)b.append(node('p',x.reason));
   if(x.action==='report'&&!x.resolved){
    b.append(button('Перейти к наказаниям',()=>{pick(x.target);users.scrollIntoView()}),button('Закрыть жалобу',async()=>{try{await api('resolve',{id:x.id});await desk()}catch(e){alert(e.message)}}))
   }
   log.append(b);
  }
  if(!d.log.length)log.append(node('p','Журнал пока пуст','muted'));
 }catch(e){main.append(node('p',e.message))}
}
async function start(){
 try{me=await api('state')}catch{return}
 build();
 if(admin){await desk();return}
 view('chat');open(wide.matches&&storage('hide')!=='1',false);
 if(full){
  const tab=document.getElementById('publicChatTab');
  tab?.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();view('chat');$('input').focus()},true);
  if(new URLSearchParams(location.search).get('chat')==='public')view('chat');
 }
 notices();initial=false;
 let timer;
 function update(kind){
  if(kind==='chat'){if(opened&&mode==='chat')refresh();return}
  if(kind==='inbox'||kind==='read')window.dispatchEvent(new Event('dropso-inbox'));
  if(mode==='dm'||mode==='inbox')refresh();
  sync();
 }
 if(window.EventSource){
  stream=new EventSource('/api/me/community/events');
  stream.onmessage=e=>{if(e.data==='chat'){if(!timer)timer=setTimeout(()=>{timer=null;update('chat')},250)}else update(e.data)};
  let reconnect=false;stream.onopen=()=>{if(reconnect)update('inbox');reconnect=true};
 }
 window.addEventListener('focus',()=>{sync();ack();refresh()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync();refresh()}});
 setInterval(()=>{if(!document.hidden){sync();if(mode==='dm'||mode==='inbox')refresh()}},30000);
 setInterval(()=>{if(!document.hidden&&(!stream||stream.readyState!==1)){if(opened)refresh();sync()}},8000);
}
void start();
})();`;
