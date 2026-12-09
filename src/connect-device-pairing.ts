const html="<!doctype html><html lang=\"ru\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex,nofollow\"><meta name=\"referrer\" content=\"no-referrer\"><title>DROPSO Connect</title><style>body{background:#10091d;color:#f5edff;font:16px system-ui;margin:0;padding:24px}main{max-width:520px;margin:12vh auto;padding:24px;border:1px solid #684b91;border-radius:20px;background:#211332}button,a{color:#fff;font:inherit}button{background:#793acb;border:0;border-radius:12px;padding:14px;cursor:pointer;width:100%}strong{font-size:26px;letter-spacing:2px}</style></head><body><main><h1>DROPSO Connect</h1><p>Разрешить подключение программы к твоему аккаунту?</p><p>Код устройства: <strong id=\"pairCode\">—</strong></p><p>Убедись, что код совпадает с кодом в программе. Подключай только своё устройство. Предыдущий ключ Connect будет отозван.</p><button id=\"approve\" disabled>Разрешить подключение</button><p id=\"status\" role=\"status\">Открой эту страницу из программы.</p><p>Если не вошёл в DROPSO, <a href=\"/auth/twitch\" target=\"_blank\" rel=\"noopener noreferrer\">войти через Twitch</a> в новой вкладке, затем вернись сюда.</p></main><script src=\"/connect/pair.js\" defer></script></body></html>";
const js="(()=>{const id=location.hash.slice(1),btn=document.getElementById('approve'),status=document.getElementById('status');if(!/^[A-Za-z0-9_-]{43}$/.test(id))return;document.getElementById('pairCode').textContent=id.slice(-6);btn.disabled=false;status.textContent='Подтверди подключение только своей программы.';btn.onclick=async()=>{btn.disabled=true;try{const r=await fetch('/api/connect/pair/approve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});if(!r.ok)throw Error(r.status===401?'Сначала войди через Twitch.':r.status===403?'Аккаунт не имеет доступа к Connect.':r.status===404?'Запрос устарел. Открой подключение заново в программе.':'Не удалось подключить устройство.');status.textContent='Подключение подтверждено. Можно закрыть вкладку и вернуться в программу.'}catch(e){status.textContent=e.message;btn.disabled=false}}})();";
import type {Express,RequestHandler} from 'express';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
const secret=()=>randomBytes(32).toString('base64url');
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const valid=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
type Pair={proofHash:string;expires:number;actor?:string;issuing?:boolean;token?:string;deliveredUntil?:number};

export function installConnectDevicePairing(app:Express,db:any,user:RequestHandler,origin:string){
 const pairs=new Map<string,Pair>(),rates=new Map<string,{count:number;until:number}>();
 const headers:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');r.set('X-Robots-Tag','noindex, nofollow');r.set('Referrer-Policy','no-referrer');r.set('X-Frame-Options','DENY');n()};
 const native:RequestHandler=(q,r,n)=>{if(q.get('origin')||!q.is('application/json'))return void r.sendStatus(403);n()};
 const clean=()=>{const now=Date.now();for(const [id,p] of pairs)if(p.expires<=now||p.deliveredUntil&&p.deliveredUntil<=now)pairs.delete(id);for(const [ip,r]of rates)if(r.until<=now)rates.delete(ip)};
 const startLimit:RequestHandler=(q,r,n)=>{clean();const ip=q.ip||'unknown';let e=rates.get(ip);if(!e){if(rates.size>=2000)return void r.sendStatus(429);e={count:0,until:Date.now()+60000};rates.set(ip,e)}if(++e.count>10)return void r.sendStatus(429);n()};
 app.get('/connect/pair',headers,(_q,r)=>r.type('html').send(html));app.get('/connect/pair.js',headers,(_q,r)=>r.type('application/javascript').send(js));
 app.post('/api/connect/pair/begin',headers,native,startLimit,(q,r)=>{if(!q.body||Object.keys(q.body).length||pairs.size>=500)return void r.sendStatus(429);const id=secret(),proof=secret();pairs.set(id,{proofHash:digest(proof),expires:Date.now()+5*60000});r.json({id,proof,expiresIn:300})});
 app.post('/api/connect/pair/approve',headers,user,async(q,r)=>{
  if(q.get('origin')!==origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);
  const id=q.body?.id,actor=String(r.locals.session?.twitchUserId||'');if(!valid(id)||Object.keys(q.body).length!==1||!/^\d{1,30}$/.test(actor))return void r.sendStatus(400);
  clean();const p=pairs.get(id);if(!p)return void r.sendStatus(404);
  if(p.actor&&p.actor!==actor)return void r.sendStatus(409);if(p.token)return void r.json({ok:true});if(p.issuing)return void r.sendStatus(409);p.issuing=true;
  try{
   const permitted=await db.rpc('rewards_connect_channel_allowed',{p_actor:actor});if(permitted.error)return void r.sendStatus(503);if(permitted.data!==true)return void r.sendStatus(403);
   const token=secret(),result=await db.rpc('rewards_connect_admin',{p_actor:actor,p_action:'device_key',p_body:{hash:digest(token)}});
   if(result.error||!result.data)return void r.sendStatus(503);p.actor=actor;p.token=token;r.json({ok:true});
  }catch{return void r.sendStatus(503)}finally{p.issuing=false}
 });
 app.post('/api/connect/pair/finish',headers,native,(q,r)=>{
  const id=q.body?.id,proof=(q.get('authorization')||'').replace(/^Bearer /,'');if(!valid(id)||!valid(proof)||Object.keys(q.body).length!==1)return void r.sendStatus(400);
  clean();const p=pairs.get(id);if(!p||!timingSafeEqual(Buffer.from(p.proofHash),Buffer.from(digest(proof))))return void r.sendStatus(404);
  if(!p.token)return void r.json({status:'pending'});
  p.deliveredUntil??=Date.now()+60000;r.json({status:'approved',token:p.token});
 });
}
