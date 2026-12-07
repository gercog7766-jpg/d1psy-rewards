import type {Express} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {wantedTasks} from './most-wanted.js';
import {primaryBroadcastStatus} from './clan-chat-presence.js';

const kinds=['skin','winterfest','boss','wanted'] as const;
const telegramId=z.string().regex(/^[1-9][0-9]{0,15}$/);
const request=z.discriminatedUnion('action',[
 z.object({action:z.literal('settings'),telegramId}).strict(),
 z.object({action:z.literal('set'),telegramId,kind:z.enum(kinds),enabled:z.boolean()}).strict(),
 z.object({action:z.literal('collect')}).strict(),
 z.object({action:z.literal('ack'),id:z.string().uuid(),lease:z.string().uuid(),result:z.enum(['sent','blocked','retry'])}).strict()
]);
type Tickets=()=>Promise<{rows:{userId:string;tickets:number}[]}>;
export function wantedNoticeMilestone(tasks:{id:string;target:number}[],metrics:Record<string,number>){
 if(!tasks.length||tasks.some(t=>!Number.isFinite(t.target)||t.target<=0))return 0;
 const ratio=tasks.reduce((n,t)=>n+Math.min(1,Math.max(0,Number(metrics[t.id])||0)/t.target),0)/tasks.length;
 return ratio===1?100:Math.min(75,Math.floor(ratio*4)*25);
}
export function installTelegramPersonalNotifications(app:Express,db:SupabaseClient,tickets:Tickets){
 let running=false,lastLog=0;
 const secret=process.env.BONUS_TELEGRAM_RELAY_SECRET||'';
 async function rpc(name:string,args:Record<string,unknown>={}){
  const r=await db.rpc(name,args);if(r.error)throw Error(r.error.code||'notice_rpc_failed');return r.data;
 }
 async function observe(uid:string,kind:typeof kinds[number],key:string,value:number,message:string,path:string,baseline=false){
  return rpc('rewards_tg_notice_observe',{p_user:uid,p_kind:kind,p_key:key,p_value:value,p_message:message,p_path:path,p_baseline:baseline});
 }
 async function collect(){
  await rpc('rewards_tg_notice_collect_skins');
  const batch=await db.from('rewards_tg_notice_preferences').select('user_id,enabled,rewards_users!inner(twitch_user_id,banned,participation_restricted)').neq('enabled','{}').eq('rewards_users.banned',false).eq('rewards_users.participation_restricted',false).order('checked_at').order('user_id').limit(20);
  if(batch.error)throw Error('notice_batch_failed');
  const rows=(batch.data||[]) as any[];if(!rows.length)return;
  let totals:Map<string,number>|null=null;
  if(rows.some(r=>r.enabled.winterfest)&&Date.now()>=Date.parse('2026-12-06T21:00:00Z')&&Date.now()<Date.parse('2026-12-31T21:00:00Z')){
   try{totals=new Map((await tickets()).rows.map(x=>[x.userId,x.tickets]))}catch{console.warn('tg_notice_winterfest_unavailable')}
  }
  let boss:any=null;
  if(rows.some(r=>r.enabled.boss)&&primaryBroadcastStatus().live===true){
   const b=await db.from('rewards_boss_runs').select('id').eq('status','active').eq('hidden',false).maybeSingle();if(!b.error)boss=b.data;
  }
  let contracts:any[]=[];
  if(rows.some(r=>r.enabled.wanted)){
   const today=new Date(Date.now()+3*3600000).toISOString().slice(0,10);
   const c=await db.from('rewards_most_wanted_contracts').select('id,broadcaster,tasks,starts_on,ends_on,max_winners').lte('starts_on',today).gte('ends_on',today).is('cancelled_at',null).order('id').limit(200);
   if(!c.error){for(const x of c.data||[]){if(x.max_winners!=null){const count=await db.from('rewards_most_wanted_receipts').select('user_id',{count:'exact',head:true}).eq('contract_id',x.id);if(count.error||count.count==null||count.count>=x.max_winners)continue}contracts.push(x)}}
  }
  // Bounded work per polling cycle; sources are read-only and use the same award metrics as the site.
  for(const row of rows){
   const uid=row.user_id,actor=String(row.rewards_users?.twitch_user_id||'');
   try{
    if(row.enabled.winterfest&&totals){const n=totals.get(uid)||0;await observe(uid,'winterfest','2026',n,'❄️ Ты получил новые билеты WINTERFEST! Всего у тебя: '+n+' WINTER TICKETS.','/winterfest',true)}
    if(row.enabled.boss&&boss&&actor){
     const [presence,cooldown]=await Promise.all([db.rpc('rewards_boss_presence_status',{p_actor:actor,p_run:boss.id}),db.from('rewards_boss_cooldowns').select('last_attack_at,remaining_seconds').eq('run_id',boss.id).eq('user_id',uid).maybeSingle()]);
     const d=presence.data,c=cooldown.data,at=Date.parse(c?.last_attack_at||'');
     if(!presence.error&&!cooldown.error&&d?.present===true&&d?.live===true&&Number(d.cooldown)===0&&Number(c?.remaining_seconds)===0&&Number.isFinite(at)&&at>=Date.parse(row.enabled.boss)){
      await observe(uid,'boss',boss.id+':'+Math.floor(at/1000),1,'👹 КД закончился! Бесплатный удар по LIVE BOSS снова доступен.','/bosses');
     }
    }
    if(row.enabled.wanted){
     for(const c of contracts){
      if(c.broadcaster===actor)continue;
      const tasks=c.tasks as {id:string;target:number}[];
      if(!Array.isArray(tasks)||!tasks.length)continue;
      const labels=tasks.map(t=>(wantedTasks.find(x=>x.id===t.id)?.label||t.id)+': '+t.target).join('\n');
      await observe(uid,'wanted',c.id+':new',1,'🎯 MOST WANTED: доступен контракт до '+c.ends_on+'!\n'+labels,'/most-wanted');
      const m=await db.rpc('rewards_most_wanted_metrics',{p_contract:c.id,p_user:uid});if(m.error)continue;
      const metrics=m.data?.[0]?.metrics||{},percent=wantedNoticeMilestone(tasks,metrics);
      await observe(uid,'wanted',c.id+':progress',percent,percent===100?'🎯 MOST WANTED: все задания выполнены! Проверь статус награды.':'🎯 MOST WANTED: прогресс контракта — '+percent+'%.','/most-wanted',true);
     }
    }
   }catch{console.warn('tg_notice_observation_failed')}
   finally{const result=await db.from('rewards_tg_notice_preferences').update({checked_at:new Date().toISOString()}).eq('user_id',uid);if(result.error)console.warn('tg_notice_cursor_failed')}
  }
 }
 async function tick(){
  if(running)return;running=true;
  try{await collect()}catch{if(Date.now()-lastLog>300000){lastLog=Date.now();console.warn('tg_notice_collection_unavailable')}}finally{running=false}
 }
 if(secret.length>=32&&process.env.REWARDS_ENGINE_ENABLED!=='false'){const timer=setInterval(()=>void tick(),30000);timer.unref()}
 app.post('/api/telegram/notifications/relay',async(q,r)=>{
  r.set('Cache-Control','private,no-store');
  const supplied=q.get('X-Dropso-Relay-Secret')||'';
  if(secret.length<32||Buffer.byteLength(supplied)!==Buffer.byteLength(secret)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(secret)))return void r.sendStatus(403);
  if(!q.is('application/json'))return void r.sendStatus(415);
  const parsed=request.safeParse(q.body);if(!parsed.success)return void r.sendStatus(400);
  const d=parsed.data;
  try{
   if(d.action==='settings'||d.action==='set'){const state=await rpc('rewards_tg_notice_settings',{p_telegram:d.telegramId,p_kind:d.action==='set'?d.kind:null,p_enabled:d.action==='set'?d.enabled:null});return void r.json({ok:true,...state})}
   if(d.action==='ack'){const ok=await rpc('rewards_tg_notice_ack',{p_id:d.id,p_lease:d.lease,p_result:d.result});return void r.json({ok})}
   r.json({ok:true,items:await rpc('rewards_tg_notice_claim')});
  }catch{r.status(503).json({error:'notifications_unavailable'})}
 });
}
