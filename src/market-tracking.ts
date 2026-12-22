import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';

export function marketLabel(job:any){
 if(job.state==='checking' && job.reason?.startsWith('settlement:'))return 'Получен';
 return ({queued:'В очереди',checking:'Проверяем обмен',manual:'Ручная выдача',review:'На проверке',sent:'Получен'} as Record<string,string>)[job.state]||'Уточняем статус';
}
export function installMarketTracking(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler){
 app.get('/api/me/market-delivery',user,async(_req,res)=>{
  res.set('Cache-Control','private, no-store');
  const actor=res.locals.session.twitchUserId;
  if(!actor)return void res.sendStatus(401);
  try{
   const {data,error}=await db.from('dropso_market_jobs').select('*,rewards_orders(win_id)').eq('actor',actor)
    .in('state',['queued','checking','review']).order('reserved',{ascending:false});
   if(error)throw error;
   res.json({pilot:process.env.DROPSO_MARKET_LIVE==='1'&&(actor===process.env.DROPSO_MARKET_TWITCH_ID||process.env.DROPSO_MARKET_AUTHORIZED_SCOPE==='recipients'),items:(data||[]).filter(j=>j.rewards_orders?.win_id)
    .map(j=>({id:j.rewards_orders.win_id,label:marketLabel(j),until:j.protected_until}))});
  }catch{res.sendStatus(503)}
 });
 app.get('/api/admin/market-delivery',admin,async(_req,res)=>{
  res.set('Cache-Control','private, no-store');
  try{
   const [history,pilot,disputes]=await Promise.all([
    db.from('dropso_market_jobs').select('*').order('reserved',{ascending:false}).limit(100),
    db.from('dropso_market_pilot').select('*').maybeSingle(),
    db.from('dropso_market_jobs').select('order_id',{count:'exact',head:true}).eq('state','review')
   ]);
   if(history.error||pilot.error||disputes.error)throw Error();
   const jobs=history.data||[];
   const actors=[...new Set(jobs.map(j=>String(j.actor)))];
   const names=new Map<string,{login:string,display:string}>();
   if(actors.length){
    const users=await db.from('rewards_users').select('twitch_user_id,twitch_login,twitch_display_name').in('twitch_user_id',actors);
    for(const u of users.data||[])names.set(String(u.twitch_user_id),{
     login:u.twitch_login?.trim()||'',display:u.twitch_display_name?.trim()||''
    });
   }
   const items=jobs.map(j=>({...j,label:marketLabel(j),recipient:names.get(String(j.actor))||null}));
   const dayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'});
   const today=dayKey.format(new Date());
   const day=items.filter(j=>dayKey.format(new Date(j.reserved))===today);
   res.json({budgetRub:500,disputes:disputes.count,scope:pilot.data?.public_delivery?'Все пользователи':'Только владелец',active:!disputes.count&&Date.parse(pilot.data?.expires)>Date.now(),items,spentRub:day.reduce((n,j)=>n+(j.state==='manual'?0:(j.state==='sent'&&j.paid_kopecks>0?j.paid_kopecks:j.cap)),0)/100});
  }catch{res.sendStatus(503)}
 });
}

export const marketAdminHtml=`<details id="marketLog" class="card" open style="margin-bottom:16px">
<summary style="cursor:pointer;font-size:17px;font-weight:700">Автовыдача · Market.CSGO</summary>
<p id="marketTotals" class="muted">Загрузка…</p>
<div style="overflow:auto;max-height:380px"><table style="width:100%;text-align:left;white-space:nowrap;border-spacing:14px 9px;font-size:13px">
<thead><tr><th>Заявка</th><th>Скин</th><th>Статус</th><th>Цена</th><th>Получатель</th><th>Обмен Steam</th><th>Защита до</th><th>Проверено</th></tr></thead>
<tbody id="marketHistory"></tbody></table></div></details>`;

export const marketAdminJs=`(()=>{
 const log=document.getElementById('marketLog'),total=document.getElementById('marketTotals'),body=document.getElementById('marketHistory');
 if(!log)return;
 const date=x=>x?new Date(x).toLocaleString('ru-RU'):'—';
 async function refresh(){
  if(!log.open||document.hidden||!log.getClientRects().length)return;
  try{
   const r=await fetch('/api/admin/market-delivery',{cache:'no-store'});
   if(!r.ok)throw Error();
   const d=await r.json();
   const waiting=d.items.some(j=>j.state==='checking'&&!j.reason?.startsWith('settlement:'));
   const intake=d.disputes?'Приём приостановлен':waiting?'Ожидаем подтверждения обмена':d.active?'Приём включён':'Приём приостановлен';
   total.textContent=(d.scope||'')+(d.disputes?' · Спорных: '+d.disputes:'')+' · '+intake+' · За сегодня на весь сайт: '+Number(d.spentRub||0).toFixed(2)+' / '+d.budgetRub+' ₽ · До 50 монет за предмет';
   body.replaceChildren();
   if(!d.items.length)total.textContent+=' · Заявок пока нет';
   for(const j of d.items){
    const row=body.insertRow();
    const cell=value=>{const td=row.insertCell();td.textContent=value;return td};
    cell(date(j.reserved)).title=j.order_id;
    cell(j.hash_name);
    const reason=j.reason==='buyer_reversal'?'Откат получателем · проверить удержание':j.reason==='seller_reversal'?'Откат продавцом · проверить возврат':j.reason==='expired_or_cancelled'?'Обмен сорван · проверить возврат':j.reason==='verify_market'?'Сверить с Market':j.reason==='preflight'?'Проверить баланс и ссылку':j.reason;
    const status=cell(j.label+(reason&&!/^(settlement|confirmed):/.test(reason)?' · '+reason:''));
    status.style.color=j.state==='review'?'#ffbf68':j.label==='Получен'?'#57dfac':'inherit';
    cell(j.coins+' мон. · '+(j.paid_kopecks!=null?'':'до ')+((j.paid_kopecks??j.cap)/100).toFixed(2)+' ₽');
    const login=j.recipient?.login||'',display=j.recipient?.display||'';
    const recipient=cell('');
    const nick=document.createElement('strong');
    nick.textContent=display||login||'Ник недоступен';
    if(login&&display&&login.toLowerCase()!==display.toLowerCase())nick.textContent+=' (@'+login+')';
    const ids=document.createElement('small');
    ids.style.cssText='display:block;opacity:.76;margin-top:3px';
    ids.textContent='Twitch '+j.actor+' · Steam '+j.partner;
    recipient.append(nick,ids);
    cell(j.trade_id||'—');cell(date(j.protected_until));cell(date(j.checked));
   }
  }catch{total.textContent='Не удалось обновить историю Market'}
 }
 log.addEventListener('toggle',refresh);refresh();setInterval(refresh,10000);
})();`;
