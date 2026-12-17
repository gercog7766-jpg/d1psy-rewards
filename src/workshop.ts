import express,{type Express,type RequestHandler,type Response} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {workshopImage,WORKSHOP_SOURCE_MAX,WORKSHOP_PNG_MAX} from './workshop-image.js';
import {workshopHtml,workshopJs} from './workshop-ui.js';
const page='/workshop',root='/api/me/workshop',uuid=z.string().uuid();
const upload=z.object({name:z.string().trim().min(1).max(120),description:z.string().max(500),request:uuid}).strict();
const decode=(v:string|undefined)=>{try{return decodeURIComponent(v||'')}catch{return ''}};
const fail=(r:Response,e:unknown)=>{
 const msg=(e as {message?:string})?.message||'';
 const known=['user_unavailable','invalid_request','invalid_workshop_image','duplicate_workshop_art','workshop_weekly_limit','request_conflict'];
 if(['workshop_author_unavailable','workshop_work_unavailable','workshop_self_vote'].includes(msg)){r.status(msg==='workshop_self_vote'?403:404).json({error:msg});return}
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
  try{const result=await db.rpc('rewards_workshop_personal_gallery',{p_actor:actor(r),p_page:p.data});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.get(root+'/gallery',noStore,user,async(q,r)=>{
  const p=z.object({author:z.string().regex(/^[A-Za-z0-9_]{1,25}$/).optional(),sort:z.enum(['new','top']).default('new'),page:z.coerce.number().int().min(0).max(10000).default(0)}).strict().safeParse(q.query);
  if(!p.success)return void r.status(400).json({error:'invalid_request'});
  try{const result=await db.rpc('rewards_workshop_gallery',{p_actor:actor(r),p_author:p.data.author??null,p_sort:p.data.sort,p_page:p.data.page});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.get(root+'/gallery/art/:id',noStore,user,async(q,r)=>{
  const p=uuid.safeParse(q.params.id);if(!p.success)return void r.sendStatus(404);
  try{const result=await db.rpc('rewards_workshop_gallery_art',{p_actor:actor(r),p_id:p.data});if(result.error)throw result.error;if(typeof result.data!=='string'||!result.data)return void r.sendStatus(404);r.set('X-Content-Type-Options','nosniff').type('image/png').send(Buffer.from(result.data,'base64'))}catch(e){fail(r,e)}
 });
 const voteCounts=new Map<string,{n:number,end:number}>();
 app.post(root+'/gallery/vote',noStore,user,express.json({limit:'2kb'}),async(q,r)=>{
  if(q.get('origin')!==origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);
  const a=actor(r),now=Date.now();if(voteCounts.size>2000)for(const [k,v] of voteCounts)if(v.end<=now)voteCounts.delete(k);
  if(voteCounts.size>5000&&!voteCounts.has(a))return void r.sendStatus(429);
  const old=voteCounts.get(a),val=old&&old.end>now?old:{n:0,end:now+60000};if(++val.n>60)return void r.sendStatus(429);voteCounts.set(a,val);
  const p=z.object({id:uuid,value:z.number().int().min(-1).max(1)}).strict().safeParse(q.body);if(!p.success)return void r.status(400).json({error:'invalid_request'});
  try{const result=await db.rpc('rewards_workshop_vote',{p_actor:a,p_id:p.data.id,p_value:p.data.value});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.post(root+'/gallery/publish',noStore,user,express.json({limit:'2kb'}),async(q,r)=>{
  if(q.get('origin')!==origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);
  const p=z.object({id:uuid,consent:z.literal(true)}).strict().safeParse(q.body);if(!p.success)return void r.status(400).json({error:'invalid_request'});
  try{const result=await db.rpc('rewards_workshop_publish_existing',{p_actor:actor(r),p_id:p.data.id});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.post(root,noStore,user,throttle,express.raw({type:'image/png',limit:WORKSHOP_PNG_MAX}),async(q,r)=>{
  const p=upload.safeParse({name:decode(q.get('x-workshop-name')),description:decode(q.get('x-workshop-description')),request:q.get('x-workshop-request')});
  if(!p.success||q.get('x-workshop-rights')!=='yes')return void r.status(400).json({error:'invalid_request'});
  // Older clients sent only the canonical PNG. New clients declare the chosen
  // source length separately; it is a UI consistency check, not a proof of
  // original file contents. The decoded PNG is still independently bounded.
  const sourceSize=q.get('x-workshop-source-size');
  if(sourceSize!==undefined&&(!/^\d{1,8}$/.test(sourceSize)||Number(sourceSize)<1||Number(sourceSize)>WORKSHOP_SOURCE_MAX))return void r.status(413).json({error:'workshop_source_too_large'});
  if(Buffer.isBuffer(q.body)&&q.body.length>WORKSHOP_SOURCE_MAX&&sourceSize===undefined)return void r.status(413).json({error:'workshop_source_too_large'});
  const image=workshopImage(q.body);if(!image)return void r.status(400).json({error:'invalid_workshop_image'});
  try{const result=await db.rpc('rewards_workshop_publish_upload',{p_actor:actor(r),p_request:p.data.request,p_name:p.data.name,p_description:p.data.description,p_art_id:image.id,p_encoded:image.encoded});if(result.error)throw result.error;r.status(201).json(result.data)}catch(e){fail(r,e)}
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


