import type {Express} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';

const fields=['streamers','drops','connect','winners'] as const;
type Counts=Record<typeof fields[number],number>;
type Snapshot=Counts&{checkedAt:string};
export function createHomeStatsReader(db:Pick<SupabaseClient,'rpc'>,now=Date.now){
 let cached:Snapshot|null=null,expires=0,pending:Promise<Snapshot>|null=null;
 async function refresh():Promise<Snapshot>{
  const {data,error}=await db.rpc('rewards_home_public_stats');
  if(error||!data||typeof data!=='object'||fields.some(k=>!Number.isSafeInteger(data[k])||data[k]<0))throw Error('home_stats_unavailable');
  const next={streamers:data.streamers,drops:data.drops,connect:data.connect,winners:data.winners,checkedAt:new Date(now()).toISOString()};
  cached=next;expires=now()+30000;return next;
 }
 return async()=>{if(cached&&now()<expires)return cached;if(!pending)pending=refresh().finally(()=>{pending=null});return pending;};
}
export function installHomePublicStats(app:Express,db:SupabaseClient){
 const read=createHomeStatsReader(db);
 app.get('/api/public/home-stats',async(_q,r)=>{
  r.set('Cache-Control','no-store');
  try{r.json(await read())}catch{r.status(503).json({error:'home_stats_unavailable'})}
 });
}
const icons:Record<string,string>={
 streamers:'<path d="M12 8a4 4 0 0 0 0 8m0-8a4 4 0 0 1 0 8M6 4a10 10 0 0 0 0 16M18 4a10 10 0 0 1 0 16M3 1a14 14 0 0 0 0 22M21 1a14 14 0 0 1 0 22"/>',
 drops:'<path d="m12 2 10 6v9l-10 5-10-5V8Zm0 10 10-4m-10 4L2 8m10 4v10M7 5l10 6"/>',
 connect:'<path d="M2 12h5l4-9 3 18 4-9h4"/><circle cx="2" cy="12" r="1"/><circle cx="22" cy="12" r="1"/>',
 winners:'<path d="M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4M12 15v6m-5 0h10"/>'
};
const labels:Record<string,string>={streamers:'Подключённых стримеров',drops:'Дропов начислено',connect:'Наград Dropso Connect',winners:'Уникальных победителей'};
export const homePublicStatsHtml='<section class="ds-home-stats" aria-label="Статистика Dropso"><div class="ds-stats-heading"><h2><i></i> Лайв-статистика</h2><span id="dsStatsStatus" role="status">Загрузка данных…</span></div><div class="ds-stats-grid">'+fields.map(k=>'<div class="ds-stat-card" data-stat="'+k+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[k]+'</svg><div><strong id="dsStat-'+k+'">—</strong><span>'+labels[k]+'</span></div></div>').join('')+'</div><p class="ds-stats-note">За всё время · обычные розыгрыши и Connect учитываются отдельно; победители — без повторов.</p></section>';
export const homePublicStatsCss=String.raw`
.ds-home-stats{margin:8px 0 4px;box-sizing:border-box}.ds-stats-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 10px}.ds-stats-heading h2{display:flex;align-items:center;gap:8px;font-size:12px;text-transform:uppercase;letter-spacing:.08em;font-weight:850;margin:0;color:#e5cfff}.ds-stats-heading i{width:7px;height:7px;background:#a77cb9;border-radius:50%}.ds-home-stats[data-state=live] .ds-stats-heading i{background:#62e8ab;box-shadow:0 0 9px #62e8ab}.ds-stats-heading>span,.ds-stats-note{font-size:11px;color:#c5acd9}.ds-stats-note{margin:8px 0 0}.ds-stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.ds-stat-card{--accent:#bb75ff;display:flex;align-items:center;gap:clamp(9px,1vw,18px);padding:clamp(10px,1.3vw,20px);min-height:90px;min-width:0;border:1px solid var(--accent);border-radius:13px;background:radial-gradient(ellipse at 100% 100%,color-mix(in srgb,var(--accent) 25%,transparent),transparent 65%),linear-gradient(135deg,#281742,#140d27);box-shadow:0 0 12px color-mix(in srgb,var(--accent) 30%,transparent),inset 0 0 12px color-mix(in srgb,var(--accent) 12%,transparent)}.ds-stat-card[data-stat=drops]{--accent:#8d9dff}.ds-stat-card[data-stat=connect]{--accent:#c087ff}.ds-stat-card[data-stat=winners]{--accent:#f17ac8}.ds-stat-card svg{width:clamp(27px,3vw,44px);height:clamp(27px,3vw,44px);flex:none;color:var(--accent);filter:drop-shadow(0 0 5px var(--accent));padding-right:clamp(6px,.8vw,13px);border-right:1px solid color-mix(in srgb,var(--accent) 50%,transparent);box-sizing:content-box!important}.ds-stat-card>div{min-width:0}.ds-stat-card strong{display:block;color:#f5e6ff;font-size:clamp(23px,2.4vw,42px);line-height:1.05;font-weight:900;font-variant-numeric:tabular-nums;letter-spacing:-.035em;white-space:nowrap}.ds-stat-card span{display:block;color:#e8d8f6;font-size:clamp(11px,.94vw,14px);line-height:1.25;margin-top:5px}.ds-home-stats[data-state=stale] .ds-stat-card strong{opacity:.7}@media(max-width:1024px){.ds-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:700px){.ds-stat-card{min-height:84px;padding:10px;gap:8px}.ds-stat-card strong{font-size:clamp(20px,5.3vw,30px)}.ds-stat-card span{font-size:11px}.ds-stat-card svg{width:24px;height:24px;padding-right:7px}.ds-stats-heading>span{font-size:10px}}
`;
export const homePublicStatsScript=String.raw`<script id="dsHomeStatsScript">(()=>{const root=document.querySelector('.ds-home-stats'),status=document.getElementById('dsStatsStatus');if(!root||!status)return;let busy=false,last=null;const keys=['streamers','drops','connect','winners'];const fmt=new Intl.NumberFormat('ru-RU');function timestamp(v){return new Date(v).toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit'})+' МСК'}async function refresh(){if(busy||document.hidden||document.body.dataset.dsHomeProfile!=='home')return;busy=true;try{const r=await fetch('/api/public/home-stats',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(keys.some(k=>!Number.isSafeInteger(d[k])||d[k]<0)||!Number.isFinite(Date.parse(d.checkedAt)))throw Error();for(const k of keys)document.getElementById('dsStat-'+k).textContent=fmt.format(d[k]);last=d.checkedAt;root.dataset.state='live';status.textContent='Обновлено в '+timestamp(last)}catch{root.dataset.state='stale';status.textContent=last?'Нет связи · данные на '+timestamp(last):'Статистика временно недоступна'}finally{busy=false}}function boot(){void refresh();setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);window.addEventListener('pageshow',refresh);window.addEventListener('hashchange',()=>setTimeout(refresh,0))}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot()})();</script>`;
