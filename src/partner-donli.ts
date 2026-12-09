import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {createDonliReader,DonliApiError,donliMeters} from './donli-reader.js';
import {z} from 'zod';
import {createDonliPreviewRealtime} from './donli-realtime.js';

const table='rewards_partner_donli_credentials';
const actorOK=(id:string)=>/^\d{1,30}$/.test(id);
const tokenSchema=z.object({token:z.string().min(1).max(4096).refine(t=>!/\s/.test(t))}).strict();
const uuid=z.string().uuid();
const configSchema=z.object({channel:z.string().regex(/^\d{1,30}$/),from:z.string().datetime({offset:true}),to:z.string().datetime({offset:true}).nullable(),goalRub:z.number().int().min(1).max(10000000),ticketRub:z.number().int().min(1).max(10000000),ticketCount:z.number().int().min(0).max(1000)}).strict().refine(v=>!v.to||Date.parse(v.to)>Date.parse(v.from));
export type IrlDonliConfig=z.infer<typeof configSchema>;

export function donliVault(secret:string){
 if(!secret)throw Error('donli_encryption_not_configured');
 const key=createHash('sha256').update('dropso:donli:v1\0'+secret).digest();
 return {
  seal(actor:string,id:string,token:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(actor+'\0'+id));const body=Buffer.concat([c.update(token,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')},
  unseal(actor:string,id:string,value:string){const b=Buffer.from(value,'base64');if(b.length<29)throw Error('invalid_donli_cipher');const c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAAD(Buffer.from(actor+'\0'+id));c.setAuthTag(b.subarray(12,28));return Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8')}
 };
}

export function installPartnerDonli(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler,o:{origin:string;ownerId:string;encryptionKey:string;fetcher?:typeof fetch;legacyIrlPreview?:boolean}){
 const vault=o.encryptionKey?donliVault(o.encryptionKey):null,fetcher=o.fetcher||fetch;
 const privatePage:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');r.set('X-Robots-Tag','noindex, nofollow');n()};
 const guard:RequestHandler=(q,r,n)=>{if(q.get('origin')!==o.origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);n()};
 const actor=(r:any)=>String(r.locals.session?.twitchUserId||'');
 async function approved(id:string){if(!actorOK(id))return false;const {data,error}=await db.from('rewards_streamer_live_profiles').select('broadcaster_id').eq('broadcaster_id',id).eq('status','approved').maybeSingle();if(error)throw Error('partner_lookup_failed');return Boolean(data)}
 const partner:RequestHandler=async(_q,r,n)=>{try{if(!await approved(actor(r)))return void r.sendStatus(403);n()}catch{return void r.sendStatus(503)}};
 const owner:RequestHandler=(_q,r,n)=>{if(!o.ownerId||actor(r)!==o.ownerId)return void r.sendStatus(403);n()};
 const busy=new Set<string>(),attempts=new Map<string,number>(),retry=new Map<string,number>();
 const errorResponse=(r:any,e:unknown)=>{if(e instanceof DonliApiError){if(e.status===401||e.status===403)return r.status(409).json({error:'donli_authorization_failed'});if(e.status===429)return r.status(429).json({error:'donli_rate_limited'});}return r.status(503).json({error:'donli_unavailable'})};
 async function credential(id:string){const {data,error}=await db.from(table).select('streamer_id,nickname,ciphertext,updated_at').eq('broadcaster_id',id).maybeSingle();if(error)throw Error('donli_store_unavailable');return data}
 async function reader(id:string){if(!vault||!await approved(id))throw Error('donli_not_available');const row=await credential(id);if(!row||!uuid.safeParse(row.streamer_id).success)throw Error('donli_not_connected');return {row,api:createDonliReader(vault.unseal(id,row.streamer_id,row.ciphertext),fetcher)}}
 app.get('/api/partner-live/donli',privatePage,user,partner,async(_q,r)=>{if(!vault)return void r.json({status:'not_configured'});try{const row=await credential(actor(r));r.json(row?{status:'configured',nickname:row.nickname,verifiedAt:row.updated_at}:{status:'not_connected'})}catch{return void r.status(503).json({error:'donli_store_unavailable'})}});
 app.post('/api/partner-live/donli',privatePage,user,partner,guard,async(q,r)=>{
  if(!vault)return void r.status(503).json({error:'donli_not_configured'});const parsed=tokenSchema.safeParse(q.body);if(!parsed.success)return void r.sendStatus(400);
  const id=actor(r),now=Date.now();if(busy.has(id)||(attempts.get(id)||0)>now)return void r.sendStatus(429);attempts.set(id,now+5000);busy.add(id);
  try{const api=createDonliReader(parsed.data.token,fetcher),p=await api.profile();await api.realtimeToken();
   // Verify the history scope as well. No payments, donor names or tokens are returned.
   const now=new Date(),from=new Date(now.getTime()-1000).toISOString();await api.history(p.id,from,now.toISOString());
   if(!await approved(id))return void r.sendStatus(403);
   const {error}=await db.from(table).upsert({broadcaster_id:id,streamer_id:p.id,nickname:p.nickname,ciphertext:vault.seal(id,p.id,parsed.data.token),updated_at:new Date().toISOString()},{onConflict:'broadcaster_id'});
   if(error?.code==='23505')return void r.status(409).json({error:'donli_already_connected'});if(error)throw Error('donli_store_failed');r.json({status:'configured',nickname:p.nickname});
  }catch(e){errorResponse(r,e)}finally{busy.delete(id)}
 });
 app.post('/api/partner-live/donli/disconnect',privatePage,user,partner,guard,async(q,r)=>{
  if(!q.body||Object.keys(q.body).length)return void r.sendStatus(400);const id=actor(r);if(busy.has(id))return void r.sendStatus(409);busy.add(id);
  try{const {error}=await db.from(table).delete().eq('broadcaster_id',id);if(error)throw Error();r.json({status:'not_connected'})}catch{return void r.sendStatus(503)}finally{busy.delete(id)}
 });
 if(o.legacyIrlPreview===false)return;
 const configTable='rewards_irl_preview_config';
 async function config(){const {data,error}=await db.from(configTable).select('config').eq('owner_id',o.ownerId).maybeSingle();if(error)throw Error('irl_config_unavailable');return data?configSchema.parse(data.config):null}
 const cache=new Map<string,{until:number;value:unknown}>(),pending=new Map<string,Promise<unknown>>();
 let realtime:ReturnType<typeof createDonliPreviewRealtime>|undefined,realtimeKey='',realtimeEpoch=0;
 function stopRealtime(){realtime?.stop();realtime=undefined;realtimeKey='';realtimeEpoch++}
 function withRealtime(value:unknown){return {...value as object,realtime:realtime?.state||'polling'}}
 app.get('/api/admin/irl/donli/settings',privatePage,admin,owner,async(_q,r)=>{
  try{const [cfg,profiles,connections]=await Promise.all([config(),db.from('rewards_streamer_live_profiles').select('broadcaster_id,login').eq('status','approved').limit(1000),db.from(table).select('broadcaster_id,nickname').limit(1000)]);
   if(profiles.error||connections.error)throw Error();const byId=new Map((connections.data||[]).map(c=>[c.broadcaster_id,c.nickname]));r.json({config:cfg,channels:(profiles.data||[]).filter(p=>byId.has(p.broadcaster_id)).map(p=>({id:p.broadcaster_id,login:p.login,donli:byId.get(p.broadcaster_id)}))});
  }catch{return void r.status(503).json({error:'irl_config_unavailable'})}
 });
 app.post('/api/admin/irl/donli/settings',privatePage,admin,owner,guard,async(q,r)=>{
  const p=configSchema.safeParse(q.body);if(!p.success)return void r.sendStatus(400);const v=p.data;
  if(Date.parse(v.from)>Date.now()+366*86400000||v.to&&Date.parse(v.to)-Date.parse(v.from)>7*86400000)return void r.status(400).json({error:'invalid_period'});
  try{if(!await approved(v.channel)||!await credential(v.channel))return void r.status(409).json({error:'donli_not_connected'});const {error}=await db.from(configTable).upsert({owner_id:o.ownerId,config:v,updated_at:new Date().toISOString()},{onConflict:'owner_id'});if(error)throw Error();cache.clear();stopRealtime();r.json({config:v})}catch{return void r.sendStatus(503)}
 });
 app.get('/api/admin/irl/donli/state',privatePage,admin,owner,async(_q,r)=>{
  try{const cfg=await config();if(!cfg)return void r.json({configured:false,amountKopecks:0,meters:0,donations:0,rows:[]});
   // No rewards, no wallet writes, no public event. Poll only while owner opens the preview.
   const source=await reader(cfg.channel);const key=JSON.stringify(cfg)+':'+source.row.updated_at;
   const now=Date.now(),end=Math.min(now,cfg.to?Date.parse(cfg.to):now,Date.parse(cfg.from)+7*86400000);
   if(end<=Date.parse(cfg.from))return void r.json({configured:true,amountKopecks:0,meters:0,donations:0,rows:[],goalRub:cfg.goalRub});
   if((retry.get(cfg.channel)||0)>now)return void r.status(429).json({error:'donli_rate_limited'});
   if(!o.fetcher&&typeof WebSocket!=='undefined'&&(!cfg.to||Date.parse(cfg.to)>now)){if(realtimeKey!==key){stopRealtime();realtimeKey=key;realtime=createDonliPreviewRealtime(source.row.streamer_id,()=>source.api.realtimeToken(),()=>{realtimeEpoch++;cache.delete(key)})}realtime?.touch()}else stopRealtime();
   const previous=cache.get(key);if(previous&&previous.until>now)return void r.json(withRealtime(previous.value));
   let work=pending.get(key);if(!work){const epoch=realtimeEpoch;work=(async()=>{
    const rows=await source.api.history(source.row.streamer_id,cfg.from,new Date(end).toISOString());
    const total=rows.reduce((n,x)=>n+x.amountKopecks,0);if(!Number.isSafeInteger(total))throw Error('irl_amount_overflow');
    // Donor names are unverified. Ticket calculations are estimates, never actual awards.
    const result={configured:true,amountKopecks:total,meters:donliMeters(total),donations:rows.length,goalRub:cfg.goalRub,checkedAt:new Date().toISOString(),rows:rows.slice(0,50).map(d=>({id:d.id,donor:d.donorName,amountKopecks:d.amountKopecks,createdAt:d.createdAt,estimatedTickets:Math.floor(d.amountKopecks/(cfg.ticketRub*100))*cfg.ticketCount}))};
    if(cache.size>=20)cache.clear();cache.set(key,{until:Date.now()+(epoch===realtimeEpoch?15000:0),value:result});return result;
   })().finally(()=>pending.delete(key));pending.set(key,work)}
   try{return void r.json(withRealtime(await work))}catch(e){if(e instanceof DonliApiError&&e.status===429){const seconds=Number(e.retryAfter);retry.set(cfg.channel,Date.now()+Math.max(60,Number.isFinite(seconds)?seconds:60)*1000)}throw e}
  }catch(e){errorResponse(r,e)}
 });
}
