import {searchShopDrops,validDropCatalogChoice} from './drop-shop-catalog.js';
import {installStreamerRemoteControl,repairPartnerConnections} from './streamer-remote-control.js';
import {installStreamerMaterials} from './streamer-materials.js';
import {createHash,randomBytes} from 'node:crypto';
import type {Express,RequestHandler} from 'express';
import {createClient} from '@supabase/supabase-js';
import {pilotHtml,pilotJs,pilotObsHtml} from './streamer-live-ui.js';
const db=createClient(process.env.SUPABASE_URL||'https://ssqjogdcynmjjgtxknng.supabase.co',process.env.SUPABASE_SECRET_KEY||'not-configured',{auth:{persistSession:false}});
const hash=(x:string)=>createHash('sha256').update(x).digest('hex');
const uuid=(x:any)=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const integer=(x:any,min:number,max:number)=>Number.isInteger(x)&&x>=min&&x<=max;
function withoutUpcomingPrize<T extends {round?: {prize_name?: string} | null}>(data:T){
 if(!data?.round)return data;
 const round={...data.round};
 delete round.prize_name;
 return {...data,round};
}
const validBroadcaster=(x:any)=>typeof x==='string'&&/^[0-9]{1,30}$/.test(x);
const fail=(res:any,error:any)=>{const reason=['owner_required','pilot_invite_only','approval_required','pilot_disabled','application_required','application_locked','user_required','user_not_found','user_unavailable','request_conflict','invalid_application','invalid_request','invalid_amount','round_active','round_not_found','promo_closed','promo_not_found','prize_unavailable','insufficient_budget','no_affordable_prize','invalid_obs','self_reward_forbidden'].find(x=>error?.message?.includes(x));if(!reason)console.error('streamer_pilot_failed',error?.code||'unknown');return res.status(reason?.endsWith('required')||reason==='invalid_obs'?403:reason?409:503).json({error:reason||'pilot_unavailable'})};
/** Shadow primary events; consume secondary events so they never reach the legacy singleton engine. */
export async function recordPilotChat(event:any){
 const id=String(event?.broadcaster_user_id||'');if(id==='511100980')return false;if(!validBroadcaster(id))return true;
 const {error}=await db.rpc('rewards_streamer_live_chat',{p_broadcaster:id,p_message:event.message_id,p_user:event.chatter_user_id,p_occurred:event.pilot_occurred_at});
 if(error)throw error;return true;
}
export function installStreamerPilot(app:Express,userAuth:RequestHandler,adminAuth:RequestHandler,subscribe:(id:string)=>Promise<any>,connection:(id:string)=>Promise<boolean>){
 const origin:RequestHandler=(req,res,next)=>{res.set('Cache-Control','no-store');const expected=new URL(process.env.APP_URL||'http://localhost:'+String(process.env.PORT||10000)).origin;if(req.get('sec-fetch-site')==='cross-site'||(req.get('origin')&&req.get('origin')!==expected))return void res.sendStatus(403);if(!req.is('application/json'))return void res.sendStatus(415);next()};
 const counters=new Map<string,{n:number,until:number}>();
 const throttle:RequestHandler=(_req,res,next)=>{const id=res.locals.session.twitchUserId,now=Date.now(),entry=counters.get(id);if(entry&&entry.until>now&&entry.n>=100)return void res.status(429).json({error:'rate_limited'});counters.set(id,{n:entry&&entry.until>now?entry.n+1:1,until:entry&&entry.until>now?entry.until:now+60000});if(counters.size>2000)for(const[k,v]of counters)if(v.until<now)counters.delete(k);next()};
 async function rpc(res:any,action:string,body:any={}){const {data,error}=await db.rpc('rewards_streamer_live_api',{p_actor:res.locals.session.twitchUserId,p_action:action,p_body:body});if(error){fail(res,error);return null}return data}
 installStreamerMaterials(app);
 installStreamerRemoteControl(app,adminAuth,origin,throttle,db,subscribe,connection,userAuth);
 const privateGet:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private,no-store');n()};
 app.get('/streamer',privateGet,(_q,r)=>r.send(pilotHtml(false)));
 app.get('/admin/streamers',privateGet,adminAuth,(_q,r)=>r.send(pilotHtml(true)));
 app.get('/streamer-pilot.js',(_q,r)=>r.type('application/javascript').set('Cache-Control','no-store').send(pilotJs));
 app.get('/streamer/obs',(_q,r)=>r.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src https:; frame-ancestors *; base-uri 'none'"}).send(pilotObsHtml));
 app.get('/api/streamer-pilot/widget/:login',async(q,r)=>{r.set('Cache-Control','no-store');const login=String(q.params.login);if(!/^[a-z0-9_]{1,25}$/.test(login))return void r.sendStatus(404);const {data,error}=await db.rpc('rewards_streamer_live_widget',{p_login:login});if(error)return void r.status(String(error.message).includes('profile_not_found')?404:503).json({error:'widget_unavailable'});r.json(withoutUpcomingPrize(data))});
 app.get('/api/streamer-pilot/obs',async(q,r)=>{r.set('Cache-Control','no-store');const token=(q.get('authorization')||'').replace(/^Bearer /,'');if(!/^[A-Za-z0-9_-]{43}$/.test(token))return void r.sendStatus(401);const {data,error}=await db.rpc('rewards_streamer_live_obs',{p_hash:hash(token)});if(error)return void fail(r,error);r.json(withoutUpcomingPrize(data))});
 app.get('/api/streamer-pilot/state',privateGet,userAuth,async(_q,r)=>{const d=await rpc(r,'state');if(!d)return;let participants=null;if(d.round){const {count,error}=await db.from('rewards_streamer_live_participants').select('user_id,rewards_users!inner(id)',{count:'exact',head:true}).eq('round_id',d.round.id).eq('rewards_users.banned',false).eq('rewards_users.participation_restricted',false).eq('rewards_users.steam_trade_url_valid',true);if(!error)participants=count}const series=await db.rpc('rewards_streamer_live_series_command',{p_actor:r.locals.session.twitchUserId,p_broadcaster:r.locals.session.twitchUserId,p_action:'state',p_body:{}});r.json({...d,series:series.data?.series||null,serverNow:new Date().toISOString(),participants})});
 app.get('/api/streamer-pilot/drop-catalog',privateGet,userAuth,throttle,async(q,r)=>{const d=await rpc(r,'state');if(!d)return;if(d.profile?.status!=='approved')return void r.status(403).json({error:'approval_required'});await searchShopDrops(db,q,r,Number(d.balance)||0)});
 app.get('/api/streamer-pilot/connection',privateGet,userAuth,async(_q,r)=>{const d=await rpc(r,'state');if(!d)return;if(d.profile?.status!=='approved')return void r.status(403).json({error:'approval_required'});try{r.json({ready:await connection(r.locals.session.twitchUserId),channel:d.profile.login,checkedAt:new Date().toISOString()})}catch{r.status(503).json({error:'twitch_status_unavailable'})}});
 app.get('/api/admin/streamer-pilot',privateGet,adminAuth,async(_q,r)=>{const d=await rpc(r,'admin');if(d)r.json(d)});
 app.get('/api/admin/streamer-candidates',privateGet,adminAuth,async(q,r)=>{
  if(q.query.q!==undefined&&(typeof q.query.q!=='string'||q.query.q.length>60)||q.query.page!==undefined&&(typeof q.query.page!=='string'||!/^\d{1,6}$/.test(q.query.page)||Number(q.query.page)<1))return void r.status(400).json({error:'invalid_request'});
  const {data,error}=await db.rpc('rewards_streamer_live_candidates',{p_actor:r.locals.session.twitchUserId,p_query:q.query.q||'',p_page:Number(q.query.page)||1});if(error)return void fail(r,error);r.json(data);
 });
 app.post('/api/admin/streamer-pilot/assign',adminAuth,origin,throttle,async(q,r)=>{
  const b=q.body;if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==1||!uuid(b.userId))return void r.status(400).json({error:'invalid_request'});
  const {data,error}=await db.rpc('rewards_streamer_live_assign',{p_actor:r.locals.session.twitchUserId,p_user:b.userId});if(error)return void fail(r,error);r.json(data);
 });
 app.post('/api/admin/streamer-pilot/:action',adminAuth,origin,throttle,async(q,r)=>{const a=String(q.params.action),b=q.body;if(!b||typeof b!=='object'||Array.isArray(b))return void r.sendStatus(400);
  if(a==='switch'){if(Object.keys(b).length!==1||typeof b.enabled!=='boolean')return void r.sendStatus(400)}else if(['approve','reject','suspend','topup'].includes(a)){if(!validBroadcaster(b.broadcaster)||Object.keys(b).some(k=>!(a==='topup'?['broadcaster','amount','requestId']:['broadcaster']).includes(k))||a==='topup'&&(!integer(b.amount,1,1000000)||!uuid(b.requestId)))return void r.sendStatus(400)}else return void r.sendStatus(404);
  const d=await rpc(r,a,b);if(d){if(a==='switch'){enabledCache=b.enabled;checked=Date.now()}r.json(d)}
 });
 app.post('/api/streamer-pilot/:action',userAuth,origin,throttle,async(q,r)=>{const a=String(q.params.action),b=q.body;if(!b||typeof b!=='object'||Array.isArray(b))return void r.sendStatus(400);const keys:Record<string,string[]>={apply:['name','login','url'],start:['mode','seconds','threshold','minPrice','maxPrice','requestId','catalogItemId','catalogVariantId'],stop:['roundId'],promo:['code','prizeId','rewardType','coinAmount','uses','expiresAt','requestId'],cancelPromo:['promoId'],obs:[],connect:[]};if(!keys[a]||Object.keys(b).some(k=>!keys[a].includes(k)))return void r.sendStatus(400);
  if(a==='apply'&&(typeof b.name!=='string'||!/^@?[A-Za-z][A-Za-z0-9_]{4,31}$/.test(b.name)||typeof b.login!=='string'||!/^\w{1,25}$/.test(b.login)||typeof b.url!=='string'))return void r.sendStatus(400);
  if(a==='start'&&(!validDropCatalogChoice(b)||!uuid(b.requestId)||!['time','messages'].includes(b.mode)||!integer(b.seconds,1,3600)||!integer(b.threshold,5,5000)||!integer(b.minPrice,2,3000)||!integer(b.maxPrice,b.minPrice,3000)))return void r.sendStatus(400);
  if(a==='stop'&&!uuid(b.roundId)||a==='cancelPromo'&&!uuid(b.promoId))return void r.sendStatus(400);
  if(a==='promo'&&(!uuid(b.requestId)||!['prize','coins'].includes(b.rewardType)||(b.rewardType==='prize'&&!uuid(b.prizeId))||(b.rewardType==='coins'&&!integer(b.coinAmount,1,3000))||!integer(b.uses,1,1000)||typeof b.code!=='string'||!/^STR-[A-Z0-9_-]{3,24}$/.test(b.code)||typeof b.expiresAt!=='string'||!Number.isFinite(Date.parse(b.expiresAt))))return void r.sendStatus(400);
  if(a==='start'||a==='connect'){const state=await rpc(r,'state');if(!state)return;if(state.profile?.status!=='approved')return void r.status(403).json({error:'approval_required'});if(a==='start'){if(!state.enabled)return void r.status(409).json({error:'pilot_disabled'});try{if(!await connection(r.locals.session.twitchUserId))return void r.status(409).json({error:'twitch_not_ready'})}catch{return void r.status(503).json({error:'twitch_not_ready'})}}if(a==='connect'){try{await subscribe(r.locals.session.twitchUserId);let ready=false;try{ready=await connection(r.locals.session.twitchUserId)}catch{}return void r.json({ok:true,testOnly:false,ready})}catch{return void r.status(502).json({error:'twitch_connect_failed'})}}}
  if(a==='obs'){const token=randomBytes(32).toString('base64url'),d=await rpc(r,'obs',{hash:hash(token)});if(d)r.json({...d,url:'/streamer/obs#'+token});return}
  const d=await rpc(r,a,b);if(d)r.json(d);
 });
 app.post('/api/me/promo/redeem',userAuth,async(q,r,next)=>{const code=String(q.body?.code||'').trim().toUpperCase();if(!code.startsWith('STR-'))return next();return origin(q,r,()=>throttle(q,r,async()=>{if(!/^STR-[A-Z0-9_-]{3,24}$/.test(code))return void r.sendStatus(400);const {data,error}=await db.rpc('rewards_streamer_live_redeem',{p_actor:r.locals.session.twitchUserId,p_code:code});if(error)return void fail(r,error);r.json(data)}))});
 app.use((req,res,next)=>{const response:any=res,send=response.send;response.send=function(body:any){if(typeof body==='string'){if(this.req.path==='/admin'&&!body.includes('id="pilotAdminLink"'))body=body.replace('<div class="tabs">','<div class="tabs"><a id="pilotAdminLink" href="/admin/streamers" style="padding:10px 14px;border-radius:10px;background:#30243f;color:#fff;text-decoration:none">Стримеры</a>');}return send.call(this,body)};next()});
 let repairAt=0,repairing=false;
 let ticking=false,enabledCache=false,checked=0,channels:string[]=[];const timer=setInterval(async()=>{if(ticking)return;ticking=true;try{if(Date.now()-checked>10000){const {data,error}=await db.from('rewards_streamer_live_control').select('enabled').eq('id',true).single();enabledCache=!error&&data?.enabled===true;if(enabledCache){const profiles=await db.from('rewards_streamer_live_profiles').select('broadcaster_id').eq('status','approved');if(profiles.error)throw profiles.error;channels=(profiles.data||[]).map(x=>x.broadcaster_id).filter(x=>x!=='511100980')}checked=Date.now()}if(!enabledCache)return;if(!repairing&&Date.now()-repairAt>60000){repairing=true;repairAt=Date.now();void repairPartnerConnections(channels,subscribe,connection).finally(()=>{repairing=false})}for(const id of channels){const {error}=await db.rpc('rewards_streamer_live_api',{p_actor:id,p_action:'tick',p_body:{}});if(error&&!error.message.includes('application_required'))console.error('pilot_tick_failed',error.code);if(!error){const series=await db.rpc('rewards_streamer_live_series_tick',{p_broadcaster:id});if(series.error)console.error('pilot_series_tick_failed',series.error.code)}}}catch{console.error('streamer_tick_unavailable')}finally{ticking=false}},1000);timer.unref();
}
