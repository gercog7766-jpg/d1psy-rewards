import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {createDonliReader,DonliApiError} from './donli-reader.js';
import {z} from 'zod';

const table='rewards_partner_donli_credentials';
const actorOK=(id:string)=>/^\d{1,30}$/.test(id);
const tokenSchema=z.object({token:z.string().min(1).max(4096).refine(t=>!/\s/.test(t))}).strict();

export function donliVault(secret:string){
 if(!secret)throw Error('donli_encryption_not_configured');
 const key=createHash('sha256').update('dropso:donli:v1\0'+secret).digest();
 return {
  seal(actor:string,id:string,token:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(actor+'\0'+id));const body=Buffer.concat([c.update(token,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')},
  unseal(actor:string,id:string,value:string){const b=Buffer.from(value,'base64');if(b.length<29)throw Error('invalid_donli_cipher');const c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAAD(Buffer.from(actor+'\0'+id));c.setAuthTag(b.subarray(12,28));return Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8')}
 };
}

export function installPartnerDonli(app:Express,db:SupabaseClient,user:RequestHandler,o:{origin:string;encryptionKey:string;fetcher?:typeof fetch}){
 const vault=o.encryptionKey?donliVault(o.encryptionKey):null,fetcher=o.fetcher||fetch;
 const privatePage:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');r.set('X-Robots-Tag','noindex, nofollow');n()};
 const guard:RequestHandler=(q,r,n)=>{if(q.get('origin')!==o.origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);n()};
 const actor=(r:any)=>String(r.locals.session?.twitchUserId||'');
 async function approved(id:string){if(!actorOK(id))return false;const {data,error}=await db.from('rewards_streamer_live_profiles').select('broadcaster_id').eq('broadcaster_id',id).eq('status','approved').maybeSingle();if(error)throw Error('partner_lookup_failed');return Boolean(data)}
 const partner:RequestHandler=async(_q,r,n)=>{try{if(!await approved(actor(r)))return void r.sendStatus(403);n()}catch{return void r.sendStatus(503)}};
 const busy=new Set<string>(),attempts=new Map<string,number>();
 const errorResponse=(r:any,e:unknown)=>{if(e instanceof DonliApiError){if(e.status===401||e.status===403)return r.status(409).json({error:'donli_authorization_failed'});if(e.status===429)return r.status(429).json({error:'donli_rate_limited'});}return r.status(503).json({error:'donli_unavailable'})};
 async function credential(id:string){const {data,error}=await db.from(table).select('streamer_id,nickname,ciphertext,updated_at').eq('broadcaster_id',id).maybeSingle();if(error)throw Error('donli_store_unavailable');return data}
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
}
