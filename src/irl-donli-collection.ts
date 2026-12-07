import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';

const base='https://donli.gg/api/integrations/';
const uuid=z.string().uuid(),utc=z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/).refine(v=>Number.isFinite(Date.parse(v)));
const profile=z.object({id:uuid,nickname:z.string().min(1).max(200)});
const payment=z.object({id:uuid,streamerId:uuid,createdAt:utc,amount:z.number().min(.01).max(10000000),currency:z.literal('RUB'),donorName:z.string().nullable(),status:z.enum(['MODERATION','DELAYED','QUEUED','STARTED','SHOWN','SKIPPED','BLOCKED'])});
const cursor=z.object({at:utc,id:uuid}),page=z.object({content:z.array(z.unknown()).max(50),hasNext:z.boolean(),nextCursor:cursor.nullish()});
const prizeChoice=z.object({item_id:uuid,variant_id:uuid.nullable()}).strict();
const link=(hosts:string[])=>z.string().max(512).refine(v=>{if(!v)return true;try{const u=new URL(v);return u.protocol==='https:'&&hosts.includes(u.hostname)&&!u.username&&!u.password&&!u.port}catch{return false}});
export const irlConfig=z.object({date:z.string().trim().max(120),streamUrl:link(['twitch.tv','www.twitch.tv']),donationUrl:link(['donli.gg','www.donli.gg']),goalKopecks:z.number().int().min(100).max(1000000000),stepKopecks:z.number().int().min(1).max(100000),watchMinutes:z.number().int().min(1).max(1440),chatMessages:z.number().int().min(1).max(100000),donationTicketKopecks:z.number().int().min(100).max(1000000000),donationTickets:z.number().int().min(0).max(1000),prizes:z.array(prizeChoice.nullable()).length(3)}).strict().refine(c=>new Set(c.prizes.filter(Boolean).map(p=>p!.item_id+'/'+(p!.variant_id||'fixed'))).size===c.prizes.filter(Boolean).length);
export type IrlConfig=z.infer<typeof irlConfig>;
export const irlDefaults:IrlConfig={date:'',streamUrl:'',donationUrl:'',goalKopecks:100000,stepKopecks:250,watchMinutes:60,chatMessages:150,donationTicketKopecks:10000,donationTickets:5,prizes:[null,null,null]};
export function irlSteps(kopecks:number,rate:number){return Math.floor(kopecks/rate)}
type EventRow={revision:number;config:unknown;streamer_id:string|null;started_at:string|null;closed_at:string|null;total_kopecks:number;payment_count:number};
type Prize=z.infer<typeof prizeChoice>&{name:string;image_url:string|null;price:number;wear:string|null;kind:string|null};
const prizeKey=(p:z.infer<typeof prizeChoice>)=>p.item_id+'/'+(p.variant_id||'fixed');
async function readEvent(db:SupabaseClient):Promise<EventRow>{const r=await db.from('rewards_irl_event').select('revision,config,streamer_id,started_at,closed_at,total_kopecks,payment_count').eq('id',true).single();if(r.error||!r.data)throw Error('irl_database_unavailable');return r.data as EventRow}
async function resolvePrizes(db:SupabaseClient,choices:IrlConfig['prizes']){const ids=[...new Set(choices.flatMap(p=>p?[p.item_id]:[]))];if(!ids.length)return [null,null,null];const r=await db.from('rewards_drop_shop_pool').select('item_id,variant_id,name,image_url,price,wear,kind').in('item_id',ids);if(r.error)throw Error('irl_catalog_unavailable');return choices.map(c=>c?((r.data||[]) as Prize[]).find(p=>prizeKey(p)===prizeKey(c))||null:null)}
class DonliError extends Error{constructor(readonly status:number,readonly wait:number){super('donli_request_failed')}}
async function json(key:string,path:string,request:typeof fetch){
 const r=await request(base+path,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok){const seconds=Number(r.headers.get('Retry-After'));throw new DonliError(r.status,Number.isFinite(seconds)&&seconds>0?seconds:60)}
 return r.json() as Promise<unknown>;
}
export function normalizeIrlDonation(raw:unknown,streamerId:string){
 const p=payment.safeParse(raw);if(!p.success||p.data.streamerId.toLowerCase()!==streamerId.toLowerCase())return null;
 const d=p.data,amount=Math.round(d.amount*100);if(Math.abs(d.amount*100-amount)>0.000001)return null;
 return {p_event:d.id,p_streamer:d.streamerId,p_paid_at:d.createdAt,p_amount:amount,p_donor:(d.donorName||'').slice(0,100)};
}
type Window={from:string;to:string;cursor?:z.infer<typeof cursor>};
export function irlPageQuery(w:Window){return new URLSearchParams({size:'50',from:w.from,to:w.to,...(w.cursor?{lastAt:w.cursor.at,lastId:w.cursor.id}:{})}).toString()}
const exactUtc=(s:string)=>s.replace(/(?:\+00:00|\+00)$/,'Z');
type Status={status:string;nickname?:string;profileId?:string;checkedAt?:string};
export function createIrlDonliCollector(db:SupabaseClient,key:string,options:{request?:typeof fetch;now?:()=>number;expectedId?:string}={}){
 const request=options.request||fetch,now=options.now||Date.now;
 let identity:z.infer<typeof profile>|null=null,window:Window|null=null,busy=false,retryAt=0,disabled=false,completedTo=0,lastSweep=0,collectionId='';
 let status:Status={status:key?'checking':'not_configured'};
 const validKey=!!key&&key.length<=4096&&!/[\r\n]/.test(key);
 const set=(s:string)=>{status={status:s,checkedAt:new Date(now()).toISOString(),...(identity?{nickname:identity.nickname,profileId:identity.id}:{})}};
 const checkedProfile=async()=>{
  if(!validKey)throw Error('donli_not_configured');
  const p=profile.parse(await json(key,'profiles/me',request));
  if(options.expectedId&&p.id.toLowerCase()!==options.expectedId.toLowerCase())throw Error('donli_profile_mismatch');
  identity=p;return p;
 };
 async function tick(){
  if(!validKey||disabled||busy||now()<retryAt)return;
  busy=true;
  try{
   const row=await readEvent(db);
   if(!identity)await checkedProfile();
   if(!row.started_at){set('ready');return}
   if(row.streamer_id?.toLowerCase()!==identity!.id.toLowerCase()){set('profile_mismatch');return}
   if(collectionId!==row.started_at){collectionId=row.started_at;window=null;completedTo=0;lastSweep=0}
   const t=now(),until=row.closed_at?Math.min(t,Date.parse(row.closed_at)):t;
   if(!window){
    // Full reconciliation after restart and every hour; recent scans overlap by five minutes.
    const sweep=!completedTo||t-lastSweep>=3600000;
    if(sweep)lastSweep=t;
    const since=sweep?Date.parse(row.started_at):Math.max(Date.parse(row.started_at),completedTo-300000);
    if(since>=until){set(row.closed_at?'closed':'collecting');return}
    const to=row.closed_at&&Date.parse(row.closed_at)<=t?exactUtc(row.closed_at):new Date(until).toISOString();
    window={from:new Date(since).toISOString(),to};
   }
   for(let i=0;i<5;i++){
    const current:Window=window;
    const p=page.parse(await json(key,'donations?'+irlPageQuery(current),request));
    if(p.hasNext&&(!p.nextCursor||(current.cursor?.id===p.nextCursor.id&&current.cursor?.at===p.nextCursor.at)))throw Error('irl_cursor_invalid');
    for(const raw of p.content){
     const event=normalizeIrlDonation(raw,identity!.id);if(!event||Date.parse(event.p_paid_at)>now())continue;
     // Capture itself checks the exact database window and atomically deduplicates.
     const r=await db.rpc('rewards_irl_capture',event);if(r.error)throw Error('irl_capture_failed');
    }
    if(!p.hasNext){completedTo=Date.parse(current.to);window=null;break}
    window={...current,cursor:p.nextCursor!};
   }
   set(window?'syncing':row.closed_at?'closed':'collecting');
  }catch(e){
   if(e instanceof DonliError&&(e.status===401||e.status===403)){disabled=true;set('invalid_token')}
   else{retryAt=now()+(e instanceof DonliError&&e.status===429?e.wait*1000:15000);set('unavailable')}
  }finally{busy=false}
 }
 return {tick,status:()=>({...status}),checkedProfile};
}

export function installIrlCollection(app:Express,db:SupabaseClient,admin:RequestHandler,ownerId:string,origin:string){
 const key=(process.env.IRL_DONLI_API_KEY||'').trim();
 const collector=createIrlDonliCollector(db,key,{expectedId:process.env.IRL_DONLI_STREAMER_ID});
 if(key){void collector.tick();setInterval(()=>void collector.tick(),10000).unref()}
 const privateOwner:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');r.set('X-Robots-Tag','noindex, nofollow');n()};
 const owner:RequestHandler=(_q,r,n)=>{if(!ownerId||String(r.locals.session?.twitchUserId)!==ownerId)return void r.sendStatus(403);n()};
 const guard:RequestHandler=(q,r,n)=>{if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);n()};
 const api='/api/admin/irl';
 app.get(api+'/state',privateOwner,admin,owner,async(_q,r)=>{
  try{const row=await readEvent(db),config=irlConfig.parse(row.config),prizes=await resolvePrizes(db,config.prizes);
   const total=Number(row.total_kopecks);if(!Number.isSafeInteger(total)||total<0)throw Error();
   r.json({configured:true,revision:row.revision,config,prizes,startedAt:row.started_at,closedAt:row.closed_at,totalKopecks:total,paymentCount:Number(row.payment_count),steps:irlSteps(total,config.stepKopecks),donli:collector.status(),published:false});
  }catch{r.status(503).json({error:'irl_unavailable',donli:collector.status()})}
 });
 app.post(api+'/settings',privateOwner,admin,owner,guard,async(q,r)=>{
  const p=z.object({revision:z.number().int().min(0),config:irlConfig}).strict().safeParse(q.body);if(!p.success)return void r.status(400).json({error:'invalid_settings'});
  try{const row=await readEvent(db),old=irlConfig.parse(row.config),c=p.data.config;
   if(row.revision!==p.data.revision)return void r.status(409).json({error:'revision_conflict'});
   if(row.started_at&&old.stepKopecks!==c.stepKopecks)return void r.status(409).json({error:'step_rate_locked'});
   const prizes=await resolvePrizes(db,c.prizes);if(c.prizes.some((x,i)=>x&&!prizes[i]))return void r.status(400).json({error:'invalid_prize'});
   const result=await db.from('rewards_irl_event').update({config:c,revision:row.revision+1}).eq('id',true).eq('revision',row.revision).select('revision').maybeSingle();
   if(result.error)throw Error();if(!result.data)return void r.status(409).json({error:'revision_conflict'});r.json({revision:result.data.revision});
  }catch{r.status(503).json({error:'irl_unavailable'})}
 });
 app.post(api+'/begin',privateOwner,admin,owner,guard,async(q,r)=>{
  const p=z.object({revision:z.number().int().min(0),profileId:uuid}).strict().safeParse(q.body);if(!p.success)return void r.status(400).json({error:'invalid_start'});
  try{const identity=await collector.checkedProfile();if(identity.id.toLowerCase()!==p.data.profileId.toLowerCase())return void r.status(409).json({error:'profile_mismatch'});
   const result=await db.rpc('rewards_irl_begin',{p_revision:p.data.revision,p_streamer:identity.id});if(result.error)return void r.status(409).json({error:'collection_conflict'});
   r.json(result.data);void collector.tick();
  }catch{r.status(503).json({error:'donli_unavailable'})}
 });
 app.post(api+'/close',privateOwner,admin,owner,guard,async(q,r)=>{
  const p=z.object({revision:z.number().int().min(0)}).strict().safeParse(q.body);if(!p.success)return void r.status(400).json({error:'invalid_close'});
  const result=await db.rpc('rewards_irl_close',{p_revision:p.data.revision});if(result.error)return void r.status(409).json({error:'collection_conflict'});r.json(result.data);
 });
}
