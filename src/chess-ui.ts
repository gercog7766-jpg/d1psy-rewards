export const cover=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
<defs><radialGradient id="a"><stop stop-color="#b478fa"/><stop offset="1" stop-color="#301754"/></radialGradient><pattern id="b" width="120" height="120" patternUnits="userSpaceOnUse"><path fill="#130a22" d="M0 0h60v60H0zM60 60h60v60H60z"/></pattern><linearGradient id="c" x2="0.4" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#deb9ff"/></linearGradient></defs>
<path fill="url(#a)" d="M0 0h480v480H0z"/><path opacity=".3" fill="url(#b)" d="M0 0h480v480H0z"/>
<g fill="url(#c)" stroke="#271338" stroke-width="10" stroke-linejoin="round"><path d="M151 346Q155 293 239 223L250 172L218 211L131 248L101 205L174 104L170 55L218 81Q355 79 354 346Z"/><path d="M137 347H357L382 395H112Z"/><path fill="#271338" d="M178 149L206 137L190 157Z"/></g><path fill="none" stroke="#9255bf" stroke-width="12" d="M246 112Q326 147 321 313"/><path fill="#ffdf92" d="M357 51l9 35 33 9-33 9-9 35-9-35-33-9 33-9z"/></svg>`;
export const page=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Шахматы · Dropso</title><link rel="stylesheet" href="/live-chat.css"><style>
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#110d1b;color:#faf5ff;font:16px/1.45 system-ui}main{max-width:980px;margin:auto;padding:16px}a{color:#d8b7ff}h1,h2,p{margin:8px 0 14px}h2{font-size:19px}
.grid{display:grid;grid-template-columns:1.55fr 1fr;gap:18px;align-items:start}.pane,dialog{background:#21192f;border:1px solid #433353;border-radius:20px;padding:20px;color:inherit;min-width:0}button,input,select{font:inherit;border:1px solid #554268;color:inherit;background:#30253f;border-radius:11px;padding:10px;max-width:100%}button{cursor:pointer;font-weight:650}button:hover{filter:brightness(1.15)}button:disabled{opacity:.55;cursor:default}.primary{background:#9040df;border-color:#bc83ee}label,input,select,.wide{display:block;width:100%;margin:8px 0}small,#terms,#hint{color:#cdbbdc}.line,.player{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;overflow-wrap:anywhere}.line+.line{border-top:1px solid #443452}.line a{flex-shrink:0}.player{padding:9px 12px;background:#231a30;border-radius:12px}.player.on{box-shadow:inset 4px 0 #c195ff;color:#e3c9ff}.player b{font:700 23px monospace}.player b.low{color:#ff9789}
#board{display:grid;grid-template-columns:repeat(8,1fr);aspect-ratio:1;width:min(100%,max(300px,70dvh));margin:9px auto;border-radius:9px;overflow:hidden;container-type:inline-size;touch-action:manipulation;user-select:none}
#board button{position:relative;background:#efe1ff;border:none;border-radius:0;padding:0;min-width:0;min-height:0}#board .dark{background:#9068af}#board .last{background:#ecc464}#board .last.dark{background:#c59a41}#board .selected{box-shadow:inset 0 0 0 4px #50eecc}#board .legal:after{content:'';position:absolute;inset:37%;background:#11625599;border-radius:50%}#board .legal.capture:after{inset:3%;background:none;border:4px solid #12625199}
#board span{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;color:#271534;font:10.4cqw/1 'DejaVu Sans','Segoe UI Symbol','Apple Symbols',serif;filter:drop-shadow(0 2px 1px #35184444)}#board span.light{color:#fff;-webkit-text-stroke:1px #372033}#board i{position:absolute;bottom:0;right:2px;color:#422854;font:600 2cqw system-ui}#error{color:#ffbfae}dialog::backdrop{background:#110d1baa}@media(max-width:720px){.grid{grid-template-columns:1fr;gap:12px}main{padding:10px}.pane{padding:14px}h1{font-size:23px;margin:6px 0}}
</style></head><body><main>
<a href="/games">← Все игры</a><h1>Шахматы</h1><div id="error" role="alert"></div>
<section class="grid" id="lobby"><div class="pane"><h2 id="title">Новая партия</h2>
<select id="mode" aria-label="Режим"><option value="blitz">Блиц · 5 минут каждому</option><option value="classic">Классика · 90 секунд на ход</option></select>
<p id="hint"></p><label>Взнос каждого · 10–200 монет с шагом 5<input type="number" id="stake" min="10" max="200" step="5" value="10"></label>
<select id="skin" aria-label="Оплата"></select><label id="lock">Пароль комнаты<input type="password" maxlength="64" id="pass" placeholder="Без пароля комната открыта"></label>
<p id="terms"></p><button id="enter" class="wide primary">Создать комнату</button>
<small>Ожидание соперника до 15 минут. При отмене до старта или ничьей взносы возвращаются монетами. Продажа скина окончательна.</small><p><a id="back" href="/games/chess" hidden>К комнатам</a></p></div>
<div class="pane"><h2>Открытые комнаты</h2><div id="rooms"></div><h2>Победы за неделю</h2><div id="leaders"></div></div></section>
<section class="grid" id="game" hidden><div><div class="player" id="top"><strong></strong><b></b></div><div id="board"></div><div class="player" id="bottom"><strong></strong><b></b></div></div>
<div class="pane"><h2 id="status"></h2><p id="info"></p><p id="last"></p><p id="session"></p><button class="wide primary" id="copy">Скопировать приглашение</button><button class="wide" id="draw"></button><button class="wide" id="leave"></button><a href="/games/chess" id="again" hidden>К комнатам</a></div></section>
<dialog id="promotion"><h2>Превратить пешку</h2></dialog></main>
<script src="/games/chess.js" defer></script><script src="/live-chat.js" defer></script></body></html>`;
export const script=String.raw`(()=>{
const $=id=>document.getElementById(id),api='/api/me/chess',url=id=>'/games/chess?room='+encodeURIComponent(id);
let id=new URLSearchParams(location.search).get('room'),g,lobby,busy=false,stream,offset=0,selected='',refreshing=false,retry=0;
const errors={wrong_password:'Неверный пароль',invalid_stake:'Выберите взнос от 10 до 200 с шагом 5',invalid_skin:'Скин недоступен',insufficient_coins:'Недостаточно монет',user_unavailable:'Участие недоступно',slow_down:'Попробуйте через минуту',room_closed:'Комната закрыта',room_not_found:'Комната не найдена',not_participant:'Партия уже началась',already_in_room:'У вас уже есть партия',illegal:'Недопустимый ход',stale_move:'Позиция изменилась'};
const label=m=>m==='classic'?'Классика':'Блиц',say=(el,s)=>{if(el.textContent!==s)el.textContent=s};
async function request(path='',data){
 const t=performance.now();
 const r=await fetch(api+path,{cache:'no-store',signal:AbortSignal.timeout(8000),...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const x=await r.json();if(!r.ok)throw Error(errors[x.error]||'Шахматы временно недоступны');
 if(x.serverNow)x.offset=Date.parse(x.serverNow)-(t+performance.now())/2;
 return x;
}
function fail(e){say($('error'),e.message&&/[а-я]/i.test(e.message)?e.message:'Связь прервалась. Обновляем данные…')}
function terms(){
 const n=+$('stake').value;
 say($('hint'),$('mode').value==='classic'?'90 секунд на каждый ход. Через час — ничья.':'По 5 минут на всю партию без добавления времени.');
 say($('terms'),n>=10&&n<=200&&!(n%5)?'Банк '+2*n+' · комиссия 10% · победителю '+n*9/5+' мон.':'Проверьте размер взноса');
 const s=$('skin'),old=s.value;s.replaceChildren(new Option('Монеты · баланс '+lobby.balance,''));
 for(const item of lobby.skins)if(item.price===n)s.add(new Option('Продать за '+n+' · '+item.name,item.id));
 s.value=old;if(s.selectedIndex<0)s.selectedIndex=0;
}
function list(x){
 lobby=x;
 if(x.current&&!id){location.replace(url(x.current));return}
 for(const k of ['rooms','leaders']){
  const box=$(k);box.replaceChildren();
  if(!x[k].length)say(box,k==='rooms'?'Пока нет комнат':'Пока нет побед');
  for(const a of x[k]){
   const row=document.createElement('div');row.className='line';row.textContent=a.nick;
   const link=document.createElement(a.id?'a':'strong');
   if(a.id)link.href=url(a.id);
   link.textContent=a.id?label(a.mode)+' · '+a.stake+' →':a.wins;
   row.append(link);box.append(row);
  }
 }
 terms();
}
$('stake').oninput=$('mode').onchange=()=>lobby&&terms();
const cells=new Map(),glyph={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
function board(x){
 if(!cells.size){
  for(let i=0;i<64;i++){
   const j=x.side==='w'?i:63-i,f=j%8,r=8-Math.floor(j/8),sq='abcdefgh'[f]+r;
   const b=document.createElement('button'),p=document.createElement('span'),coord=document.createElement('i');
   if(i>=56||i%8===7)coord.textContent=(i>=56?sq[0]:'')+(i%8===7?r:'');
   b.className=(f+r)%2?'dark':'';b.onclick=()=>choose(sq);b.append(p,coord);$('board').append(b);cells.set(sq,b);
  }
 }
 const pieces=x.position.fen.split(' ')[0].replaceAll('/','').replace(/[1-8]/g,n=>'.'.repeat(+n));
 const last=x.position.last||'',from=cells.get(last.slice(0,2)),to=cells.get(last.slice(2,4));
 for(const [sq,b] of cells){
  const p=b.firstChild,c=pieces[(8-Number(sq[1]))*8+'abcdefgh'.indexOf(sq[0])];
  say(p,c==='.'?'':glyph[c.toLowerCase()]+'︎');p.className=c!=='.'&&c===c.toUpperCase()?'light':'';
  b.setAttribute('aria-label',sq+' '+c);b.classList.toggle('last',last.includes(sq));
 }
 mark('');
 if(from&&to&&g&&g.position.fen!==x.position.fen&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const a=from.getBoundingClientRect(),b=to.getBoundingClientRect();
  to.firstChild.animate([{transform:'translate('+(a.left-b.left)+'px,'+(a.top-b.top)+'px)'},{transform:'none'}],{duration:115,easing:'ease-out'});
 }
}
function mark(s){
 selected=s;
 for(const [sq,b] of cells){
  b.classList.toggle('selected',s===sq);
  b.classList.toggle('legal',!!s&&g.moves.some(m=>m.startsWith(s+sq)));
  b.classList.toggle('capture',!!b.firstChild.textContent);
 }
}
function choose(s){
 if(busy||g.state!=='active'||g.turn!==g.side)return;
 const moves=g.moves.filter(m=>m.startsWith(selected+s)&&selected);
 if(!moves.length)return mark(g.moves.some(m=>m.startsWith(s))?s:'');
 if(moves.length===1)return act('move',{move:moves[0]});
 const d=$('promotion');d.replaceChildren(d.firstElementChild);
 for(const move of moves){const b=document.createElement('button');b.textContent=({q:'Ферзь',n:'Конь',b:'Слон',r:'Ладья'})[move[4]];b.onclick=()=>{d.close();act('move',{move})};d.append(b)}
 d.showModal();
}
const reasons={mate:'Мат',timeout:'Время вышло',resign:'Соперник сдался',hour:'Прошёл час',agreement:'По соглашению',material:'Недостаточно фигур для мата',fifty:'Правило 50 ходов',repetition:'Повторение позиции',stalemate:'Пат',expired:'Время ожидания истекло',cancelled:'Комната закрыта'};
function show(x){
 if(g&&g.id===x.id&&g.revision>x.revision)return;
 offset=x.offset;
 if(!x.side){
  g=x;$('mode').value=x.mode;$('stake').value=x.stake;$('mode').disabled=$('stake').disabled=true;
  $('lock').hidden=!x.private;$('back').hidden=false;say($('title'),'Игра с '+x.white);say($('enter'),'Вступить за '+x.stake);terms();return;
 }
 if(g&&g.revision===x.revision&&g.side===x.side)return;
 $('promotion').close();$('lobby').hidden=true;$('game').hidden=false;
 board(x);g=x;
 const active=g.state==='active',wait=g.state==='waiting',done=!active&&!wait;
 if(done){stream?.close();stream=null}
 else if(!stream&&window.EventSource){stream=new EventSource(api+'/'+id+'/events');stream.onmessage=refresh}
 const result=g.winner?(g.side===g.winner?'Победа · +'+g.stake*9/5:'Поражение'):(g.state==='draw'?'Ничья':'Отмена')+' · возврат '+g.stake;
 say($('status'),wait?'Ждём соперника':active?(g.turn===g.side?'Ваш ход':'Ход соперника')+(g.check?' · шах':''):result);
 say($('info'),label(g.mode)+' · по '+g.stake+' мон. · победителю '+g.stake*9/5+' мон.');
 say($('last'),done?(g.reason==='resign'&&g.side!==g.winner?'Вы сдались':reasons[g.reason]):wait?(g.private?'Закрытая комната':'Открытая комната'):(g.position.san?'Последний ход · '+g.position.san:'Белые начинают'));
 $('draw').hidden=!active;$('draw').disabled=g.offer===g.side;
 say($('draw'),g.offer?(g.offer===g.side?'Ничья предложена':'Принять ничью'):'Предложить ничью');
 $('leave').hidden=done;say($('leave'),wait?'Отменить и вернуть взнос':'Сдаться');
 $('again').hidden=!done;$('copy').hidden=!wait;
 for(const side of ['w','b']){
  const box=$(side===g.side?'bottom':'top');
  say(box.firstChild,(side==='w'?'Белые · ':'Чёрные · ')+((side==='w'?g.white:g.black)||'…'));
  box.classList.toggle('on',active&&g.turn===side);
  say(box.lastChild,'');
 }
 say($('session'),'');clock();
}
function fmt(ms){const n=Math.max(0,Math.ceil(ms/1000));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
function clock(){
 if(!g?.side||!['active','waiting'].includes(g.state))return;
 const now=performance.now()+offset,left=Date.parse(g.deadline)-now;
 if(g.state==='waiting')say($('session'),'Ожидание · '+fmt(left));
 else{
  for(const s of ['w','b']){
   const b=$(s===g.side?'bottom':'top').lastChild,ms=g.turn===s?left:g.mode==='classic'?90000:s==='w'?g.whiteMs:g.blackMs;
   say(b,fmt(ms));b.classList.toggle('low',ms<15000);
  }
  if(g.mode==='classic')say($('session'),'До ничьей · '+fmt(Date.parse(g.started)+3600000-now));
 }
 if(left<=0&&performance.now()>retry){retry=performance.now()+1000;refresh()}
}
async function refresh(){
 if(refreshing||busy)return;
 refreshing=true;
 try{
  if(!id||!lobby){const x=await request();if(busy)return;list(x)}
  if(id){const x=await request('?room='+encodeURIComponent(id));if(!busy&&x.id===id)show(x)}
 }catch(e){fail(e);$('back').hidden=false}finally{refreshing=false}
}
async function act(action,extra={}){
 if(busy)return;
 busy=true;$('enter').disabled=true;say($('error'),'');
 const room=id||crypto.randomUUID();
 try{
  const x=await request('/'+room+'/'+action,{revision:g?.revision,...extra});
  id=room;history.replaceState(null,'',url(id));show(x);
 }catch(e){fail(e);setTimeout(refresh,100)}
 finally{busy=false;$('enter').disabled=false}
}
$('enter').onclick=()=>{
 if(!lobby||id&&!g||!$('stake').reportValidity())return;
 if($('skin').value&&!confirm('Продать выбранный скин для оплаты взноса?'))return;
 act(id?'join':'create',{stake:+$('stake').value,mode:$('mode').value,password:$('pass').value,skin:$('skin').value||null});
};
$('draw').onclick=()=>act('draw');
$('leave').onclick=()=>{if(g.state==='waiting'||confirm('Сдаться и проиграть взнос?'))act('leave')};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);say($('copy'),'Ссылка скопирована')}catch{prompt('Ссылка на комнату',location.href)}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
let next=0;
setInterval(()=>{if(document.hidden||performance.now()<next||g&&!['waiting','active'].includes(g.state))return;
 next=performance.now()+(!id||stream?.readyState===1?6000:1300);refresh()},500);
setInterval(clock,100);refresh();
})();`;
