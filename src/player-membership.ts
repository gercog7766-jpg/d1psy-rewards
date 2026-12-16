import type {Express,RequestHandler} from 'express';
import {withPassOfferClock} from './premium-pass-offer.js';
import {membershipPageHtml,membershipPageJs} from './membership-page.js';

// Pre-launch storefront. Its only actions navigate to sections on this page.
export function playerMembershipPreview(){
 const intro='<section class="membership-current"><div class="current-copy"><p class="membership-kicker">DROPSO PREMIUM</p><h2>Доступ по ручной выдаче</h2><p>Сравни преимущества. Покупки закрыты, действующие права сохраняются.</p></div></section>';
 return membershipPageHtml
  .replace(/<nav class="membership-nav">[\s\S]*?<\/nav>/,'<nav class="membership-nav"><a href="#benefits">Сравнение</a><a href="#profiles">Примеры профилей</a></nav>')
  .replace(/<div class="membership-header-actions">[\s\S]*?<\/div>/,'')
  .replace(/<section class="membership-current"[\s\S]*?<\/section>/,intro)
  .replace(/<p class="member-closed">[\s\S]*?<\/p>/,'')
  .replace(/<button type="button" id="cta-free"[^>]*>[^<]*<\/button>/,'<span class="membership-cta" style="text-align:center">Базовый тариф</span>')
  .replace(/<button type="button" id="cta-(lite|plus)"[^>]*>[^<]*<\/button>/g,'<a href="#benefits" class="membership-cta" style="text-align:center">Сравнить преимущества</a>')
  .replace('<h2>Сравнение возможностей','<h2 id="benefits">Сравнение возможностей')
  .replace('<h2>Примеры профиля','<h2 id="profiles">Примеры профиля')
  .replace(/<dialog[\s\S]*?<\/dialog>/,'')
  .replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
}
export function installPlayerMembershipPreview(app:Express,admin:RequestHandler){
 const html=playerMembershipPreview();
 app.get('/admin/monetization/player-preview',admin,(_req,res)=>{
  res.set('Cache-Control','private, no-store').type('html').send(html);
 });
}

export const playerMembershipHtml=membershipPageHtml
  .replace(/<nav class="membership-nav">[\s\S]*?<\/nav>/,'<nav class="membership-nav"><a href="/account">Мой профиль</a><a href="/shop">Магазин</a></nav>')
  .replace(/<div class="membership-header-actions">[\s\S]*?<\/div>/,'')
  .replace(/<p class="member-closed">[\s\S]*?<\/p>/,'')
  .replace('/api/admin/monetization/membership-page-script','/membership/script');
export const playerMembershipScript=membershipPageJs.replace("fetch('/api/admin/monetization/stars',{cache:'no-store'})","fetch('/membership/state',{cache:'no-store'}).then(async r=>({ok:r.ok,json:async()=>(await r.json()).stars}))");
export function installPlayerMembership(app:Express,user:RequestHandler,db:any){
 const noStore:RequestHandler=(_req,res,next)=>{res.set('Cache-Control','private,no-store');next()};
 app.get('/membership',noStore,user,(_req,res)=>res.type('html').send(withPassOfferClock(playerMembershipHtml)));
 app.get('/membership/script',noStore,user,(_req,res)=>res.type('application/javascript').send(playerMembershipScript));
 app.get('/membership/state',noStore,user,async(_req,res)=>{
  try{
   const actor=String(res.locals.session.twitchUserId);
   const [draft,rights,account,control]=await Promise.all([
    db.from('rewards_monetization_draft').select('config').eq('id',true).single(),
    db.rpc('rewards_stars_entitlements',{p_actor:actor}),
    db.from('rewards_users').select('id,banned').eq('twitch_user_id',actor).maybeSingle(),
    db.from('rewards_stars_pilot_control').select('enabled,fulfillment_ready,support_url').eq('id',true).single()
   ]);
   if([draft,rights,account,control].some(row=>row.error))throw Error();
   if(!account.data||account.data.banned)return void res.sendStatus(403);
   const link=await db.from('rewards_bonus_telegram_links').select('telegram_id').eq('user_id',account.data.id).maybeSingle();
   if(link.error)throw Error();
   const config=Object.fromEntries(['lite','plus'].map(k=>{
    const p=draft.data.config[k];if(!Number.isSafeInteger(p.stars)||p.stars<1)throw Error();
    return [k,{stars:p.stars,visibility:'hidden'}];
   }));
   const botUsername=(process.env.BONUS_TELEGRAM_BOT_USERNAME||'').replace(/^@/,'');
   res.json({config,stars:{linked:!!link.data?.telegram_id,entitlements:{tier:rights.data.tier,expiresAt:rights.data.expiresAt},control:{...control.data,enabled:false},botUsername:null,relayConfigured:false}});
  }catch{res.status(503).json({error:'membership_unavailable'})}
 });
}
