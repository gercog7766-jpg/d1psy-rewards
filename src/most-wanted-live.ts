import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {fileURLToPath} from 'node:url';
import {wantedPlayerHtml,wantedPlayerJs} from './most-wanted-player-ui.js';
import {wantedTasks,wantedComplete,wantedPeriod} from './most-wanted.js';
import {installPartnerMostWanted} from './most-wanted-partner.js';

export const isMostWantedSchemaMissing=(error:{code?:string}|null|undefined)=>error?.code==='PGRST205'||error?.code==='42P01';

export function installMostWantedLive(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler,owner:RequestHandler,ownerId:string,origin:string){
 installPartnerMostWanted(app,db,user,admin,owner,ownerId,origin);
 const noStore:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private,no-store');n()};
 app.get('/most-wanted',noStore,user,(_q,r)=>r.type('html').send(wantedPlayerHtml.replace('получай гарантированные награды за все задания.','получай награды за выполнение заданий.').replace('<body>','<body data-mw-live="true">').replace(/<div class="mw-tools">[\s\S]*?<\/div>/,'').replace('Закрытый тест · награды не начисляются.','Загружаем контракты…').replace('/admin/most-wanted-preview.js','/most-wanted.js').replace('Коллекционные значки появятся после утверждения дизайна.','Коллекционные значки появятся позже.')));
 app.get('/most-wanted.js',(_q,r)=>r.type('application/javascript').set('Cache-Control','no-cache').send(wantedPlayerJs));
 app.get('/most-wanted/art.webp',(_q,r)=>r.type('webp').set('Cache-Control','public,max-age=86400').sendFile(fileURLToPath(new URL('../assets/home/most-wanted-hero.webp',import.meta.url))));
 app.get('/most-wanted/seal-v1.webp',(_q,r)=>r.type('webp').set('Cache-Control','public,max-age=31536000,immutable').sendFile(fileURLToPath(new URL('../assets/home/most-wanted-seal-v1.webp',import.meta.url))));
 app.get('/api/most-wanted',noStore,user,async(_q,r)=>{
  try{
   const today=new Date(Date.now()+3*3600000).toISOString().slice(0,10),actor=String(r.locals.session.twitchUserId);
   const [account,active]=await Promise.all([db.from('rewards_users').select('id,banned,participation_restricted').eq('twitch_user_id',actor).maybeSingle(),db.from('rewards_most_wanted_contracts').select('*').lte('starts_on',today).gte('ends_on',today).order('id').limit(200)]);
   if(account.error||!account.data)throw Error('unavailable');
   if(isMostWantedSchemaMissing(active.error))return void r.json({contracts:[],end:null,start:null,endDate:null,pendingActivation:true});
   if(active.error)throw Error('unavailable');
   const rows=(active.data||[]).filter(c=>!c.cancelled_at);if(!rows.length)return void r.json({contracts:[],end:null,start:null,endDate:null});
   const ids=rows.map(c=>c.broadcaster),prizeIds=rows.map(c=>c.prize_id),contractIds=rows.map(c=>c.id);
   const [prizes,avatars,live,channels,partners,receipts]=await Promise.all([db.from('rewards_prizes').select('id,name,image_url,sell_price_coins').in('id',prizeIds),db.from('rewards_users').select('twitch_user_id,twitch_login,twitch_avatar_url,twitch_display_name').in('twitch_user_id',ids),db.from('rewards_live_economy_channels').select('broadcaster,live,observed_at').in('broadcaster',ids),db.from('rewards_streamers').select('twitch_broadcaster_id,twitch_login').in('twitch_broadcaster_id',ids),db.from('rewards_streamer_live_profiles').select('broadcaster_id,login').in('broadcaster_id',ids),db.from('rewards_most_wanted_receipts').select('contract_id').eq('user_id',account.data.id).in('contract_id',contractIds)]);
   if(prizes.error||receipts.error)throw Error('unavailable');
   const contracts=await Promise.all(rows.map(async c=>{
    const result=await db.rpc('rewards_most_wanted_metrics',{p_contract:c.id,p_user:account.data!.id});if(result.error)throw Error('metrics_unavailable');
    const metrics=(result.data?.[0]?.metrics||{}) as Record<string,number>,tasks=(c.tasks as {id:string;target:number}[]).map(t=>({...t,label:wantedTasks.find(x=>x.id===t.id)?.label||t.id,progress:Number(metrics[t.id]||0)}));
    const a=avatars.data?.find(a=>a.twitch_user_id===c.broadcaster),login=a?.twitch_login||channels.data?.find(s=>s.twitch_broadcaster_id===c.broadcaster)?.twitch_login||partners.data?.find(s=>s.broadcaster_id===c.broadcaster)?.login||'',l=live.data?.find(l=>l.broadcaster===c.broadcaster),p=prizes.data?.find(p=>p.id===c.prize_id);
    const paid=!!receipts.data?.some(r=>r.contract_id===c.id),eligible=actor!==c.broadcaster&&!account.data!.banned&&!account.data!.participation_restricted;
    let winners:null|number=null;if(c.max_winners!=null){const count=await db.from('rewards_most_wanted_receipts').select('user_id',{count:'exact',head:true}).eq('contract_id',c.id);if(count.error||count.count==null)throw Error('receipts_unavailable');winners=count.count;}
    const soldOut=c.max_winners!=null&&(winners??0)>=c.max_winners;
    return {broadcaster:c.broadcaster,login,name:a?.twitch_display_name||login||'Стример',avatar:a?.twitch_avatar_url||'',online:l&&Date.now()-Date.parse(l.observed_at)<360000?l.live:null,prize:p?{name:p.name,image:p.image_url,coins:p.sell_price_coins}:null,tasks,complete:paid||(c.max_winners==null&&eligible&&wantedComplete(c.tasks,metrics)),qualified:!soldOut&&eligible&&wantedComplete(c.tasks,metrics),paid,eligible,maxWinners:c.max_winners??null,winners,soldOut,startsOn:c.starts_on,endsOn:c.ends_on};
   }));
   const nearest=[...rows].sort((a,b)=>a.ends_on.localeCompare(b.ends_on))[0];r.json({...wantedPeriod(nearest.ends_on,today,nearest.starts_on),contracts});
  }catch{r.status(503).json({error:'unavailable'})}
 });
 app.post('/api/admin/most-wanted/publish',admin,owner,async(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);const {endDate,revision}=q.body||{};
  if(typeof endDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(endDate)||!Number.isInteger(revision)||revision<0)return void r.status(400).json({error:'invalid_draft'});
  const {data,error}=await db.rpc('rewards_most_wanted_publish',{p_owner:ownerId,p_end:endDate,p_revision:revision});if(error)return void r.status(409).json({error:error.message==='period_already_published'?'Контракт уже опубликован или пересекается с действующим':'Не удалось опубликовать'});r.json({published:data});
 });
 let running=false,lastLog=0;async function settle(){if(running)return;running=true;try{const {error}=await db.rpc('rewards_most_wanted_settle');if(error)throw Error(error.code)}catch{if(Date.now()-lastLog>60000){lastLog=Date.now();console.warn('most_wanted_settlement_unavailable')}}finally{running=false}}
 if(process.env.REWARDS_ENGINE_ENABLED!=='false'){const timer=setInterval(()=>void settle(),60000);timer.unref();}
}
