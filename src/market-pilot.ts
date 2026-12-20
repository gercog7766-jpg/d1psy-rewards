import type {SupabaseClient} from '@supabase/supabase-js';

type Job={order_id:string,actor:string,partner:string,hash_name:string,cap:number,state:string,reserved:string};
export function outcome(j:Job,response:any){
 const d=response?.data;
 if(response?.success!==true||!d)return 'checking';
 if(d.currency!=='RUB'||String(d.for)!==j.partner||d.market_hash_name!==j.hash_name||
    Number(d.stage)===5||d.causer||d.cancellation_reason)return 'review';
 if(Number(d.stage)===2 && Number(d.paid)>0 && Math.round(Number(d.paid)*100)<=j.cap &&
    (d.settlement===0||d.settlement==='0'||d.settlement===null))return 'sent';
 return 'checking';
}
export function purchase(j:Job,url:string){
 const match=/^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=([1-9]\d{0,9})&token=([\w-]{8})$/.exec(url);
 if(!match||match[1]!==j.partner||!Number.isInteger(j.cap)||j.cap<1||j.cap>5000||!j.hash_name)return null;
 return {partner:j.partner,token:match[2],price:String(j.cap),hash_name:j.hash_name,
  chance_to_transfer:'95',buy_alfaskin:'0',custom_id:j.order_id};
}
export function startMarketPilot(db:SupabaseClient){
 const {DROPSO_MARKET_KEY:key,DROPSO_MARKET_TWITCH_ID:actor,DROPSO_MARKET_PARTNER:partner}=process.env;
 if(!key||!actor||!partner||!/^\d+$/.test(actor)||!/^\d+$/.test(partner))return;
 async function market(method:string,args:Record<string,string>={}){
  const url=new URL('https://market.csgo.com/api/v2/'+method);
  url.search=new URLSearchParams({key:key!,...args}).toString();
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!r.ok)throw Error('market_http');
  return await r.json() as any;
 }
 function ok(result:any){if(result.error)throw Error('market_db');return result.data}
 const jobs=()=>db.from('dropso_market_jobs');
 async function tick(){
  const live=process.env.DROPSO_MARKET_LIVE==='1';
  const j:Job|undefined=ok(await jobs().select('*').eq('actor',actor!).eq('partner',partner!)
   .in('state',['queued','checking']).order('checked',{nullsFirst:true}).limit(1))[0];
  const now=new Date().toISOString();
  if(j?.state==='checking'){
   ok(await jobs().update({checked:now}).eq('order_id',j.order_id));
   const state=outcome(j,await market('get-buy-info-by-custom-id',{custom_id:j.order_id}));
   if(state==='sent')ok(await db.rpc('dropso_market_finish',{p_order:j.order_id}));
   else if(state==='review'||Date.now()-Date.parse(j.reserved)>10*86400000)
    ok(await jobs().update({state:'review',reason:'verify_market'}).eq('order_id',j.order_id).eq('state','checking'));
   return;
  }
  const wallet=live?await market('get-money'):null;
  const ready=wallet?.success===true&&wallet.currency==='RUB'&&Number(wallet.money)>0;
  ok(await db.from('dropso_market_pilot').upsert({singleton:true,actor,partner,
   expires:new Date(Date.now()+(ready?45000:0)).toISOString()}));
  if(!j)return;
  const u=ok(await db.from('rewards_users').select('steam_trade_url,steam_trade_url_valid,banned,participation_restricted')
    .eq('twitch_user_id',actor!).maybeSingle());
  const args=purchase(j,u?.steam_trade_url);
  if(!ready||!args||u.banned||u.participation_restricted||!u.steam_trade_url_valid||
    Number(wallet.money)*100<j.cap||Date.now()-Date.parse(j.reserved)>120000){
   ok(await jobs().update({state:'manual',reason:'preflight'}).eq('order_id',j.order_id).eq('state','queued'));
   return;
  }
  // Durable claim before external I/O. Even a crash here allows status queries only.
  const claim=ok(await jobs().update({state:'checking',checked:now}).eq('order_id',j.order_id)
    .eq('state','queued').select('order_id'));
  if(claim.length!==1)return;
  const result=await market('buy-for',args);
  if(result?.success===false&&[3,5,6,7,21].includes(Number(result.code)))
   ok(await jobs().update({state:'manual',reason:'market_'+Number(result.code)}).eq('order_id',j.order_id).eq('state','checking'));
 }
 async function loop(){
  try{await tick()}catch{console.error('market_pilot_check_failed')}
  setTimeout(loop,15000).unref();
 }
 void loop();
}
