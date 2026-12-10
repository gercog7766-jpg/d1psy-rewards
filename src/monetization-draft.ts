import {randomUUID} from 'node:crypto';
import {io} from 'socket.io-client';
import {installPlayerMembershipPreview} from './player-membership.js';
import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {monetizationHtml,monetizationJs} from './monetization-draft-ui.js';
import {premiumPreviewHtml,premiumPreviewJs} from './premium-preview.js';
import {seasonTwoRewardDraft,seasonTwoRules,seasonTwoThresholds} from './season-two-draft.js';
import {installSeasonTaskPreview} from './season-two-task-preview.js';
import {installSeasonTest} from './season-two-test.js';
import {installRealSeason} from './season-two-real.js';
import {installTestMembership} from './monetization-membership.js';
import {installStarsPilot} from './telegram-stars-pilot.js';
import {installStarsPlusPerks} from './stars-plus-perks.js';
import {installLiveSeason} from './season-two-live.js';
import {installSeasonSetup} from './season-two-setup.js';
import {installMembershipPage} from './membership-page.js';
import {installS2Design} from './s2-design-preview.js';
import {installMonetizationReadiness} from './monetization-readiness.js';

const visibility=z.enum(['hidden','admin_test']); // No public state exists in this release.
const membershipVisibility=z.enum(['hidden','admin_test','players']);
const plan=z.object({stars:z.number().int().min(1).max(100000),visibility:membershipVisibility,coins:z.number().int().min(0).max(10000),skins:z.number().int().min(0).max(10000),title:z.string().trim().max(80),description:z.string().trim().max(600)}).strict();
const reward=z.object({kind:z.enum(['none','title','frame','background','badge','coins','skin','other']),label:z.string().trim().max(120),value:z.number().int().min(0).max(500000)}).strict();
const level=z.object({free:reward,premium:reward}).strict();
export const draftSchema=z.object({lite:plan,plus:plan,battlePass:z.object({stars:z.number().int().min(1).max(100000),visibility,season:z.string().trim().min(1).max(80),days:z.number().int().min(1).max(365),levels:z.array(level).length(50)}).strict()}).strict();
export type MonetizationDraft=z.infer<typeof draftSchema>;
export function initialMonetizationDraft():MonetizationDraft {
 return {lite:{stars:249,visibility:'hidden',coins:100,skins:150,title:'DROPSO LITE',description:'Значок подписчика, эксклюзивное оформление профиля и повышенные лимиты передачи.'},plus:{stars:399,visibility:'hidden',coins:200,skins:300,title:'DROPSO PLUS',description:'Преимущества LITE, анимированная рамка, расширенная статистика и оформление клана.'},battlePass:{stars:499,visibility:'hidden',season:'NIGHT SHIFT · Season 2',days:90,levels:seasonTwoRewardDraft()}};
}

export function installMonetizationDraft(app:Express,db:SupabaseClient,admin:RequestHandler,origin:string){
 installMembershipPage(app,admin);
 installPlayerMembershipPreview(app,admin);
 installS2Design(app,db,admin);
 installMonetizationReadiness(app,admin);
 installStarsPilot(app,db,admin);
 installStarsPlusPerks(app,db,admin);
 installLiveSeason(app,db,admin,origin);
 installSeasonSetup(app,db,admin,origin,value=>{const parsed=draftSchema.safeParse(value);return parsed.success?parsed.data:value&&Object.keys(value as object).length?null:initialMonetizationDraft()});
 installSeasonTaskPreview(app,admin);
 installSeasonTest(app,db,admin,origin);
 installRealSeason(app,db,admin,origin);
 installTestMembership(app,db,admin,origin,value=>{const parsed=draftSchema.safeParse(value);return parsed.success?parsed.data:value&&Object.keys(value as object).length?null:initialMonetizationDraft()});
 const noStore:RequestHandler=(_q,r,next)=>{r.set('Cache-Control','private, no-store');next()};

 // Isolated diagnostic only: no database writes, entitlement grants or payment creation.
 const ihaqDiagnostics: unknown[]=[];
 type TestOrder={id:string;product:string;kopecks:number;expires:number;status:'waiting'|'observed';transaction?:string};
 const testOrders:TestOrder[]=[];
 const observedIds=new Set<string>();
 app.post('/api/admin/monetization/ihaq/order',noStore,admin,(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);
  const input=z.object({product:z.enum(['lite','plus','battlePass']),kopecks:z.number().int().min(100).max(10000000)}).strict().safeParse(q.body);
  if(!input.success)return void r.sendStatus(400);
  if(ihaqStatus!=='connected'||testOrders.length>=100)return void r.sendStatus(409);
  const order:TestOrder={...input.data,id:'DROPSO-'+randomUUID(),expires:Date.now()+1800000,status:'waiting'};
  testOrders.unshift(order);r.json(order);
 });
 const ihaqEvents: {at:string;id:string;amount:string;currency:string;typeId:number}[]=[];
 let ihaqSocket:ReturnType<typeof io>|undefined;
 let ihaqStatus='disconnected';
 let ihaqTimer:ReturnType<typeof setTimeout>|undefined;
 app.get('/admin/monetization/ihaq',noStore,admin,(_q,r)=>r.type('html').send(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>iHAQ ADMIN TEST</title><style>body{background:#140d20;color:#eee;font:16px system-ui;margin:24px}main{max-width:760px;margin:auto}section{border:1px solid #9255bd;border-radius:16px;padding:20px;margin:16px 0;background:#21152f}button,input{font:inherit;padding:12px;border-radius:8px;border:1px solid #9255bd;background:#301c46;color:white}button{cursor:pointer}a{color:#d5a4ff}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><main><a href="/admin/monetization">← Монетизация</a><h1>iHAQ Donate · ADMIN TEST</h1><section>Только диагностика. Никаких начислений. События не считаются подтверждением оплаты.</section><section><label>API Token из настроек стрима <input id="token" type="password" autocomplete="off"></label><p><button id="connect">Подключить на 30 минут</button> <button id="stop">Отключить</button></p><p><a href="https://ihaqdonate.com/" target="_blank" rel="noopener noreferrer">Открыть iHAQ для тестового или реального доната</a></p><p id="status"></p><pre id="events"></pre></section><section><h2>Тестовая покупка · без выдачи</h2><p>Укажи тестовую сумму в рублях. Это не публичные цены.</p><select id="product"><option value="lite">LITE</option><option value="plus">PLUS</option><option value="battlePass">Battle Pass PREMIUM</option></select> <input id="rub" type="number" min="1" max="100000" step="0.01" value="100"><button id="createOrder">Создать тестовый заказ</button><p id="orderStatus"></p><pre id="orders"></pre><p>Вставь номер заказа в сообщение доната и укажи точную сумму. Переход на iHAQ пока ручной: API создания платёжной ссылки не подтверждён.</p><a href="https://ihaqdonate.com/" target="_blank" rel="noopener noreferrer">Открыть iHAQ ↗</a></section></main><script src="/api/admin/monetization/ihaq-script"></script></html>`));
 app.get('/api/admin/monetization/ihaq-script',noStore,admin,(_q,r)=>r.type('application/javascript').send(`const $=id=>document.getElementById(id);async function refresh(){try{const r=await fetch('/api/admin/monetization/ihaq');if(!r.ok)throw Error();const d=await r.json();$('status').textContent=d.status;$('orders').textContent=JSON.stringify(d.orders,null,2);$('events').textContent=JSON.stringify({events:d.events,diagnostics:d.diagnostics},null,2)}catch{$('status').textContent='Ошибка получения статуса'}}async function action(stop){try{const r=await fetch('/api/admin/monetization/ihaq',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(stop?{stop:true}:{token:$('token').value})});$('token').value='';if(!r.ok)throw Error();await refresh()}catch{$('status').textContent='Ошибка подключения'}}$('createOrder').onclick=async()=>{const b=$('createOrder');b.disabled=true;try{const r=await fetch('/api/admin/monetization/ihaq/order',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({product:$('product').value,kopecks:Math.round(Number($('rub').value)*100)})});if(!r.ok)throw Error();const d=await r.json();$('orderStatus').textContent='Номер для сообщения доната: '+d.id;await refresh()}catch{$('orderStatus').textContent='Не удалось создать заказ. Проверь подключение и сумму.'}finally{b.disabled=false}};$('connect').onclick=()=>action(false);$('stop').onclick=()=>action(true);refresh();setInterval(refresh,3000);`));
 app.get('/api/admin/monetization/ihaq',noStore,admin,(_q,r)=>r.json({status:ihaqStatus,events:ihaqEvents,diagnostics:ihaqDiagnostics,orders:testOrders}));
 app.post('/api/admin/monetization/ihaq',noStore,admin,(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);
  const input=z.union([z.object({stop:z.literal(true)}).strict(),z.object({token:z.string().uuid()}).strict()]).safeParse(q.body);
  if(!input.success)return void r.sendStatus(400);
  if(ihaqTimer)clearTimeout(ihaqTimer);
  ihaqSocket?.removeAllListeners();ihaqSocket?.disconnect();ihaqSocket=undefined;ihaqStatus='disconnected';
  if('stop' in input.data)return void r.json({ok:true});
  ihaqEvents.length=0;ihaqDiagnostics.length=0;
  const socket=io('https://ihaqdonate.com',{path:'/ws/integrations/socket.io/v1/'+input.data.token,transports:['polling','websocket'],forceNew:true,reconnectionAttempts:5,timeout:10000});
  ihaqSocket=socket;ihaqStatus='connecting';
  socket.on('connect',()=>{ihaqStatus='connected'});
  socket.on('disconnect',()=>{ihaqStatus='disconnected'});
  socket.on('connect_error',()=>{ihaqStatus='connection_error'});
  socket.onAny((event:string,...args:unknown[])=>{
   const shape=(v:unknown)=>v&&typeof v==='object'?Object.fromEntries(Object.entries(v).slice(0,30).map(([k,x])=>[k,x===null?'null':Array.isArray(x)?'array':typeof x])):typeof v;
   const v=args[0];const nested=v&&typeof v==='object'&&'message' in v?v.message:undefined;
   ihaqDiagnostics.unshift({at:new Date().toISOString(),event:event.slice(0,80),shape:shape(v),messageShape:shape(nested)});
   if(ihaqDiagnostics.length>50)ihaqDiagnostics.pop();
  });
  socket.on('message',(data:unknown)=>{
   const parsed=z.object({type:z.literal('donation'),message:z.object({id:z.string().trim().min(1).max(128),amount:z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),currency:z.string().max(8),typeId:z.number().int(),message:z.string().max(4000).optional()})}).safeParse(data);
   if(!parsed.success){ihaqDiagnostics.unshift({validation:parsed.error.issues.map(i=>({path:i.path,code:i.code}))});if(ihaqDiagnostics.length>50)ihaqDiagnostics.pop();return;}
   const {message:comment,...event}=parsed.data.message;
   if(z.string().uuid().safeParse(event.id).success&&event.currency.toLowerCase()==='rub'&&event.typeId===1&&!observedIds.has(event.id)){
    const order=testOrders.find(o=>o.status==='waiting'&&o.expires>Date.now()&&o.id===comment?.trim()&&o.kopecks===Math.round(Number(event.amount)*100));
    if(order){observedIds.add(event.id);order.status='observed';order.transaction=event.id;}
   }
   ihaqEvents.unshift({at:new Date().toISOString(),...event});if(ihaqEvents.length>50)ihaqEvents.pop();
  });
  ihaqTimer=setTimeout(()=>{socket.removeAllListeners();socket.disconnect();ihaqSocket=undefined;ihaqStatus='expired'},1800000);ihaqTimer.unref();
  r.json({ok:true});
 });
 app.get('/admin/monetization',noStore,admin,(_q,r)=>r.type('html').send(monetizationHtml.replace('<h1>','<p><a href="/admin/manual-premium">Ручная выдача LITE / PLUS / PREMIUM ↗</a> · <a href="/admin/monetization/ihaq">iHAQ Donate · ADMIN TEST ↗</a> · <a href="/admin/monetization/player-preview">Подписки · вид игрока ↗</a> · <a href="/admin/monetization/readiness">Готовность запуска ↗</a> · <a href="/admin/monetization/membership-page">DROPSO MEMBERSHIP · Предпросмотр ↗</a> · <a href="/admin/monetization/s2-design">NIGHT SHIFT S2 · Дизайн-превью ↗</a> · <a href="/admin/monetization/s2-real">NIGHT SHIFT S2 · Battle Pass с реальным прогрессом (ADMIN TEST) ↗</a> · <a href="/admin/monetization/stars">Telegram Stars · ADMIN TEST ↗</a> · <a href="/admin/monetization/cosmetics">Подписочная косметика ↗</a> · <a href="/admin/monetization/plus/statistics">Статистика PLUS ↗</a> · <a href="/admin/monetization/s2-live">S2 · Реальный сезон (закрыт) ↗</a> · <a href="/admin/monetization/s2-setup">Настройка S2 · награды и даты ↗</a> · <a href="/admin/monetization/s2-cosmetics">Коллекция S2 ↗</a></p><h1>')));
 app.get('/admin/monetization/premium',noStore,admin,(_q,r)=>r.type('html').send(premiumPreviewHtml.replace('<main>','<main><p><a href="/admin/monetization/membership">Проверка прав и лимитов подписки (ADMIN TEST) ↗</a></p>')));
 app.get('/api/admin/monetization/premium-script',noStore,admin,(_q,r)=>r.type('application/javascript').send(premiumPreviewJs));
 app.get('/api/admin/monetization/script',noStore,admin,(_q,r)=>r.type('application/javascript').send(monetizationJs));
 app.get('/api/admin/monetization/access',noStore,admin,(_q,r)=>r.json({allowed:true}));
 app.get('/api/admin/monetization/telegram',noStore,admin,async(_q,r)=>{
  const actor=r.locals.session.twitchUserId;
  const {data:user,error}=await db.from('rewards_users').select('id').eq('twitch_user_id',actor).maybeSingle();
  if(error)return void r.status(503).json({error:'telegram_link_unavailable'});
  let linked=false;
  if(user){const {data,error:linkError}=await db.from('rewards_bonus_telegram_links').select('telegram_id').eq('user_id',user.id).maybeSingle();if(linkError)return void r.status(503).json({error:'telegram_link_unavailable'});linked=Boolean(data?.telegram_id)}
  const relay=Boolean(process.env.BONUS_TELEGRAM_RELAY_SECRET&&process.env.BONUS_TELEGRAM_BOT_USERNAME),direct=Boolean(process.env.BONUS_TELEGRAM_BOT_TOKEN&&process.env.BONUS_TELEGRAM_WEBHOOK_SECRET&&process.env.BONUS_TELEGRAM_BOT_USERNAME);
  r.json({linked,configured:relay||direct,mode:relay?'relay':direct?'direct':'none',livePayments:false});
 });
 app.get('/api/admin/monetization/draft',noStore,admin,async(_q,r)=>{
  const {data,error}=await db.from('rewards_monetization_draft').select('revision,config,updated_at').eq('id',true).single();
  if(error||!data)return void r.status(503).json({error:'draft_unavailable'});
  const parsed=draftSchema.safeParse(data.config);
  if(!parsed.success&&Object.keys(data.config||{}).length)return void r.status(503).json({error:'invalid_saved_draft'});
  const config=parsed.success?parsed.data:initialMonetizationDraft();
  // Old blank drafts get the proposal in preview, but saved administrator edits are never overwritten.
  if(config.battlePass.levels.every(x=>x.free.kind==='none'&&x.premium.kind==='none'))config.battlePass.levels=seasonTwoRewardDraft();
  r.json({revision:data.revision,config,updatedAt:data.updated_at,seasonTwo:{rules:seasonTwoRules,thresholds:seasonTwoThresholds,rewards:seasonTwoRewardDraft()},livePayments:false});
 });
 app.put('/api/admin/monetization/draft',noStore,admin,async(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);
  const input=z.object({revision:z.number().int().min(0).max(2147483646),config:draftSchema}).strict().safeParse(q.body);
  if(!input.success)return void r.status(400).json({error:'invalid_draft'});
  const {revision,config}=input.data;
  const {data,error}=await db.from('rewards_monetization_draft').update({revision:revision+1,config,updated_by:r.locals.session.twitchUserId,updated_at:new Date().toISOString()}).eq('id',true).eq('revision',revision).select('revision').maybeSingle();
  if(error)return void r.status(503).json({error:'draft_unavailable'});
  if(!data)return void r.status(409).json({error:'draft_conflict'});
  r.json({revision:data.revision,livePayments:false});
 });
}
