import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {mostWantedHtml,mostWantedJs} from './most-wanted-ui.js';
import {wantedPlayerHtml,wantedPlayerJs} from './most-wanted-player-ui.js';
import {readWantedProgress} from './most-wanted-progress.js';
import {fileURLToPath} from 'node:url';
import {installMostWantedLive,isMostWantedSchemaMissing} from './most-wanted-live.js';

export const wantedTasks=[
 {id:'watch',label:'Просмотр стримов (минуты)',target:900},
 {id:'chat',label:'Сообщения в чате',target:1300},
 {id:'streams',label:'Разные трансляции',target:4},
 {id:'boss',label:'Бесплатные удары LIVE BOSS',target:30},
 {id:'drops',label:'Выигранные дропы на стриме',target:10},
 {id:'bonus',label:'Ежедневные бонусы',target:5},
 {id:'xp',label:'Полученный XP',target:500},
 {id:'word',label:'Угаданные слова Wordly',target:5},
 {id:'mine',label:'Победы в лёгком Сапёре',target:5},
 {id:'defuse',label:'Победы в лёгком Defuse',target:5},
] as const;
const taskIds=new Set<string>(wantedTasks.map(t=>t.id));
const task=z.object({id:z.string().refine(id=>taskIds.has(id)),target:z.number().int().min(1).max(10000000)}).strict();
const contract=z.object({broadcaster:z.string().regex(/^\d{1,30}$/),prizeId:z.string().uuid(),tasks:z.array(task).min(1).max(wantedTasks.length)}).strict().refine(c=>new Set(c.tasks.map(t=>t.id)).size===c.tasks.length);
export const wantedDraft=z.object({endDate:z.string().refine(validDate),revision:z.number().int().min(-1),contracts:z.array(contract).max(2)}).strict().refine(d=>new Set(d.contracts.map(c=>c.broadcaster)).size===d.contracts.length);
function validDate(s:string){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s&&s>='2026-01-01'&&s<'2100-01-01'}
const addDays=(s:string,n:number)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10);
const moscowToday=()=>new Date(Date.now()+3*3600000).toISOString().slice(0,10);
export function wantedPeriod(endDate:string,today:string,storedStart?:string){
 if(!validDate(endDate)||!validDate(today))throw Error('invalid_period');
 const earliest=addDays(endDate,-6),start=storedStart??(today>endDate?endDate:today>earliest?today:earliest);
 if(!validDate(start)||start<earliest||start>endDate)throw Error('invalid_period');
 return {start,endDate,days:(Date.parse(endDate)-Date.parse(start))/86400000+1,end:new Date(Date.parse(addDays(endDate,1)+'T00:00:00+03:00')).toISOString()};
}
export function wantedComplete(tasks:z.infer<typeof task>[],metrics:Record<string,number|null>){return tasks.length>0&&tasks.every(t=>typeof metrics[t.id]==='number'&&Number.isFinite(metrics[t.id])&&metrics[t.id]!>=t.target)}
export function wantedRecipients(tasks:z.infer<typeof task>[],participants:Record<string,Record<string,number|null>>){return Object.entries(participants).filter(([,metrics])=>wantedComplete(tasks,metrics)).map(([id])=>id)}

// Closed designer: its data is isolated from live awards and existing season tests.
export function installMostWanted(app:Express,db:SupabaseClient,admin:RequestHandler,ownerId:string,origin:string,user?:RequestHandler){
 const path='/api/admin/most-wanted',store='rewards_s2_test_profiles';
 const owner:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private,no-store');if(String(r.locals.session?.twitchUserId)!==ownerId)return void r.sendStatus(403);n()};
 const prefix='most-wanted:'+ownerId+':';
 const readKey=(actor:string)=>db.from(store).select('revision,state').eq('actor',actor).eq('sample',1).maybeSingle();
 async function read(endDate:string){const actor=prefix+'end:'+endDate;const result=await readKey(actor);if(result.error||result.data)return {...result,actor,start:result.data?.state?.start};if(new Date(endDate).getUTCDay()===0){const legacyStart=addDays(endDate,-6),legacyActor=prefix+legacyStart,legacy=await readKey(legacyActor);if(legacy.error||legacy.data)return {...legacy,actor:legacyActor,start:legacyStart}}return {...result,actor,start:undefined}}
 async function selectDate(query:Record<string,unknown>){if(query.endDate!==undefined){const endDate=String(query.endDate);return validDate(endDate)?endDate:null}if(query.week!==undefined){const week=String(query.week);return validDate(week)&&new Date(week).getUTCDay()===1?addDays(week,6):null}const today=moscowToday(),ends=Array.from({length:7},(_,i)=>addDays(today,i)),sunday=ends.find(d=>new Date(d).getUTCDay()===0)!;const keys=[...ends.map(d=>prefix+'end:'+d),prefix+addDays(sunday,-6)];const {data,error}=await db.from(store).select('actor,state').in('actor',keys).eq('sample',1).order('updated_at',{ascending:false});if(error)throw Error('storage_unavailable');const active=data?.find(x=>x.state?.contracts?.length&&(!x.state.start||x.state.start<=today));return active?active.actor.includes(':end:')?active.actor.slice(-10):addDays(active.actor.slice(-10),6):sunday}
 async function channels(){const [a,b]=await Promise.all([db.from('rewards_streamers').select('twitch_broadcaster_id,twitch_login').eq('is_primary',true),db.from('rewards_streamer_live_profiles').select('broadcaster_id,login').eq('status','approved').limit(1000)]);if(a.error||b.error)throw Error('channels_unavailable');return [...new Map([...(a.data||[]).map(x=>[x.twitch_broadcaster_id,{id:x.twitch_broadcaster_id,login:x.twitch_login}] as const),...(b.data||[]).map(x=>[x.broadcaster_id,{id:x.broadcaster_id,login:x.login}] as const)]).values()]}
 app.get('/admin/most-wanted',admin,owner,(_q,r)=>r.type('html').send(mostWantedHtml.replace('</h1>','</h1><p><a id="mwPlayerPreview" href="/admin/most-wanted/preview">Предпросмотр сохранённого контракта</a> · <a href="/most-wanted">Публичная страница</a></p>')));
 app.get('/admin/most-wanted.js',admin,owner,(_q,r)=>r.type('application/javascript').send(mostWantedJs));
 app.get('/admin/most-wanted/preview',admin,owner,(_q,r)=>r.type('html').send(wantedPlayerHtml));
 app.get('/admin/most-wanted-preview.js',admin,owner,(_q,r)=>r.type('application/javascript').send(wantedPlayerJs));
 if(user)installMostWantedLive(app,db,user,admin,owner,ownerId,origin);
 app.get(path+'/preview',admin,owner,async(q,r)=>{
  try{
   const endDate=await selectDate(q.query);if(!endDate)return void r.sendStatus(400);
   const [record,streamers,account]=await Promise.all([read(endDate),channels(),db.from('rewards_users').select('id').eq('twitch_user_id',ownerId).maybeSingle()]);
   if(record.error||account.error||!account.data)throw Error('unavailable');
   const period=wantedPeriod(endDate,moscowToday(),record.start);const parsed=wantedDraft.safeParse({endDate,revision:record.data?.revision??-1,contracts:record.data?.state?.contracts||[]});if(!parsed.success)throw Error('invalid_draft');
   const contracts=parsed.data.contracts,ids=contracts.map(c=>c.broadcaster),prizeIds=[...new Set(contracts.map(c=>c.prizeId))];
   const [prizes,avatars,live]=contracts.length?await Promise.all([db.from('rewards_prizes').select('id,name,image_url,sell_price_coins').in('id',prizeIds),db.from('rewards_users').select('twitch_user_id,twitch_avatar_url,twitch_display_name').in('twitch_user_id',ids),db.from('rewards_live_economy_channels').select('broadcaster,live,observed_at').in('broadcaster',ids)]):[{data:[],error:null},{data:[],error:null},{data:[],error:null}];
   if(prizes.error)throw Error('prizes_unavailable');
   const rows=await Promise.all(contracts.map(async c=>{const s=streamers.find(s=>s.id===c.broadcaster),a=avatars.data?.find(a=>a.twitch_user_id===c.broadcaster),l=live.data?.find(l=>l.broadcaster===c.broadcaster),p=prizes.data?.find(p=>p.id===c.prizeId),metrics=await readWantedProgress(db,account.data!.id,period.start,c.broadcaster,ownerId,c.tasks.map(t=>t.id),period.days);return {broadcaster:c.broadcaster,login:s?.login||'',name:a?.twitch_display_name||s?.login||'Стример',avatar:a?.twitch_avatar_url||'',online:l&&Date.now()-Date.parse(l.observed_at)<360000?l.live:null,prize:p?{name:p.name,image:p.image_url,coins:p.sell_price_coins}:null,tasks:c.tasks.map(t=>({...t,label:wantedTasks.find(x=>x.id===t.id)?.label||t.id,progress:metrics[t.id]??null})),complete:wantedComplete(c.tasks,metrics)}}));
   r.json({...period,contracts:rows,testOnly:true});
  }catch{r.status(503).json({error:'unavailable'})}
 });
 app.get(path,admin,owner,async(q,r)=>{try{const endDate=await selectDate(q.query);if(!endDate)return void r.sendStatus(400);const [record,streamers]=await Promise.all([read(endDate),channels()]);if(record.error)throw Error('storage_unavailable');const publication=user?await db.from('rewards_most_wanted_contracts').select('*').eq('ends_on',endDate).limit(200):null;r.json({published:!!publication?.data?.some(x=>x.max_winners==null),publicationAvailable:!!publication&&!publication.error,activationPending:isMostWantedSchemaMissing(publication?.error),...wantedPeriod(endDate,moscowToday(),record.start),revision:record.data?.revision??-1,contracts:record.data?.state?.contracts||[],streamers,tasks:wantedTasks,testOnly:true})}catch{r.status(503).json({error:'unavailable'})}});
 app.post(path,admin,owner,async(q,r)=>{if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);const p=wantedDraft.safeParse(q.body);if(!p.success)return void r.status(400).json({error:'invalid_draft'});const d=p.data;try{const [record,streamers]=await Promise.all([read(d.endDate),channels()]);if(record.error)throw Error('storage_unavailable');if(user){const publication=await db.from('rewards_most_wanted_contracts').select('*').eq('ends_on',d.endDate).limit(200);if(publication.error&&!isMostWantedSchemaMissing(publication.error))throw Error('publication_unavailable');if(publication.data?.some(x=>x.max_winners==null))return void r.status(409).json({error:'Контракт уже опубликован'})}if(!record.data&&d.endDate<moscowToday())return void r.status(400).json({error:'past_end_date'});const period=wantedPeriod(d.endDate,moscowToday(),record.start);if((record.data?.revision??-1)!==d.revision)return void r.status(409).json({error:'revision_conflict'});if(d.contracts.some(c=>!streamers.some(s=>s.id===c.broadcaster)))return void r.status(400).json({error:'invalid_streamer'});const ids=[...new Set(d.contracts.map(c=>c.prizeId))];const prizes=ids.length?await db.from('rewards_prizes').select('id').in('id',ids).gt('sell_price_coins',0):{data:[],error:null};if(prizes.error)throw Error('prizes_unavailable');if(prizes.data?.length!==ids.length)return void r.status(400).json({error:'invalid_prize'});const actor=record.actor,revision=d.revision+1,payload={state:{contracts:d.contracts,start:period.start,endDate:d.endDate},revision,updated_at:new Date().toISOString()};const saved=record.data?await db.from(store).update(payload).eq('actor',actor).eq('sample',1).eq('revision',d.revision).select('revision').maybeSingle():await db.from(store).insert({...payload,actor,sample:1}).select('revision').single();if(saved.error?.code==='23505'||!saved.error&&!saved.data)return void r.status(409).json({error:'revision_conflict'});if(saved.error)throw Error('storage_unavailable');r.json({...period,revision,testOnly:true})}catch{r.status(503).json({error:'unavailable'})}});
}
