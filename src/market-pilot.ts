import type {SupabaseClient} from '@supabase/supabase-js';

type Job={order_id:string,actor:string,partner:string,hash_name:string,cap:number,state:string,reserved:string,checked?:string,reason?:string|null};
export function outcome(j:Job,response:any,selfPartner?:string){
 const d=response?.data;
 if(response?.success!==true||!d)return 'checking';
 const own=d.for===null && !!selfPartner && selfPartner===j.partner;
 const previous=j.reason?.match(/^(?:settlement|confirmed):([1-9]\d*)$/)?.[1];
 if((previous && String(d.trade_id)!==previous)||
    d.currency!=='RUB'||(!own && String(d.for)!==j.partner)||d.market_hash_name!==j.hash_name||
    Number(d.stage)===5||d.causer||d.cancellation_reason)return 'review';
 const valid=Number(d.paid)>0 && Math.round(Number(d.paid)*100)<=j.cap;
 if(Number(d.stage)===1 && Number.isSafeInteger(Number(d.settlement)) && Number(d.settlement)>0 &&
    /^[1-9]\d*$/.test(String(d.trade_id)) && valid)return 'protected';
 if(Number(d.stage)===2 && valid && (!own||!!previous) &&
    (d.settlement===0||d.settlement==='0'||d.settlement===null))return 'sent';
 return 'checking';
}
export function purchase(j:Job,url:string){
 const match=/^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=([1-9]\d{0,9})&token=([\w-]{8})$/.exec(url);
 if(!match||Number(match[1])>4294967295||match[1]!==j.partner||!Number.isInteger(j.cap)||j.cap<1||j.cap>5000||!j.hash_name)return null;
 return {partner:j.partner,token:match[2],price:String(j.cap),hash_name:j.hash_name,
  chance_to_transfer:'95',buy_alfaskin:'0',custom_id:j.order_id};
}
export function reviewReason(d:any){
 if(d?.cancellation_reason==='buyer_cancelled'||d?.cancellation_reason==='seller_cancelled')return 'expired_or_cancelled';
 if(d?.causer==='buyer'||d?.cancellation_reason==='buyer_rollback')return 'buyer_reversal';
 if(d?.causer==='seller'||d?.cancellation_reason==='seller_rollback')return 'seller_reversal';
 if(Number(d?.stage)===5)return 'expired_or_cancelled';
 return 'verify_market';
}
export function allowedRecipient(j:Job,actor:string,partner:string,publicDelivery:boolean){
 return j.actor===actor ? j.partner===partner : publicDelivery && j.partner!==partner;
}
export function startMarketPilot(db:SupabaseClient){
 const {DROPSO_MARKET_KEY:key,DROPSO_MARKET_TWITCH_ID:actor,DROPSO_MARKET_PARTNER:partner}=process.env;
 if(!key||!actor||!partner||!/^\d+$/.test(actor)||!/^\d+$/.test(partner))return;
 const publicDelivery=process.env.DROPSO_MARKET_AUTHORIZED_SCOPE==='recipients';
 let delay=15000;
 async function market(method:string,args:Record<string,string>={}){
  const url=new URL('https://market.csgo.com/api/v2/'+method);
  url.search=new URLSearchParams({key:key!,...args}).toString();
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!r.ok){
   if([401,403,429].includes(r.status)){
    const retry=r.headers.get('retry-after')||'';
    const ms=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now();
    delay=Math.max(300000,Number.isFinite(ms)?ms:0);
   }
   throw Error('market_http');
  }
  return await r.json() as any;
 }
 function ok(result:any){if(result.error)throw Error('market_db');return result.data}
 const jobs=()=>db.from('dropso_market_jobs');
 async function tick(){
  const live=process.env.DROPSO_MARKET_LIVE==='1';
  const rows:Job[]=ok(await jobs().select('*')
   .in('state',['queued','checking']).order('checked',{nullsFirst:true}));
  const j=rows.find(x=>x.state==='queued') ?? rows.find(x=>!x.checked||
    Date.now()-Date.parse(x.checked)>(x.reason?.startsWith('settlement:')?3600000:12000));
  const now=new Date().toISOString();
  // Keep the wallet lease fresh even while protected Steam trades are being reconciled.
  // Wallet/API failures must not stop reconciliation of existing trades.
  let wallet:any=null;
  let ready=false;
  try{
   const blocked=ok(await jobs().select('order_id').eq('state','review').limit(1)).length>0;
   wallet=live&&!blocked?await market('get-money'):null;
   ready=wallet?.success===true&&wallet.currency==='RUB'&&Number.isFinite(Number(wallet.money))&&Number(wallet.money)>0;
   const lease={singleton:true,actor,partner,expires:new Date(Date.now()+(ready?45000:0)).toISOString()};
   const saved=await db.from('dropso_market_pilot').upsert({...lease,public_delivery:publicDelivery});
   if(!publicDelivery && saved.error?.code==='PGRST204')ok(await db.from('dropso_market_pilot').upsert(lease));
   else ok(saved);
  }catch{console.error('market_wallet_check_failed')}
  if(j?.state==='checking'){
   ok(await jobs().update({checked:now}).eq('order_id',j.order_id));
   const response=await market('get-buy-info-by-custom-id',{custom_id:j.order_id});
   const stale=!j.reason?.startsWith('settlement:')&&Date.now()-Date.parse(j.reserved)>30*60000&&response?.success!==true;
   const state=outcome(j,response,j.actor===actor&&j.partner===partner?process.env.DROPSO_MARKET_SELF_PARTNER:undefined);
   if(state==='sent'){
    ok(await jobs().update({paid_kopecks:Math.round(Number(response.data.paid)*100),
     trade_id:String(response.data.trade_id||'')||null}).eq('order_id',j.order_id).eq('state','checking'));
    ok(await db.rpc('dropso_market_finish',{p_order:j.order_id}));
    ok(await jobs().update({reason:null}).eq('order_id',j.order_id).eq('state','sent'));
   }
   else if(stale||state==='review'||Date.now()-Date.parse(j.reserved)>10*86400000)
    ok(await jobs().update({state:'review',reason:reviewReason(response?.data)}).eq('order_id',j.order_id).eq('state','checking'));
   else if(state==='protected')
    ok(await jobs().update({reason:'settlement:'+response.data.trade_id,trade_id:String(response.data.trade_id),
     paid_kopecks:Math.round(Number(response.data.paid)*100),
     protected_until:new Date(Number(response.data.settlement)*1000).toISOString()}).eq('order_id',j.order_id).eq('state','checking'));
   return;
  }
  if(!j)return;
  const u=ok(await db.from('rewards_users').select('steam_trade_url,steam_trade_url_valid,banned,participation_restricted')
    .eq('twitch_user_id',j.actor).maybeSingle());
  const args=purchase(j,u?.steam_trade_url);
  if(!ready||!allowedRecipient(j,actor!,partner!,publicDelivery)||!args||u?.banned!==false||u?.participation_restricted!==false||u?.steam_trade_url_valid!==true||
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
  try{await tick();delay=15000}catch{
   console.error('market_pilot_check_failed');
   if(delay<300000)delay=Math.min(300000,delay*2);
  }
  setTimeout(loop,Math.min(delay,2147483647)).unref();
 }
 void loop();
}
