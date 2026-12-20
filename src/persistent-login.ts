import {randomBytes,createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Request,Response,NextFunction} from 'express';
export type LoginSession={twitchUserId:string;login:string;displayName:string;exp:number;deviceSession?:boolean};
export const deviceHash=(token:string)=>createHash('sha256').update(token).digest('hex');
const DAYS=180*86400000;
export function persistentLogin(db:SupabaseClient,appUrl:string,read:(req:Request)=>LoginSession|null,encode:(s:LoginSession)=>string){
 const options={httpOnly:true,secure:appUrl.startsWith('https:'),sameSite:'lax' as const,path:'/'};
 async function create(req:Request,res:Response,s:LoginSession,grant?:(hash:string)=>string){
  const {data:u,error:ue}=await db.from('rewards_users').select('id,banned').eq('twitch_user_id',s.twitchUserId).single();
  if(ue||!u||u.banned)throw Error('persistent_user_unavailable');
  const token=randomBytes(32).toString('base64url'),hash=deviceHash(token);
  const {error}=await db.from('rewards_device_sessions').insert({token_hash:hash,user_id:u.id,...(grant?{twitch_grant:grant(hash)}:{})});if(error)throw Error('persistent_login_unavailable');
  // Rotate this device's old token only after the new one is durable.
  if(/^[\w-]{43}$/.test(req.cookies?.rewards_device||''))await db.from('rewards_device_sessions').delete().eq('token_hash',deviceHash(req.cookies.rewards_device));
  req.cookies.rewards_device=token;res.cookie('rewards_device',token,{...options,maxAge:DAYS});
  const signed=encode({...s,deviceSession:true,exp:Date.now()+7*86400000});req.cookies.rewards_session=signed;
  res.cookie('rewards_session',signed,{...options,maxAge:7*86400000});
 }
 async function middleware(req:Request,res:Response,next:NextFunction){
  // Public assets and webhook traffic do not read or renew account state.
  const protectedPage=/^\/(?:account|workshop|collections|referrals|community|messages|notifications|statistics|level|bonuses|savings|profile|users|games|live|predict|shop|season|upgrader|contracts|admin|bosses|streamer|streamers|clans|black-box|advent|vault|suggestions|app|logout)(?:\/|$)/.test(req.path);
  const protectedApi=/^\/api\/(?:me|admin|users|streamer|partner-live|savings|black-box)(?:\/|$)/.test(req.path)||(/^\/api\/streamer-pilot\/(?:state|connection|apply|start|stop|promo|cancelPromo|connect|obs|seriesStart|seriesStop|drop-catalog)(?:\/|$)/.test(req.path)&&!(req.method==='GET'&&req.path==='/api/streamer-pilot/obs'));
  // Administrative assets are private too; always revalidate persistent sessions.
  const adminSurface=/^\/(?:api\/)?admin(?:\/|\.|$)/i.test(req.path);
  if(!adminSurface&&((!protectedPage&&!protectedApi)||/\.(?:js|css|png|webp|svg|jpg|jpeg|woff2?)$/i.test(req.path)||req.path==='/streamer/obs'))return next();
  const token=req.cookies?.rewards_device;
  try{
   if(token){
    const {data,error}=await db.rpc('rewards_device_resolve',{p_hash:deviceHash(String(token))});
    if(error){if(req.path==='/logout')return next();return res.status(503).set('Cache-Control','no-store').send('Не удалось восстановить вход. Попробуй ещё раз.');}
    if(!data){res.locals.deviceExpired=true;delete req.cookies.rewards_session;res.clearCookie('rewards_session',options);res.clearCookie('rewards_device',options);return next()}
    const signed=encode({...data,exp:Date.now()+7*86400000,deviceSession:true});req.cookies.rewards_session=signed;
    res.locals.deviceHash=deviceHash(String(token));res.locals.deviceActor=data.twitchUserId;
    // Refresh persistent expiry at most once daily using a browser marker.
    if(req.cookies.rewards_device_seen!==new Date().toISOString().slice(0,10)){
     res.cookie('rewards_device',token,{...options,maxAge:Math.max(0,new Date(data.expiresAt).getTime()-Date.now())});
     res.cookie('rewards_device_seen',new Date().toISOString().slice(0,10),{...options,maxAge:86400000});
    }
   }else{
    // Legacy signed sessions remain valid only until their original expiry. Never extend them without OAuth.
    const s=read(req);if(s?.deviceSession){delete req.cookies.rewards_session;res.locals.deviceExpired=true;res.clearCookie('rewards_session',options)}
   }
   next();
  }catch{if(req.path==='/logout')return next();res.status(503).set('Cache-Control','no-store').send('Не удалось сохранить вход. Попробуй ещё раз.');}
 }
 async function end(req:Request,res:Response){
  const token=req.cookies?.rewards_device;
  if(token){const {error}=await db.from('rewards_device_sessions').delete().eq('token_hash',deviceHash(String(token)));if(error)throw Error('logout_failed');}
  for(const name of ['rewards_session','rewards_device','rewards_device_seen'])res.clearCookie(name,options);
 }
 async function logout(req:Request,res:Response){
  try{await end(req,res);res.set('Cache-Control','no-store').redirect('/')}
  catch{res.status(503).send('Не удалось завершить сеанс. Попробуй ещё раз.')}

 }
 return {create,middleware,logout,end};
}
