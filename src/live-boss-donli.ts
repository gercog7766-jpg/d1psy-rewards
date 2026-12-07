import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {donationCode} from './live-boss-events.js';

const base='https://donli.gg/api/integrations/';
const seasonStart=Date.parse('2026-12-06T21:00:00Z'),seasonEnd=Date.parse('2026-12-31T21:00:00Z');
const timestamp=z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/).refine(v=>Number.isFinite(Date.parse(v)));
const profile=z.object({id:z.string().uuid(),nickname:z.string().min(1).max(200)});
const payment=z.object({id:z.string().uuid(),streamerId:z.string().uuid(),createdAt:timestamp,amount:z.number().min(0.5).max(10000000),currency:z.literal('RUB'),donorName:z.string().nullable(),content:z.object({message:z.string().nullish()}).passthrough(),status:z.enum(['MODERATION','DELAYED','QUEUED','STARTED','SHOWN','SKIPPED','BLOCKED'])});
const cursor=z.object({at:timestamp,id:z.string().uuid()});
const page=z.object({content:z.array(z.unknown()).max(50),hasNext:z.boolean(),nextCursor:cursor.nullish()});
export function normalizeDonliPayment(raw:unknown,streamerId:string,now=Date.now()){
 const p=payment.safeParse(raw);if(!p.success||p.data.streamerId.toLowerCase()!==streamerId.toLowerCase())return null;
 const d=p.data,kopecks=Math.round(d.amount*100);if(Math.abs(d.amount*100-kopecks)>0.000001||Date.parse(d.createdAt)>now+30000)return null;
 return {p_event:d.id.toLowerCase(),p_donor:(d.donorName||'').slice(0,100),p_rub:kopecks/100,p_at:d.createdAt,p_code:donationCode(d.content.message)};
}
class DonliError extends Error{constructor(readonly status:number,readonly retrySeconds=0){super('donli_request_failed')}}
async function json(key:string,path:string,request:typeof fetch){
 const r=await request(base+path,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok){const header=r.headers.get('Retry-After'),n=header?Number(header):0;throw new DonliError(r.status,Number.isFinite(n)&&n>0?n:60)}
 return r.json() as Promise<unknown>;
}
export type DonliState={status:'not_configured'|'connecting'|'connected'|'disconnected'|'invalid_token';checkedAt:string|null;details?:string;nickname?:string};
let state:DonliState={status:'not_configured',checkedAt:null};
export function bossDonliStatus(){return {...state}}
type Window={from:string;to:string;cursor?:z.infer<typeof cursor>};
export function donliPageQuery(w:Window){return new URLSearchParams({size:'50',from:w.from,to:w.to,...(w.cursor?{lastAt:w.cursor.at,lastId:w.cursor.id}:{})}).toString()}
type Event=NonNullable<ReturnType<typeof normalizeDonliPayment>>;
// Use the authoritative provider payment timestamp. Historic receipts enter Winterfest
// as pending; Boss only accepts recent payments during the active raid.
export async function ingestDonliPayment(db:SupabaseClient,channel:string,event:Event,now:number,bossEnabled:boolean){
 const at=Date.parse(event.p_at);
 if(at>=seasonStart&&at<seasonEnd){
  const {error}=await db.rpc('rewards_winterfest_donation_capture',{p_provider:'donli',p_channel:channel,p_event:event.p_event,p_rub:event.p_rub,p_donor:event.p_donor,p_code:null,p_at:event.p_at,p_provider_timestamp:true});
  if(error)throw Error('winterfest_donli_capture_failed');
 }
 if(bossEnabled&&at>=now-9*60000&&at<=now+30000){
  const {error}=await db.rpc('rewards_boss_donli_event',event);
  if(error)throw Error('boss_donli_capture_failed');
 }
}
export function createDonliPoller(db:SupabaseClient,channel:string,key:string,options:{request?:typeof fetch;now?:()=>number;bossEnabled?:boolean;expectedStreamerId?:string}={}){
 const request=options.request||fetch,now=options.now||Date.now;
 let identity:z.infer<typeof profile>|null=null,window:Window|null=null,completedTo=0,busy=false,retryAt=0,disabled=false;
 const seen=new Set<string>();
 const set=(status:DonliState['status'],details:string)=>{state={status,details,checkedAt:new Date(now()).toISOString(),...(identity?{nickname:identity.nickname}:{})}};
 async function tick(){
  if(!key||disabled||busy||now()<retryAt)return;
  busy=true;
  try{
   if(!identity){
    const p=profile.parse(await json(key,'profiles/me',request));
    if(options.expectedStreamerId&&p.id.toLowerCase()!==options.expectedStreamerId.toLowerCase()){disabled=true;set('invalid_token','ID профиля не совпадает с заданным');return}
    identity=p;
   }
   const t=now();
   if(!window){
    const initial=t>=seasonStart&&t<seasonEnd?seasonStart:t-10*60000;
    window={from:new Date(completedTo?completedTo-60000:initial).toISOString(),to:new Date(t).toISOString()};
   }
   // Five pages maximum per tick. Resume from the unchanged, microsecond-precise
   // cursor on the next tick; a failed write cannot advance the cursor.
   for(let i=0;i<5;i++){
    const current:Window=window;
    const p=page.parse(await json(key,'donations?'+donliPageQuery(current),request));
    if(p.hasNext&&(!p.nextCursor||(current.cursor?.id===p.nextCursor.id&&current.cursor?.at===p.nextCursor.at)))throw Error('donli_cursor_invalid');
    for(const raw of p.content){
     const event=normalizeDonliPayment(raw,identity.id,now());if(!event||seen.has(event.p_event))continue;
     if(Date.parse(event.p_at)<Date.parse(current.from)||Date.parse(event.p_at)>=Date.parse(current.to))continue;
     await ingestDonliPayment(db,channel,event,now(),options.bossEnabled===true);
     if(seen.size>=10000)seen.clear();seen.add(event.p_event);
    }
    if(!p.hasNext){completedTo=Date.parse(current.to);window=null;break}
    window={...current,cursor:p.nextCursor!};
   }
   set('connected',window?'Синхронизация истории Donli':'Оплаченные донаты · REST');
  }catch(e){
   if(e instanceof DonliError&&(e.status===401||e.status===403)){disabled=true;set('invalid_token','Ключ отозван или нет доступа')}
   else{retryAt=now()+(e instanceof DonliError&&e.status===429?e.retrySeconds*1000:15000);set('disconnected','Синхронизация будет повторена')}
  }finally{busy=false}
 }
 return {tick};
}
let started=false;
export function startBossDonli(db:SupabaseClient,channel:string,key=(process.env.DONLI_API_KEY||'').trim()){
 if(started||!key)return;
 if(!/^\d{1,30}$/.test(channel)||key.length>4096||/[\r\n]/.test(key)){state={status:'invalid_token',checkedAt:null};return}
 started=true;state={status:'connecting',checkedAt:null};
 const poller=createDonliPoller(db,channel,key,{bossEnabled:process.env.DONLI_BOSS_ENABLED==='true',expectedStreamerId:process.env.DONLI_STREAMER_ID});
 void poller.tick();setInterval(()=>void poller.tick(),10000).unref();
}
