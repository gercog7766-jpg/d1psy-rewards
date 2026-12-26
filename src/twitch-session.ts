import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';

export const viewerScopes='user:read:chat user:bot channel:bot';
export const presenceScope='moderator:read:chatters';
export const subscriptionScope='channel:read:subscriptions';
export const streamerScopes=viewerScopes+' '+presenceScope+' channel:manage:redemptions';
export const streamerSubscriptionScopes=streamerScopes+' '+subscriptionScope;
export function subscriptionGrantMatches(expectedActor:string|undefined,actor:string,partner:boolean,scopes:unknown){
 return !!expectedActor&&expectedActor===actor&&partner&&Array.isArray(scopes)&&scopes.includes(subscriptionScope)&&hasScopes(scopes,true);
}
export class Reconnect extends Error {}
type Tokens={access:string;refresh:string;expires:number};
const channels='rewards_partner_twitch_channels', devices='rewards_device_sessions';
export function hasScopes(scopes:unknown,partner:boolean){
 return Array.isArray(scopes)&&(partner?streamerScopes:viewerScopes).split(' ').every(s=>scopes.includes(s));
}
export function twitchSession(db:any,o:{clientId:string;clientSecret:string;key:string}){
 const key=createHash('sha256').update('dropso-partner-twitch-rewards:'+o.key).digest();
 function encrypt(a:string,t:Tokens){if(!key)throw Error('not_configured');const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(a));const body=Buffer.concat([c.update(JSON.stringify(t),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')}
 function decrypt(a:string,s:string){if(!key)throw Error('not_configured');const b=Buffer.from(s,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAAD(Buffer.from(a));d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')) as Tokens}
 const verified=new Map<string,number>(), jobs=new Map<string,Promise<Tokens>>();
 const revoked=new Set<string>();
 function remember(id:string){
  if(verified.size>=20000)verified.delete(verified.keys().next().value!);
  verified.set(id,Date.now()+60000);
 }
 function parse(j:any,partner:boolean):Tokens{
  if(!j?.access_token||!j.refresh_token||!(Number(j.expires_in)>0))throw Error('twitch_response_invalid');
  if(!hasScopes(j.scope,partner))throw new Reconnect();
  return {access:j.access_token,refresh:j.refresh_token,expires:Date.now()+Number(j.expires_in)*1000};
 }
 async function refresh(t:Tokens,partner:boolean){
  const res=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:o.clientId,client_secret:o.clientSecret,grant_type:'refresh_token',refresh_token:t.refresh}),signal:AbortSignal.timeout(8000)});
  const data:any=await res.json();
  if(!res.ok){
   if([400,401].includes(res.status)&&/invalid refresh token|invalid_grant/i.test(String(data.message)+' '+String(data.error)))throw new Reconnect();
   throw Error('twitch_temporarily_unavailable');
  }
  return parse(data,partner);
 }
 async function validate(t:Tokens,a:string,partner:boolean){
  const r=await fetch('https://id.twitch.tv/oauth2/validate',{headers:{Authorization:'OAuth '+t.access},signal:AbortSignal.timeout(8000)});
  if(r.status===401)return false;
  if(!r.ok)throw Error('twitch_temporarily_unavailable');
  const j:any=await r.json();
  if(!j?.user_id||!j.client_id||!Array.isArray(j.scopes))throw Error('twitch_response_invalid');
  if(j.client_id!==o.clientId||j.user_id!==a||!hasScopes(j.scopes,partner))throw new Reconnect();
  return true;
 }
 async function single(id:string,fn:()=>Promise<Tokens>){
  const running=jobs.get(id);if(running)return running;
  const job=fn().finally(()=>jobs.delete(id));jobs.set(id,job);return job;
 }
 async function login(a:string,j:any,partner:boolean){
  const t=parse(j,partner);
  if(!await validate(t,a,partner))throw new Reconnect();
  if(partner){
   const {error}=await db.from(channels).upsert({broadcaster:a,ciphertext:encrypt(a,t),updated_at:new Date().toISOString()},{onConflict:'broadcaster'});
   if(error)throw Error('channel_unavailable');
   revoked.delete(a);remember('p:'+a);
  }
  return (hash:string)=>partner?'partner':encrypt('device:'+a+':'+hash,t);
 }
 async function check(a:string,hash:string,partner:boolean,old?:string,force=false):Promise<Tokens>{
  const id=partner?'p:'+a:'d:'+hash;
  if(partner&&revoked.has(a))throw new Reconnect();
  const result=await single(id,async()=>{
   const table=partner?channels:devices,field=partner?'ciphertext':'twitch_grant',col=partner?'broadcaster':'token_hash',value=partner?a:hash;
   const {data,error}=await db.from(table).select(field).eq(col,value).maybeSingle();
   if(error)throw Error('session_unavailable');
   const raw=data?.[field];if(!raw)throw new Reconnect();
   if(!partner&&raw==='partner'){
    if(partners.size>=20000)partners.delete(partners.keys().next().value!);
    partners.add(hash);return check(a,hash,true,undefined,force);
   }
   const aad=partner?a:'device:'+a+':'+hash;
   let t=decrypt(aad,raw);
   try{
    if(t.access===old||t.expires<Date.now()+30000||((force||(verified.get(id)||0)<=Date.now())&&!await validate(t,a,partner))){
     t=await refresh(t,partner);
     if(!await validate(t,a,partner))throw new Reconnect();
     const write=await db.from(table).update({[field]:encrypt(aad,t)}).eq(col,value).eq(field,raw).select(col);
     if(write.error||!write.data?.length)throw Error('session_changed');
    }
    if(force||!verified.has(id)||(verified.get(id)||0)<=Date.now()||old)remember(id);return t;
   }catch(e){
    if(partner&&e instanceof Reconnect){
     const latest=await db.from(table).select(field).eq(col,value).maybeSingle();
     if(latest.error||latest.data?.[field]!==raw)throw Error('session_changed');
     revoked.add(a);
    }
    throw e;
   }
  });
  if(old&&result.access===old&&!force){
   if(!jobs.has(id))return check(a,hash,partner,old,true);
   throw Error('refresh_busy');
  }
  return result;
 }
 const partners=new Set<string>();
 async function verify(a:string,hash:string,force=false){
  const id='d:'+hash;
  if(partners.has(hash)&&revoked.has(a))throw new Reconnect();
  if(!force&&(verified.get(id)||0)>Date.now())return;
  await check(a,hash,false,undefined,force);
  remember(id);
 }
 return {login,verify,tokens:(a:string,old?:string)=>check(a,'',true,old),
  async denied(a:string,access:string){
   const current=await db.from(channels).select('ciphertext').eq('broadcaster',a).maybeSingle();
   if(!current.error&&current.data?.ciphertext&&decrypt(a,current.data.ciphertext).access===access){
    revoked.add(a);throw new Reconnect();
   }
   throw Error('session_changed');
  }};
}
