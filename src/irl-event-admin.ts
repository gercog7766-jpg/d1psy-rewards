import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {donliVault} from './partner-donli.js';
import {createDonliReader} from './donli-reader.js';
import {irlAdminHtml,irlAdminJs} from './irl-event-admin-ui.js';

export const irlStartsAt='2026-12-25T11:00:00Z',irlLogin='xtemplers';
const uuid=z.string().uuid();
const slot=z.object({item_id:uuid,variant_id:uuid.nullable()}).strict();
const configInput=z.object({revision:z.number().int().nonnegative(),endsAt:z.string().datetime({offset:true}).nullable(),enabled:z.boolean(),ticketRub:z.number().int().min(1).max(10000000),ticketCount:z.number().int().min(0).max(1000),prizes:z.array(slot.nullable()).length(3)}).strict()
 .refine(v=>!v.endsAt||(Date.parse(v.endsAt)>Date.parse(irlStartsAt)&&Date.parse(v.endsAt)<=Date.parse(irlStartsAt)+86400000))
 .refine(v=>!v.enabled||!!v.endsAt)
 .refine(v=>new Set(v.prizes.filter(Boolean).map(p=>p!.item_id+'/'+(p!.variant_id||'fixed'))).size===v.prizes.filter(Boolean).length);
const reviewInput=z.object({eventId:uuid,action:z.enum(['confirm','reject']),login:z.string().regex(/^[a-z0-9_]{1,25}$/).nullable()}).strict().refine(v=>v.action==='reject'||!!v.login);
const key=(p:{item_id:string;variant_id:string|null})=>p.item_id+'/'+(p.variant_id||'fixed');
export function installIrlAdmin(app:Express,db:SupabaseClient,admin:RequestHandler,o:{ownerId:string;origin:string;encryptionKey:string;fetcher?:typeof fetch;autoSync?:boolean}){
 const base='/api/admin/irl/event',vault=o.encryptionKey?donliVault(o.encryptionKey):null;
 const privatePage:RequestHandler=(_q,r,n)=>{r.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'});n()};
 const owner:RequestHandler=(_q,r,n)=>{if(!o.ownerId||String(r.locals.session?.twitchUserId)!==o.ownerId)return void r.sendStatus(403);n()};
 const origin:RequestHandler=(q,r,n)=>{if(q.get('origin')!==o.origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);n()};
 async function event(){const result=await db.from('rewards_irl_event').select('*').eq('id',true).single();if(result.error||!result.data)throw Error('irl_event_unavailable');return result.data}
 async function channel(){const result=await db.from('rewards_streamer_live_profiles').select('broadcaster_id,login').eq('login',irlLogin).eq('status','approved').maybeSingle();if(result.error)throw Error('irl_channel_unavailable');return result.data}
 const error=(r:any,e:unknown)=>r.status(503).json({error:e instanceof Error&&['irl_channel_unavailable','irl_event_unavailable','donli_not_connected','donli_wrong_profile','catalog_unavailable'].includes(e.message)?e.message:'irl_unavailable'});
 // Add the owner-only entry to the existing admin navigation; no public links.
 app.use((q,r,n)=>{if(q.method==='GET'&&q.path==='/admin'){const send=r.send.bind(r);r.send=function(body:any){if(typeof body==='string'&&o.ownerId&&String(r.locals.session?.twitchUserId)===o.ownerId&&!body.includes('id="irlAdminNav"'))body=body.replace('<div class="tabs">','<div class="tabs"><a id="irlAdminNav" href="/admin/irl">IRL CHAT CONTROL</a>');return send(body)}}n()});
 app.get(['/admin/irl','/admin/irl/preview'],privatePage,admin,owner,(_q,r)=>r.type('html').send(irlAdminHtml));
 app.get('/admin/irl/event.js',privatePage,admin,owner,(_q,r)=>r.type('application/javascript').send(irlAdminJs));
 app.get(base,privatePage,admin,owner,async(_q,r)=>{try{
 const [e,c]=await Promise.all([event(),channel()]);let connected=false,chatReady=false;
 if(c){const [cred,chat]=await Promise.all([db.from('rewards_partner_donli_credentials').select('streamer_id').eq('broadcaster_id',c.broadcaster_id).maybeSingle(),db.from('rewards_clan_chat_channels').select('authorized_at,last_error').eq('broadcaster',c.broadcaster_id).maybeSingle()]);connected=!cred.error&&!!cred.data&&!!vault;chatReady=!chat.error&&!!chat.data?.authorized_at&&!chat.data?.last_error}
 r.json({event:e,channel:c?.login||irlLogin,approved:!!c,connected,chatReady});
 }catch(e){error(r,e)}});
 app.post(base,privatePage,admin,owner,origin,async(q,r)=>{const p=configInput.safeParse(q.body);if(!p.success)return void r.status(400).json({error:'invalid_config'});const v=p.data;
 try{const choices=v.prizes.filter((x):x is NonNullable<typeof x>=>!!x),ids=[...new Set(choices.map(x=>x.item_id))];let catalog:any[]=[];
 if(ids.length){const result=await db.from('rewards_drop_shop_pool').select('item_id,variant_id,name,image_url,price,wear,kind').in('item_id',ids);if(result.error)throw Error('catalog_unavailable');catalog=result.data||[]}
 const e=await event();if(e.revision!==v.revision)return void r.status(409).json({error:'stale_revision'});
 const prizes=v.prizes.map(c=>{if(!c)return null;const row=catalog.find(x=>key(x)===key(c))||e.prizes?.find((x:any)=>x&&key(x)===key(c));if(!row)throw Error('catalog_unavailable');return {item_id:row.item_id,variant_id:row.variant_id,name:row.name,image_url:row.image_url,price:row.price,wear:row.wear,kind:row.kind}});
 const result=await db.rpc('rewards_irl_configure',{p_revision:v.revision,p_end:v.endsAt,p_enabled:v.enabled,p_rub:v.ticketRub,p_count:v.ticketCount,p_prizes:prizes});if(result.error)return void r.status(409).json({error:result.error.message});r.json({event:result.data});
 }catch(e){error(r,e)}});
 app.get(base+'/tickets',privatePage,admin,owner,async(_q,r)=>{try{
 const rows:any[]=[];let total=0,participants=0,tasks=0;
 for(let offset=0;offset<1000000;offset+=500){const result=await db.rpc('rewards_irl_ticket_rows').order('user_id').range(offset,offset+499);if(result.error)throw Error();for(const x of result.data||[]){const tickets=Number(x.watch_tickets)+Number(x.chat_tickets)+Number(x.donation_tickets);total+=tickets;tasks+=tickets-Number(x.donation_tickets);if(tickets>0)participants++;rows.push({...x,tickets})}if((result.data||[]).length<500){rows.sort((a,b)=>b.tickets-a.tickets||String(a.login||'').localeCompare(String(b.login||'')));return void r.json({rows,total,participants,tasks})}}
 throw Error('ticket_limit');
 }catch(e){error(r,e)}});
 app.get(base+'/donations',privatePage,admin,owner,async(q,r)=>{try{const page=Number(q.query.page||0);if(!Number.isSafeInteger(page)||page<0||page>10000)return void r.sendStatus(400);
 const rows=await db.from('rewards_irl_donations').select('event_id,donor,amount_kopecks,paid_at,status,rewards_users(twitch_login)').order('paid_at',{ascending:false}).order('event_id').range(page*50,page*50+50);
 if(rows.error)throw Error();const total=await db.rpc('rewards_irl_paid_total');if(total.error)throw Error();r.json({rows:(rows.data||[]).slice(0,50),hasMore:(rows.data||[]).length>50,amountKopecks:Number(total.data||0)});
 }catch(e){error(r,e)}});
 let syncing=false,lastSync=0;
 async function syncPaid(e:any,c:any){
 const collectionStartsAt=e.collection_starts_at||e.starts_at;
 if(!c||!vault||e.broadcaster!==c.broadcaster_id||!e.ends_at||Date.now()<=Date.parse(collectionStartsAt))throw Error('irl_channel_or_period');
 if(syncing||Date.now()-lastSync<15000)throw Error('irl_sync_busy');syncing=true;lastSync=Date.now();
 try{
 const cred=await db.from('rewards_partner_donli_credentials').select('streamer_id,ciphertext').eq('broadcaster_id',c.broadcaster_id).maybeSingle();if(cred.error||!cred.data)throw Error('donli_not_connected');
 const reader=createDonliReader(vault.unseal(c.broadcaster_id,cred.data.streamer_id,cred.data.ciphertext),o.fetcher||fetch),profile=await reader.profile();
 const url=new URL(profile.donationPageUrl);if(profile.id!==cred.data.streamer_id||url.origin!=='https://donli.gg'||url.pathname.replace(/\/$/,'')!=='/d/xtemplers')throw Error('donli_wrong_profile');
 const end=new Date(Math.min(Date.now(),Date.parse(e.ends_at))).toISOString();
 const donations=await reader.history(profile.id,collectionStartsAt,end);
 // Insert immutable paid receipts; retries cannot reset a previous owner decision.
 for(let i=0;i<donations.length;i+=100){const batch=donations.slice(i,i+100).map(d=>({event_id:d.id,streamer_id:d.streamerId,donor:d.donorName,amount_kopecks:d.amountKopecks,paid_at:d.createdAt}));const result=await db.rpc('rewards_irl_import',{p_revision:e.revision,p_streamer:profile.id,p_rows:batch});if(result.error)throw Error()}
 return donations.length;
 }finally{syncing=false}}
 app.post(base+'/donations/import',privatePage,admin,owner,origin,async(q,r)=>{if(!q.body||Object.keys(q.body).length)return void r.sendStatus(400);try{const [e,c]=await Promise.all([event(),channel()]);r.json({ok:true,receipts:await syncPaid(e,c)})}catch(e){if(e instanceof Error&&e.message==='irl_sync_busy')return void r.sendStatus(429);if(e instanceof Error&&e.message==='irl_channel_or_period')return void r.status(409).json({error:e.message});error(r,e)}});
 // No browser triggers provider requests. Poll paid history only during the configured event and a short catch-up period. Manual reconciliation remains available afterwards.
 if(o.autoSync&&vault){const tick=async()=>{try{const e=await event(),now=Date.now();if(!e.enabled||!e.ends_at||now<=Date.parse(e.collection_starts_at||e.starts_at)||now>Date.parse(e.ends_at)+15*60000||syncing)return;await syncPaid(e,await channel())}catch{console.warn('irl_donli_sync_failed')}};setInterval(()=>void tick(),60000).unref();}
 app.post(base+'/donations/review',privatePage,admin,owner,origin,async(q,r)=>{const p=reviewInput.safeParse(q.body);if(!p.success)return void r.sendStatus(400);const result=await db.rpc('rewards_irl_review',{p_id:p.data.eventId,p_actor:o.ownerId,p_action:p.data.action,p_login:p.data.login});if(result.error)return void r.status(409).json({error:result.error.message});r.json({ok:true})});
}
