import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';

const path='/admin/manual-premium',api='/api/admin/manual-premium';
const login=z.string().trim().regex(/^[A-Za-z0-9_]{1,25}$/);
const command=z.discriminatedUnion('product',[
 z.object({product:z.enum(['lite','plus']),login,days:z.number().int().min(1).max(3650)}).strict(),
 z.object({product:z.literal('battlePass'),login}).strict()
]);
const html=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DROPSO · Ручная выдача</title><style>body{margin:0;background:#10091d;color:#f8f2ff;font:16px system-ui}main{max-width:760px;margin:auto;padding:20px}a{color:#d8baff}section{border:1px solid #7952a4;background:#211331;padding:18px;border-radius:14px;margin:16px 0}form{display:grid;gap:12px}label{display:grid;gap:5px}input,select,button{font:inherit;background:#302047;color:#fff;border:1px solid #9260c4;padding:10px;border-radius:8px}button{background:#6333a1;font-weight:700}button:disabled{opacity:.5}.note{color:#e4c77b}output{overflow-wrap:anywhere;white-space:pre-wrap}[hidden]{display:none!important}</style></head><body><main><a href="/admin">← Админка</a><h1>Ручная выдача LITE / PLUS / PREMIUM</h1><p class="note">Продажи закрыты. Выдача не списывает монеты и не создаёт платёж. Уже полученные права сохраняются.</p><section><form id="grantForm"><label>Twitch-логин игрока<input id="login" required maxlength="25" pattern="[A-Za-z0-9_]{1,25}" autocomplete="off"></label><label>Доступ<select id="product"><option value="lite">DROPSO LITE</option><option value="plus">DROPSO PLUS</option><option value="battlePass">Battle Pass PREMIUM</option></select></label><label id="daysLabel">Срок от сегодня, дней<input id="days" type="number" min="1" max="3650" value="30" required></label><p id="seasonNote" hidden>PREMIUM будет выдан до окончания настроенного сезона.</p><button id="submit" type="submit">Выдать доступ</button><output id="result" role="status"></output></form></section></main><script src="/admin/manual-premium.js" defer></script></body></html>`;
const js=String.raw`(()=>{const $=id=>document.getElementById(id);const product=$('product'),days=$('days'),result=$('result'),button=$('submit');product.onchange=()=>{const bp=product.value==='battlePass';$('daysLabel').hidden=bp;days.disabled=bp;$('seasonNote').hidden=!bp};$('grantForm').onsubmit=async e=>{e.preventDefault();if(button.disabled)return;const body={login:$('login').value.trim(),product:product.value};if(body.product!=='battlePass')body.days=Number(days.value);if(!confirm('Выдать '+product.options[product.selectedIndex].text+' пользователю '+body.login+'?'))return;button.disabled=true;result.textContent='Выдача…';try{const r=await fetch('/api/admin/manual-premium',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'grant_failed');const date=d.until?new Date(d.until).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК':'';result.textContent=(d.alreadyGranted?'Доступ уже выдан':'Доступ выдан')+(date?' · до '+date:'')+'. Монеты не списаны.'}catch(e){result.textContent='Не удалось подтвердить выдачу: '+e.message+'. Проверь статус игрока перед повтором.'}finally{button.disabled=false}}})();`;
export function installManualPremiumAdmin(app:Express,db:SupabaseClient,admin:RequestHandler,ownerId:string,origin:string){
 const guard:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');if(!ownerId||r.locals.session?.twitchUserId!==ownerId)return void r.sendStatus(403);n()};
 app.get(path,admin,guard,(_q,r)=>r.type('html').send(html));
 app.get(api+'/access',admin,guard,(_q,r)=>r.json({allowed:true}));
 app.get(path+'.js',admin,guard,(_q,r)=>r.type('application/javascript').send(js));
 app.post(api,admin,guard,async(q,r)=>{
  if(q.get('origin')!==origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);
  const c=command.safeParse(q.body);if(!c.success)return void r.status(400).json({error:'invalid_request'});
  try{
   const v=c.data,actor=r.locals.session.twitchUserId;
   const until=v.product==='battlePass'?null:new Date(Date.now()+v.days*86400000).toISOString();
   const {data,error}=v.product==='battlePass'?await db.rpc('rewards_s2_manual_grant',{p_admin:actor,p_login:v.login}):await db.rpc('rewards_membership_manual_grant',{p_admin:actor,p_login:v.login,p_tier:v.product,p_until:until});
   if(error||!data)return void r.status(409).json({error:'grant_unavailable'});
   return void r.json({ok:true,until:v.product==='battlePass'?data.until:until,alreadyGranted:v.product==='battlePass'&&data.alreadyGranted===true});
  }catch{return void r.status(503).json({error:'grant_unavailable'})}
 });
}
