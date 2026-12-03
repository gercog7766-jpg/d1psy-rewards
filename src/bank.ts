import type {Express,RequestHandler,Response} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {bankPage,bankScript} from './bank-ui.js';
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const known=new Set(['bank_closed','bank_membership_required','bank_membership_changed','bank_negative_balance','bank_pending_delivery','bank_open_loan','bank_insufficient_balance','bank_loan_unavailable','bank_invalid_request','bank_request_conflict','bank_user_unavailable','admin_required']);
export function installBank(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler,origin:string){
 const noStore:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');n()};
 const originCheck:RequestHandler=(q,r,n)=>{if(q.get('origin')!==origin||!q.is('application/json')){r.status(403).json({error:'bank_invalid_request'});return}n()};
 async function rpc(r:Response,name:string,args:Record<string,unknown>){try{const {data,error}=await db.rpc(name,args);if(error){if(known.has(error.message))return void r.status(error.message==='admin_required'?403:409).json({error:error.message});console.error('bank_rpc',error.code);return void r.status(503).json({error:'bank_unavailable'})}r.json(data)}catch{r.status(503).json({error:'bank_unavailable'})}}
 app.get('/bank',noStore,(_q,r)=>r.type('html').send(bankPage()));
 app.get('/admin/bank',noStore,admin,(_q,r)=>r.type('html').send(bankPage(true)));
 app.get('/bank.js',noStore,(_q,r)=>r.type('application/javascript').send(bankScript));
 app.get('/api/me/bank',noStore,user,(_q,r)=>rpc(r,'rewards_bank_action',{p_actor:r.locals.session.twitchUserId,p_action:'state'}));
 app.post('/api/me/bank',noStore,user,originCheck,(q,r)=>{
  const b=q.body;if(!b||Array.isArray(b)||typeof b!=='object')return void r.status(400).json({error:'bank_invalid_request'});
  if(b.action==='request'&&Object.keys(b).length===3&&Number.isSafeInteger(b.amount)&&b.amount>=1&&b.amount<=1000000&&uuid(b.requestId))return rpc(r,'rewards_bank_action',{p_actor:r.locals.session.twitchUserId,p_action:'request',p_amount:b.amount,p_request:b.requestId});
  if(b.action==='repay'&&Object.keys(b).length===2&&uuid(b.id))return rpc(r,'rewards_bank_action',{p_actor:r.locals.session.twitchUserId,p_action:'repay',p_request:b.id});
  r.status(400).json({error:'bank_invalid_request'});
 });
 function adminParams(q:any){const page=Number(q.query.page??1),filter=q.query.filter??'',search=q.query.q??'';if(!Number.isSafeInteger(page)||page<1||page>100000||typeof filter!=='string'||!['','pending','active','repaid','rejected'].includes(filter)||typeof search!=='string'||search.length>60)return null;return {p_page:page,p_filter:filter,p_query:search}}
 app.get('/api/admin/bank',noStore,admin,(q,r)=>{const a=adminParams(q);if(!a)return void r.status(400).json({error:'bank_invalid_request'});return rpc(r,'rewards_bank_admin',{...a,p_actor:r.locals.session.twitchUserId,p_action:'state'})});
 app.post('/api/admin/bank',noStore,admin,originCheck,(q,r)=>{const b=q.body,a=adminParams(q);if(!a||!b||Array.isArray(b)||typeof b!=='object'||Object.keys(b).length!==2)return void r.status(400).json({error:'bank_invalid_request'});
 const common={...a,p_actor:r.locals.session.twitchUserId,p_action:b.action};
 if(b.action==='toggle'&&typeof b.enabled==='boolean')return rpc(r,'rewards_bank_admin',{...common,p_enabled:b.enabled});
 if(['approve','reject'].includes(b.action)&&uuid(b.id))return rpc(r,'rewards_bank_admin',{...common,p_id:b.id});
 r.status(400).json({error:'bank_invalid_request'});
 });
 let running=false;let lastLog=0;async function settle(){if(running)return;running=true;try{const {error}=await db.rpc('rewards_bank_settle_due');if(error&&error.code!=='PGRST202'&&Date.now()-lastLog>60000){lastLog=Date.now();console.error('bank_settlement',error.code)}}catch{if(Date.now()-lastLog>60000){lastLog=Date.now();console.error('bank_settlement_failed')}}finally{running=false}}
 setInterval(settle,30000).unref();void settle();
}
