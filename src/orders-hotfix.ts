import express from 'express';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL=process.env.SUPABASE_URL||'https://ssqjogdcynmjjgtxknng.supabase.co';
const SUPABASE_SECRET_KEY=process.env.SUPABASE_SECRET_KEY||'not-configured';
const db=createClient(SUPABASE_URL,SUPABASE_SECRET_KEY,{auth:{persistSession:false}});

function addOrdersUi(body:string){
 if(!body.includes('id="history"'))return body;
 // Current admin dashboard already has the Orders page. Add a safe cancel action there.
 if(body.includes('id="orders"')){
  body=body.replace("let u=o.rewards_users||{},sent=o.status==='sent',src=o.source_type==='shop'?'Магазин':'Выигрыш';", "let u=o.rewards_users||{},sent=o.status==='sent',cancelled=o.status==='cancelled',src=o.source_type==='shop'?'Магазин':'Выигрыш';");
  body=body.replace("<div><b>'+esc(o.item_name||'Предмет')+'</b></div>", "<div><b>'+esc(o.item_name||'Предмет')+'</b><div class=\"muted\">'+esc([o.item_variant_kind==='stattrak'?'StatTrak':o.item_variant_kind==='souvenir'?'Souvenir':'',o.item_wear||''].filter(Boolean).join(' · '))+'</div></div>");
  body=body.replace("(sent?'<span class=\"pill\">Отправлено</span>':'<button data-send=\"'+esc(o.id)+'\">Отправлено</button>')", "(sent?'<span class=\"pill\">Отправлено</span>':cancelled?'<span class=\"muted\">Отменено</span>':'<div style=\"display:flex;gap:6px\"><button data-send=\"'+esc(o.id)+'\">Отправлено</button><button data-cancel=\"'+esc(o.id)+'\" style=\"background:#4a1d2b;color:#fecdd3\">Отмена</button></div>')");
  body=body.replace("document.querySelectorAll('[data-send]').forEach(b=>b.onclick=()=>markSent(b.dataset.send))", "document.querySelectorAll('[data-send]').forEach(b=>b.onclick=()=>markSent(b.dataset.send));document.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=()=>cancelOrder(b.dataset.cancel))");
  body=body.replace("async function markSent(id){", "async function cancelOrder(id){if(!await window.dropsoConfirm('Отменить заказ? Скин вернётся пользователю в инвентарь.'))return;let r=await fetch('/api/admin/orders/'+encodeURIComponent(id)+'/cancel',{method:'POST'});let j=await r.json().catch(()=>({}));if(!r.ok){window.dropsoNotice('Ошибка: '+(j.error||r.status));return}load()}async function markSent(id){");
  return body;
 }
 body=body.replace('<div class="card"><h2>Последние розыгрыши</h2><div id="history" class="history muted">Загрузка…</div></div></section>','<div class="card"><h2>Последние розыгрыши</h2><div id="history" class="history muted">Загрузка…</div></div><div class="card"><h2>Заказы</h2><div class="muted" style="margin-bottom:12px">Только заявки после «Забрать» и покупки из магазина.</div><div id="orders" class="history muted">Загрузка…</div></div></section>');
 body=body.replace("function updateTimer(){",`function renderOrders(list){let el=$('orders');if(!el)return;list=Array.isArray(list)?list:[];el.innerHTML=list.length?list.map(o=>{let u=o.rewards_users||{},trade=u.steam_trade_url||'',pending=o.status==='pending',cancelled=o.status==='cancelled',src=o.source_type==='shop'?'Магазин':'Выигрыш',variant=[o.item_variant_kind==='stattrak'?'StatTrak':o.item_variant_kind==='souvenir'?'Souvenir':'',o.item_wear||''].filter(Boolean).join(' · ');return '<div class="historyRow" style="grid-template-columns:1.15fr 1.5fr 1fr 1.2fr auto;align-items:center"><div><b>'+esc(u.twitch_display_name||u.twitch_login||'—')+'</b><div class="muted">'+fmt(o.created_at)+'</div></div><div><b>'+esc(o.item_name||'Предмет')+'</b>'+(variant?'<div class="muted">'+esc(variant)+'</div>':'')+'<div class="muted">'+src+(o.price_coins!=null?' · '+esc(o.price_coins)+' монет':'')+'</div></div><div>'+(trade?'<a style="color:#c4b5fd" href="'+esc(trade)+'" target="_blank" rel="noopener">Trade URL</a>':'<span class="bad">Нет Trade URL</span>')+'</div><div class="'+(pending?'bad':'good')+'">'+(pending?'Ожидает отправки':cancelled?'Отменено':'Отправлено')+'</div><div>'+(pending?'<button onclick="markOrderSent(\\''+esc(o.id)+'\\')">Отправлено</button> <button onclick="cancelOrder(\\''+esc(o.id)+'\\')">Отмена</button>':'—')+'</div></div>'}).join(''):'Заказов пока нет'}\nasync function cancelOrder(id){if(!await window.dropsoConfirm('Отменить заказ? Скин вернётся пользователю в инвентарь.'))return;let r=await fetch('/api/admin/orders/'+encodeURIComponent(id)+'/cancel',{method:'POST'});let j=await r.json().catch(()=>({}));if(!r.ok){window.dropsoNotice('Ошибка: '+(j.error||r.status));return}load()}\nasync function markOrderSent(id){if(!await window.dropsoConfirm('Отметить заказ как отправленный?'))return;let r=await fetch('/api/admin/orders/'+encodeURIComponent(id)+'/sent',{method:'POST'});let j=await r.json().catch(()=>({}));if(!r.ok){window.dropsoNotice('Ошибка: '+(j.error||r.status));return}load()}\nfunction updateTimer(){`);
 body=body.replace("current=s.round||null;", "current=s.round||null;renderOrders(s.orders||[]);");
 return body;
}

export function installOrdersHotfix(){
 const proto:any=(express as any).application;
 const originalGet=proto.get, originalPost=proto.post;
 proto.get=function(path:any,...handlers:any[]){
  if(path==='/admin' && handlers.length){
   const last=handlers.length-1, originalHandler=handlers[last];
   handlers[last]=function(req:any,res:any,next:any){const originalSend=res.send.bind(res);res.send=(body:any)=>originalSend(typeof body==='string'?addOrdersUi(body):body);return originalHandler(req,res,next)};
  }
  if(path==='/api/admin/state' && handlers.length){
   const last=handlers.length-1, originalHandler=handlers[last];
   handlers[last]=async function(req:any,res:any,next:any){
    if(req.get?.('X-Dropso-Summary')==='1')return originalHandler(req,res,next);
    const originalJson=res.json.bind(res);
    res.json=(payload:any)=>{
     if(!payload||typeof payload!=='object')return originalJson(payload);
     return (async()=>{
      try{
       const [{data:orders,error:oErr},{data:users,error:uErr}]=await Promise.all([
        db.from(process.env.DROPSO_MARKET_KEY?'dropso_manual_orders':'rewards_orders').select('id,user_id,source_type,win_id,shop_item_id,item_name,image_url,price_coins,status,created_at,sent_at,item_wear,item_stattrak,item_variant_kind').order('created_at',{ascending:false}).limit(200),
        db.from('rewards_users').select('id,twitch_login,twitch_display_name,steam_trade_url,steam_trade_url_valid')
       ]);
       if(oErr)throw oErr;if(uErr)throw uErr;
       const byUser=new Map((users||[]).map((u:any)=>[u.id,u]));
       payload.orders=(orders||[]).map((o:any)=>({...o,rewards_users:byUser.get(o.user_id)||null}));
      }catch(e){console.error('orders_state_failed',e);payload.orders=[]}
      return originalJson(payload);
     })();
    };
    return originalHandler(req,res,next);
   };
  }
  return originalGet.call(this,path,...handlers);
 };
 proto.post=function(path:any,...handlers:any[]){
  if(path==='/api/admin/orders/:id/sent'||path==='/api/admin/orders/:id/cancel')return originalPost.call(this,path,...handlers);
  if(path==='/api/admin/wins/:id/delivered'){
   const auth=handlers[0];
   originalPost.call(this,'/api/admin/orders/:id/sent',auth,async(req:any,res:any)=>{
    const {data:order,error:oErr}=await db.from('rewards_orders').select('id,win_id,status').eq('id',req.params.id).maybeSingle();
    if(oErr)return res.status(500).json({error:oErr.message});if(!order)return res.status(404).json({error:'order_not_found'});if(order.status==='sent')return res.json({ok:true});if(order.status!=='pending')return res.status(409).json({error:'order_not_pending'});
    const now=new Date().toISOString();const {error}=await db.from('rewards_orders').update({status:'sent',sent_at:now}).eq('id',order.id).eq('status','pending');if(error)return res.status(500).json({error:error.message});
    if(order.win_id){const {error:wErr}=await db.from('rewards_wins').update({delivery_status:'received',delivered_at:now}).eq('id',order.win_id);if(wErr)return res.status(500).json({error:wErr.message})}return res.json({ok:true});
   });
   originalPost.call(this,'/api/admin/orders/:id/cancel',auth,async(req:any,res:any)=>{
    const {data:order,error:oErr}=await db.from('rewards_orders').select('id,source_type,win_id,status').eq('id',req.params.id).maybeSingle();
    if(oErr)return res.status(500).json({error:oErr.message});if(!order)return res.status(404).json({error:'order_not_found'});if(order.status==='cancelled')return res.json({ok:true});if(order.status!=='pending')return res.status(409).json({error:'only_pending_orders_can_be_cancelled'});
    const {error}=await db.from('rewards_orders').update({status:'cancelled',sent_at:null}).eq('id',order.id).eq('status','pending');if(error)return res.status(500).json({error:error.message});
    if(order.win_id){const {error:wErr}=await db.from('rewards_wins').update({choice_status:'awaiting_choice',choice_at:null,delivery_status:'pending',delivered_at:null}).eq('id',order.win_id);if(wErr){await db.from('rewards_orders').update({status:'pending'}).eq('id',order.id);return res.status(500).json({error:wErr.message})}}
    return res.json({ok:true,returnedToInventory:true});
   });
  }
  return originalPost.call(this,path,...handlers);
 };
}
