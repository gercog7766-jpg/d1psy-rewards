import {streamerTabsCss,streamerTabsHtml} from './streamer-tabs.js';
import {z} from 'zod';
import {createHmac} from 'node:crypto';
import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {faceitAdminHtml,faceitOverlayHtml} from './faceit-widget-ui.js';

type Match={match_id:string;finished_at:number;teams:Record<string,{players:{player_id:string}[]}>;results?:{winner?:string}};
type Profile={player_id:string;nickname:string;games?:{cs2?:{faceit_elo:number;skill_level:number}}};
const dayOf=(at:number)=>new Date(at+3*3600000).toISOString().slice(0,10);
const minute=60000;
const themeSchema=z.object({accent:z.string().regex(/^#[a-f0-9]{6}$/i),panel:z.string().regex(/^#[a-f0-9]{6}$/i),glow:z.boolean()}).strict();

export async function faceitStats(profile:Profile,at:number,get:(path:string)=>Promise<{items:Match[]}>){
 const game=profile.games?.cs2;
 if(!game||!Number.isInteger(game.faceit_elo)||!Number.isInteger(game.skill_level))throw Error('В профиле нет рейтинга CS2.');
 const day=dayOf(at),start=Date.parse(day+'T00:00:00+03:00')/1000,end=Math.floor(at/1000);
 const seen=new Set<string>();let wins=0,losses=0;
 // Include matches started the previous evening. Attribute each result by finish time.
 for(let offset=0;offset<=1000;offset+=100){
  const page=await get('/players/'+profile.player_id+'/history?game=cs2&from='+(start-86400)+'&to='+end+'&limit=100&offset='+offset);
  if(!Array.isArray(page.items))throw Error('FACEIT вернул неполную историю.');
  for(const match of page.items){
   if(!match.finished_at||match.finished_at<start||match.finished_at>end||seen.has(match.match_id))continue;
   const winner=match.results?.winner;
   if(!winner||!match.teams?.[winner])continue;
   const team=Object.entries(match.teams).find(([,t])=>t.players?.some(p=>p.player_id===profile.player_id));
   if(!team)throw Error('FACEIT ещё уточняет состав матча.');
   seen.add(match.match_id);
   if(winner===team[0])wins++;else losses++;
  }
  if(page.items.length<100)return {day,nickname:profile.nickname,elo:game.faceit_elo,level:game.skill_level,wins,losses};
 }
 throw Error('FACEIT вернул слишком много матчей.');
}

type StatLine=Record<string,unknown>;
export function recentForm(items:{stats?:StatLine}[]){
 const unique=new Map<string,StatLine>();
 for(const {stats} of items){
  const id=stats?.['Match Id'];
  if(stats&&typeof id==='string'&&!unique.has(id))unique.set(id,stats);
 }
 const rows=[...unique.values()].slice(0,20);
 function values(field:string){
  return rows.map(row=>row[field]).filter(v=>typeof v==='number'||typeof v==='string'&&v.trim()!=='')
   .map(Number).filter(v=>Number.isFinite(v)&&v>=0);
 }
 function mean(field:string){
  const numbers=values(field);
  return numbers.length?numbers.reduce((a,b)=>a+b,0)/numbers.length:null;
 }
 const results=rows.map(row=>String(row.Result)).filter(v=>v==='0'||v==='1');
 return {count:rows.length,winrate:results.length?100*results.filter(v=>v==='1').length/results.length:null,
  kills:mean('Kills'),kd:mean('K/D Ratio'),kr:mean('K/R Ratio'),adr:mean('ADR'),hs:mean('Headshots %'),
  form:rows.slice(0,5).map(row=>String(row.Result)==='1'?'W':String(row.Result)==='0'?'L':'—')};
}

export function installFaceitWidget(app:Express,db:SupabaseClient,ownerId:string,secret:string,key=process.env.FACEIT_API_KEY,request=fetch,partners?:{user:RequestHandler;origin:string}){
 const partnerTable='rewards_partner_faceit_widgets';
 function tokenFor(id:string){
  const signature=createHmac('sha256',secret).update('faceit-overlay:'+id).digest('base64url');
  return id===ownerId?signature:id+'.'+signature;
 }
 async function approved(id:string){
  if(id===ownerId)return true;
  if(!/^\d{1,30}$/.test(id))return false;
  const {data,error}=await db.from('rewards_streamer_live_profiles').select('broadcaster_id').eq('broadcaster_id',id).eq('status','approved').maybeSingle();
  if(error)throw error;
  return !!data;
 }
 const owner:RequestHandler=(_q,r,next)=>{if(r.locals.session?.twitchUserId===ownerId)next();else r.sendStatus(403)};
 async function api(path:string){
  if(!key)throw Error('Добавь FACEIT_API_KEY в окружение сервера.');
  const r=await request('https://open.faceit.com/data/v4'+path,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error(r.status===404?'Профиль FACEIT не найден.':r.status===401||r.status===403?'Проверь серверный ключ FACEIT.':'FACEIT временно недоступен.');
  return r.json();
 }
 function createRuntime(id:string){
  const primary=id===ownerId,table=primary?'rewards_faceit_widget':partnerTable;
  const column=primary?'id':'broadcaster_id',value=primary?true:id;
  async function config(){
   const {data,error}=await db.from(table).select('player_id,nickname,day,opening_elo,appearance').eq(column,value).maybeSingle();
   if(error)throw Error('Настройки недоступны. Проверь миграцию FACEIT.');
   return data;
  }
  async function sample(){
   const row=await config();if(!row)return null;
   const profile=await api('/players/'+row.player_id);
   const stats=await faceitStats(profile,Date.now(),api);
   let opening=row.day===stats.day?row.opening_elo:null;
   if(opening==null&&stats.wins+stats.losses===0)opening=stats.elo;
   if(row.day!==stats.day||opening!==row.opening_elo){
    const {error}=await db.from(table).update({day:stats.day,opening_elo:opening}).eq(column,value).eq('player_id',row.player_id);
    if(error)throw Error('Не удалось сохранить начальный ELO.');
   }
   return {...stats,appearance:row.appearance??{},playerId:row.player_id as string,delta:opening==null?null:stats.elo-opening};
  }
  type Snapshot=Awaited<ReturnType<typeof sample>>;
  let snapshot:Snapshot=null,lastTry=0,stale=true,queue:Promise<unknown>=Promise.resolve();
  function serial<T>(fn:()=>Promise<T>){const work=queue.then(fn);queue=work.catch(()=>{});return work}
  function refresh(){return serial(async()=>{
   if(Date.now()-lastTry>=minute||dayOf(lastTry)!==dayOf(Date.now())){
    lastTry=Date.now();
    try{snapshot=await sample();stale=false}catch{stale=true}
   }
   return {stats:snapshot?.day===dayOf(Date.now())?snapshot:null,stale};
  })}
  let formCache:{id:string,at:number,pending:Promise<ReturnType<typeof recentForm>|null>}|undefined;
  function extended(id:string){
   if(formCache?.id===id&&Date.now()-formCache.at<minute)return formCache.pending;
   const pending=api('/players/'+encodeURIComponent(id)+'/games/cs2/stats?limit=20&offset=0')
    .then(page=>recentForm(page.items)).catch(()=>null);
   formCache={id,at:Date.now(),pending};
   return pending;
  }
  const save:RequestHandler=async(q,r)=>{
   const nickname=q.body?.nickname,opening=q.body?.opening;
   if(typeof nickname!=='string'||!/^[-_a-z0-9]{1,32}$/i.test(nickname)||!(opening==null||Number.isSafeInteger(opening)&&opening>=0&&opening<=100000))return void r.status(400).json({error:'Проверь ник и начальный ELO.'});
   try{await serial(async()=>{
    const p:Profile=await api('/players?nickname='+encodeURIComponent(nickname)+'&game=cs2');
    if(!p.games?.cs2||!p.player_id)throw Error('У игрока нет профиля CS2.');
    const old=await config(),day=dayOf(Date.now());
    const {error}=await db.from(table).upsert({[column]:value,player_id:p.player_id,nickname:p.nickname,day,opening_elo:opening??(old?.player_id===p.player_id&&old.day===day?old.opening_elo:null)});
    if(error)throw Error('Не удалось сохранить профиль.');
    snapshot=null;lastTry=0;
   });await refresh();r.json({ok:true})}catch(e){r.status(503).json({error:(e as Error).message})}
  };
  const appearance:RequestHandler=async(q,r)=>{
   const parsed=themeSchema.safeParse(q.body);if(!parsed.success)return void r.sendStatus(400);
   try{await serial(async()=>{
    const {error}=await db.from(table).update({appearance:parsed.data}).eq(column,value).select(column).single();
    if(error)throw error;
    if(snapshot)snapshot={...snapshot,appearance:parsed.data};
   });r.json({ok:true})}catch{r.status(503).json({error:'Не удалось сохранить оформление.'})}
  };
  return {config,refresh,extended,save,appearance};
 }
 const runtimes=new Map<string,ReturnType<typeof createRuntime>>();
 function runtime(id:string){
  let instance=runtimes.get(id);
  if(!instance){instance=createRuntime(id);runtimes.set(id,instance)}
  return instance;
 }
 const settings:RequestHandler=async(_q,r)=>{
  const id=r.locals.session.twitchUserId;
  try{const row=await runtime(id).config();r.json({appearance:row?.appearance??{},nickname:row?.nickname||'',keyReady:!!key,url:row?'/obs/faceit#'+tokenFor(id):null,opening:row?.day===dayOf(Date.now())?row.opening_elo:null})}
  catch(e){r.status(503).json({error:(e as Error).message})}
 };
 const save:RequestHandler=(q,r,n)=>runtime(r.locals.session.twitchUserId).save(q,r,n);
 const appearance:RequestHandler=(q,r,n)=>runtime(r.locals.session.twitchUserId).appearance(q,r,n);
 app.post('/api/admin/faceit/appearance',owner,appearance);
 app.get('/admin/faceit',owner,(_q,r)=>r.send(faceitAdminHtml));
 app.get('/api/admin/faceit',owner,settings);
 app.post('/api/admin/faceit',owner,save);
 if(partners){
  const access:RequestHandler=async(q,r,n)=>{
   r.set('Cache-Control','private, no-store');
   if(q.method==='POST'&&(q.get('origin')!==partners.origin||!q.is('application/json')||q.get('sec-fetch-site')==='cross-site'))return void r.sendStatus(403);
   try{if(await approved(r.locals.session.twitchUserId))return n();r.sendStatus(403)}catch{r.sendStatus(503)}
  };
  const page=faceitAdminHtml.replaceAll('/api/admin/faceit','/api/streamer/faceit')
   .replace('<a href="/admin">← Админка</a>',streamerTabsHtml('faceit'))
   .replace('</style>',streamerTabsCss+'</style>')
   .replace('Для подключения нужен FACEIT_API_KEY в окружении сервера.','Подключение FACEIT временно недоступно.');
  app.get('/streamer/faceit',partners.user,access,(_q,r)=>r.send(page));
  app.get('/api/streamer/faceit',partners.user,access,settings);
  app.post('/api/streamer/faceit/appearance',partners.user,access,appearance);
  app.post('/api/streamer/faceit',partners.user,access,save);
 }
 // Capture the opening rating after Moscow midnight even when OBS is closed.
 let collecting=false;
 async function collect(){
  if(collecting)return;
  collecting=true;
  try{
   await runtime(ownerId).refresh();
   if(!partners)return;
   let cursor='';
   for(;;){
    const {data,error}=await db.from(partnerTable).select('broadcaster_id,rewards_streamer_live_profiles!inner(status)')
     .eq('rewards_streamer_live_profiles.status','approved').lt('day',dayOf(Date.now()))
     .gt('broadcaster_id',cursor).order('broadcaster_id').limit(50);
    if(error)throw error;
    if(!data?.length)break;
    for(const row of data)await runtime(row.broadcaster_id).refresh();
    cursor=data[data.length-1].broadcaster_id;
    if(data.length<50)break;
   }
  }finally{collecting=false}
 }
 if(key){const timer=setInterval(()=>{void collect().catch(()=>console.warn('faceit_collection_unavailable'))},minute);timer.unref()}
 app.get('/obs/faceit',(_q,r)=>r.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).send(faceitOverlayHtml));
 app.get('/api/obs/faceit',async(q,r)=>{
  r.set('Cache-Control','private, no-store');
  const authorization=q.get('authorization')||'';
  const id=authorization.match(/^Bearer (\d{1,30})\./)?.[1]??ownerId;
  if(authorization!=='Bearer '+tokenFor(id))return void r.sendStatus(403);
  try{if(!await approved(id))return void r.sendStatus(403)}catch{return void r.sendStatus(503)}
  const widget=runtime(id),state=await widget.refresh();
  const recent=q.query.stats==='1'&&state.stats?await widget.extended(state.stats.playerId):undefined;
  r.status(state.stats?200:503).json({...state,recent});
 });
}
