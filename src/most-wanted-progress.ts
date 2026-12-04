import type {SupabaseClient} from '@supabase/supabase-js';
import {observedTask,readObserved} from './season-two-observed.js';

export function scopedLiveMetrics(rows:{broadcaster:string;seconds:number;messages:number}[],visits:{broadcaster:string;stream_id:string}[],broadcaster:string){
 const own=rows.filter(r=>r.broadcaster===broadcaster);
 return {watch:Math.floor(own.reduce((n,r)=>n+Number(r.seconds),0)/60),chat:own.reduce((n,r)=>n+Number(r.messages),0),streams:new Set(visits.filter(r=>r.broadcaster===broadcaster).map(r=>r.stream_id)).size};
}
const generalIds:Record<string,string>={bonus:'wBonus7',xp:'wXp1500',word:'wWord5',mine:'wMineEasy5',defuse:'wDefEasy5'};
export async function readWantedProgress(db:SupabaseClient,userId:string,week:string,broadcaster:string,primary:string,taskIds:string[],days=7){
 if(!Number.isInteger(days)||days<1||days>7)throw Error('invalid_period');
 const end=new Date(Date.parse(week)+days*86400000).toISOString().slice(0,10),from=week+'T00:00:00+03:00',to=end+'T00:00:00+03:00';
 const metrics:Record<string,number|null>=Object.fromEntries(taskIds.map(id=>[id,null]));
 const requested=(...ids:string[])=>ids.some(id=>taskIds.includes(id));
 const jobs:Promise<void>[]=[];
 if(requested('watch','chat','streams'))jobs.push((async()=>{
  const [live,visits,tracking]=await Promise.all([db.from('rewards_live_economy_daily').select('broadcaster,seconds,messages').eq('user_id',userId).eq('broadcaster',broadcaster).gte('day',week).lt('day',end).limit(7),db.from('rewards_s2_stream_visits').select('broadcaster,stream_id').eq('user_id',userId).eq('broadcaster',broadcaster).gte('day',week).lt('day',end).limit(1000),db.from('rewards_s2_stream_tracking').select('started_at').eq('id',true).maybeSingle()]);
  const values=scopedLiveMetrics(live.data||[],visits.data||[],broadcaster);
  if(!live.error){metrics.watch=values.watch;metrics.chat=values.chat}
  if(!visits.error&&!tracking.error&&tracking.data&&Date.parse(tracking.data.started_at)<=Date.parse(from)&&(visits.data?.length??0)<1000)metrics.streams=values.streams;
 })());
 if(requested('boss'))jobs.push((async()=>{
  const main=broadcaster===primary;
  let q=db.from(main?'rewards_boss_hits':'rewards_partner_boss_hits').select(main?'id':'request_id,rewards_partner_boss_runs!inner(broadcaster_id)',{count:'exact',head:true}).eq('user_id',userId).eq('source','free').eq('confirmed',true).eq('rejected',false).gte('created_at',from).lt('created_at',to);
  if(!main)q=q.eq('rewards_partner_boss_runs.broadcaster_id',broadcaster);
  const result=await q;if(!result.error)metrics.boss=result.count;
 })());
 if(requested('drops'))jobs.push((async()=>{
  if(broadcaster!==primary){const a=await db.from('rewards_streamer_live_awards').select('id',{count:'exact',head:true}).eq('user_id',userId).eq('broadcaster_id',broadcaster).not('round_id','is',null).gte('created_at',from).lt('created_at',to);if(!a.error)metrics.drops=a.count;return}
  const channel=await db.from('rewards_streamers').select('id').eq('twitch_broadcaster_id',broadcaster).maybeSingle();if(channel.error||!channel.data)return;
  const a=await db.from('rewards_wins').select('id,rewards_rounds!inner(streamer_id)',{count:'exact',head:true}).eq('user_id',userId).gte('won_at',from).lt('won_at',to).or('streamer_id.eq.'+channel.data.id+',streamer_id.is.null',{referencedTable:'rewards_rounds'});if(!a.error)metrics.drops=a.count;
 })());
 if(taskIds.some(id=>generalIds[id]))jobs.push((async()=>{try{const data=await readObserved(db,{id:userId},week,days);for(const id of taskIds){if(!generalIds[id])continue;const value=observedTask({id:generalIds[id],family:id,label:id,target:Number.MAX_SAFE_INTEGER,unit:id},data);metrics[id]=value?.progress??null}}catch{/* unavailable is intentionally not completion */}})());
 await Promise.allSettled(jobs);return metrics;
}
