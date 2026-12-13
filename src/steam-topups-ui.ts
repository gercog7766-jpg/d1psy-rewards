import {steamMinimums,steamMaximums} from './steam-minimums.js';
const styles=`
*{box-sizing:border-box}body{margin:0;color:#f8f2ff;background:radial-gradient(ellipse at 75% 4%,#302048,transparent 45%),#100b1b;font:16px/1.5 system-ui,sans-serif}
main{width:min(1140px,94%);margin:0 auto 60px}a{color:#dab5ff}nav{padding:18px 0}.hero{position:relative;isolation:isolate;overflow:hidden;padding:32px 0;margin-bottom:16px}
.hero:after{content:'';position:absolute;inset:0 0 0 auto;width:48%;z-index:-1;background-image:linear-gradient(90deg,#181022,transparent 22%),url(/steam-topup/art.webp);background-size:100% 100%,225% auto;background-position:center,98% 10%;border-radius:24px}
h1{font-size:clamp(34px,5vw,68px);line-height:1.04;letter-spacing:-.04em;margin:8px 0 16px}.hero h1{max-width:52%}h1 em{color:#ffd47d;font-style:normal}h2{font-size:23px;margin:0 0 16px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.panel{padding:clamp(18px,3vw,30px);margin-bottom:18px;border:1px solid #553d73;border-radius:20px;background:linear-gradient(145deg,#2c1e3d,#160e24 75%);box-shadow:inset 0 1px #ffffff12}
label{display:block;color:#dccde4;margin:12px 0 5px}input,select,button{font:inherit;border:1px solid #705781;border-radius:10px;padding:10px;color:inherit;background:#21162e}input,select{width:100%}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}
.choices{display:flex;gap:6px;flex-wrap:wrap}.choices button{flex:1}.choices [aria-pressed=true]{background:#673096;border-color:#dfa5ff}#cost{font-size:clamp(26px,4vw,40px);font-weight:800;color:#ffda8b}#submit{width:100%;margin-top:16px;padding:15px;background:linear-gradient(110deg,#ffdf94,#edb552);color:#322211;font-weight:800}small,.muted{color:#ccbad4}#feedback{min-height:1.5em;color:#ffda8b}
.row{border-top:1px solid #463452;padding:12px 0;overflow-wrap:anywhere}.row button{margin:6px 6px 0 0}.rate{display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr)) auto;gap:8px;align-items:end}.rate label{font-size:13px}.rate button{height:44px}
@media(max-width:700px){.grid{grid-template-columns:1fr;gap:0}.hero{padding:14px 0}.hero:after{opacity:.65;width:38%}.hero h1{max-width:65%}.hero p{max-width:70%}.rate{grid-template-columns:1fr 1fr}.panel{padding:16px}}
`;
const playerStyles=`
body{background:radial-gradient(ellipse at 70% 8%,#321649 0%,transparent 47%),#100b1b}
main{width:min(1210px,94%)}.hero{isolation:isolate;display:grid;align-content:center;min-height:clamp(240px,24vw,310px);padding:20px 2%;margin:0}.hero:after{inset:auto 0 auto auto;align-self:center;width:57%;aspect-ratio:808/373;border-radius:0;background:url('/steam-topup/art.webp') right 10.9%/179.21% auto no-repeat;mask-image:linear-gradient(90deg,transparent,#000 20%);opacity:1}
.hero h1{position:relative;font-size:clamp(38px,4.6vw,64px);font-weight:850;max-width:60%;line-height:1;letter-spacing:-.045em;margin:0 0 12px}.hero h1:before{content:'';position:absolute;left:-15px;top:4%;height:90%;width:4px;transform:skew(-4deg);background:linear-gradient(#d764ff,#762bb8)}.hero p{margin:0;color:#e5d7ed;max-width:48%}
.hero-tags,.quick{display:flex;flex-wrap:wrap;gap:8px}.hero-tags{margin-top:20px}.hero-tags span{font-size:13px;border:1px solid #664581;border-radius:8px;padding:5px 12px;background:#23152ecc}
.grid{gap:20px}.grid>.panel{min-width:0;background:linear-gradient(162deg,#2c1c40 0%,#20142f 22%,#130e20 80%);box-shadow:inset 0 1px 0 #c493e638,inset 0 -12px 30px #602a8014}.panel h2{display:flex;align-items:center;gap:10px;font-weight:780}.symbol{color:#dda7fd;font:700 1.15em/1 system-ui}.inset,.receive,.total,.perk{border:1px solid #55415e;border-radius:13px;padding:16px;background:#181225}
.inset label{font-weight:650;margin:15px 0 7px}.field-title{display:flex;align-items:baseline;justify-content:space-between}.field-title label{margin:0 0 6px}.help{font-size:13px;padding:0;border:none;background:none;color:#dfb3fa;text-decoration:underline}.inset input{background:#211b2c;min-height:46px}.choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.choices button,.quick button{background:linear-gradient(#30223f,#22192d);border-color:#543d68;font-weight:600}.choices [aria-pressed=true],.quick [aria-pressed=true]{border-color:#d397ff;background:linear-gradient(#59327a,#331e4f);box-shadow:inset 0 0 12px #bc57ef36,0 0 8px #ae43f323}.quick{margin-top:10px}.quick button{flex:1;padding:7px 3px;font-size:13px;white-space:nowrap}
.receive,.total{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}.receive b{font-size:20px}.total{margin:12px 0;border-color:#bc915c;background:linear-gradient(110deg,#35263b,#33202e 60%,#4a2d28);box-shadow:inset 0 0 12px #f4bc5e12}.total #cost{font-size:clamp(23px,2.4vw,36px);line-height:1.1}.perk{display:flex;align-items:center;gap:14px;background:linear-gradient(120deg,#2e2041,#251631 75%,#472464);color:#e9ddf1}.perk strong{color:#ffda8b}.perk .symbol{font-size:26px;color:#ffda8b}.perk small{display:block}.note{font-size:13px;color:#d9c9e2;margin:13px 0 0}.note:empty,#feedback:empty{display:none}#submit{font-size:19px;border:1px solid #ffe6aa;box-shadow:0 4px 16px #eea12d21}#submit:disabled{opacity:.78}button:focus-visible,input:focus-visible{outline:2px solid #e0a4ff;outline-offset:3px}
@media(max-width:700px){main{width:min(94%,560px)}.hero{min-height:190px;padding:20px 8px}.hero h1{font-size:clamp(29px,7vw,43px);max-width:70%}.hero h1:before{left:-7px;width:3px}.hero p{font-size:14px;max-width:60%}.hero:after{width:50%;right:-2%;opacity:.82}.hero-tags{margin-top:12px;gap:5px}.hero-tags span{font-size:11px;padding:3px 7px}.grid{gap:0}.inset,.receive,.total,.perk{padding:12px}.quick button{min-height:40px}}
#steam-login-guide{box-sizing:border-box;width:min(440px,calc(100vw - 24px));max-height:88vh;max-height:88dvh;overflow:auto;overscroll-behavior:contain;margin:auto;padding:0;border:1px solid #8755a9;border-radius:20px;background:#1a1127;color:#f8f2ff;box-shadow:0 20px 80px #080410aa}
#steam-login-guide::backdrop{background:#090510b8;backdrop-filter:blur(4px)}
.login-example{position:relative;overflow:hidden;padding:24px 24px 0;background:radial-gradient(ellipse at 80% 0%,#623c87,transparent 70%),#281b38;border-bottom:1px solid #67437c}.login-example small{color:#d8bce8}.login-example-line{display:flex;align-items:flex-start;gap:8px;margin:12px 0 24px;font-size:clamp(20px,5vw,29px);font-weight:780}.example-account{display:inline-flex;flex-direction:column;align-items:flex-start}.example-account b{border:1px solid #f4c274;border-radius:5px;padding:0 6px;color:#ffdf9a;background:#312039}.example-account small{font-size:10px;letter-spacing:.08em;background:#f4c274;color:#302039;padding:1px 5px;border-radius:0 0 4px 4px}
.example-menu{display:grid;grid-template-columns:37% 1fr;gap:12px;height:53px;opacity:.5;filter:blur(2px);pointer-events:none}.example-menu i{border-radius:8px;background:repeating-linear-gradient(0deg,#583664 0 5px,transparent 5px 17px);border:9px solid #392542}
#guide-x{position:absolute;top:8px;right:8px;width:42px;height:42px;border:0;background:transparent;color:#ead8ff;font-size:24px;padding:0}.guide-copy{padding:20px clamp(16px,5vw,26px) 24px}.guide-copy h2{margin:0 0 10px}.guide-copy p{margin:9px 0 15px;color:#dfcfe7}.guide-copy a{display:inline-block;color:#e5b7ff;text-underline-offset:3px}.guide-copy button{width:100%;margin-top:5px;font-weight:750;background:linear-gradient(115deg,#9247cb,#612e98);border:1px solid #b57ad7}

`;
const player=`<header class="hero"><h1>Пополнение<br>баланса <em>Steam</em></h1><p>Пополняй кошелёк Steam монетами Dropso.</p><div class="hero-tags"><span>₽ Рубли</span><span>₸ Тенге</span><span>$ Доллары</span></div></header>
<div class="grid"><section class="panel"><h2><i class="symbol" aria-hidden="true">▣</i> Пополнение Steam</h2><div class="inset"><div class="field-title"><label for="login">Логин Steam</label><button class="help" id="loginHelp" type="button" aria-haspopup="dialog" aria-controls="steam-login-guide">Как узнать?</button></div><input id="login" maxlength="64" autocomplete="off" placeholder="Введите логин Steam">
<label>Выбор валюты</label><div class="choices" id="currencies"><button data-value="RUB" aria-pressed="true">₽ Рубль</button><button data-value="KZT" aria-pressed="false">₸ Тенге</button><button data-value="USD" aria-pressed="false">$ Доллар</button></div>
<label for="amount">Сумма пополнения</label><input id="amount" type="number" step=".01" min="${steamMinimums.RUB}" max="${steamMaximums.RUB}" aria-describedby="minimum" value="1000" inputmode="decimal"><small id="minimum"></small><div class="quick" id="presets" role="group" aria-label="Быстрый выбор суммы"></div><p class="note">Статус пополнения появится в разделе «Мои заявки».</p></div></section>
<section class="panel"><h2><i class="symbol" aria-hidden="true">▦</i> Расчёт</h2><div class="receive">На кошелёк Steam <b id="receive">—</b></div><div class="total">Итоговая стоимость <b id="cost" aria-live="polite">—</b></div><div class="perk"><span class="symbol" aria-hidden="true">♛</span><div>Скидка Lite — <strong>1%</strong><br>Скидка Plus — <strong>1,5%</strong><small id="discount"></small></div></div><button id="submit" disabled>Пополнить Steam →</button><p class="note" id="balance"></p><p id="feedback" role="status"></p></section></div>
<section class="panel"><h2>Мои заявки</h2><div id="rows"></div></section>
<dialog id="steam-login-guide" aria-labelledby="guide-title">
<div class="login-example"><small>Главная › Аккаунт</small><button id="guide-x" type="button" aria-label="Закрыть подсказку">×</button><div class="login-example-line">Аккаунт <span class="example-account"><b>dropso_player</b><small>ПРИМЕР</small></span></div><div class="example-menu" aria-hidden="true"><i></i><i></i></div></div>
<div class="guide-copy"><h2 id="guide-title">Где взять логин Steam?</h2><p>Для пополнения нужно имя аккаунта, с которым ты входишь в Steam. На примере выше это <b>dropso_player</b>.</p><a href="https://store.steampowered.com/account/" target="_blank" rel="noopener noreferrer">Открыть мой аккаунт Steam ↗</a><p>На компьютере открой меню профиля в правом верхнем углу Steam и выбери «Об аккаунте». Скопируй имя рядом со словом «Аккаунт».</p><button id="guide-close" type="button">Закрыть</button></div></dialog>`;
const admin=`<h1>Пополнения Steam</h1><section class="panel"><h2>Курсы и комиссия</h2><div id="rates"></div></section><section class="panel"><h2>Заявки</h2><select id="filter"><option value="pending">Ожидают отправки</option><option value="sent">Отправлены</option><option value="cancelled">Отменены</option></select><p id="feedback" role="status"></p><div id="rows"></div><button id="prev">← Назад</button> <button id="next">Дальше →</button></section>`;
const shared=`
const el=id=>document.getElementById(id);
const symbols={RUB:'₽',KZT:'₸',USD:'$'},statuses={pending:'Ожидает отправки',sent:'Отправлено',cancelled:'Отменено'};
async function api(path,body){
 const r=await fetch(path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Не удалось выполнить запрос.');return d;
}
function show(message){el('feedback').textContent=message}
function renderRows(rows){
 const list=el('rows');list.replaceChildren();
 if(!rows.length){list.textContent='Заявок пока нет.';return}
 for(const row of rows){
  const line=document.createElement('div');line.className='row';
  const date=new Date(row.created_at).toLocaleString('ru-RU');
  line.textContent=[date,row.rewards_users?.twitch_login,row.steam_login,row.amount+' '+symbols[row.currency],row.coins+' монет',statuses[row.status]].filter(Boolean).join(' · ');
  list.append(line);
  if(row.id&&row.status==='pending'){line.append(document.createElement('br'));for(const [status,label] of [['sent','Отметить отправленным'],['cancelled','Отменить и вернуть монеты']]){
   const button=document.createElement('button');button.textContent=label;line.append(button);
   button.onclick=async()=>{if(!confirm(label+'?'))return;button.disabled=true;try{await api('/api/admin/steam-topup/review',{id:row.id,status});await load()}catch(e){show(e.message)}finally{button.disabled=false}};
  }}
 }
}
`;
const playerScript=`
let currency='RUB', quote=null,seq=0,timer,busy=false;
const minimums=${JSON.stringify(steamMinimums)},maximums=${JSON.stringify(steamMaximums)};
const presets={RUB:[500,1000,2000,5000],KZT:[1000,3000,6000,12000],USD:[5,10,20,50]};
const number=new Intl.NumberFormat('ru-RU');
function drawPresets(){
 const buttons=presets[currency].map(value=>{const b=document.createElement('button');b.type='button';b.value=String(value);b.textContent=number.format(value)+' '+symbols[currency];return b});
 el('presets').replaceChildren(...buttons);
}
el('presets').onclick=e=>{const b=e.target.closest('button');if(b&&!busy){el('amount').value=b.value;calculate()}};
const guide=el('steam-login-guide');
el('loginHelp').onclick=()=>guide.showModal();
el('guide-x').onclick=el('guide-close').onclick=()=>guide.close();
guide.addEventListener('click',e=>{
 if(e.target!==guide)return;
 const box=guide.getBoundingClientRect();
 if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)guide.close();
});
guide.addEventListener('close',()=>el('login').focus());
function valid(){return /^[A-Za-z0-9_]{2,64}$/.test(el('login').value.trim())}
function enabled(){el('submit').disabled=busy||!quote||!valid()||quote.balance<quote.coins}
async function calculate(){
 const n=++seq,amount=Number(el('amount').value);quote=null;enabled();el('cost').textContent='—';el('receive').textContent=amount>0?number.format(amount)+' '+symbols[currency]:'—';clearTimeout(timer);
 for(const b of el('presets').children)b.setAttribute('aria-pressed',String(Number(b.value)===amount));
 const minimum=minimums[currency],maximum=maximums[currency];el('amount').min=String(minimum);el('amount').max=String(maximum);
 el('minimum').textContent='От '+number.format(minimum)+' до '+number.format(maximum)+' '+symbols[currency];
 if(!Number.isFinite(amount)||amount<minimum||amount>maximum){el('balance').textContent='';el('discount').textContent='';return}
 timer=setTimeout(async()=>{try{const {data}=await api('/api/steam-topup/quote',{amount,currency});if(n!==seq)return;
 quote=data;el('cost').textContent=number.format(data.coins)+' монет';el('balance').textContent='Баланс: '+data.balance+' монет'+(data.balance<data.coins?' · Недостаточно монет':'');el('discount').textContent=data.discount?'Твоя скидка '+data.discount+'% учтена.':'';
 enabled()}catch(e){if(n===seq)show(e.message)}},160);
}
el('currencies').onclick=e=>{const b=e.target.closest('button');if(!b||busy)return;if(currency!==b.dataset.value){currency=b.dataset.value;el('amount').value=presets[currency][1];drawPresets()}for(const item of el('currencies').children)item.setAttribute('aria-pressed',String(item===b));calculate()};
el('amount').oninput=calculate;el('login').oninput=enabled;
async function loadHistory(){renderRows(await api('/api/steam-topup/history'))}
el('submit').onclick=async()=>{
 if(!quote||busy)return;
 const payload={amount:Number(el('amount').value),currency,login:el('login').value.trim(),expected:quote.coins},key=JSON.stringify(payload);
 let saved;try{saved=JSON.parse(sessionStorage.getItem('steam-request')||'null')}catch{}
 const request=saved?.key===key?saved.request:crypto.randomUUID();
 sessionStorage.setItem('steam-request',JSON.stringify({key,request}));busy=true;enabled();
 try{await api('/api/steam-topup/submit',{...payload,request});sessionStorage.removeItem('steam-request');show('Заявка принята. Статус появится в истории.');await loadHistory()}catch(e){show(e.message)}finally{busy=false;calculate()}
};
drawPresets();calculate();loadHistory().catch(e=>show(e.message));
`;
const adminScript=`
let offset=0,sequence=0;
function renderRates(rates){el('rates').replaceChildren();for(const rate of rates){
 const form=document.createElement('form');form.className='rate';const title=document.createElement('b');title.textContent=rate.currency;form.append(title);
 for(const [key,label] of [['units','Единиц валюты'],['rub','Рублей'],['fee','Комиссия, %']]){
  const field=document.createElement('label'),input=document.createElement('input');field.textContent=label;input.type='number';input.step='any';input.min=key==='fee'?'0':'0.000001';input.required=true;input.name=key;input.value=rate[key];field.append(input);form.append(field);
 }
 const btn=document.createElement('button');btn.textContent='Сохранить';form.append(btn);
 form.onsubmit=async e=>{e.preventDefault();btn.disabled=true;try{const values=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,Number(v)]));await api('/api/admin/steam-topup/rate',{currency:rate.currency,...values});show('Курс '+rate.currency+' сохранён.')}catch(err){show(err.message)}finally{btn.disabled=false}};
 el('rates').append(form);
}}
async function load(){const n=++sequence;try{const d=await api('/api/admin/steam-topup?status='+el('filter').value+'&offset='+offset);if(n!==sequence)return;
 if(!d.rows.length&&offset){offset-=50;return load()}renderRows(d.rows);if(!el('rates').children.length)renderRates(d.rates);el('prev').disabled=!offset;el('next').disabled=d.rows.length<50}catch(e){show(e.message)}}
el('filter').onchange=()=>{offset=0;load()};el('prev').onclick=()=>{offset=Math.max(0,offset-50);load()};el('next').onclick=()=>{offset+=50;load()};load();
`;
export function steamPage(manage:boolean){return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Пополнение Steam · Dropso</title><style>'+styles+(manage?'':playerStyles)+'</style></head><body><main><nav><a href="'+(manage?'/admin':'/account')+'">← '+(manage?'Админка':'Главная')+'</a></nav>'+(manage?admin:player)+'<script>'+shared+(manage?adminScript:playerScript)+'</script></main></body></html>'}
