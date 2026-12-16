import express,{type Express,type RequestHandler,type Response} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {workshopImage} from './workshop-image.js';
import {workshopHtml,workshopJs} from './workshop-ui.js';
const page='/workshop',root='/api/me/workshop',uuid=z.string().uuid();
const upload=z.object({name:z.string().trim().min(1).max(120),description:z.string().max(500),request:uuid}).strict();
const decode=(v:string|undefined)=>{try{return decodeURIComponent(v||'')}catch{return ''}};
const fail=(r:Response,e:unknown)=>{
 const msg=(e as {message?:string})?.message||'';
 const known=['user_unavailable','invalid_request','invalid_workshop_image','duplicate_workshop_art','workshop_weekly_limit','request_conflict'];
 if(known.includes(msg)){r.status(msg==='user_unavailable'?403:msg.startsWith('invalid')?400:409).json({error:msg});return}
 console.error('[workshop] request failed',JSON.stringify({code:(e as {code?:string})?.code||'unknown'}));r.status(503).json({error:'workshop_unavailable'});
};
export function installWorkshop(app:Express,db:SupabaseClient,user:RequestHandler,origin:string){
 const noStore:RequestHandler=(_q,r,next)=>{r.set('Cache-Control','private,no-store');next()};
 const actor=(r:Response)=>String(r.locals.session.twitchUserId);
 const counts=new Map<string,{n:number,end:number}>();
 const throttle:RequestHandler=(q,r,n)=>{
  if(q.get('origin')!==origin||q.get('sec-fetch-site')==='cross-site'||!q.is('image/png'))return void r.sendStatus(403);
  const a=actor(r),now=Date.now();if(counts.size>2000)for(const [k,v] of counts)if(v.end<=now)counts.delete(k);
  if(counts.size>5000&&!counts.has(a))return void r.sendStatus(429);
  const old=counts.get(a),val=old&&old.end>now?old:{n:0,end:now+60000};if(++val.n>12)return void r.sendStatus(429);counts.set(a,val);n();
 };
 app.get(page,noStore,user,(_q,r)=>r.type('html').send(workshopHtml));
 app.get(page+'/script',noStore,user,(_q,r)=>r.type('application/javascript').send(workshopJs));
 app.get(root,noStore,user,async(q,r)=>{
  const p=z.coerce.number().int().min(0).max(10000).safeParse(q.query.page??0);
  if(!p.success)return void r.status(400).json({error:'invalid_request'});
  try{const result=await db.rpc('rewards_workshop_state',{p_actor:actor(r),p_page:p.data});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.post(root,noStore,user,throttle,express.raw({type:'image/png',limit:2*1024*1024}),async(q,r)=>{
  const p=upload.safeParse({name:decode(q.get('x-workshop-name')),description:decode(q.get('x-workshop-description')),request:q.get('x-workshop-request')});
  if(!p.success||q.get('x-workshop-rights')!=='yes')return void r.status(400).json({error:'invalid_request'});
  const image=workshopImage(q.body);if(!image)return void r.status(400).json({error:'invalid_workshop_image'});
  try{const result=await db.rpc('rewards_workshop_submit',{p_actor:actor(r),p_request:p.data.request,p_name:p.data.name,p_description:p.data.description,p_art_id:image.id,p_encoded:image.encoded});if(result.error)throw result.error;r.status(201).json(result.data)}catch(e){fail(r,e)}
 });
 app.get(root+'/art/:id',noStore,user,async(q,r)=>{
  const p=uuid.safeParse(q.params.id);if(!p.success)return void r.sendStatus(404);
  try{
   const u=await db.from('rewards_users').select('id,banned').eq('twitch_user_id',actor(r)).maybeSingle();if(u.error)throw u.error;if(!u.data||u.data.banned)return void r.sendStatus(403);
   const sub=await db.from('rewards_workshop_submissions').select('art_id').eq('id',p.data).eq('user_id',u.data.id).maybeSingle();if(sub.error)throw sub.error;if(!sub.data)return void r.sendStatus(404);
   const img=await db.from('rewards_collection_art').select('mime,encoded').eq('id',sub.data.art_id).maybeSingle();if(img.error)throw img.error;if(img.data?.mime!=='image/png')return void r.sendStatus(404);
   r.set('X-Content-Type-Options','nosniff').type('image/png').send(Buffer.from(img.data.encoded,'base64'));
  }catch(e){fail(r,e)}
 });
}
