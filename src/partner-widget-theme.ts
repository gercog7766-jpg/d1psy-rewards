import type {Express,RequestHandler} from 'express';
import {partnerWidgetEditorHtml} from './partner-widget-editor.js';

export const widgetThemeDefaults={accent:'#8b5cf6',accent2:'#ec4899',background:'#160c23',text:'#ffffff',angle:-2.5,opacity:96};
export type WidgetTheme=typeof widgetThemeDefaults;
export function validWidgetTheme(v:any):v is WidgetTheme{
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===6&&
 ['accent','accent2','background','text'].every(k=>typeof v[k]==='string'&&/^#[a-f0-9]{6}$/i.test(v[k]))&&
 Number.isFinite(v.angle)&&v.angle>=-15&&v.angle<=15&&Number.isInteger(v.opacity)&&v.opacity>=0&&v.opacity<=100;
}
const isId=(v:any):v is string=>typeof v==='string'&&/^\d{1,30}$/.test(v);
const isLogin=(v:any):v is string=>typeof v==='string'&&/^[a-z0-9_]{1,25}$/.test(v);
const isKind=(v:any):v is 'drops'|'connect'=>v==='drops'||v==='connect';

// Explicit public allow-list: the active prize is never returned, even if a future RPC adds fields.
export function publicPartnerDropState(data:any){
 if(!data||typeof data.channel!=='string')return null;
 const r=data.round,l=data.latest;
 return {channel:data.channel,testOnly:data.testOnly,serverNow:data.serverNow,enabled:data.enabled,series:data.series,
 round:r?{id:r.id,mode:r.mode,seconds:r.seconds,threshold:r.threshold,message_count:r.message_count,started_at:r.started_at}:null,
 latest:l&&typeof l.winner==='string'&&l.winner?{id:l.id,winner:l.winner,prize:l.prize,image:l.image,at:l.at}:null};
}
export function installPartnerWidgetThemes(app:Express,db:any,user:RequestHandler,expectedOrigin:string,primaryId:string){
 const noStore:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private,no-store');n()};
 const guard:RequestHandler=(q,r,n)=>{if(q.get('sec-fetch-site')==='cross-site'||(q.get('origin')&&q.get('origin')!==expectedOrigin))return void r.sendStatus(403);if(!q.is('application/json'))return void r.sendStatus(415);n()};
 const partner:RequestHandler=async(_q,r,n)=>{try{
  const actor=r.locals.session?.twitchUserId;
  if(!isId(actor))return void r.sendStatus(403);
  if(actor===primaryId){r.locals.widgetPartner={id:actor,login:'preview',demoOnly:true};return n()}
  const {data,error}=await db.from('rewards_streamer_live_profiles').select('broadcaster_id,login').eq('broadcaster_id',actor).eq('status','approved').maybeSingle();
  if(error)return void r.sendStatus(503);
  if(!data||!isLogin(data.login))return void r.sendStatus(403);
  r.locals.widgetPartner={id:actor,login:data.login};n();
 }catch{return void r.sendStatus(503)}};
 app.get('/streamer/widgets',noStore,user,partner,(_q,r)=>r.send(partnerWidgetEditorHtml(r.locals.widgetPartner)));
 app.get('/api/streamer/widgets',noStore,user,partner,async(_q,r)=>{try{
  if(r.locals.widgetPartner.demoOnly)return void r.json({drops:null,connect:null});
  const {data,error}=await db.from('rewards_partner_widget_themes').select('kind,theme').eq('broadcaster_id',r.locals.widgetPartner.id);
  if(error)throw error;
  const themes:{drops:WidgetTheme|null,connect:WidgetTheme|null}={drops:null,connect:null};
  for(const row of data||[]){const kind:unknown=row.kind;const theme:unknown=row.theme;if(isKind(kind)&&validWidgetTheme(theme))themes[kind]=theme;}
  r.json(themes);
 }catch{return void r.sendStatus(503)}});
 app.post('/api/streamer/widgets',noStore,user,partner,guard,async(q,r)=>{try{
  if(r.locals.widgetPartner.demoOnly)return void r.status(403).json({error:'owner_preview_only'});
  const b=q.body;
  if(!b||Array.isArray(b)||Object.keys(b).length!==2||(!isKind(b.kind)&&b.kind!=='both')||!(b.theme===null||validWidgetTheme(b.theme)))return void r.sendStatus(400);
  const actor=r.locals.widgetPartner.id,kinds=b.kind==='both'?['drops','connect']:[b.kind];
  const result=b.theme===null
    ?await db.from('rewards_partner_widget_themes').delete().eq('broadcaster_id',actor).in('kind',kinds)
    :await db.from('rewards_partner_widget_themes').upsert(kinds.map(kind=>({broadcaster_id:actor,kind,theme:b.theme,updated_at:new Date().toISOString()})),{onConflict:'broadcaster_id,kind'});
  if(result.error)throw result.error;r.json({ok:true});
 }catch{return void r.sendStatus(503)}});
 // Only appearance is public. Recheck approval on every request; no keys, user settings or rewards are returned.
 app.get('/api/public/partner-widget-theme',async(q,r)=>{r.set('Cache-Control','no-store');try{
  const kind=q.query.kind,channel=q.query.channel;
  if(!isKind(kind)||(kind==='drops'?!isLogin(channel):!isId(channel)))return void r.sendStatus(400);
  const {data:profile,error}=await db.from('rewards_streamer_live_profiles').select('broadcaster_id').eq(kind==='drops'?'login':'broadcaster_id',channel).eq('status','approved').maybeSingle();
  if(error)throw error;
  if(!profile||profile.broadcaster_id===primaryId)return void r.json({theme:null});
  const result=await db.from('rewards_partner_widget_themes').select('theme').eq('broadcaster_id',profile.broadcaster_id).eq('kind',kind).maybeSingle();
  if(result.error)throw result.error;r.json({theme:validWidgetTheme(result.data?.theme)?result.data.theme:null});
 }catch{return void r.sendStatus(503)}});
}
