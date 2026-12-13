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
const player=`<header class="hero"><h1>Пополнение баланса <em>Steam</em></h1><p>Пополняй кошелёк Steam монетами Dropso.</p></header>
<div class="grid"><section class="panel"><h2>Пополнение Steam</h2><label for="login">Логин Steam</label><input id="login" maxlength="64" autocomplete="off" placeholder="Логин для входа в Steam"><small>Нужен логин аккаунта. Ник в профиле может отличаться.</small>
<label>Валюта кошелька</label><div class="choices" id="currencies"><button data-value="RUB" aria-pressed="true">₽ Рубли</button><button data-value="KZT" aria-pressed="false">₸ Тенге</button><button data-value="USD" aria-pressed="false">$ Доллары</button></div><label for="amount">Сумма пополнения</label><input id="amount" type="number" step=".01" min=".01" value="100" inputmode="decimal"></section>
<section class="panel"><h2>Расчёт</h2><p>На кошелёк Steam поступит <b id="receive">—</b></p><div>Итоговая стоимость</div><div id="cost">—</div><p id="balance"></p><small>Скидка Lite — 1%, Plus — 1,5%. <span id="discount"></span></small><button id="submit" disabled>Отправить заявку →</button></section></div>
<p id="feedback" role="status"></p><section class="panel"><h2>Мои заявки</h2><div id="rows"></div></section>`;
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
function valid(){return /^[A-Za-z0-9_]{2,64}$/.test(el('login').value.trim())}
function enabled(){el('submit').disabled=busy||!quote||!valid()||quote.balance<quote.coins}
async function calculate(){
 const n=++seq,amount=Number(el('amount').value);quote=null;enabled();el('cost').textContent='—';el('receive').textContent=amount>0?amount+' '+symbols[currency]:'—';clearTimeout(timer);
 if(!Number.isFinite(amount)||amount<=0)return;
 timer=setTimeout(async()=>{try{const {data}=await api('/api/steam-topup/quote',{amount,currency});if(n!==seq)return;
 quote=data;el('cost').textContent=data.coins+' монет';el('balance').textContent='Баланс: '+data.balance+' монет'+(data.balance<data.coins?' · Недостаточно монет':'');el('discount').textContent=data.discount?'Твоя скидка '+data.discount+'% учтена.':'';
 enabled()}catch(e){if(n===seq)show(e.message)}},160);
}
el('currencies').onclick=e=>{const b=e.target.closest('button');if(!b||busy)return;currency=b.dataset.value;for(const item of el('currencies').children)item.setAttribute('aria-pressed',String(item===b));calculate()};
el('amount').oninput=calculate;el('login').oninput=enabled;
async function history(){renderRows(await api('/api/steam-topup/history'))}
el('submit').onclick=async()=>{
 if(!quote||busy)return;
 const payload={amount:Number(el('amount').value),currency,login:el('login').value.trim(),expected:quote.coins},key=JSON.stringify(payload);
 let saved;try{saved=JSON.parse(sessionStorage.getItem('steam-request')||'null')}catch{}
 const request=saved?.key===key?saved.request:crypto.randomUUID();
 sessionStorage.setItem('steam-request',JSON.stringify({key,request}));busy=true;enabled();
 try{await api('/api/steam-topup/submit',{...payload,request});sessionStorage.removeItem('steam-request');show('Заявка принята. Статус появится в истории.');await history()}catch(e){show(e.message)}finally{busy=false;calculate()}
};
calculate();history().catch(e=>show(e.message));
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
export function steamPage(manage:boolean){return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Пополнение Steam · Dropso</title><style>'+styles+'</style></head><body><main><nav><a href="'+(manage?'/admin':'/account')+'">← '+(manage?'Админка':'Главная')+'</a></nav>'+(manage?admin:player)+'<script>'+shared+(manage?adminScript:playerScript)+'</script></main></body></html>'}
