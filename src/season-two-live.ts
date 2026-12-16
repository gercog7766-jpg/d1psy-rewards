import {withPassOfferClock} from './premium-pass-offer.js';
import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {installSeasonAdmin} from './season-two-admin.js';
import {newRealState,realSeasonHtml,realSeasonJs,realDay,moscowDay,synchronizeRealState,hasRetiredRedTasks,replacementAllowance,type PremiumTier,type RealState} from './season-two-real.js';
import {testProgress,type TestState} from './season-two-test.js';
import {seasonTwoThresholds} from './season-two-draft.js';
import {s2PlayerLiveHtml,s2PlayerLiveJs} from './s2-design-preview.js';

const page='/admin/monetization/s2-live',path='/api/admin/monetization/s2-live';
const command=z.discriminatedUnion('action',[z.object({action:z.literal('sync')}).strict(),z.object({action:z.literal('replace'),slot:z.number().int().min(0).max(2),day:z.number().int().min(1).max(90),revision:z.number().int().min(0)}).strict(),z.object({action:z.literal('replaceWeekly'),slot:z.number().int().min(0).max(8),day:z.number().int().min(1).max(90),revision:z.number().int().min(0)}).strict(),z.object({action:z.literal('claim'),track:z.enum(['free','premium']),level:z.number().int().min(1).max(50),revision:z.number().int().min(0)}).strict()]);
type Season={season:string;starts_at:string;ends_at:string};
async function activeSeason(db:SupabaseClient):Promise<Season|null>{
 const cfg=await db.from('rewards_s2_live_config').select('season').eq('enabled',true).limit(2);if(cfg.error)throw Error('season_unavailable');if(cfg.data?.length!==1)return null;
 const season=cfg.data[0].season,[dates,ready]=await Promise.all([db.from('rewards_stars_seasons').select('season,starts_at,ends_at').eq('season',season).single(),db.rpc('rewards_s2_live_ready',{p_season:season})]);if(dates.error||ready.error)throw Error('season_unavailable');return ready.data===true?dates.data:null;
}
async function catalog(db:SupabaseClient,season:string):Promise<TestState['rewards']>{
 const r=await db.from('rewards_s2_live_rewards').select('level,track,kind,label,value').eq('season',season).order('level');if(r.error||r.data?.length!==100)throw Error('season_not_ready');
 const rewards=Array.from({length:50},(_,i)=>{const pair=r.data!.filter(x=>x.level===i+1),free=pair.find(x=>x.track==='free'),premium=pair.find(x=>x.track==='premium');if(!free||!premium)throw Error('season_not_ready');return {free:{kind:free.kind,label:free.label,value:free.value},premium:{kind:premium.kind,label:premium.label,value:premium.value}}});return rewards;
}
async function paidAccess(db:SupabaseClient,actor:string,s:Season){const rows=await db.from('rewards_stars_pilot_orders').select('id').eq('actor',actor).eq('product','battlePass').eq('season',s.season).eq('state','paid').eq('season_ends_at',s.ends_at).gte('approved_at',new Date(Math.max(Date.parse(s.starts_at)-14*86400000,Date.parse('2026-11-30T21:00:00Z'))).toISOString()).lt('approved_at',s.ends_at).limit(1);if(rows.error)throw Error('payment_unavailable');if(rows.data?.length)return true;const manual=await db.from('rewards_s2_manual_grants').select('actor').eq('actor',actor).eq('season',s.season).maybeSingle();if(manual.error)throw Error('payment_unavailable');return !!manual.data;}
const liveHtml=realSeasonHtml.replace('DROPSO · ADMIN TEST · SEASON 02','DROPSO · CLOSED LIVE · SEASON 02').replace(/<p class="notice">[\s\S]*?<\/p>/,'<p class="notice">Закрытый реальный сезон. Когда конфигурация утверждена, задания и награды берутся из отдельного реального реестра. Пока сезон не настроен, выдача и продажи Battle Pass заблокированы.</p>').replace('Начать тест / обновить','Обновить прогресс').replace('PREMIUM открывается после тестовой оплаты. Награды здесь — только квитанции.','PREMIUM открывается после подтверждённой оплаты Stars. Награды фиксированы.').replace('<a href="/admin/monetization/premium">Тестовый PREMIUM</a>','').replace('<a href="/admin/monetization/s2-progress">Ручной симулятор</a>','<a href="/admin/monetization/s2-real">Отдельный тестовый сезон</a>').replace('/api/admin/monetization/s2-real-script',path+'-script');
const liveJs=realSeasonJs.replaceAll('/api/admin/monetization/s2-real',path).replaceAll('Получено (TEST)','Получено').replaceAll('Получить (TEST)','Получить').replaceAll('Активен TEST','Активен').replace('d.error||\'Ошибка\'','({season_not_ready:\'Сезон ещё не настроен: нужны даты и конкретные награды.\',season_not_started:\'Сезон ещё не начался.\',season_finished:\'Срок получения наград завершён.\'}[d.error]||d.error||\'Ошибка\')');
const playerPath='/api/me/s2-live';
const busy=new Set<string>();
const guard:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private,no-store');n()};

// Only the public season endpoint uses the player session. Admin endpoints retain their own guard.
export function installS2PlayerLive(app:Express,db:SupabaseClient,user:RequestHandler,origin:string){
 app.get('/battle-pass/season-2',guard,user,async(_q,r,next)=>{
  try{const season=await activeSeason(db);if(!season||Date.now()<Date.parse(season.starts_at))return next();r.type('html').send(withPassOfferClock(s2PlayerLiveHtml))}catch{r.status(503).send('Сезон временно недоступен. Попробуйте обновить страницу.')}
 });
 app.get(playerPath+'-script',guard,user,(_q,r)=>r.type('application/javascript').send(s2PlayerLiveJs));
 app.get(playerPath,guard,user,async(_q,r)=>{
  try{
   const season=await activeSeason(db);if(!season||Date.now()<Date.parse(season.starts_at))return void r.status(409).json({error:'season_not_ready'});
   const actor=String(r.locals.session.twitchUserId);
   const [account,rewards]=await Promise.all([db.from('rewards_users').select('id,banned').eq('twitch_user_id',actor).maybeSingle(),db.from('rewards_s2_live_rewards').select('level,track,kind,label,value,rewards_prizes(image_url)').eq('season',season.season).order('level')]);
   if(account.error||!account.data||account.data.banned)return void r.status(403).json({error:'user_unavailable'});
   if(rewards.error||rewards.data?.length!==100)throw Error('catalog_unavailable');
   const rows=rewards.data.map(x=>{const prize:{image_url?:string}|undefined=Array.isArray(x.rewards_prizes)?x.rewards_prizes[0]:x.rewards_prizes;return {level:x.level,track:x.track,kind:x.kind,label:x.label,value:x.value,image:prize?.image_url??null}});
   r.json({season:season.season,startsAt:season.starts_at,endsAt:season.ends_at,rows,thresholds:seasonTwoThresholds,testOnly:false});
  }catch{r.status(503).json({error:'catalog_unavailable'})}
 });
 app.post(playerPath,guard,user,liveCommand(db,origin));
}
function liveCommand(db:SupabaseClient,origin:string):RequestHandler{return async(q,r)=>{

  if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);const parsed=command.safeParse(q.body);if(!parsed.success)return void r.status(400).json({error:'invalid_command'});
  const c=parsed.data,actor=String(r.locals.session.twitchUserId);if(busy.has(actor))return void r.status(409).json({error:'sync_in_progress'});busy.add(actor);
  try{
   const season=await activeSeason(db);if(!season)return void r.status(409).json({error:'season_not_ready'});const now=Date.now(),start=Date.parse(season.starts_at),end=Date.parse(season.ends_at);if(now<start)return void r.status(409).json({error:'season_not_started'});if(now>=end+7*86400000)return void r.status(409).json({error:'season_finished'});
   const account=await db.from('rewards_users').select('id,steam_trade_url_valid,banned').eq('twitch_user_id',actor).maybeSingle();if(account.error||!account.data||account.data.banned)return void r.status(403).json({error:'user_unavailable'});const user=account.data;
   const rights=await db.rpc('rewards_stars_entitlements',{p_actor:actor});const tier:PremiumTier=rights?.error?'free':rights?.data?.tier==='plus'?'plus':rights?.data?.tier==='lite'?'lite':'free';
   const record=await db.from('rewards_s2_live_profiles').select('revision,state').eq('user_id',user.id).eq('season',season.season).maybeSingle();if(record.error)throw Error('season_unavailable');let revision=record.data?.revision??-1;
   if(!record.data&&c.action!=='sync')return void r.status(409).json({error:'start_season_first'});if(c.action!=='sync'&&c.revision!==revision)return void r.status(409).json({error:'season_conflict'});
   const seed='s2-live:'+season.season+':'+actor,s:RealState=record.data?.state??newRealState(seed,moscowDay(start),season.season,await catalog(db,season.season));const day=Math.min(90,realDay(s.start)),ended=now>=end;
   if((c.action==='replace'||c.action==='replaceWeekly')&&(ended||c.day!==day))return void r.status(409).json({error:'day_changed'});
   if(c.action==='claim'){
    const result=await db.rpc('rewards_s2_live_claim',{p_actor:actor,p_season:season.season,p_track:c.track,p_level:c.level});if(result.error)return void r.status(409).json({error:['level_locked','premium_required','season_finished','season_not_ready','admin_required','user_unavailable','season_prize_missing'].includes(result.error.message)?result.error.message:'claim_unavailable'});
   }else if(!s.closed&&(c.action==='replace'||c.action==='replaceWeekly'||s.lastDay!==day||now-s.lastSync>=60000||hasRetiredRedTasks(s,day)||ended)){
    await synchronizeRealState(db,s,seed,user,c.action==='replace'?c.slot:undefined,undefined,{tier,weeklySlot:c.action==='replaceWeekly'?c.slot:undefined});s.receipts=[];const payload={state:s,revision:revision+1,updated_at:new Date().toISOString()};const saved=record.data?await db.from('rewards_s2_live_profiles').update(payload).eq('user_id',user.id).eq('season',season.season).eq('revision',revision).select('revision').maybeSingle():await db.from('rewards_s2_live_profiles').insert({...payload,user_id:user.id,season:season.season}).select('revision').maybeSingle();if(saved.error&&saved.error.code!=='23505')throw Error('season_unavailable');if(!saved.data)return void r.status(409).json({error:'season_conflict'});revision=saved.data.revision;
   }
   const [claims,premium]=await Promise.all([db.from('rewards_s2_live_claims').select('level,track,kind,label,value').eq('user_id',user.id).eq('season',season.season),paidAccess(db,actor,season)]);if(claims.error)throw Error('season_unavailable');s.receipts=(claims.data||[]).map(x=>({level:x.level,track:x.track,reward:{kind:x.kind,label:x.label,value:x.value}}));r.json({revision,state:s,day,ended,premium,progress:testProgress(s),thresholds:seasonTwoThresholds,replacements:ended?{daily:0,weekly:0}:replacementAllowance(s,day,tier),testOnly:false});
  }catch(e){const reason=e instanceof Error?e.message:'';r.status(['replacement_unavailable','season_finished','day_changed'].includes(reason)?409:503).json({error:['replacement_unavailable','season_finished','day_changed','season_not_ready'].includes(reason)?reason:'season_unavailable'})}finally{busy.delete(actor)}
 }}
export function installLiveSeason(app:Express,db:SupabaseClient,admin:RequestHandler,origin:string){
 installSeasonAdmin(app,db,admin,origin,activeSeason,catalog);
 app.get(page,guard,admin,(_q,r)=>r.type('html').send(liveHtml));app.get(path+'-script',guard,admin,(_q,r)=>r.type('application/javascript').send(liveJs));
 app.post(path,guard,admin,liveCommand(db,origin));
 // No work is done until a season is explicitly enabled; the closed test worker is separate.
 if(process.env.REWARDS_ENGINE_ENABLED!=='false'){let running=false;const tick=async()=>{if(running)return;running=true;try{const season=await activeSeason(db);if(!season||Date.now()<Date.parse(season.starts_at)||Date.now()>=Date.parse(season.ends_at)+7*86400000)return;const rows=await db.from('rewards_s2_live_profiles').select('user_id,revision,state').eq('season',season.season).order('updated_at').limit(100);if(rows.error)throw Error();for(const row of rows.data||[]){const s:RealState=row.state;if(s.closed||Date.now()-s.lastSync<300000&&s.lastDay===Math.min(90,realDay(s.start))&&!hasRetiredRedTasks(s,s.lastDay))continue;const account=await db.from('rewards_users').select('id,twitch_user_id,steam_trade_url_valid,banned').eq('id',row.user_id).maybeSingle();const u=account.data;if(account.error||!u||u.banned||busy.has(u.twitch_user_id))continue;const actor=u.twitch_user_id;busy.add(actor);try{await synchronizeRealState(db,s,'s2-live:'+season.season+':'+actor,u);s.receipts=[];await db.from('rewards_s2_live_profiles').update({state:s,revision:row.revision+1,updated_at:new Date().toISOString()}).eq('user_id',u.id).eq('season',season.season).eq('revision',row.revision)}catch{/* next tick retries */}finally{busy.delete(actor)}}}catch{/* disabled/migration pending */}finally{running=false}};setInterval(()=>void tick(),300000).unref();}
}
