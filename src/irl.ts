import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {city} from './irl-city.js';
import {irlRouteArtwork} from './irl-art.js';
import {irlHtml,irlJs} from './irl-ui.js';
const zero={seconds:0,messages:0,kopecks:0,watchTickets:0,chatTickets:0,donationTickets:0,tickets:0};
const amount=(n:unknown)=>{const v=Number(n);return Number.isSafeInteger(v)&&v>=0?v:0};
function ticketView(x:any){const watchTickets=amount(x?.watch_tickets),chatTickets=amount(x?.chat_tickets),donationTickets=amount(x?.donation_tickets);return {seconds:amount(x?.seconds),messages:amount(x?.messages),kopecks:amount(x?.kopecks),watchTickets,chatTickets,donationTickets,tickets:watchTickets+chatTickets+donationTickets}}

export function installIrl(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler,ownerId:string,origin:string){
 const privateRead:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');n()};
 app.get('/irl/city-v1.webp',(_q,r)=>r.type('image/webp').set('Cache-Control','public,max-age=31536000,immutable').send(city));
 app.get('/irl/route.svg',(_q,r)=>r.type('image/svg+xml').set('Cache-Control','public,max-age=86400').send(irlRouteArtwork));
 app.get('/irl',privateRead,(_q,r)=>r.type('html').send(irlHtml));
 app.get('/irl/event.js',(_q,r)=>r.type('application/javascript').set('Cache-Control','no-cache').send(irlJs));
 async function event(){
  const result=await db.from('rewards_pizza_event').select('*').eq('id',true).single();
  if(result.error||!result.data)throw Error('irl_unavailable');return result.data
 }
 async function aggregate(){
  const e=await event();
  const [stats,da,chat,ok]=await Promise.all([
   db.rpc('rewards_pizza_stats'),
   db.from('rewards_partner_boss_credentials').select('provider').eq('broadcaster_id',e.broadcaster).eq('provider','donationalerts').maybeSingle(),
   db.from('rewards_clan_chat_channels').select('broadcaster').eq('broadcaster',e.broadcaster).not('authorized_at','is',null).is('last_error',null).maybeSingle(),
   db.rpc('rewards_pizza_channel',{p_channel:e.broadcaster})
  ]);
  if(stats.error||!stats.data)throw Error();
  return {amount:amount(stats.data.amount),players:amount(stats.data.players),total:amount(stats.data.total),
   enabled:!!(e.enabled&&ok.data),connected:!!ok.data,da:!!da.data,chat:!!chat.data,starts_at:e.starts_at,ends_at:e.ends_at,stream_at:e.stream_at,ticket_count:e.ticket_count,ticket_rub:e.ticket_rub}
 }
 // A shared short-lived snapshot prevents each public viewer from scanning the ledger.
 let cache:{value:Awaited<ReturnType<typeof aggregate>>;at:number}|null=null,pending:ReturnType<typeof aggregate>|null=null;
 async function snapshot(){if(cache&&Date.now()-cache.at<15000)return cache.value;if(!pending)pending=aggregate().then(value=>{cache={value,at:Date.now()};return value}).finally(()=>{pending=null});return pending}
 app.get('/api/irl/state',privateRead,async(_q,r)=>{try{r.json(await snapshot())}catch{r.status(503).json({error:'irl_unavailable'})}});
 // Identity comes only from the signed session, not a query/body parameter.
 app.get('/api/irl/me',privateRead,user,async(_q,r)=>{try{
 const actor=String(r.locals.session?.twitchUserId||'');if(!actor)return void r.sendStatus(401);
 const [e,u]=await Promise.all([event(),db.from('rewards_users').select('id,banned,participation_restricted').eq('twitch_user_id',actor).maybeSingle()]);if(u.error)throw Error();
 const eligible=!!u.data&&!u.data.banned&&!u.data.participation_restricted&&actor!==ownerId&&actor!==e.broadcaster;
 if(!eligible)return void r.json({eligible:false,organizer:actor===ownerId,...zero});
 const row=await db.rpc('rewards_pizza_ticket_rows').eq('user_id',u.data!.id).maybeSingle();if(row.error)throw Error();
 r.json({eligible:true,...ticketView(row.data)});
 }catch{r.status(503).json({error:'irl_unavailable'})}});

 app.use((q,r,n)=>{if(q.method==='GET'&&q.path==='/admin'){const send=r.send.bind(r);r.send=function(body:any){if(typeof body==='string'&&ownerId&&String(r.locals.session?.twitchUserId)===ownerId&&!body.includes('id="irlAdminNav"'))body=body.replace('<div class="tabs">','<div class="tabs"><a id="irlAdminNav" href="/admin/irl">IRL CONTROL</a>');return send(body)}}n()});
 const owner:RequestHandler=(_q,r,n)=>{if(!ownerId||r.locals.session?.twitchUserId!==ownerId)return void r.sendStatus(403);n()};
 app.get(['/admin/irl','/admin/irl/preview'],privateRead,admin,owner,(_q,r)=>r.type('html').send(adminHtml));
 app.get('/api/admin/irl',privateRead,admin,owner,async(_q,r)=>{
  try{
   const [e,payments,rows]=await Promise.all([event(),db.from('rewards_pizza_donations').select('event_id,donor,amount_kopecks,paid_at').is('reviewed_at',null).order('paid_at').limit(100),
    db.rpc('rewards_pizza_ticket_rows').order('user_id').range(0,499)]);
   if(payments.error||rows.error)throw Error();
   r.json({enabled:e.enabled,payments:payments.data,rows:(rows.data||[]).map((x:any)=>({login:x.login,...ticketView(x)}))});
  }catch{r.sendStatus(503)}
 });
 app.post('/api/admin/irl',privateRead,admin,owner,async(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);
  try{
   const {enabled,receipt,login}=q.body||{};
   if(typeof enabled==='boolean'){
    const result=await db.from('rewards_pizza_event').update({enabled}).eq('id',true).select('id').single();
    if(result.error)throw Error();cache=null;return void r.sendStatus(200)
   }
   if(typeof receipt!=='string'||!/^\d{1,30}$/.test(receipt)||typeof login!=='string'||!/^([a-zA-Z0-9_]{1,25})?$/.test(login))return void r.sendStatus(400);
   const e=await event();let id=null;
   if(login){
    const u=await db.from('rewards_users').select('id,twitch_user_id,banned,participation_restricted').eq('twitch_login',login.toLowerCase()).single();
    if(!u.data||u.data.banned||u.data.participation_restricted||[ownerId,e.broadcaster].includes(u.data.twitch_user_id))return void r.sendStatus(400);
    id=u.data.id
   }
   const result=await db.from('rewards_pizza_donations').update({user_id:id,reviewed_at:new Date().toISOString()}).eq('event_id',receipt).is('reviewed_at',null).select('event_id').maybeSingle();
   if(result.error)throw Error();if(!result.data)return void r.sendStatus(409);cache=null;r.sendStatus(200)
  }catch{r.sendStatus(503)}
 });
}
const adminHtml=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IRL · Управление</title>
<style>body{background:#140e22;color:white;font:16px system-ui;max-width:920px;margin:32px auto;padding:16px}a{color:#ffd447}button,input{font:inherit;padding:9px;border-radius:8px;margin:4px;border:0}button{background:#873ce0;color:white;cursor:pointer}section{border-bottom:1px solid #625476;padding:12px 0}</style>
<a href="/irl">← IRL CONTROL</a><h1>vinishk1na · Пицца</h1><button id="switcher" disabled></button><h2>Проверка DonationAlerts</h2><p>Проверь владельца платежа перед привязкой к Twitch. Решение однократное. Показаны первые 100 непроверенных платежей.</p><div id="payments"></div><h2>Билеты · первые 500 участников</h2><div id="players"></div><script>
const api='/api/admin/irl',el=id=>document.getElementById(id);
async function send(body){try{if(!(await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).ok)throw Error();location.reload()}catch{alert('Проверь логин и статус операции.')}}
fetch(api).then(r=>r.json()).then(d=>{
 const btn=el('switcher');btn.disabled=false;btn.textContent=d.enabled?'Приостановить сбор':'Включить сбор';btn.onclick=()=>send({enabled:!d.enabled});
 if(!d.payments.length)el('payments').textContent='Нет новых платежей';
 for(const p of d.payments){
 const box=document.createElement('section'),input=document.createElement('input');input.placeholder='Twitch-логин';box.textContent='#'+p.event_id+' · '+p.donor+' · '+p.amount_kopecks/100+' ₽ ';box.append(input);
 for(const label of ['Подтвердить','Без билетов']){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{const login=label==='Подтвердить'?input.value.trim():'';if(!login&&label==='Подтвердить')return;if(confirm(label+' '+login+'?'))send({receipt:p.event_id,login})};box.append(b)}el('payments').append(box)}
 for(const x of d.rows){const box=document.createElement('section');box.textContent=x.login+' · '+x.tickets+' бил. · '+Math.floor(x.seconds/60)+' мин · '+x.messages+' сообщ. · '+x.kopecks/100+' ₽';el('players').append(box)}
}).catch(()=>el('payments').textContent='Ошибка загрузки')</script></html>`;
