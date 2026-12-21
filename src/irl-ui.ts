const paths={
 crown:'M2 5l5 6 5-9 5 9 5-6-3 13H5Z M5 22h14',
 calendar:'M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18',
 pin:'M12 22S4 14 4 9a8 8 0 1116 0c0 5-8 13-8 13ZM9 9a3 3 0 106 0 3 3 0 10-6 0',
 coin:'M2 12a10 10 0 1020 0 10 10 0 10-20 0M10 17V7h4a3 3 0 010 6H8m0 2h6',
 clock:'M2 12a10 10 0 1020 0 10 10 0 10-20 0M12 6v6l4 2',
 heart:'M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5Z',
 gift:'M4 10v11h16V10M2 7h20v4H2ZM12 21V7c-8 0-7-7-3-5l3 5 3-5c4-2 5 5-3 5',
 user:'M8 7a4 4 0 108 0 4 4 0 10-8 0M4 21v-2a8 6 0 0116 0v2Z',
 ticket:'M2 5h20v4a3 3 0 000 6v4H2v-4a3 3 0 000-6ZM16 6v2m0 3v2m0 3v2',
 stats:'M3 21V11h4v10Zm7 0V3h4v18Zm7 0V7h4v14Z'
};
const icon=(name:keyof typeof paths)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
export const irlHtml=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dropso IRL · Chat Control · vinishk1na</title>
<link rel="preload" as="image" href="/irl/city-v1.webp"><style>
body.irl-page{margin:0;background:#090410!important;color:#fff}
#irl{font:500 15px/1.35 system-ui,sans-serif;color:#fff;container-type:inline-size;max-width:1580px;margin:0 auto;padding:10px 0 32px;--sun:#ffdf45;--line:#c45cff4d;--city:url(/irl/city-v1.webp)}
#irl *{box-sizing:border-box;min-width:0}#irl [hidden]{display:none!important}
#irl a{color:inherit;text-decoration:none}#irl a:focus-visible,#irl summary:focus-visible{outline:3px solid white;outline-offset:3px}
#irl .panel{position:relative;overflow:hidden;border:1px solid #9940cb;border-radius:17px;background:linear-gradient(160deg,#2c0f42 0%,#140821 37%,#10051d 74%,#210c34);box-shadow:inset 0 1px 3px #f49eff66,inset 0 0 24px #a600ff17,0 0 11px #8f00ff26}
#irl .hero{isolation:isolate;padding:1.55cqw 3.2cqw;min-height:16.5cqw;display:flex;flex-direction:column;justify-content:center;align-items:flex-start}
#irl .hero:before{content:"";position:absolute;inset:0 0 0 24%;background:var(--city) center 9%/100% auto no-repeat;z-index:-2}
#irl .hero:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#120422 2%,#16072b 24%,#16072be6 32%,#1305232b 49%,transparent 72%,#16062980),linear-gradient(0deg,#29084d77,transparent 30%)}
#irl .headline{font:1000 italic 4cqw/.98 system-ui;letter-spacing:-.061em;transform:skew(-6deg) rotate(-2deg);filter:drop-shadow(0 0 9px #a326ff80);padding-right:10px}
#irl .headline span{display:block;font-size:.53em;letter-spacing:-.03em;margin:0 0 .1em .14em}
#irl .headline b{font-weight:1000;color:#e351ff;background:linear-gradient(white 8%,#f289ff 32%,#bd28ee 64%,#fa9cff 90%);background-clip:text;-webkit-text-fill-color:transparent}
#irl .inline{display:flex;gap:1em;align-items:center;flex-wrap:wrap}
#irl .date{margin:1.1em 0 .75em;font-size:clamp(12px,1.08cqw,17px)}
#irl .badge{display:inline-flex;align-items:center;color:var(--sun);padding:3px 9px;font-size:.89em;background:#241433;border:1px solid #f5bb35a1;border-radius:8px;font-weight:750}
#irl .stamp{position:absolute;right:3.2%;top:23%;text-align:center;transform:rotate(-10deg);color:var(--sun);filter:drop-shadow(0 0 6px #f19800aa)}
#irl .stamp svg{display:block;width:6cqw;height:4cqw;margin:auto}#irl .stamp b{display:block;background:var(--sun);font:1000 italic 4cqw/1 system-ui;letter-spacing:-.08em;color:#15091d;padding:0 .45em;clip-path:polygon(5% 5%,96% 0,90% 12%,100% 17%,94% 67%,100% 70%,88% 79%,95% 90%,0 100%,6% 80%,0 75%,8% 18%,0 16%)}
#irl .stream,#irl .support{display:inline-flex;align-items:center;justify-content:center;border-radius:10px;background:linear-gradient(#ffeb75,#ffc400);color:#1c091b;font-weight:850;padding:.65em 1.65em;border:1px solid #fff4bc;box-shadow:0 0 16px #fcab0066;transition:filter .15s}
#irl .stream:hover,#irl .support:hover{filter:brightness(1.17)}
#irl .tagline{font-size:clamp(14px,1.33cqw,22px);font-weight:800;font-style:italic;text-shadow:0 2px 6px black}
#irl .strip,#irl .lower{display:grid;gap:clamp(10px,1cqw,18px);margin-top:clamp(10px,1cqw,18px)}
#irl .strip{grid-template-columns:1fr 21%}
#irl .route{display:grid;grid-template-columns:1.25fr 1fr 1fr;align-items:center;padding:1.2em .35em}
#irl .route>div{padding:0 1.35em}#irl .route>div+div{border-left:1px solid var(--line)}
#irl .label{font-size:clamp(13px,1.24cqw,20px);font-weight:750;display:flex;align-items:center;gap:.45em}
#irl svg{width:1.35em;height:1.35em;flex:none;color:#f397ff;filter:drop-shadow(0 0 5px #c333ff88)}
#irl .gold,#irl .gold svg,#irl .stamp svg{color:var(--sun)}
#irl .value{font-size:clamp(21px,2.4cqw,38px);font-weight:850;letter-spacing:-.04em;margin:.22em 0;line-height:1.14;font-variant-numeric:tabular-nums}
#irl .note{font-size:clamp(12px,1cqw,16px);color:#dfcdeb}
#irl .track{height:14px;background:repeating-linear-gradient(90deg,#2a0d43 0 18px,#502069 19px 20px);box-shadow:inset 0 0 5px #020006,0 0 6px #ad30f753;border:1px solid #c75af2;border-radius:12px;margin:.65em 0 .32em}
#irl .fill{height:100%;border-radius:inherit;background:linear-gradient(90deg,#942cff,#f552fe 56%,#ffdc4a);box-shadow:0 0 11px #ea50fc,inset 0 2px 3px #ffffff90}
#irl .donate{display:grid;place-items:center;padding:1.4em .8em;isolation:isolate}#irl .donate:before,#irl .sky:before,#irl .pass:before{content:"";position:absolute;inset:0;background:var(--city) right bottom/200% auto no-repeat;z-index:-1}
#irl .donate:before{opacity:.52}#irl .support{background:#1b0726ec;color:white;text-align:left;gap:10px;line-height:1.12;padding:.8em 1em;border:2px solid #ffdc67;box-shadow:0 0 18px #ffa217,inset 0 0 14px #ffa2177a;font-size:clamp(14px,1.32cqw,20px)}
#irl .support svg{color:var(--sun);width:1.7em;height:1.7em}
#irl .lower{grid-template-columns:1.2fr 1fr .93fr}
#irl .box{padding:1.1em;display:flex;flex-direction:column}
#irl .box .label{font-size:clamp(16px,1.45cqw,24px)}
#irl .prize{margin:10px -1.1em 0;position:relative;flex:1;min-height:clamp(165px,15cqw,260px);background:var(--city) left bottom/200% auto no-repeat;isolation:isolate}
#irl .prize:before{content:"";position:absolute;inset:0;background:linear-gradient(#1b092b,transparent 22%,transparent 70%,#140720 99%);z-index:-1}
#irl .prize strong{position:absolute;bottom:.4em;left:50%;transform:translateX(-50%);white-space:nowrap;color:#230f23;border-radius:20px;padding:4px 18px;font-size:14px;background:linear-gradient(#fff9a4,#ffbc00)}
#irl .rules,#irl .counter{border:1px solid var(--line);border-radius:12px;background:#35164a66;padding:.8em 1em}
#irl .rules{font-size:clamp(12px,1cqw,16px);line-height:1.65}#irl .rules b{color:#fff3ac}
#irl .pass{isolation:isolate;position:relative;margin:1.25em .6em 1.4em;overflow:hidden;transform:rotate(-5deg);border:2px solid #df75ff;border-radius:12px;padding:1.45em 1em 2.45em;background:linear-gradient(115deg,#721abd,#1b082b);box-shadow:0 0 16px #ad27ff88,inset 0 0 12px #c930ff}
#irl .pass:before{opacity:.7;mask-image:linear-gradient(transparent 25%,#000 85%)}#irl .pass:after{content:"";position:absolute;right:4%;top:12%;height:76%;width:11%;background:repeating-linear-gradient(0deg,white 0 1px,transparent 2px 4px,white 4px 7px,transparent 7px 10px);border-left:8px solid #210835;outline:1px dashed #ffc4ff}
#irl .pass b{display:block;font:950 italic clamp(15px,1.54cqw,25px)/1.2 system-ui;letter-spacing:-.04em;text-shadow:0 2px 4px #18002f}#irl .pass small{font-weight:800;font-style:italic;font-size:12px}
#irl .counter{display:flex;justify-content:space-between;align-items:center;gap:8px}#irl #mine{font-size:26px;font-weight:900;color:var(--sun)}
#irl .row{display:flex;align-items:center;gap:9px;font-size:12px;margin-top:12px}#irl .row .track{flex:1;min-width:30px;margin:0;height:9px}#irl .row b{font-weight:600}
#irl #login,#irl #personal a{display:block;color:#ffdd65;margin-top:14px;text-decoration:underline}
#irl .stat{display:flex;justify-content:space-between;align-items:center;padding:1em 0;border-bottom:1px solid var(--line);font-size:clamp(13px,1.05cqw,17px);gap:8px}#irl .stat b{font-size:1.14em}
#irl .sky{flex:1;position:relative;isolation:isolate;margin:0 -1.1em -1.1em;min-height:105px}#irl .sky:before{mask-image:linear-gradient(transparent,#000 55%)}#irl #status{margin-top:8px}
@container(max-width:860px){#irl .route>div{padding:0 .7em}#irl .box{font-size:14px}#irl .strip{grid-template-columns:1fr 24%}#irl .hero{padding:20px}#irl .tagline{display:block}#irl .lower{grid-template-columns:1.1fr 1fr}#irl .stats{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;column-gap:24px}#irl .sky{display:none}#irl .stats .label{grid-column:1/-1}}
@container(max-width:760px){#irl .hero{padding:24cqw 16px 18px;background:#170727}#irl .hero:before{inset:0 0 auto;height:33cqw;background-position:center top}#irl .hero:after{background:linear-gradient(transparent 15cqw,#170727 32cqw)}#irl .stamp{top:3cqw}#irl .headline{font-size:8cqw}#irl .strip,#irl .lower,#irl .stats{grid-template-columns:1fr}#irl .route{grid-template-columns:1fr 1fr;gap:15px 0}#irl .route>div:first-child{grid-column:1/-1}#irl .route>div:nth-child(2){border:0}#irl .donate{padding:14px}#irl .support{width:100%}#irl .support br{display:none}#irl .support:before{content:none}#irl .tagline{order:-1}#irl .prize{min-height:48cqw}#irl .sky{display:block;min-height:26cqw}#irl .pass{padding-bottom:10cqw}#irl .hero .inline{gap:9px}#irl .date{margin:12px 0}#irl .stamp b{font-size:7cqw}#irl .stamp svg{width:10cqw;height:7cqw}}

#irl .prize{background:none;overflow:hidden}
#irl .prize:before{background:var(--city) left bottom/200% auto no-repeat;inset:auto;left:50%;top:50%;width:auto;height:114%;aspect-ratio:1.5;transform:translate(-50%,-46%);mask-image:linear-gradient(to right,transparent,#000 11%,#000 89%,transparent),linear-gradient(transparent,#000 14%,#000 85%,transparent);mask-composite:intersect}
#irl .pass:before{background-position:right 87%}
#irl #personal{margin-top:10px;font-size:13px;color:#eddefb}
#irl .hero:before{background-position:center 6%}
@container(max-width:760px){#irl .hero:before{background-position:center top}}
@container(min-width:861px) and (max-width:1030px){#irl .box{font-size:13px}#irl .route>div{padding:0 .8em}#irl .value{font-size:2.2cqw}#irl .stat{font-size:12px}#irl .stat .inline{gap:4px}#irl .stat b{font-size:1em}#irl .support{padding:.75em}#irl .pass{margin-inline:0}#irl .pass b{font-size:14px}}
@media(min-width:1280px) and (max-width:1530px){
 html.dropso-docked body.irl-page[data-ds-shared-header]>.ds-new-header{padding:10px 12px!important;gap:8px!important}
 html.dropso-docked body.irl-page[data-ds-shared-header]>.ds-new-header nav{gap:6px!important}
 html.dropso-docked body.irl-page[data-ds-shared-header]>.ds-new-header nav>a,html.dropso-docked body.irl-page[data-ds-shared-header]>.ds-new-header nav summary{padding-inline:8px!important;font-size:12px!important}
}
</style><script src="/community-dock.js" defer></script></head><body class="irl-page"><main><div id="irl">
<div class="hero panel">
<div class="stamp">${icon('crown')}<b>IRL</b></div>
<div class="headline" role="heading" aria-level="1"><span>DROPSO IRL:</span>CHAT <b>CONTROL</b></div>
<div class="inline date">${icon('calendar')}<span id="date">9 января 2027 в 15:00 МСК</span><span class="badge">vinishk1na</span></div>
<div class="inline"><a class="stream" href="https://www.twitch.tv/vinishk1na" target="_blank" rel="noopener noreferrer">▶︎　Смотреть стрим</a><span class="tagline">Ты решаешь, сколько я пройду</span></div>
</div>
<div class="strip">
<div class="panel route">
<div><div class="label">${icon('pin')} Длина маршрута</div><div class="value gold" id="distance">—</div>
<div class="track"><div class="fill" id="meters" style="width:0"></div></div><div id="nextKm" class="note">5 ₽ = 1 метр</div></div>
<div><div class="label">${icon('coin')} Собрано</div><div class="value" id="raised">—</div><div class="note">5 ₽ за каждый метр</div></div>
<div><div class="label gold">${icon('clock')} До эфира</div><div class="value" id="timer">—</div><div class="note" id="phase">Старт сбора 22 декабря 2026</div></div>
</div>
<div class="panel donate"><a class="support" href="https://www.donationalerts.com/r/vinishkina_1" target="_blank" rel="noopener noreferrer" hidden>${icon('heart')}<span>Поддержать <br>стримера</span></a><span class="badge" id="closed">Загрузка…</span></div>
</div>
<div class="lower">
<div class="panel box">
<div class="label gold">${icon('gift')} Финальный розыгрыш</div>
<div class="note">Один победитель после эфира</div>
<div class="prize" role="img" aria-label="Приз — пицца"><strong>Пицца</strong></div>
<div class="rules"><b>Как получить билеты?</b><div>60 минут в чате = 1 билет</div><div>150 сообщений = 1 билет</div><div id="rate"></div></div>
</div>
<div class="panel box">
<div class="label">${icon('user')} Моя статистика</div>
<div class="pass"><small>DROPSO IRL · CHAT CONTROL</small><b id="ticketTitle">БИЛЕТ УЧАСТНИКА</b></div>
<div class="counter"><span class="inline">${icon('ticket')} Мои билеты</span><b id="mine">—</b></div>
<a id="login" hidden href="/auth/twitch">Войти через Twitch</a><div id="personal"></div></div>
<div class="panel box stats"><div class="label">${icon('stats')} Статистика события</div>
<div class="stat"><span class="inline">${icon('user')} Участников</span><b id="players">—</b></div>
<div class="stat"><span class="inline">${icon('ticket')} Выдано билетов</span><b id="total">—</b></div>
<div class="stat"><span class="inline">${icon('pin')} Маршрут</span><b id="km">—</b></div>
<div class="stat"><span class="inline">${icon('clock')} Конец сбора</span><b id="end">—</b></div>
<div class="sky"></div></div></div><div id="status" role="status" class="note"></div>
</div></main><script src="/irl/event.js"></script></body></html>`;
export const irlJs=`(()=>{
 const el=id=>document.getElementById(id),set=(id,v)=>el(id).textContent=v,fmt=v=>Number(v).toLocaleString('ru-RU');
 const date=t=>new Date(t).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})+' МСК';
 let start=0,end=0;
 function countdown(){
  const left=Math.max(0,Math.ceil((start-Date.now())/1000));
  const digits=n=>String(n).padStart(2,'0');
  set('timer',left?(left>=86400?Math.floor(left/86400)+' д. ':'')+[Math.floor(left/3600)%24,Math.floor(left/60)%60,left%60].map(digits).join(':'):Date.now()>=end?'Завершено':'По расписанию');
  if(!left)el('timer').previousElementSibling.lastChild.textContent=' Эфир';
 }
 setInterval(()=>{if(start)countdown()},1000);
 function row(label,n,max,unit){
  const box=document.createElement('div');box.className='row';
  const text=document.createElement('b');text.textContent=label+' · '+fmt(n%max)+' / '+fmt(max)+' '+unit;
  const bar=document.createElement('div'),fill=document.createElement('div');bar.className='track';fill.className='fill';fill.style.width=n%max/max*100+'%';bar.append(fill);box.append(text,bar);el('personal').append(box)
 }
 const support=document.querySelector('#irl .support');
 async function update(){try{
 const s=await fetch('/api/irl/state',{signal:AbortSignal.timeout(10000)});if(!s.ok)throw Error();
 const d=await s.json(),active=d.enabled&&Date.now()>=Date.parse(d.starts_at)&&Date.now()<Date.parse(d.ends_at);
 start=Date.parse(d.stream_at);end=Date.parse(d.ends_at);countdown();
 set('date',date(d.stream_at));set('distance',fmt(Math.floor(d.amount/500))+' м');set('raised',fmt(d.amount/100)+' ₽');set('players',fmt(d.players));set('total',fmt(d.total));
 const meters=Math.floor(d.amount/500);
 set('km',fmt(meters/1000)+' км');el('meters').style.width=meters%1000/10+'%';set('nextKm','До '+fmt(Math.floor(meters/1000)+1)+' км ещё '+fmt(1000-meters%1000)+' м');
 set('end',new Date(end).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+' МСК');
 const phase=active?'Сбор открыт':Date.now()>=end?'Сбор завершён':Date.now()<Date.parse(d.starts_at)?'Сбор с 22 декабря':'Сбор приостановлен';
 set('phase',phase);support.hidden=!active||!d.da;el('closed').hidden=!support.hidden;set('closed',active?'Донаты недоступны':phase);
 set('rate',d.ticket_count?fmt(d.ticket_rub)+' ₽ = '+fmt(d.ticket_count)+' билетов после проверки. Укажи Twitch-логин в донате.':'Донаты увеличивают маршрут.');
 set('status',d.connected===false?'Канал ещё не подключён.':active&&!d.chat?'Сбор активности чата недоступен.':'');
 const m=await fetch('/api/irl/me',{signal:AbortSignal.timeout(10000)});el('personal').replaceChildren();el('login').hidden=m.status!==401;
 if(m.status===401){set('mine','—');return}if(!m.ok)throw Error();const v=await m.json();set('mine',v.eligible?fmt(v.tickets):'—');
 if(!v.eligible){
  set('ticketTitle',v.organizer?'ОРГАНИЗАТОР':'ЗРИТЕЛЬ');
  set('personal',v.organizer?'Аккаунт организатора вне розыгрыша.':'Этот аккаунт не участвует в розыгрыше.');
  if(v.organizer){const a=document.createElement('a');a.href='/admin/irl';a.textContent='Управление событием →';el('personal').append(a)}return
 }
 row('Время в чате',Math.floor(v.seconds/60),60,'мин');row('Сообщения',v.messages,150,'');
 if(d.ticket_count)row('Донаты',(v.kopecks||0)/100,d.ticket_rub,'₽');
 }catch{set('status','Статистика временно недоступна. Повторим запрос автоматически.');if(!start)set('closed','Нет связи')}finally{setTimeout(()=>{if(!document.hidden)update();else document.addEventListener('visibilitychange',update,{once:true})},20000)}}
 update();
})();`;
