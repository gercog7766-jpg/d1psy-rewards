import {majorMedals} from './major-medals.js';
import {attachClanProfiles,clanProfileCss} from './clan-profile.js';
import {achievementMedals} from './achievement-medals.js';
import {dropsoProgress} from './dropso-level.js';
import {resolve} from 'node:path';
import {attachProfileStyles} from './profile-customization.js';
import {createTwitchAvatarSync} from './twitch-avatars.js';
import {attachStreamerPartners} from './users-partners.js';
import {communityHtml,socialCss,socialJs} from './social-ui.js';
import {mobileAccountMenu} from './mobile-account-menu.js';
import express from 'express';
import {createClient} from '@supabase/supabase-js';
import {usersHtml,profileHtml,usersJs,presenceJs} from './users-ui.js';
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
const login=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9_]{1,25}$/i.test(v);
export function installUsers(){
 const proto:any=(express as any).application,get=proto.get,listen=proto.listen;let auth:any;
 proto.get=function(route:any,...handlers:any[]){if(route==='/api/me'&&handlers.length>1)auth=handlers[0];return get.call(this,route,...handlers)};
 const response:any=(express as any).response,send=response.send;
 response.send=function(body:any){const path=this.req?.path||'';
  if(typeof body==='string'&&/<html\b/i.test(body)&&body.includes('</head>')&&!/^\/(?:api|obs|pwa\/offline|auth)(?:\/|$)/.test(path)){
   if(!/^\/(?:admin|login-again|streamer\/obs|overlay|widgets?|embed|connect|community\/moderation)(?:\/|$)/i.test(path)&&!body.includes('src="/community-dock.js"'))
    body=body.replace('</head>','<script src="/community-dock.js" defer></script></head>');
   if(path==='/account'&&!body.includes('id="usersLink"'))body=body.replace(/(<a\b[^>]*href="\/contracts"[^>]*>[\s\S]*?<\/a>)/,'$1<a id="usersLink" class="shoplink" href="/users">Пользователи</a>');
   if(path==='/account'&&!body.includes('id="communityLink"'))body=body.replace(/(<a\b[^>]*href="\/users"[^>]*>[\s\S]*?<\/a>)/,'$1<a id="communityLink" class="shoplink" href="/community">Сообщения</a>');
   if(path==='/account'&&!body.includes('id="customizeProfileLink"'))body=body.replace(/(<a\b[^>]*href="\/users"[^>]*>[\s\S]*?<\/a>)/,'$1<a id="customizeProfileLink" class="shoplink" href="/profile/customize">Оформление профиля</a>');
   if(path==='/account'&&!body.includes('mobileAccountMenuScript'))body=body.replace('</head>',mobileAccountMenu+'</head>');
   if(path==='/account')body=body.replace('</head>','<style>'+clanProfileCss+'</style></head>');
   if(path!=='/'&&path!=='/login-again'&&path!=='/streamer/obs'&&!body.includes('id="sitePresenceScript"'))body=body.replace('</head>','<script id="sitePresenceScript" src="/site-presence.js" '+(this.locals?.deviceHash?'data-session="active" ':'')+'defer></script></head>');
  }return send.call(this,body);
 };
 proto.listen=function(...args:any[]){const app:any=this;if(!app.locals.__users&&auth){app.locals.__users=true;
  const db=createClient(process.env.SUPABASE_URL||'https://ssqjogdcynmjjgtxknng.supabase.co',process.env.SUPABASE_SECRET_KEY||'not-configured',{auth:{persistSession:false}});
  const syncAvatars=createTwitchAvatarSync(db);void syncAvatars();const avatarTimer=setInterval(()=>{void syncAvatars()},5*60*1000);avatarTimer.unref();
  function origin(req:any,res:any,next:any){const expected=new URL(process.env.APP_URL||'http://localhost:'+String(process.env.PORT||10000)).origin;if(req.get('sec-fetch-site')==='cross-site'||(req.get('origin')&&req.get('origin')!==expected))return res.sendStatus(403);if(!req.is('application/json'))return res.sendStatus(415);next()}
  async function user(res:any){const{data,error}=await db.from('rewards_users').select('id').eq('twitch_user_id',res.locals.session.twitchUserId).single();if(error||!data){res.status(503).json({error:'users_unavailable'});return null}return data.id}
  async function rpc(res:any,name:string,params:any){if(name==='rewards_users_directory'||name==='rewards_user_profile')void syncAvatars();let {data,error}=await db.rpc(name,name==='rewards_users_directory'?{...params,p_page:Math.floor((params.p_page-1)*25/24)+1}:params);
   if(name==='rewards_users_directory'&&!error&&data){
    // The existing database RPC returns 24 users per page. Repage to 25
    // before enriching profiles so the five-column directory has complete rows.
    const total=Number(data.total)||0,pages=Math.max(1,Math.ceil(total/25)),requested=Math.min(params.p_page,pages);
    const offset=(requested-1)*25,first=Math.floor(offset/24)+1,skip=offset%24;
    if(first!==Math.floor((params.p_page-1)*25/24)+1){const result=await db.rpc(name,{...params,p_page:first});data=result.data;error=result.error;}
    if(!error&&data){
     const rows=[...data.users];const needed=Math.min(25,Math.max(0,total-offset));
     for(let next=first+1;rows.length<skip+needed;next++){
      const result=await db.rpc(name,{...params,p_page:next});
      if(result.error){error=result.error;break;}
      if(!result.data?.users?.length||Number(result.data.page)!==next)break;
      rows.push(...result.data.users);
     }
     data={...data,users:rows.slice(skip,skip+needed),page:requested,pages};
    }
   }
   res.set('Cache-Control','no-store');if(error){const reason=['profile_not_found','user_unavailable','device_required','invalid_request','self_action','contact_blocked','gift_daily_limit','insufficient_coins','request_conflict','message_rate_limit','contact_unavailable','requests_limit','request_not_found','invalid_action','friend_request_limit'].find(x=>error.message.includes(x));if(!reason)console.error('users_rpc_failed',name,error.code);return res.status(reason==='profile_not_found'?404:reason?409:503).json({error:reason||'users_unavailable'})}if(name==='rewards_users_directory'||name==='rewards_user_profile'){try{await attachStreamerPartners(db,name==='rewards_users_directory'?data.users:[data]);await attachProfileStyles(db,name==='rewards_users_directory'?data.users:[data],res.locals.session.twitchUserId)}catch{ return res.status(503).json({error:'users_unavailable'})}}if(name==='rewards_user_profile'){
   const {data:target,error:levelError}=await db.from('rewards_users').select('id,xp_total').eq('twitch_login',data.login).single();
   if(levelError||!target)return res.status(503).json({error:'users_unavailable'});
   const progress=dropsoProgress(target.xp_total);
   data.levelProgress={xp:progress.xp,level:progress.level,levelXp:progress.levelXp,nextXp:progress.nextXp};data.levelRank=progress.rank;
   if(!data.isPrivate || data.isSelf){
    try{const t=await db.rpc('rewards_premium_trophy_public',{p_viewer:params.p_viewer,p_user:target.id});if(!t.error&&Array.isArray(t.data))data.trophies=t.data}catch{/* staged deployment */}
    const {data:entry}=await db.from('rewards_major_pickem_entries').select('medal').eq('user_id',target.id).maybeSingle();
    if(entry?.medal && majorMedals[entry.medal])data.majorMedal=majorMedals[entry.medal];
    // The permanent purchase receipt is the entitlement, including all previous buyers.
    const {data:adventPurchase}=await db.from('rewards_advent_purchases').select('user_id').eq('user_id',target.id).maybeSingle();
    if(adventPurchase?.user_id===target.id)data.adventPurchaseMedal=true;
    try{const {data:rows}=await db.from('rewards_level_v2_claims').select('level,equipped').eq('user_id',target.id);if(rows)data.levelDecorations=rows.filter(x=>x.equipped||x.level===100).map(x=>x.level)}catch{}
    try{const {data:p}=await db.from('rewards_live_achievement_progress').select('messages,seconds,bosses').eq('user_id',target.id).maybeSingle();if(p)data.achievementMedals=achievementMedals(p)}catch{/* Keep profile available before migration. */}
   }
  }if(name==='rewards_users_directory'||name==='rewards_user_profile'){try{await attachClanProfiles(db,name==='rewards_users_directory'?data.users:[data],res.locals.session.login)}catch{/* Keep profiles available if clan metadata is temporarily unavailable. */}}res.json(data)}
  function page(req:any,res:any){if(req.query.page!==undefined&&(!/^\d{1,6}$/.test(String(req.query.page))||Number(req.query.page)<1)){res.status(400).json({error:'invalid_page'});return null}return Number(req.query.page)||1}
  app.use('/api/me/social',(_req:any,res:any,next:any)=>{res.set('Cache-Control','no-store');next()});
  async function skinGift(q:any,r:any,send:boolean){
   r.set('Cache-Control','no-store');
   if(!login(q.params.login))return r.sendStatus(404);
   const b=q.body;
   if(send&&(!b||Object.keys(b).length!==2||!uuid(b.winId)||!uuid(b.requestId)))return r.status(400).json({error:'invalid_request'});
   const {data,error}=await db.rpc('rewards_skin_gift',{
    p_actor:r.locals.session.twitchUserId,p_login:q.params.login,p_win:send?b.winId:null,p_request:send?b.requestId:null
   });
   if(error){
    const known=['skin_gift_limit','skin_unavailable','request_conflict','contact_unavailable','user_unavailable','self_action'];
    const reason=known.find(code=>error.message===code);
    return r.status(reason?409:503).json({error:reason||'unavailable'});
   }
   return r.json(data);
  }
  app.get('/api/me/skin-gifts/:login',auth,(q:any,r:any)=>skinGift(q,r,false));
  app.post('/api/me/skin-gifts/:login',auth,origin,(q:any,r:any)=>skinGift(q,r,true));
  app.get('/community',auth,(_req:any,res:any)=>res.set('Cache-Control','no-store').send(communityHtml.replace('<body class="messenger-page">','<body class="messenger-page" data-account="'+String(res.locals.session.twitchUserId).replace(/[^a-zA-Z0-9_]/g,'')+'">')));
  app.get('/social.css',(_req:any,res:any)=>res.type('text/css').send(socialCss));
  app.get('/social.js',(_req:any,res:any)=>res.type('application/javascript').set('Cache-Control','no-cache').send(socialJs));
  app.get('/api/me/social/',auth,async(req:any,res:any)=>{const p=page(req,res);if(!p)return;const id=await user(res);if(id)await rpc(res,'rewards_social_hub',{p_user:id,p_page:p})});
  app.get('/api/me/social/summary',auth,async(_req:any,res:any)=>{const id=await user(res);if(id)await rpc(res,'rewards_social_summary',{p_user:id})});
  app.get('/api/me/social/profile/:login',auth,async(req:any,res:any)=>{if(!login(req.params.login))return res.sendStatus(404);if(String(res.locals.session.login).toLowerCase()===req.params.login.toLowerCase())return res.json({isSelf:true});const id=await user(res);if(id)await rpc(res,'rewards_social_profile',{p_user:id,p_login:req.params.login})});
  app.get('/api/me/social/thread/:login',auth,async(req:any,res:any)=>{if(!login(req.params.login))return res.sendStatus(404);const before=req.query.before;if(before!==undefined&&(!/^\d{1,15}$/.test(String(before))||Number(before)<1))return res.sendStatus(400);const id=await user(res);if(id)await rpc(res,'rewards_social_thread',{p_user:id,p_login:req.params.login,p_before:before?Number(before):null})});
  for(const action of ['friend','message','read','gift'])app.post('/api/me/social/'+action+'/:login',auth,origin,async(req:any,res:any)=>{
   if(!login(req.params.login))return res.sendStatus(404);const b=req.body||{};let params:any;
   if(action==='friend'&&['request','accept','remove','decline','block','unblock'].includes(b.action)&&Object.keys(b).every(k=>k==='action'))params={p_action:b.action};
   if(action==='message'&&typeof b.text==='string'&&b.text.trim().length>=1&&Array.from(b.text).length<=500&&uuid(b.requestId)&&Object.keys(b).every(k=>['text','requestId'].includes(k)))params={p_body:b.text,p_request:b.requestId};
   if(action==='gift'&&Number.isInteger(b.amount)&&b.amount>=1&&b.amount<=200&&uuid(b.requestId)&&Object.keys(b).every(k=>['amount','requestId'].includes(k)))params={p_amount:b.amount,p_request:b.requestId};
   if(action==='read'&&Number.isSafeInteger(b.through)&&b.through>0&&Object.keys(b).every(k=>k==='through'))params={p_through:Number(b.through)};
   if(!params)return res.status(400).json({error:'invalid_request'});const id=await user(res);if(!id)return;
   if(action==='gift'&&b.amount>20){const tier=await db.rpc('rewards_stars_gift_tier',{p_user:id});const cap=tier.data==='plus'?200:tier.data==='lite'?100:20;if(b.amount>cap)return res.status(400).json({error:'invalid_request'});}
   await rpc(res,({friend:'rewards_friend_action',message:'rewards_send_message',read:'rewards_social_read',gift:'rewards_send_coin_gift'} as any)[action],{p_user:id,p_login:req.params.login,...params});
  });
  app.get('/users',auth,(_req:any,res:any)=>res.set('Cache-Control','no-store').send(usersHtml));
  app.get('/users/:login',auth,(req:any,res:any)=>{if(!login(req.params.login))return res.sendStatus(404);res.set('Cache-Control','no-store').send(profileHtml)});
  app.get('/users.js',(_req:any,res:any)=>res.type('application/javascript').set('Cache-Control','no-cache').send(usersJs));
  app.get('/clans/medals/syndicate-owner.webp',(_req:any,res:any)=>res.sendFile(resolve('assets','advent','syndicate-owner.webp'),{maxAge:'1d'}));
  app.get('/site-presence.js',(_req:any,res:any)=>res.type('application/javascript').set('Cache-Control','no-cache').send(presenceJs));
  app.get('/api/users',auth,async(req:any,res:any)=>{const p=page(req,res);if(!p)return;if(req.query.q!==undefined&&(typeof req.query.q!=='string'||req.query.q.length>60))return res.status(400).json({error:'invalid_query'});const id=await user(res);if(id)await rpc(res,'rewards_users_directory',{p_viewer:id,p_query:req.query.q||'',p_page:p})});
  app.get('/api/users/:login',auth,async(req:any,res:any)=>{if(!login(req.params.login))return res.sendStatus(404);const p=page(req,res);if(!p)return;const id=await user(res);if(id)await rpc(res,'rewards_user_profile',{p_viewer:id,p_login:req.params.login,p_page:p})});
  app.post('/api/me/profile-privacy',auth,origin,async(req:any,res:any)=>{if(typeof req.body?.isPrivate!=='boolean')return res.status(400).json({error:'invalid_request'});const id=await user(res);if(id)await rpc(res,'rewards_profile_privacy',{p_user:id,p_private:req.body.isPrivate})});
  app.post('/api/me/site-presence',auth,origin,async(req:any,res:any)=>{if(!uuid(req.body?.tabId)||typeof req.body?.online!=='boolean')return res.status(400).json({error:'invalid_request'});const id=await user(res);if(id)await rpc(res,'rewards_site_heartbeat',{p_user:id,p_device:res.locals.deviceHash||'',p_tab:req.body.tabId,p_online:req.body.online})});
 }return listen.apply(this,args)};
}
