import type {Express,RequestHandler} from 'express';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {twitchAvatarFields} from './twitch-avatars.js';
import {avatarHatScript,avatarHatCss} from './premium-avatar-hats-ui.js';

export const avatarHatNames=['santa','antlers','elf'] as const;
type Hat=typeof avatarHatNames[number];
export const validAvatarHat=(value:unknown):value is Hat=>typeof value==='string'&&(avatarHatNames as readonly string[]).includes(value);
const loginOf=(value:unknown)=>typeof value==='string'&&/^[a-zA-Z0-9_]{1,25}$/.test(value)?value.toLowerCase():'';
const avatarOf=(value:unknown)=>twitchAvatarFields(value).twitch_avatar_url||'';
const artPath=(hat:Hat)=>resolve('assets','avatars','hats',hat+'.webp');
const art=new Map<Hat,Promise<string>>();
function hatData(hat:Hat){
 let entry=art.get(hat);
 if(!entry){entry=readFile(artPath(hat)).then(b=>'data:image/webp;base64,'+b.toString('base64')).catch(e=>{art.delete(hat);throw e});art.set(hat,entry)}
 return entry;
}
const escapeXml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
// Each original WebP has different transparent padding. Position the visible
// brim, not the transparent canvas, relative to the 128x128 face.
export const hatPlacement:Record<Hat,[number,number,number,number]>={
 santa:[11,-24,110,110],antlers:[-1,-5,130,86.67],elf:[0,-25,118,118]
};
export function composedAvatar(photo:string,initials:string,hat:Hat|null,decoration:string=''){
 const face=photo?'<image href="'+photo+'" width="128" height="128" preserveAspectRatio="xMidYMid slice"/>':'<rect width="128" height="128" fill="#573479"/><text x="64" y="82" text-anchor="middle" fill="#f3e5ff" font-family="sans-serif" font-size="44" font-weight="700">'+escapeXml(initials)+'</text>';
 const layer=hat&&decoration?'<image href="'+decoration+'" x="'+hatPlacement[hat][0]+'" y="'+hatPlacement[hat][1]+'" width="'+hatPlacement[hat][2]+'" height="'+hatPlacement[hat][3]+'"/>':'';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">'+face+layer+'</svg>';
}
// Cache only the underlying Twitch photo, never an effective entitlement.
const photos=new Map<string,{until:number,promise:Promise<string>}>();
async function photoData(url:string):Promise<string>{
 if(!url)return '';
 const existing=photos.get(url);if(existing&&existing.until>Date.now())return existing.promise;
 if(photos.size>=120)photos.delete(photos.keys().next().value!);
 const promise=(async()=>{
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(3500),headers:{Accept:'image/png,image/jpeg,image/webp,image/gif'}});
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!response.ok||!['image/png','image/jpeg','image/webp','image/gif'].includes(mime)||!response.body||Number(response.headers.get('content-length'))>1024*1024)throw Error('avatar_photo_unavailable');
  const chunks:Buffer[]=[];let total=0;const reader=response.body.getReader();
  try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>1024*1024){await reader.cancel();throw Error('avatar_photo_size')}chunks.push(Buffer.from(value))}}finally{reader.releaseLock()}
  return 'data:'+mime+';base64,'+Buffer.concat(chunks).toString('base64');
 })().catch(e=>{photos.delete(url);throw e});
 photos.set(url,{until:Date.now()+300000,promise});
 return promise;
}
export function installPremiumAvatarHats(app:Express,db:any,user:RequestHandler,expectedOrigin:string){
 const privateGet:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');n()};
 const sameOrigin:RequestHandler=(q,r,n)=>{if(q.get('origin')!==expectedOrigin||q.get('sec-fetch-site')==='cross-site')return void r.status(403).json({error:'invalid_origin'});if(!q.is('application/json'))return void r.sendStatus(415);n()};
 // All real HTML pages, including late-installed hotfix routes, share this enhancement.
 app.use((q,r,next)=>{const send=r.send;r.send=function(body:any){
  if(typeof body==='string'&&!q.path.startsWith('/api/')&&/(?:<!doctype html|<html(?:\s|>))/i.test(body)&&!body.includes('id="dropsoAvatarHatScript"')){
   const tags='<link rel="stylesheet" href="/avatar-hats/style.css"><script id="dropsoAvatarHatScript" src="/avatar-hats/client.js" defer></script>';
   if(/<\/head>/i.test(body))body=body.replace(/<\/head>/i,()=>tags+'</head>');
   else if(/<\/body>/i.test(body))body=body.replace(/<\/body>/i,()=>tags+'</body>');
   else if(/<\/html>/i.test(body))body=body.replace(/<\/html>/i,()=>tags+'</html>');
   else body+=tags;
  }return send.call(this,body);
 };next()});
 app.get('/avatar-hats/client.js',(_q,r)=>r.set('Cache-Control','no-cache').type('application/javascript').send(avatarHatScript));
 app.get('/avatar-hats/style.css',(_q,r)=>r.set('Cache-Control','no-cache').type('text/css').send(avatarHatCss));
 app.get('/avatar-hats/art/:hat',(q,r)=>{if(!validAvatarHat(q.params.hat))return void r.sendStatus(404);r.set('Cache-Control','public, max-age=86400').sendFile(artPath(q.params.hat))});
 const state=async(r:any,action:string,hat:Hat|null)=>{
  try{const {data,error}=await db.rpc('rewards_premium_avatar_hat',{p_actor:String(r.locals.session.twitchUserId),p_action:action,p_hat:hat});
   if(error){const msg=String(error.message||'');return void r.status(/premium_required|user_required/.test(msg)?403:/invalid_hat|invalid_request/.test(msg)?400:503).json({error:/premium_required/.test(msg)?'premium_required':'avatar_hat_unavailable'})}
   r.json(data);
  }catch{r.status(503).json({error:'avatar_hat_unavailable'})}
 };
 app.get('/api/me/avatar-hat',privateGet,user,(_q,r)=>void state(r,'state',null));
 app.post('/api/me/avatar-hat',privateGet,user,sameOrigin,(q,r)=>{
  if(!q.body||Object.keys(q.body).length!==1||!Object.hasOwn(q.body,'hat')||(q.body.hat!==null&&!validAvatarHat(q.body.hat)))return void r.status(400).json({error:'invalid_hat'});
  void state(r,'save',q.body.hat);
 });
 app.post('/api/avatar-hats/matches',privateGet,sameOrigin,async(q,r)=>{
  const urls=q.body?.urls,logins=q.body?.logins;
  if(!Array.isArray(urls)||!Array.isArray(logins)||urls.length>80||logins.length>80||urls.some((v:unknown)=>typeof v!=='string'||v.length>512||!avatarOf(v))||logins.some((v:unknown)=>!loginOf(v)))return void r.status(400).json({error:'invalid_request'});
  try{const {data,error}=await db.rpc('rewards_premium_avatar_matches',{p_urls:[...new Set(urls.map(avatarOf))],p_logins:[...new Set(logins.map(loginOf))]});if(error)throw error;r.json(Array.isArray(data)?data:[])}catch{r.status(503).json({error:'avatar_hat_unavailable'})}
 });
 app.get('/avatar-hats/face/:login',privateGet,async(q,r)=>{
  const login=loginOf(q.params.login);if(!login)return void r.sendStatus(404);
  try{
   const {data,error}=await db.rpc('rewards_premium_avatar_render',{p_login:login});if(error||!data)return void r.sendStatus(error?503:404);
   const raw=avatarOf(data.avatar),hat=validAvatarHat(data.hat)?data.hat:null;
   if(!hat&&raw)return void r.redirect(raw);
   let photo='';try{photo=await photoData(raw)}catch{if(raw)return void r.redirect(raw)}
   const initials=Array.from(String(data.name||login)).slice(0,2).join('').toUpperCase();
   r.set({'Content-Security-Policy':"default-src 'none'; img-src data:; sandbox",'X-Content-Type-Options':'nosniff'}).type('image/svg+xml').send(composedAvatar(photo,initials,hat,hat?await hatData(hat):''));
  }catch{r.sendStatus(503)}
 });
}
