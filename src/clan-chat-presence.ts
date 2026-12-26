import {observeWinterfestStream} from './winterfest-donation-intake.js';
import {randomBytes} from 'node:crypto';
import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';

const scope='moderator:read:chatters',idPattern=/^[0-9]{1,30}$/;
const options={clientId:process.env.TWITCH_CLIENT_ID||'',secret:process.env.TWITCH_CLIENT_SECRET||''};
const noStore:RequestHandler=(_q,r,n)=>{r.set({'Cache-Control':'private,no-store','Referrer-Policy':'no-referrer'});n()};
export type PrimaryChatState='checking'|'ready'|'not_connected'|'authorization_required'|'unavailable';
let primaryBroadcast:{live:boolean|null;chat:PrimaryChatState;checkedAt:number}={live:null,chat:'checking',checkedAt:0};
export function primaryBroadcastStatus(){return Date.now()-primaryBroadcast.checkedAt<360000?primaryBroadcast:{live:null,chat:'checking' as const,checkedAt:primaryBroadcast.checkedAt}}
async function approvedChannelSet(db:SupabaseClient){
 const [primary,partners]=await Promise.all([db.from('rewards_streamers').select('twitch_broadcaster_id').eq('is_primary',true).eq('enabled',true),db.from('rewards_streamer_live_profiles').select('broadcaster_id').eq('status','approved')]);
 if(primary.error||partners.error)throw Error('channel_lookup_failed');const own=[...new Set((primary.data||[]).map(x=>x.twitch_broadcaster_id))].filter(x=>idPattern.test(x));return {primary:own.length===1?own[0]:null,approved:[...new Set([...own,...(partners.data||[]).map(x=>x.broadcaster_id)])].filter(x=>idPattern.test(x))};
}
async function approvedChannels(db:SupabaseClient):Promise<string[]>{return (await approvedChannelSet(db)).approved}
type PresenceChannel={broadcaster:string;authorized_at:string|null;last_checked_at:string|null;last_error:string|null};
// Retry revoked/missing registrations only periodically, and never treat an attempted
// request as a grant. A successful Twitch Get Chatters response proves authorization.
const presenceRetryMs=10*60*1000;
export function presenceCandidates(approved:string[],primary:string|null,channels:PresenceChannel[],missingAttempts:Map<string,number>,now=Date.now()){
 const rows=new Map(channels.map(c=>[c.broadcaster,c]));
 for(const id of missingAttempts.keys())if(!approved.includes(id)||rows.has(id))missingAttempts.delete(id);
 return approved.filter(id=>{
  const c=rows.get(id);
  if(!c||!c.authorized_at)return id!==primary&&(!missingAttempts.has(id)||now-missingAttempts.get(id)!>=presenceRetryMs);
  if(c.last_error!=='authorization_required')return true;
  return !c.last_checked_at||now-Date.parse(c.last_checked_at)>=presenceRetryMs;
 });
}
export async function registerPresenceGrant(db:SupabaseClient,actor:string){
 const {error}=await db.from('rewards_clan_chat_channels').upsert({broadcaster:actor,authorized_at:new Date().toISOString(),last_error:null},{onConflict:'broadcaster'});
 if(error)throw Error('presence_grant_unavailable');
}
export async function recordPresenceCheck(db:SupabaseClient,id:string,row:PresenceChannel|undefined,error:string|null,at:string){
 if(!row&&!error){
  const result=await db.from('rewards_clan_chat_channels').upsert({broadcaster:id,authorized_at:at,last_checked_at:at,last_success_at:at,last_error:null},{onConflict:'broadcaster'});
  if(result.error)throw Error('presence_status_unavailable');
 }else if(row){
  const result=await db.from('rewards_clan_chat_channels').update({last_checked_at:at,last_error:error,...(!error?{last_success_at:at}:{})}).eq('broadcaster',id);
  if(result.error)throw Error('presence_status_unavailable');
 }
}

export async function collectChatters(broadcasters:string[],helix:(route:string)=>Promise<any>,onResult:(id:string,error:string|null,viewers?:string[])=>Promise<void>){
 const users=new Set<string>();for(const id of broadcasters){if(!idPattern.test(id))continue;const channel=new Set<string>();let after='';try{for(let page=0;;page++){if(page>=50)throw Error('chatters_limit');const q=new URLSearchParams({broadcaster_id:id,moderator_id:id,first:'1000',...(after?{after}:{})});const result=await helix('chat/chatters?'+q);if(!Array.isArray(result.data))throw Error('chatters_unavailable');for(const row of result.data)if(idPattern.test(row.user_id)&&row.user_id!==id)channel.add(row.user_id);const cursor=result.pagination?.cursor||'';if(!cursor)break;if(cursor===after)throw Error('chatters_pagination');after=cursor;}await onResult(id,null,[...channel]);for(const u of channel)users.add(u)}catch(e){await onResult(id,e instanceof Error&&e.message==='authorization_required'?'authorization_required':'chatters_unavailable')}}return [...users];
}

// Stream status and authorized chat presence are independent. Always ask Helix
// about the primary channel, even when its chat-list grant is missing or revoked.
export async function collectLiveChannels(connected:string[],primary:string|null,helix:(route:string)=>Promise<any>,streamIds?:Map<string,string>,streams?:Map<string,{id:string;startedAt:string}>){
 const ids=[...new Set([...(primary?[primary]:[]),...connected])].filter(x=>idPattern.test(x)),live:string[]=[];
 for(let i=0;i<ids.length;i+=100){const batch=ids.slice(i,i+100),q=new URLSearchParams({first:'100'});for(const id of batch)q.append('user_id',id);const result=await helix('streams?'+q);if(!Array.isArray(result.data))throw Error('streams_unavailable');for(const s of result.data)if(s.type==='live'&&batch.includes(s.user_id)){live.push(s.user_id);if(typeof s.id==='string'&&idPattern.test(s.id)){streamIds?.set(s.user_id,s.id);if(typeof s.started_at==='string'&&Number.isFinite(Date.parse(s.started_at)))streams?.set(s.user_id,{id:s.id,startedAt:s.started_at})}}}
 return {primaryLive:primary?live.includes(primary):null,authorizedLive:live.filter(id=>connected.includes(id))};
}

export async function recordPrimaryPresence(db:SupabaseClient,primary:string,active:boolean,viewers:string[],at=new Date().toISOString()){
 const {data,error}=await db.rpc('rewards_primary_presence_record',{p_sample:{broadcaster:primary,at,active,viewers}});
 if(error){console.error('primary_presence_rpc_failed',error.code,error.message);return false}
 for(const key of ['boss','boost','achievement']){const status=data?.[key];if(status&&!status.ok)console.error(key+'_presence_sample_failed',status.code,status.message)}
 return data?.boss?.ok===true;
}

// App-token requests use the explicit broadcaster grant. User tokens are never persisted.
export function startClanPresencePoller(db:SupabaseClient){
 if(!options.clientId||!options.secret)return;let busy=false,token='',expires=0;const missingAttempts=new Map<string,number>();
 async function appToken(){if(token&&Date.now()<expires-60000)return token;const r=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:options.clientId,client_secret:options.secret,grant_type:'client_credentials'}),signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('twitch_token_unavailable');const data:any=await r.json();if(!data.access_token)throw Error('twitch_token_unavailable');token=data.access_token;expires=Date.now()+Number(data.expires_in||3600)*1000;return token}
 async function helix(route:string){const request=async()=>fetch('https://api.twitch.tv/helix/'+route,{headers:{'Client-Id':options.clientId,Authorization:'Bearer '+await appToken()},signal:AbortSignal.timeout(8000)});let r=await request();if(r.status===401){expires=0;r=await request()}if(r.status===401||r.status===403)throw Error('authorization_required');if(!r.ok)throw Error('twitch_unavailable');return r.json()}
 let checkingBroadcast=false;
 async function checkBroadcast(){if(checkingBroadcast)return;checkingBroadcast=true;let primary:string|null=null;try{const channels=await approvedChannelSet(db);primary=channels.primary;const streams=new Map<string,{id:string;startedAt:string}>(),state=await collectLiveChannels(channels.approved,primary,helix,undefined,streams);const stamp=new Date();for(const [channel,stream] of streams)void observeWinterfestStream(db,channel,stream,stamp.toISOString(),channel!==primary);primaryBroadcast={...primaryBroadcast,live:state.primaryLive,checkedAt:stamp.getTime()};const economy=await db.rpc('rewards_live_economy_live_status',{p_at:stamp.toISOString(),p_live:state.authorizedLive});if(economy.error)console.error('live_economy_status_failed',economy.error.code);if(primary&&state.primaryLive!==null){const {error}=await db.rpc('rewards_boss_regen_sample',{p_broadcaster:primary,p_at:stamp.toISOString(),p_live:state.primaryLive});if(error)console.error('boss_regen_sample_failed',error.code,error.message)}}catch{primaryBroadcast={...primaryBroadcast,live:null,checkedAt:Date.now()};if(primary)try{await db.rpc('rewards_boss_regen_sample',{p_broadcaster:primary,p_at:new Date().toISOString(),p_live:false})}catch{}}finally{checkingBroadcast=false}}
 const tick=async()=>{if(busy)return;busy=true;const start=Date.now();try{
  const {approved,primary}=await approvedChannelSet(db),{data,error}=await db.from('rewards_clan_chat_channels').select('broadcaster,authorized_at,last_checked_at,last_error');if(error)throw Error('presence_channels_unavailable');const rows=(data||[]) as PresenceChannel[],connected=presenceCandidates(approved,primary,rows,missingAttempts),byId=new Map(rows.map(row=>[row.broadcaster,row]));
  const streamIds=new Map<string,string>(),stream=await collectLiveChannels(approved,primary,helix,streamIds),primaryChannel=(data||[]).find(x=>x.broadcaster===primary);
  primaryBroadcast={live:stream.primaryLive,chat:!primaryChannel?'not_connected':primaryChannel.last_error==='authorization_required'?'authorization_required':primaryChannel.last_error?'unavailable':'checking',checkedAt:Date.now()};
  let primaryViewers:string[]=[],primaryLive=false;const channelViewers=new Map<string,string[]>();
  const users=await collectChatters(stream.authorizedLive.filter(id=>connected.includes(id)),helix,async(id,error,viewers)=>{const now=new Date().toISOString(),row=byId.get(id);if(!row&&error==='authorization_required')missingAttempts.set(id,Date.now());await recordPresenceCheck(db,id,row,error,now);if(!error&&viewers)channelViewers.set(id,viewers);if(id===primary){if(!error&&viewers){primaryViewers=viewers;primaryLive=true;}primaryBroadcast={...primaryBroadcast,chat:error==='authorization_required'?'authorization_required':error?'unavailable':'ready'};}});
  if(Date.now()-start>90000||users.length>50000)return;
  const sampleAt=new Date().toISOString(),economy=await db.rpc('rewards_live_economy_sample',{p_at:sampleAt,p_channels:approved.map(id=>({broadcaster:id,live:stream.authorizedLive.includes(id),viewers:channelViewers.get(id)||[]}))});if(economy.error)console.error('live_economy_sample_failed',economy.error.code,economy.error.message);
  if(primary){try{if(!await recordPrimaryPresence(db,primary,primaryLive,primaryViewers))primaryBroadcast={...primaryBroadcast,chat:'unavailable'}}catch{console.error('primary_presence_sample_unavailable');primaryBroadcast={...primaryBroadcast,chat:'unavailable'}}}
  const result=await db.rpc('rewards_clan_chat_sample',{p_at:new Date().toISOString(),p_viewers:users});if(result.error)throw Error('presence_sample_unavailable');
  // Isolated S2 receipt after production presence/rewards have completed. A missing
  // migration or failed receipt cannot interrupt existing stream flows.
  if(!economy.error){try{const receipt=await db.rpc('rewards_s2_record_stream_visits',{p_at:sampleAt,p_streams:[...streamIds].filter(([id])=>channelViewers.has(id)).map(([broadcaster,streamId])=>({broadcaster,streamId}))});if(receipt.error)console.error('s2_stream_receipt_failed',receipt.error.code)}catch{console.error('s2_stream_receipt_unavailable')}}
 }catch(e){primaryBroadcast={live:null,chat:'unavailable',checkedAt:Date.now()};console.error('clan_presence_poll_failed',e instanceof Error?e.message:'unknown')}finally{busy=false}};
 // Initial delay avoids competing with deployment/startup checks. Sample every minute so a failed poll does not starve live-economy credits.
 const first=setTimeout(()=>{void tick();const timer=setInterval(()=>void tick(),60000);timer.unref()},10000);first.unref();
 // Lightweight stream-only refresh does not advance cooldowns or CP.
 const broadcastTimer=setInterval(()=>void checkBroadcast(),30000);broadcastTimer.unref();
}

export function installClanChatAuthorization(app:Express,db:SupabaseClient,user:RequestHandler,appUrl:string,redirectUri:string,oauth=options,unifiedExcept?:string){
 const pending=new Map<string,{actor:string;expires:number}>(),cookie='clan_chat_oauth';const secure=appUrl.startsWith('https:');
 async function canConnect(actor:string){return (await approvedChannels(db)).includes(actor)}
 const page=(status:string)=>`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Учёт CP · Dropso</title><style>body{margin:0;background:#0d0918;color:#f4eaff;font:16px system-ui}main{max-width:650px;margin:40px auto;padding:24px}section{padding:24px;border:1px solid #9855c8;border-radius:16px;background:#211332}a{color:#e2baff}button{background:#7834b8;color:white;border:1px solid #d08dff;padding:12px 18px;border-radius:10px;font:inherit}</style></head><body><main><a href="/streamer">← Кабинет партнёра</a><section><h1>Учёт CP в чате Twitch</h1><p>${status}</p><p>При активном эфире Dropso проверяет список подключённых к чату зрителей. За час подтверждённого присутствия участник клана приносит 1 CP; писать сообщения не нужно. Это не проверка воспроизведения видео. Для подключения требуется разрешение Twitch на чтение списка участников чата.</p><form action="/clans/chat-connect/authorize" method="get"><button type="submit">Разрешить учёт CP через Twitch</button></form></section></main></body></html>`;
 app.get('/clans/chat-connect',noStore,user,async(_q,r)=>{try{const actor=r.locals.session.twitchUserId;if(!await canConnect(actor))return void r.sendStatus(403);if(unifiedExcept&&actor!==unifiedExcept)return void r.redirect('/streamer/live?tab=integrations');const {data,error}=await db.from('rewards_clan_chat_channels').select('authorized_at,last_success_at,last_error').eq('broadcaster',actor).maybeSingle();if(error)throw Error();r.send(page(data?.last_error==='authorization_required'?'Разрешение Twitch отозвано. Подключи канал снова.':data?.last_success_at?'Учёт CP подключён. Последняя проверка активного эфира успешна.':data?.authorized_at?'Разрешение получено. Учёт начнётся при активном эфире.':'Канал пока не подключён.'))}catch{r.sendStatus(503)}});
 app.get('/clans/chat-connect/authorize',noStore,user,async(_q,r)=>{try{const actor=r.locals.session.twitchUserId;if(!await canConnect(actor))return void r.sendStatus(403);if(unifiedExcept&&actor!==unifiedExcept)return void r.redirect('/auth/twitch?streamer=1');if(!oauth.clientId||!oauth.secret)return void r.sendStatus(503);for(const [k,v] of pending)if(v.expires<=Date.now())pending.delete(k);if(pending.size>=1000)return void r.sendStatus(429);const state='clan-chat-'+randomBytes(24).toString('hex');pending.set(state,{actor,expires:Date.now()+600000});r.cookie(cookie,state,{httpOnly:true,secure,sameSite:'lax',maxAge:600000,path:'/auth/twitch/callback'});const q=new URLSearchParams({client_id:oauth.clientId,redirect_uri:redirectUri,response_type:'code',scope:'user:read:chat user:bot channel:bot '+scope,force_verify:'true',state});r.redirect('https://id.twitch.tv/oauth2/authorize?'+q)}catch{r.sendStatus(503)}});
 // Share the already registered Twitch callback, but handle this distinct state before normal login.
 app.use((q,r,n)=>{const state=typeof q.query.state==='string'?q.query.state:'';if(q.method!=='GET'||q.path!=='/auth/twitch/callback'||!state.startsWith('clan-chat-'))return n();noStore(q,r,()=>user(q,r,async()=>{const entry=pending.get(state);pending.delete(state);r.clearCookie(cookie,{path:'/auth/twitch/callback',secure,httpOnly:true,sameSite:'lax'});if(!entry||entry.expires<=Date.now()||entry.actor!==r.locals.session.twitchUserId||q.cookies?.[cookie]!==state||typeof q.query.code!=='string')return void r.status(400).send('Авторизация не завершена. Вернись на страницу подключения CP.');try{if(!await canConnect(entry.actor))return void r.sendStatus(403);const tokenRes=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:oauth.clientId,client_secret:oauth.secret,code:q.query.code,grant_type:'authorization_code',redirect_uri:redirectUri}),signal:AbortSignal.timeout(8000)});if(!tokenRes.ok)throw Error();const token:any=await tokenRes.json();if(!token.access_token||!Array.isArray(token.scope)||!token.scope.includes(scope))throw Error();const identityRes=await fetch('https://api.twitch.tv/helix/users',{headers:{'Client-Id':oauth.clientId,Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(8000)});if(!identityRes.ok)throw Error();const identity:any=await identityRes.json();if(identity.data?.[0]?.id!==entry.actor)return void r.status(403).send('Нужно подтвердить свой подключённый канал Twitch.');const {error}=await db.from('rewards_clan_chat_channels').upsert({broadcaster:entry.actor,authorized_at:new Date().toISOString(),last_error:null},{onConflict:'broadcaster'});if(error)throw Error();r.redirect('/clans/chat-connect')}catch{r.status(503).send('Не удалось подключить учёт CP. Повтори авторизацию позже.')}}));});
}
