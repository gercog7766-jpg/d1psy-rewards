import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {moscowDay,newRealState,type RealState} from './season-two-real.js';
import {testProgress} from './season-two-test.js';

type Season={season:string;starts_at:string;ends_at:string};
function periods(s:RealState){
 return [...Object.entries(s.days).map(([n,g])=>({key:'d'+n,label:'День '+n,g})),
  ...Object.entries(s.weeks).map(([n,g])=>({key:'w'+n,label:'Неделя '+n,g})),
  ...s.months.map((g,i)=>({key:'m'+(i+1),label:'Месяц '+(i+1),g}))];
}
const base=z.object({season:z.string().min(1),revision:z.number().int().min(-1)});
const adjust=base.extend({delta:z.number().int().min(-100000).max(100000).refine(n=>n!==0)}).strict();
const reset=base.extend({task_key:z.string().min(1),period_key:z.string().regex(/^[dwm]\d+$/)}).strict();

export function installSeasonAdmin(app:Express,db:SupabaseClient,admin:RequestHandler,origin:string,
 active:(db:SupabaseClient)=>Promise<Season|null>,catalog:(db:SupabaseClient,key:string)=>Promise<RealState['rewards']>){
 const path='/api/admin/season-2/users';
 app.get(path,admin,async(_q,r)=>{
  r.set('Cache-Control','private,no-store');
  let stage='active_season';
  try{
   const season=await active(db);
   if(!season){r.json({season:null,users:[]});return}
   // Read each dataset in stable pages. Never put a list of viewer UUIDs in the URL.
   const users=new Map<string,Record<string,unknown>&{claimed_levels:string[]}>();
   stage='users';
   for(let start=0;;start+=500){
    const page=await db.from('rewards_users').select('id,twitch_login,twitch_display_name').order('twitch_login').order('id').range(start,start+499);
    if(page.error)throw page.error;
    for(const u of page.data)users.set(u.id,{...u,sp:0,bp_level:0,revision:-1,claimed_levels:[],tasks:[]});
    if(page.data.length<500)break;
   }
   for(let start=0;users.size;start+=100){
    stage='profiles';
    const page=await db.from('rewards_s2_live_profiles').select('user_id,revision,state').eq('season',season.season).order('user_id').range(start,start+99);
    if(page.error)throw page.error;
    stage='profile_state';
    for(const profile of page.data){
     const u=users.get(profile.user_id);if(!u)continue;
     const s:RealState|undefined=profile.state;
     const progress=s&&testProgress(s);
     const tasks=s?periods(s).flatMap(({key,label,g})=>g.tasks.map((t,i)=>({task_key:t.id,label:t.label,period_key:key,period_label:label,
      progress:s.metrics?.[key]?.[i]?.progress??0,completed_at:!!(g.mask&(1<<i)),sp_awarded:t.sp,reset:s.adminResets?.[key+':'+i]===t.id}))):[];
     Object.assign(u,{sp:progress?.sp??0,bp_level:progress?.level??0,revision:profile.revision,tasks});
    }
    if(page.data.length<100)break;
   }
   stage='claims';
   for(let start=0;users.size;start+=500){
    const page=await db.from('rewards_s2_live_claims').select('user_id,track,level').eq('season',season.season).order('user_id').order('track').order('level').range(start,start+499);
    if(page.error)throw page.error;
    for(const c of page.data)users.get(c.user_id)?.claimed_levels.push(c.track+' '+c.level);
    if(page.data.length<500)break;
   }
   r.json({season:season.season,users:[...users.values()]});
  }catch(error){
   // Keep provider errors out of the browser and never log profile contents.
   const e=error as {code?:unknown;message?:unknown}|null;
   console.error('[s2-admin] season load failed',stage,typeof e?.code==='string'?e.code:'',typeof e?.message==='string'?e.message.slice(0,200):'unknown error');
   r.status(503).json({error:'season_unavailable'});
  }
 });
 for(const action of ['sp','tasks/reset'] as const)app.post(path+'/:id/'+action,admin,async(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json'))return void r.sendStatus(403);
  const input=(action==='sp'?adjust:reset).safeParse(q.body);
  if(!input.success||!z.string().uuid().safeParse(q.params.id).success)return void r.sendStatus(400);
  const cmd=input.data,id=String(q.params.id);
  try{
   const season=await active(db);
   if(!season||season.season!==cmd.season)return void r.sendStatus(409);
   const profile=await db.from('rewards_s2_live_profiles').select('revision,state').eq('user_id',id).eq('season',cmd.season).maybeSingle();
   if(profile.error)throw profile.error;
   if((profile.data?.revision??-1)!==cmd.revision)return void r.sendStatus(409);
   let state:RealState=profile.data?.state;
   if(!state){
    if(!('delta' in cmd)||cmd.delta<0)return void r.sendStatus(409);
    const user=await db.from('rewards_users').select('twitch_user_id').eq('id',id).single();
    if(user.error)return void r.sendStatus(404);
    state=newRealState('s2-live:'+cmd.season+':'+user.data.twitch_user_id,moscowDay(Date.parse(season.starts_at)),cmd.season,await catalog(db,cmd.season));
   }
   if('delta' in cmd){
    const offset=(state.adminSp??0)+Math.max(-testProgress(state).sp,cmd.delta);
    if(Math.abs(offset)>1000000000)return void r.sendStatus(400);
    state.adminSp=offset;
   }else{
    const period=periods(state).find(p=>p.key===cmd.period_key),i=period?.g.tasks.findIndex(t=>t.id===cmd.task_key)??-1;
    if(!period||i<0)return void r.sendStatus(404);
    const key=period.key+':'+i;
    state.adminResets??={};
    if(state.adminResets[key]===cmd.task_key){delete state.adminResets[key];period.g.mask|=1<<i}
    else{
     if(!(period.g.mask&(1<<i)))return void r.sendStatus(409);
     period.g.mask&=~(1<<i);state.adminResets[key]=cmd.task_key;
     if(state.metrics[period.key])state.metrics[period.key][i]={progress:0,complete:false};
    }
   }
   const patch={state,revision:cmd.revision+1,updated_at:new Date().toISOString()};
   const result=profile.data?await db.from('rewards_s2_live_profiles').update(patch).eq('user_id',id).eq('season',cmd.season).eq('revision',cmd.revision).select('revision').maybeSingle()
    :await db.from('rewards_s2_live_profiles').insert({...patch,user_id:id,season:cmd.season}).select('revision').single();
   if(result.error&&result.error.code!=='23505')throw result.error;
   if(!result.data)return void r.sendStatus(409);
   r.json({ok:true});
  }catch{r.status(503).json({error:'season_unavailable'})}
 });
}
