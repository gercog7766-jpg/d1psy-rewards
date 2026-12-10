import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {irlPublicHtml,irlPublicJs} from './irl-event-public-ui.js';
import {irlStartsAt} from './irl-event-admin.js';

const zero={seconds:0,messages:0,kopecks:0,watchTickets:0,chatTickets:0,donationTickets:0,tickets:0};
const amount=(n:unknown)=>{const v=Number(n);return Number.isSafeInteger(v)&&v>=0?v:0};
function ticketView(x:any){const watchTickets=amount(x?.watch_tickets),chatTickets=amount(x?.chat_tickets),donationTickets=amount(x?.donation_tickets);return {seconds:amount(x?.seconds),messages:amount(x?.messages),kopecks:amount(x?.kopecks),watchTickets,chatTickets,donationTickets,tickets:watchTickets+chatTickets+donationTickets}}
function publicPrizes(raw:any){return Array.from({length:3},(_,i)=>{const p=raw?.[i];return p&&typeof p.name==='string'?{name:p.name,image_url:typeof p.image_url==='string'?p.image_url:null,wear:typeof p.wear==='string'?p.wear:null}:null})}
export function installIrlPublic(app:Express,db:SupabaseClient,user:RequestHandler,ownerId:string){
 const privateRead:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');n()};
 app.get('/irl',privateRead,(_q,r)=>r.type('html').send(irlPublicHtml));
 app.get('/irl/event.js',(_q,r)=>r.type('application/javascript').set('Cache-Control','no-cache').send(irlPublicJs));
 async function event(){const result=await db.from('rewards_irl_event').select('*').eq('id',true).single();if(result.error||!result.data)throw Error('irl_unavailable');return result.data}
 async function aggregate(){
  const [e,paid]=await Promise.all([event(),db.rpc('rewards_irl_paid_total')]);if(paid.error)throw Error('irl_unavailable');
  let participants=0,tasks=0,total=0;
  for(let offset=0;offset<1000000;offset+=500){const result=await db.rpc('rewards_irl_ticket_rows').order('user_id').range(offset,offset+499);if(result.error||!Array.isArray(result.data))throw Error('irl_unavailable');for(const row of result.data){const x=ticketView(row);if(x.tickets>0)participants++;tasks+=x.watchTickets+x.chatTickets;total+=x.tickets}if(result.data.length<500)return {startsAt:e.starts_at||irlStartsAt,collectionStartsAt:e.collection_starts_at||e.starts_at||irlStartsAt,endsAt:e.ends_at,enabled:e.enabled===true,ticketRub:amount(e.ticket_rub),ticketCount:amount(e.ticket_count),prizes:publicPrizes(e.prizes),amountKopecks:amount(paid.data),participants,tasks,total}}
  throw Error('irl_ticket_limit');
 }
 // A shared short-lived snapshot prevents each public viewer from scanning the ledger.
 let cache:{value:Awaited<ReturnType<typeof aggregate>>;at:number}|null=null,pending:ReturnType<typeof aggregate>|null=null;
 async function snapshot(){if(cache&&Date.now()-cache.at<15000)return cache.value;if(!pending)pending=aggregate().then(value=>{cache={value,at:Date.now()};return value}).finally(()=>{pending=null});return pending}
 app.get('/api/irl/state',privateRead,async(_q,r)=>{try{r.json(await snapshot())}catch{r.status(503).json({error:'irl_unavailable'})}});
 // Identity comes only from the signed session, not a query/body parameter.
 app.get('/api/irl/me',privateRead,user,async(_q,r)=>{try{
 const actor=String(r.locals.session?.twitchUserId||'');if(!actor)return void r.sendStatus(401);
 const [e,u]=await Promise.all([event(),db.from('rewards_users').select('id,banned,participation_restricted').eq('twitch_user_id',actor).maybeSingle()]);if(u.error)throw Error();
 const eligible=!!u.data&&!u.data.banned&&!u.data.participation_restricted&&actor!==ownerId&&actor!==e.broadcaster;
 if(!eligible)return void r.json({eligible:false,...zero});
 const row=await db.rpc('rewards_irl_ticket_rows').eq('user_id',u.data!.id).maybeSingle();if(row.error)throw Error();
 r.json({eligible:true,...ticketView(row.data)});
 }catch{r.status(503).json({error:'irl_unavailable'})}});
}
