export const faceitOverlayHtml=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FACEIT · OBS</title><style>
*{box-sizing:border-box}html,body{margin:0;background:transparent!important;color:#fff;font:650 14px "Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums}body{overflow:hidden}[hidden]{display:none!important}
#faceit{position:relative;width:min(360px,100vw);border:1px solid transparent;border-radius:16px;background:linear-gradient(112deg,#291b30,#171323 55%,#261638) padding-box,linear-gradient(115deg,#ff823d,#704b87 50%,#c27cff) border-box;overflow:hidden}
header{height:86px;padding:10px 13px;display:grid;grid-template-columns:46px minmax(0,1fr) auto;align-items:center;gap:11px}
#level{display:grid;place-content:center;text-align:center;width:46px;height:53px;color:#ff974b;background:linear-gradient(160deg,#714127,#382526);clip-path:polygon(50% 0,100% 20%,100% 72%,50% 100%,0 72%,0 20%);font-size:23px;line-height:1;font-weight:850}#level small{color:#ffd7b7;letter-spacing:1px;font-size:8px;margin-bottom:3px}
#nick{display:block;color:#e3c9f8;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rating{display:flex;align-items:baseline;gap:5px}#elo{font-weight:850;font-size:31px;letter-spacing:-1px}.label,dt{font-size:10px;letter-spacing:.07em;color:#d4bedf}.record{border-left:1px solid #634274;padding-left:9px}.record b{font-size:18px}.win,[data-sign=up]{color:#8fe7a5}.loss,[data-sign=down]{color:#ff9799}#change{background:#33253e;border-radius:5px;padding:2px 4px;font-size:12px;color:#dacbe3}#notice{position:absolute;top:0;right:13px;font-size:9px;color:#ffc976}
#details{height:80px;padding:6px 12px 9px;border-top:1px solid #533463;background:#190f23}.formline{display:flex;align-items:center;justify-content:space-between;font-size:10px;color:#dfc4ef}.formline span{display:inline-flex;gap:3px}.formline i{font-style:normal;padding:1px 5px;border-radius:3px;background:#33273d}.formline .win{background:#18352c}.formline .loss{background:#482834}dl{display:grid;grid-template-columns:repeat(6,1fr);margin:7px 0 0;text-align:center}dl div+div{border-left:1px solid #46324e}dt{font-size:9px}dd{font-size:15px;margin:2px 0 0;font-weight:750}
</style></head><body><div id="faceit"><header><div id="level"><small>LVL</small><b id="levelValue">—</b></div><div><span id="nick">FACEIT</span><div class="rating"><b id="elo">—</b><span class="label">ELO</span><span id="change" title="Изменение ELO за сегодня">—</span></div></div><div class="record"><div class="label">СЕГОДНЯ · МСК</div><b class="win"><span id="wins">—</span> W</b> <b class="loss"><span id="losses">—</span> L</b></div></header><div id="notice"></div>
<section id="details" hidden><div class="formline"><strong id="period">Последние матчи</strong><span id="form" title="Слева самый свежий матч"></span></div><dl>${[['winrate','WIN %'],['kills','AVG K'],['kd','K/D'],['kr','K/R'],['adr','ADR'],['hs','HS %']].map(([id,label])=>'<div><dt>'+label+'</dt><dd id="'+id+'">—</dd></div>').join('')}</dl></section></div>
<script>
const el=id=>document.getElementById(id);
const showStats=new URLSearchParams(location.search).get('stats')==='1';
el('details').hidden=!showStats;
function renderForm(data){
 el('period').textContent=data?(data.count?'Матчей в выборке: '+data.count:'Пока нет матчей'):'Статистика недоступна';
 el('form').replaceChildren(...(data?.form||[]).map(result=>{const badge=document.createElement('i');badge.textContent=result;badge.className=result==='W'?'win':result==='L'?'loss':'';return badge}));
 for(const [field,precision] of Object.entries({winrate:0,kills:1,kd:2,kr:2,adr:1,hs:0})){
  const value=data?.[field];el(field).textContent=Number.isFinite(value)?value.toFixed(precision)+(field==='hs'||field==='winrate'?'%':''):'—';
 }
}
async function update(){
 try{
  const response=await fetch('/api/obs/faceit'+(showStats?'?stats=1':''),{headers:{Authorization:'Bearer '+location.hash.slice(1)},cache:'no-store'});
  if(response.status===403){el('notice').textContent='Проверь ссылку OBS';return}
  const {stats,stale,recent}=await response.json();
  if(showStats)renderForm(recent);
  if(!stats){for(const id of ['elo','change','levelValue','wins','losses'])el(id).textContent='—';throw Error()}
  el('nick').textContent=stats.nickname;el('levelValue').textContent=stats.level;el('elo').textContent=stats.elo;
  el('wins').textContent=stats.wins;el('losses').textContent=stats.losses;
  el('change').textContent=stats.delta===null?'—':(stats.delta>0?'+':'')+stats.delta;
  el('change').dataset.sign=stats.delta>0?'up':stats.delta<0?'down':'';
  el('notice').textContent=stale?'Данные устарели':'';
 }catch{el('notice').textContent='Нет связи с FACEIT'}
 setTimeout(update,60000);
}
update();
</script></body></html>`;

export const faceitAdminHtml=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Виджет FACEIT</title><style>
body{background:#120f19;color:#f6f0ff;font:16px/1.5 system-ui;margin:0}main{max-width:640px;margin:auto;padding:28px 16px}a{color:#d7adff}form,section{background:#21182c;padding:18px;border-radius:14px;margin:16px 0}label{display:block;margin-bottom:12px}input,button{font:inherit;padding:9px;border-radius:8px}input{display:block;width:100%;box-sizing:border-box;color:white;background:#100d16;border:1px solid #746082}button{background:#8449cf;border:0;color:white;cursor:pointer}iframe{display:block;width:min(360px,100%);height:88px;border:0;margin:12px 0}small{display:block;color:#cebed8}p:empty{display:none}
</style></head><body><main><a href="/admin">← Админка</a><h1>FACEIT · Виджет для OBS</h1>
<form id="settings"><label>Ник на FACEIT<input id="nickname" maxlength="32" required></label>
<label>ELO в 00:00 МСК (необязательно)<input id="opening" type="number" min="0" max="100000" step="1"></label>
<small>Если сегодня уже были матчи до подключения, укажи рейтинг на начало дня для расчёта разницы. В остальные дни Dropso запоминает его до первой игры.</small>
<button>Подключить профиль</button></form><p id="status" role="status"></p><section id="obs" hidden><h2>Источник OBS</h2><label><input id="extended" type="checkbox" style="display:inline;width:auto"> Расширенная статистика за последние 20 матчей</label><iframe id="preview" title="Предпросмотр FACEIT"></iframe><label>Приватная ссылка<input id="url" readonly></label><button id="copy">Скопировать</button><small>Добавь в OBS источник «Браузер», размер <b id="size">360 × 88</b>. Обновление раз в минуту.</small></section></main>
<script>
const el=id=>document.getElementById(id);
let baseUrl;
try{el('extended').checked=localStorage.getItem('faceit-extended')==='1'}catch{}
function preview(){
 if(!baseUrl)return;
 const url=new URL(baseUrl,location.origin),extended=el('extended').checked;
 if(extended)url.searchParams.set('stats','1');
 const height=extended?168:88;
 el('preview').style.height=height+'px';el('size').textContent='360 × '+height;
 el('url').value=url.href;el('preview').src=url.href;
}
el('extended').onchange=()=>{
 try{localStorage.setItem('faceit-extended',el('extended').checked?'1':'0')}catch{}
 preview();
};
async function load(){
 const r=await fetch('/api/admin/faceit'),d=await r.json();if(!r.ok)throw Error(d.error||'Не удалось загрузить настройки');
 el('nickname').value=d.nickname;el('opening').value=d.opening??'';
 if(!d.keyReady)el('status').textContent='Для подключения нужен FACEIT_API_KEY в окружении сервера.';
 if(d.url){baseUrl=d.url;preview();el('obs').hidden=false}
}
el('settings').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;
 try{const r=await fetch('/api/admin/faceit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname:el('nickname').value.trim(),opening:el('opening').value===''?null:Number(el('opening').value)})});const d=await r.json();if(!r.ok)throw Error(d.error);el('status').textContent='Профиль подключён.';await load()}catch(e){el('status').textContent=e.message}finally{button.disabled=false}};
el('nickname').oninput=()=>{el('opening').value=''};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('url').value);el('status').textContent='Ссылка скопирована.'}catch{el('url').select()}};
load().catch(e=>{el('status').textContent=e.message});
</script></body></html>`;
