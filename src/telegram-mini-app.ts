import {createHmac,timingSafeEqual} from 'node:crypto';
import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {fullCoinBalance} from './coin-ledger-paged.js';
import {dropsoProgress} from './dropso-level.js';
import {miniHtml,miniJs} from './telegram-mini-app-ui.js';
import {seasonMiniProgress} from './season-auth-fix-hotfix.js';

type Tickets=()=>Promise<{rows:{userId:string;tickets:number}[]}>;
type MiniIdentity={telegramId:string;userId:string;exp:number};
const miniKinds=['skin','winterfest','boss','wanted'] as const;
const telegramIdPattern=/^[1-9][0-9]{0,15}$/;
const uuidPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const authInput=z.object({initData:z.string().min(1).max(8192)}).strict();
const actionInput=z.discriminatedUnion('action',[
 z.object({action:z.literal('state')}).strict(),
 z.object({action:z.literal('inventory'),page:z.number().int().min(0).max(1000)}).strict(),
 z.object({action:z.literal('daily')}).strict(),
 z.object({action:z.literal('notice'),kind:z.enum(miniKinds),enabled:z.boolean()}).strict()
]);
const relayUrl='https://dropso-telegram-bonus-relay.onrender.com/mini-app/verify';
const signature=(payload:string,secret:string)=>createHmac('sha256',secret).update('dropso-mini-app-v1:'+payload).digest('base64url');
function encodeSession(identity:MiniIdentity,secret:string){const payload=Buffer.from(JSON.stringify(identity)).toString('base64url');return payload+'.'+signature(payload,secret)}
export function decodeMiniSession(raw:string,secret:string,now=Date.now()):MiniIdentity|null{
 if(secret.length<32||raw.length>1000)return null;
 try{const [p,s,...rest]=raw.split('.');if(rest.length||!p||!s)return null;const expected=signature(p,secret);if(Buffer.byteLength(s)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(s),Buffer.from(expected)))return null;const v=JSON.parse(Buffer.from(p,'base64url').toString());if(!telegramIdPattern.test(v.telegramId)||!uuidPattern.test(v.userId)||!Number.isSafeInteger(v.exp)||v.exp<=now||v.exp>now+30*60000)return null;return v}catch{return null}
}
function safeImage(value:unknown,origin:string){if(typeof value!=='string'||value.length>2000)return null;try{const u=new URL(value,origin);return u.protocol==='https:'?u.href:null}catch{return null}}
const dailyRewards=[1,3,5,10,15,25,40];
export function miniDailyState(b:{last_claim_date?:string;streak_day?:number}|null,now=Date.now()){
 const day=(at:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
 const claimed=b?.last_claim_date===day(now),current=Number(b?.streak_day||0),next=claimed?Math.max(1,Math.min(7,current)):(b?.last_claim_date===day(now-86400000)&&current>=1&&current<7?current+1:1);
 return {claimed,currentDay:current,nextDay:next,nextAmount:dailyRewards[next-1],rewards:dailyRewards}
}
export function installTelegramMiniApp(app:Express,db:SupabaseClient,tickets:Tickets,origin:string,sessionSecret:string,fetcher:typeof fetch=fetch){
 const relaySecret=process.env.BONUS_TELEGRAM_RELAY_SECRET||'';
 const noStore:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private,no-store');r.set('Referrer-Policy','no-referrer');n()};
 const originCheck:RequestHandler=(q,r,n)=>{if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);n()};
 const buckets=new Map<string,{n:number,end:number}>();
 function rate(key:string,max:number){const now=Date.now();if(buckets.size>5000){for(const [k,v]of buckets)if(v.end<now)buckets.delete(k);if(buckets.size>5000&&!buckets.has(key))return false}let b=buckets.get(key);if(!b||b.end<now){b={n:0,end:now+60000};buckets.set(key,b)}return ++b.n<=max}
 async function linked(id:string){
  const l=await db.from('rewards_bonus_telegram_links').select('user_id').eq('telegram_id',id).maybeSingle();if(l.error)throw Error('link_failed');if(!l.data)return null;
  const u=await db.from('rewards_users').select('id,twitch_login,twitch_display_name,twitch_avatar_url,xp_total,banned,participation_restricted').eq('id',l.data.user_id).maybeSingle();if(u.error)throw Error('user_failed');return u.data;
 }
 function eligible(u:any){return !!u&&!u.banned&&!u.participation_restricted}
 async function rpc(name:string,args:Record<string,unknown>){const r=await db.rpc(name,args);if(r.error)throw Error(r.error.code||'rpc_failed');return r.data}
 async function state(u:any,telegramId:string){
  const uid=u.id;
  const [balance,inventory,bonus,season,notice,ticketResult]=await Promise.allSettled([
   fullCoinBalance(db,uid),
   db.from('rewards_wins').select('id',{count:'exact',head:true}).eq('user_id',uid).eq('choice_status','awaiting_choice').neq('delivery_status','received').or('source_type.is.null,source_type.neq.promo_upgrade').then(r=>{if(r.error)throw Error();return r.count??0}),
   db.from('rewards_daily_bonus').select('streak_day,last_claim_date').eq('user_id',uid).maybeSingle().then(r=>{if(r.error)throw Error();return miniDailyState(r.data)}),
   db.from('rewards_season_progress').select('sp').eq('user_id',uid).eq('season_id','s1').maybeSingle().then(r=>{if(r.error)throw Error();return seasonMiniProgress(Number(r.data?.sp||0))}),
   rpc('rewards_tg_notice_settings',{p_telegram:telegramId,p_kind:null,p_enabled:null}).then(d=>Object.fromEntries(miniKinds.map(k=>[k,!!d?.enabled?.[k]]))),
   Date.now()>=Date.parse('2026-12-06T21:00:00Z')?tickets().then(t=>({tickets:t.rows.find(x=>x.userId===uid)?.tickets||0,ended:Date.now()>=Date.parse('2026-12-31T21:00:00Z')})):Promise.resolve(null)
  ]);
  const val=(r:PromiseSettledResult<any>)=>r.status==='fulfilled'?r.value:null;
  return {profile:{name:u.twitch_display_name||u.twitch_login,login:u.twitch_login,avatar:safeImage(u.twitch_avatar_url,origin),...dropsoProgress(Number(u.xp_total||0))},balance:val(balance),inventoryCount:val(inventory),daily:val(bonus),season:val(season),notifications:val(notice),winterfest:val(ticketResult)};
 }
 app.get('/telegram/app',noStore,(_q,r)=>{
  r.set('Content-Security-Policy',"default-src 'none'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org");
  r.type('html').send(miniHtml);
 });
 app.get('/telegram/app.js',noStore,(_q,r)=>r.type('application/javascript').send(miniJs));
 app.post('/api/telegram/app/auth',noStore,originCheck,async(q,r)=>{
  if(!rate('auth:'+q.ip,180))return void r.sendStatus(429);
  const input=authInput.safeParse(q.body);if(!input.success)return void r.status(400).json({error:'invalid_request'});
  if(relaySecret.length<32||sessionSecret.length<32)return void r.status(503).json({error:'app_unavailable'});
  try{
   const response=await fetcher(relayUrl,{method:'POST',headers:{'Content-Type':'application/json','X-Dropso-Relay-Secret':relaySecret},body:JSON.stringify(input.data),signal:AbortSignal.timeout(12000),redirect:'error'});
   if(response.status===401)return void r.status(401).json({error:'invalid_init_data'});
   if(!response.ok)throw Error('relay_unavailable');
   const identity=await response.json();const telegramId=String(identity.telegramId||'');if(!identity.ok||!telegramIdPattern.test(telegramId))throw Error('invalid_relay_response');
   const u=await linked(telegramId);if(!u)return void r.status(403).json({error:'not_linked'});if(!eligible(u))return void r.status(403).json({error:'user_unavailable'});
   const exp=Date.now()+30*60000;return void r.json({token:encodeSession({telegramId,userId:u.id,exp},sessionSecret),expiresAt:exp});
  }catch{r.status(503).json({error:'app_unavailable'})}
 });
 app.post('/api/telegram/app',noStore,originCheck,async(q,r)=>{
  const raw=q.get('authorization')||'';const identity=raw.startsWith('Bearer ')?decodeMiniSession(raw.slice(7),sessionSecret):null;
  if(!identity)return void r.status(401).json({error:'session_expired'});
  if(!rate('user:'+identity.userId,60))return void r.sendStatus(429);
  const input=actionInput.safeParse(q.body);if(!input.success)return void r.status(400).json({error:'invalid_request'});
  try{
   const u=await linked(identity.telegramId);if(!eligible(u)||u?.id!==identity.userId)return void r.status(403).json({error:'user_unavailable'});
   const d=input.data;
   if(d.action==='state')return void r.json(await state(u,identity.telegramId));
   if(d.action==='inventory'){
    const result=await db.from('rewards_wins').select('id,won_at,choice_status,delivery_status,rewards_prizes(name,image_url,sell_price_coins)',{count:'exact'}).eq('user_id',u!.id).eq('choice_status','awaiting_choice').neq('delivery_status','received').or('source_type.is.null,source_type.neq.promo_upgrade').order('won_at',{ascending:false}).order('id').range(d.page*24,d.page*24+23);
    if(result.error)throw Error();const items=(result.data||[]).map((w:any)=>{const p=Array.isArray(w.rewards_prizes)?w.rewards_prizes[0]:w.rewards_prizes;return {name:p?.name||'Скин',image:safeImage(p?.image_url,origin),value:Number(p?.sell_price_coins||0),wonAt:w.won_at}});
    return void r.json({items,total:result.count??items.length,page:d.page});
   }
   if(d.action==='daily'){const data=await rpc('rewards_claim_daily_bonus',{p_user_id:u!.id});return void r.json({ok:true,alreadyClaimed:!!data?.already_claimed,amount:Number(data?.amount||0)})}
   const data=await rpc('rewards_tg_notice_settings',{p_telegram:identity.telegramId,p_kind:d.kind,p_enabled:d.enabled});
   if(!data?.linked)return void r.status(403).json({error:'user_unavailable'});
   return void r.json({notifications:Object.fromEntries(miniKinds.map(k=>[k,!!data.enabled?.[k]]))});
  }catch{r.status(503).json({error:'app_unavailable'})}
 });
}
