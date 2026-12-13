export const faceitOverlayHtml=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FACEIT · OBS</title><style>
*{box-sizing:border-box}html,body{margin:0;background:transparent!important;color:#f6f5f1;font:600 14px system-ui,sans-serif}
#faceit{width:360px;max-width:100vw;height:88px;padding:12px 16px;display:flex;align-items:center;gap:14px;background:#171719;border-radius:12px;border-left:3px solid #ff7433;font-variant-numeric:tabular-nums}
#level{display:grid;place-items:center;width:42px;height:42px;border:3px solid #ff7433;border-radius:50%;color:#ff945a;font-size:23px}
#nick{display:block;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#elo{font-size:30px;font-weight:850;line-height:1.1}#change{margin-left:5px}.record{border-left:1px solid #444;padding-left:13px;margin-left:auto;white-space:nowrap}.label{font-size:10px;letter-spacing:.07em;color:#b1adb2}.record b{font-size:21px}.win,[data-sign=up]{color:#8fdd91}.loss,[data-sign=down]{color:#ff8b89}#notice{font-size:10px;color:#e3ad78}
</style></head><body><div id="faceit"><span id="level" title="Уровень FACEIT">—</span><div><span id="nick">FACEIT</span><b id="elo">—</b><span id="change" title="Изменение ELO за сегодня">—</span></div><div class="record"><div class="label">СЕГОДНЯ · МСК</div><b class="win"><span id="wins">—</span> W</b> <b class="loss"><span id="losses">—</span> L</b><div id="notice"></div></div></div>
<script>
const el=id=>document.getElementById(id);
async function update(){
 try{
  const response=await fetch('/api/obs/faceit',{headers:{Authorization:'Bearer '+location.hash.slice(1)},cache:'no-store'});
  if(response.status===403){el('notice').textContent='Проверь ссылку OBS';return}
  const {stats,stale}=await response.json();
  if(!stats){for(const id of ['elo','change','level','wins','losses'])el(id).textContent='—';throw Error()}
  el('nick').textContent=stats.nickname;el('level').textContent=stats.level;el('elo').textContent=stats.elo;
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
<button>Подключить профиль</button></form><p id="status" role="status"></p><section id="obs" hidden><h2>Источник OBS</h2><iframe id="preview" title="Предпросмотр FACEIT"></iframe><label>Приватная ссылка<input id="url" readonly></label><button id="copy">Скопировать</button><small>Добавь в OBS источник «Браузер», ширина 360, высота 88. Обновление раз в минуту.</small></section></main>
<script>
const el=id=>document.getElementById(id);
async function load(){
 const r=await fetch('/api/admin/faceit'),d=await r.json();if(!r.ok)throw Error(d.error||'Не удалось загрузить настройки');
 el('nickname').value=d.nickname;el('opening').value=d.opening??'';
 if(!d.keyReady)el('status').textContent='Для подключения нужен FACEIT_API_KEY в окружении сервера.';
 if(d.url){el('url').value=new URL(d.url,location.origin).href;el('preview').src=d.url;el('obs').hidden=false}
}
el('settings').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;
 try{const r=await fetch('/api/admin/faceit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname:el('nickname').value.trim(),opening:el('opening').value===''?null:Number(el('opening').value)})});const d=await r.json();if(!r.ok)throw Error(d.error);el('status').textContent='Профиль подключён.';await load()}catch(e){el('status').textContent=e.message}finally{button.disabled=false}};
el('nickname').oninput=()=>{el('opening').value=''};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('url').value);el('status').textContent='Ссылка скопирована.'}catch{el('url').select()}};
load().catch(e=>{el('status').textContent=e.message});
</script></body></html>`;
