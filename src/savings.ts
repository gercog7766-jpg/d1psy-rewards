import {fullCoinBalance} from './coin-ledger-paged.js';
import {fileURLToPath} from 'node:url';
import type {Express,RequestHandler,Response} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {savingsPage,savingsScript} from './savings-ui.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hex=/^#[0-9a-f]{6}$/i;
const known=new Set(['invalid_request','participation_restricted','insufficient_coins','already_active','cycle_not_ready','invalid_goal','user_required','admin_required']);

export function installSavings(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler,origin:string){
 const noStore:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','no-store');n()};
 const fail=(res:Response,error:{message:string;code:string})=>{
  if(known.has(error.message))return res.status(error.message==='admin_required'?403:error.message==='user_required'?401:error.message==='participation_restricted'?403:409).json({error:error.message});
  console.error('personal_savings_db',error.code);return res.status(503).json({error:'unavailable'});
 };
 const rpc=async(res:Response,actor:string,action:string,body:any={})=>{
  const {data,error}=await db.rpc('rewards_personal_savings_rpc',{p_actor:actor,p_action:action,p_body:body});
  if(error)return fail(res,error);
  if(action==='state'){
   const colors=data.colors;
   // Never include the contents of the piggy bank in the player-facing response.
   const state=Object.fromEntries(['status','cyclesStarted','goalType','goalAt','goalAmount','nextActivationFee','nextCommissionBps','commissionBps','newRulesAvailable','rulesVersion','bonusBps','nextBonusAt','bonusAvailable'].filter(key=>Object.hasOwn(data,key)).map(key=>[key,data[key]]));
   const {data:account,error:lookup}=await db.from('rewards_users').select('id').eq('twitch_user_id',actor).maybeSingle();
   if(lookup||!account)return res.status(503).json({error:'unavailable'});
   try{
    const balance=await fullCoinBalance(db,account.id);
    return res.json({...state,balance,colors:{pig:colors.pig}});
   }catch{
    return res.status(503).json({error:'unavailable'});
   }
  }
  res.json(data);
 };
 app.get('/savings',noStore,user,(_q,r)=>r.send(savingsPage(false)));
 app.get('/admin/savings',noStore,admin,(_q,r)=>r.send(savingsPage(true)));
 app.get('/savings/assets/:file',(q,r)=>{
  const files:Record<string,string>={'pig.webp':'../public/savings/pig.webp','pig-glasses.webp':'../public/savings/pig.webp','pig-stage-v2.webp':'../public/savings/pig-stage-v2.webp','vault-header-v2.webp':'../assets/home/vault-v2.webp'};
  if(!Object.hasOwn(files,q.params.file))return r.sendStatus(404);
  const file=files[q.params.file];
  r.type('webp').set('Cache-Control','public,max-age=31536000,immutable').sendFile(fileURLToPath(new URL(file,import.meta.url)));
 });
 app.get('/savings.js',(_q,r)=>r.type('application/javascript').set('Cache-Control','no-cache').send(savingsScript));
 app.get('/api/savings',noStore,user,async(_q,r)=>rpc(r,r.locals.session.twitchUserId,'state'));
 app.post('/api/savings/:action',noStore,user,async(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json'))return r.status(403).json({error:'invalid_request'});
  const b=q.body,a=String(q.params.action);
  if(!b||Array.isArray(b)||typeof b!=='object')return r.status(400).json({error:'invalid_request'});
  if(a==='colors'){
   const keys=['pig'];if(Object.keys(b).length!==keys.length||keys.some(k=>!hex.test(b[k])))return r.status(400).json({error:'invalid_request'});
  }else if(['start','extend'].includes(a)){
   const goalKeys=b.goalType==='amount'?['goalType','amount','requestId']:['goalType','goalAt','requestId'];
   if(Object.keys(b).length!==goalKeys.length||Object.keys(b).some(k=>!goalKeys.includes(k))||!uuid.test(b.requestId))return r.status(400).json({error:'invalid_request'});
   if(b.goalType==='amount'){
    if(typeof b.amount!=='string'||!/^[1-9]\d{0,18}$/.test(b.amount)||BigInt(b.amount)>9223372036854775807n||BigInt(b.amount)<500n)return r.status(400).json({error:'invalid_request'});
   }else if(b.goalType==='date'){
    if(typeof b.goalAt!=='string'||!/^\d{4}-\d\d-\d\dT/.test(b.goalAt)||!Number.isFinite(Date.parse(b.goalAt))||Date.parse(b.goalAt)<Date.now()+10*86400000)return r.status(400).json({error:'invalid_request'});
   }else return r.status(400).json({error:'invalid_request'});
  }else if(a==='deposit'){
   if(Object.keys(b).length!==2||typeof b.amount!=='string'||!/^[1-9]\d{0,18}$/.test(b.amount)||BigInt(b.amount)>9223372036854775807n||!uuid.test(b.requestId))return r.status(400).json({error:'invalid_request'});
  }else if(a==='break'){
   if(Object.keys(b).length!==1||!uuid.test(b.requestId))return r.status(400).json({error:'invalid_request'});
  }else return r.status(404).json({error:'invalid_request'});
  return rpc(r,r.locals.session.twitchUserId,a,a==='colors'?{pig:b.pig,glasses:b.pig,crown:b.pig}:b);
 });
 app.get('/api/admin/savings',noStore,admin,async(q,r)=>{
  const page=Number(q.query.page??1);
  if(!Number.isSafeInteger(page)||page<1||page>100000)return r.status(400).json({error:'invalid_request'});
  const size=50,offset=(page-1)*size;
  const {data,error}=await db.from('rewards_personal_savings')
   .select('status,goal_type,goal_at,saved:saved_coins::text,pig_color,rewards_users!rewards_personal_savings_user_id_fkey(twitch_login,twitch_display_name)')
   .gt('cycles_started',0).order('user_id').range(offset,offset+size);
  if(error)return fail(r,error);
  const now=Date.now();
  const rows=data.slice(0,size).map(entry=>{
   const user=Array.isArray(entry.rewards_users)?entry.rewards_users[0]:entry.rewards_users;
   const ready=entry.status==='active'&&entry.goal_type==='date'&&entry.goal_at&&Date.parse(entry.goal_at)<=now;
   return {name:user?.twitch_display_name||user?.twitch_login||'Пользователь',login:user?.twitch_login,
    status:ready?'ready':entry.status,saved:entry.saved,color:entry.pig_color};
  });
  return r.json({rows,hasNext:data.length>size});
 });
 let settling=false,lastLog=0;
 async function settleDue(){if(settling)return;settling=true;try{const {error}=await db.rpc('rewards_savings_settle_due');if(error&&error.code!=='PGRST202'&&Date.now()-lastLog>60000){lastLog=Date.now();console.error('savings_settlement',error.code)}}catch{if(Date.now()-lastLog>60000){lastLog=Date.now();console.error('savings_settlement_failed')}}finally{settling=false}}
 setInterval(settleDue,30000).unref();
}
