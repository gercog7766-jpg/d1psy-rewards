import type {Express,RequestHandler,Response} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {z} from 'zod';
import {deleteTwitchReward,confirmedMissingReward} from './twitch-reward-delete.js';
import {partnerTwitchRewardHtml,partnerTwitchRewardJs} from './partner-twitch-reward-ui.js';
const page='/streamer/twitch-rewards',base='/api/streamer/twitch-rewards',callback='/auth/twitch/rewards/callback';
const channels='rewards_partner_twitch_channels',rewards='rewards_partner_twitch_rewards',receipts='rewards_partner_twitch_receipts';
const scope='channel:manage:redemptions',rewardPath='channel_points/custom_rewards',redeemPath=rewardPath+'/redemptions';
const uuid=z.string().uuid(),validId=(x:unknown):x is string=>uuid.safeParse(x).success;
const input=z.object({title:z.string().trim().min(1).max(45),description:z.string().trim().max(160),cost:z.number().int().min(1).max(1e9),kind:z.enum(['coins','skin']),coinAmount:z.number().int().min(1).max(3000).nullable(),prizeId:uuid.nullable(),minMessages:z.number().int().min(0).max(1e6)}).strict().refine(b=>b.kind==='coins'?b.coinAmount!==null&&b.prizeId===null:b.prizeId!==null&&b.coinAmount===null);
export function partnerTwitchConfig(value:unknown){
 const b=input.parse(value);return {title:b.title,description:b.description,cost:b.cost,kind:b.kind,coin_amount:b.coinAmount,prize_id:b.prizeId,min_messages:b.minMessages};
}
type Row=ReturnType<typeof partnerTwitchConfig>&{id:string;broadcaster:string;twitch_id:string|null;enabled:boolean;deleted_at:string|null;deleting_at:string|null};
type Tokens={access:string;refresh:string;expires:number};
type Args={origin:string;clientId:string;clientSecret:string;key:string;broadcaster:string};
type Action={action:'create'|'edit';config:unknown;id?:string}|{action:'enable'|'disable'|'publish'|'delete';id:string}|{action:'toggle';enabled:boolean};
const reason=(e:unknown)=>e instanceof Error?e.message:'unavailable';
function fields(r:Pick<Row,'title'|'description'|'cost'|'kind'|'coin_amount'|'min_messages'>){
 const description=r.kind==='coins'?'Награда DROPSO: '+r.coin_amount+' монет.':'Награда DROPSO: скин в инвентарь.';
 const requirement=r.min_messages?' Сообщений за 7 дней: '+r.min_messages+'.':'';
 const suffix=description+requirement;
 return {title:r.title,cost:r.cost,prompt:(r.description?r.description.slice(0,Math.max(0,199-suffix.length))+' ':'')+suffix,is_user_input_required:false,should_redemptions_skip_request_queue:false};
}
export function installPartnerTwitchRewards(app:Express,db:SupabaseClient,user:RequestHandler,o:Args){
 const redirect=o.origin+callback,key=o.key?createHash('sha256').update('dropso-partner-twitch-rewards:'+o.key).digest():null,states=new Map<string,{actor:string;until:number}>(),locks=new Set<string>(),errors=new Map<string,string>(),refreshes=new Map<string,Promise<Tokens>>();
 const noStore:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private,no-store');n()};
 const actor=(r:Response)=>String(r.locals.session?.twitchUserId||'');
 async function approved(a:string){if(!a||a===o.broadcaster)return false;const [profile,account]=await Promise.all([db.from('rewards_streamer_live_profiles').select('status').eq('broadcaster_id',a).maybeSingle(),db.from('rewards_users').select('banned,participation_restricted').eq('twitch_user_id',a).maybeSingle()]);if(profile.error||account.error)throw Error('database_unavailable');return profile.data?.status==='approved'&&!!account.data&&!account.data.banned&&!account.data.participation_restricted}
 const partner:RequestHandler=async(_q,r,n)=>{try{if(!await approved(actor(r)))return void r.status(403).json({error:'approval_required'});n()}catch(e){r.status(503).json({error:reason(e)})}};
 const csrf:RequestHandler=(q,r,n)=>{if(q.get('origin')!==o.origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);n()};
 const calls=new Map<string,{n:number;until:number}>();
 const throttle:RequestHandler=(_q,r,n)=>{const a=actor(r),now=Date.now();if(calls.size>1000)for(const [id,v] of calls)if(v.until<=now)calls.delete(id);const old=calls.get(a),v=old&&old.until>now?old:{n:0,until:now+60000};if(++v.n>40)return void r.status(429).json({error:'rate_limited'});calls.set(a,v);n()};
 function encrypt(a:string,t:Tokens){if(!key)throw Error('not_configured');const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(a));const body=Buffer.concat([c.update(JSON.stringify(t),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')}
 function decrypt(a:string,s:string){if(!key)throw Error('not_configured');const b=Buffer.from(s,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAAD(Buffer.from(a));d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')) as Tokens}
 async function exchange(params:Record<string,string>){
  const res=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:o.clientId,client_secret:o.clientSecret,...params}),signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('twitch_authorization_failed');const j:any=await res.json();if(!j.access_token||!j.refresh_token||!j.scope?.includes(scope)||!Number.isFinite(Number(j.expires_in)))throw Error('twitch_scope_missing');return {access:String(j.access_token),refresh:String(j.refresh_token),expires:Date.now()+Number(j.expires_in)*1000};
 }
 async function channel(a:string){const {data,error}=await db.from(channels).select('ciphertext,enabled').eq('broadcaster',a).maybeSingle();if(error)throw Error('database_unavailable');return data}
 async function save(a:string,t:Tokens){const {error}=await db.from(channels).upsert({broadcaster:a,ciphertext:encrypt(a,t),updated_at:new Date().toISOString()},{onConflict:'broadcaster'});if(error)throw Error('database_unavailable');return t}
 async function tokens(a:string,old?:string):Promise<Tokens>{
  const running=refreshes.get(a);if(running)return running;
  const job=(async()=>{const c=await channel(a);if(!c?.ciphertext)throw Error('twitch_not_connected');const t=decrypt(a,c.ciphertext);if(t.expires>Date.now()+60000&&(!old||t.access!==old))return t;return save(a,await exchange({grant_type:'refresh_token',refresh_token:t.refresh}))})().finally(()=>refreshes.delete(a));refreshes.set(a,job);return job;
 }
 async function helix(a:string,path:string,params:Record<string,string>,method='GET',body?:unknown){
  let t=await tokens(a);const run=(access:string)=>fetch('https://api.twitch.tv/helix/'+path+'?'+new URLSearchParams({broadcaster_id:a,...params}),{method,headers:{Authorization:'Bearer '+access,'Client-Id':o.clientId,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(12000)});let res=await run(t.access);if(res.status===401){t=await tokens(a,t.access);res=await run(t.access)}if(!res.ok)throw Error('twitch_http_'+res.status);return res.status===204?{}:await res.json() as any;
 }
 async function list(a:string):Promise<Row[]>{const {data,error}=await db.from(rewards).select('*').eq('broadcaster',a).is('deleted_at',null).order('created_at',{ascending:false}).limit(100);if(error)throw Error('database_unavailable');return (data||[]) as Row[]}
 async function update(a:string,id:string,patch:Record<string,unknown>){const {error}=await db.from(rewards).update(patch).eq('id',id).eq('broadcaster',a);if(error)throw Error('database_unavailable')}
 async function setEnabled(a:string,v:boolean){const {error}=await db.from(channels).update({enabled:v}).eq('broadcaster',a);if(error)throw Error('database_unavailable')}
 async function pending(a:string,id:string){const d=await helix(a,redeemPath,{reward_id:id,status:'UNFULFILLED',first:'50',sort:'OLDEST'});if(!Array.isArray(d.data)||(!d.data.length&&d.pagination?.cursor))throw Error('twitch_redemptions_unavailable');return d.data}
 function valid(a:string,id:string,e:any){return validId(e?.id)&&e.reward?.id===id&&e.broadcaster_id===a&&typeof e.user_id==='string'&&e.status==='UNFULFILLED'}
 async function settle(a:string,id:string,e:any){if(!valid(a,id,e))throw Error('invalid_redemption');const {data,error}=await db.rpc('rewards_partner_twitch_redeem',{p_redemption:e.id,p_reward:id,p_channel:a,p_actor:e.user_id,p_at:e.redeemed_at});if(error||!['fulfilled','canceled'].includes(data?.status))throw Error('delivery_retry');await helix(a,redeemPath,{reward_id:id,id:e.id},'PATCH',{status:data.status==='fulfilled'?'FULFILLED':'CANCELED'});const u=await db.from(receipts).update({twitch_synced_at:new Date().toISOString()}).eq('redemption_id',e.id).eq('broadcaster',a);if(u.error)throw Error('database_unavailable')}
 async function prize(id:string){const {data,error}=await db.from('rewards_prizes').select('id,name,sell_price_coins').eq('id',id).eq('status','available').eq('unlimited',true).gte('sell_price_coins',2).lte('sell_price_coins',3000).maybeSingle();if(error||!data)throw Error('prize_unavailable');return data}
 app.get(page,noStore,user,(q,r,n)=>{if(actor(r)===o.broadcaster)return void r.redirect('/admin/twitch-rewards');void partner(q,r,n)},(_q,r)=>r.type('html').send(partnerTwitchRewardHtml));
 app.get(page+'/script',noStore,user,partner,(_q,r)=>r.type('application/javascript').send(partnerTwitchRewardJs));
 app.get(page+'/connect',noStore,user,partner,throttle,(_q,r)=>{if(!key||!o.clientId||!o.clientSecret)return void r.status(503).send('Twitch Rewards не настроен');const state=randomBytes(32).toString('hex');for(const [id,v] of states)if(v.until<Date.now())states.delete(id);states.set(state,{actor:actor(r),until:Date.now()+600000});r.redirect('https://id.twitch.tv/oauth2/authorize?'+new URLSearchParams({client_id:o.clientId,redirect_uri:redirect,response_type:'code',scope,state,force_verify:'true'}))});
 // Share the registered callback URL with the original owner-only integration.
 // Unknown states fall through to its existing handler, untouched.
 app.get(callback,noStore,(q,r,next)=>{const state=String(q.query.state||'');if(!states.has(state))return next();user(q,r,()=>partner(q,r,()=>{void (async()=>{const record=states.get(state);states.delete(state);if(!record||record.until<Date.now()||record.actor!==actor(r)||typeof q.query.code!=='string')return void r.sendStatus(400);const a=record.actor;if(locks.has(a))return void r.status(409).send('Подключение занято, попробуй снова.');locks.add(a);try{const t=await exchange({grant_type:'authorization_code',code:q.query.code,redirect_uri:redirect});const result=await fetch('https://api.twitch.tv/helix/users',{headers:{Authorization:'Bearer '+t.access,'Client-Id':o.clientId},signal:AbortSignal.timeout(10000)});const j:any=await result.json();if(!result.ok||j.data?.[0]?.id!==a)throw Error('wrong_channel');await save(a,t);r.redirect(page)}catch{r.status(503).send('Не удалось подключить канал. Авторизуйся в Twitch под тем же аккаунтом.')}finally{locks.delete(a)}})()}))});
 app.get(base,noStore,user,partner,async(_q,r)=>{const a=actor(r);try{
  const [ch,rows,wallet,history]=await Promise.all([channel(a),db.from(rewards).select('*,prize:rewards_prizes(name,sell_price_coins)').eq('broadcaster',a).is('deleted_at',null).order('created_at',{ascending:false}).limit(100),db.rpc('rewards_partner_live_settings_api',{p_actor:a}),db.from(receipts).select('redemption_id,actor,status,reason,spent,created_at,twitch_synced_at,reward:rewards_partner_twitch_rewards(title)').eq('broadcaster',a).order('created_at',{ascending:false}).limit(60)]);if(rows.error||wallet.error||history.error)throw Error('database_unavailable');r.json({connected:!!ch?.ciphertext,enabled:!!ch?.enabled,balance:wallet.data?.balance??0,rewards:rows.data||[],history:history.data||[],lastError:errors.get(a)||''})
 }catch(e){r.status(503).json({error:reason(e)})}});
 app.get(base+'/prizes',noStore,user,partner,throttle,async(q,r)=>{const term=String(q.query.q||'').trim();if(term.length<2||term.length>80)return void r.json([]);const {data,error}=await db.from('rewards_prizes').select('id,name,sell_price_coins').eq('status','available').eq('unlimited',true).gte('sell_price_coins',2).lte('sell_price_coins',3000).ilike('name','%'+term.replace(/[\\%_]/g,'\\$&')+'%').order('name').limit(50);if(error)return void r.sendStatus(503);r.json(data||[])});
 app.post(base,noStore,user,partner,csrf,throttle,async(q,r)=>{const a=actor(r);if(locks.has(a))return void r.status(409).json({error:'busy'});locks.add(a);try{
  const b=q.body as Action;if(!b||typeof b!=='object'||Array.isArray(b))throw Error('invalid_request');
  if(b.action==='create'||b.action==='edit'){let config;try{config=partnerTwitchConfig(b.config)}catch{throw Error('invalid_request')}if(config.prize_id)await prize(config.prize_id);const rows=await list(a);
   if(rows.some(x=>x.id!==b.id&&x.title.toLowerCase()===config.title.toLowerCase()))throw Error('invalid_or_duplicate_reward');
   if(b.action==='create'){if(rows.length>=50)throw Error('reward_limit');const {error}=await db.from(rewards).insert({broadcaster:a,...config});if(error)throw Error('invalid_or_duplicate_reward')}
   else{const row=rows.find(x=>x.id===b.id);if(!row||row.deleting_at)throw Error('unknown_reward');if(row.enabled)throw Error('disable_before_edit');if(row.twitch_id){await helix(a,rewardPath,{id:row.twitch_id},'PATCH',{is_enabled:false,should_redemptions_skip_request_queue:false});if((await pending(a,row.twitch_id)).length)throw Error('redemptions_pending')}await update(a,row.id,config);if(row.twitch_id)await helix(a,rewardPath,{id:row.twitch_id},'PATCH',{...fields(config),is_enabled:false})}
  }else if(b.action==='toggle'&&typeof b.enabled==='boolean'){if(b.enabled){await tokens(a);await setEnabled(a,true)}else{await setEnabled(a,false);for(const row of await list(a))if(row.enabled){await update(a,row.id,{enabled:false});if(row.twitch_id)try{await helix(a,rewardPath,{id:row.twitch_id},'PATCH',{is_enabled:false})}catch{errors.set(a,'twitch_disable_pending')}}}
  }else if((b.action==='publish'||b.action==='enable'||b.action==='disable'||b.action==='delete')&&validId(b.id)){
   const row=(await list(a)).find(x=>x.id===b.id);if(!row)throw Error('unknown_reward');
   if(b.action==='delete'){await deleteTwitchReward(row,{update:(id,p)=>update(a,id,p),disable:id=>helix(a,rewardPath,{id},'PATCH',{is_enabled:false,should_redemptions_skip_request_queue:false}),pending:id=>pending(a,id),settle:(id,event)=>settle(a,id,event),remove:id=>helix(a,rewardPath,{id},'DELETE'),now:()=>new Date().toISOString()})}
   else{if(row.deleting_at)throw Error('deletion_pending');if(b.action==='publish'){if(row.twitch_id)throw Error('already_published');if(!(await channel(a))?.enabled)throw Error('integration_closed');const remote=await helix(a,rewardPath,{only_manageable_rewards:'true'});let match=remote.data?.find((x:any)=>x.title.toLowerCase()===row.title.toLowerCase());const f=fields(row);if(match){if(match.cost!==row.cost||match.prompt!==f.prompt||match.is_enabled||match.should_redemptions_skip_request_queue)throw Error('existing_reward_conflict')}else match=(await helix(a,rewardPath,{},'POST',{...f,is_enabled:false})).data?.[0];if(!validId(match?.id))throw Error('twitch_create_failed');await update(a,row.id,{twitch_id:match.id,enabled:false})}
    else{if(!row.twitch_id)throw Error('not_published');const on=b.action==='enable';if(on&&!(await channel(a))?.enabled)throw Error('integration_closed');if(on&&row.enabled)return void r.json({ok:true});if(!on)await update(a,row.id,{enabled:false});if(on){if(row.prize_id)await prize(row.prize_id);await helix(a,rewardPath,{id:row.twitch_id},'PATCH',{is_enabled:false,should_redemptions_skip_request_queue:false});if((await pending(a,row.twitch_id)).length)throw Error('redemptions_pending')}await helix(a,rewardPath,{id:row.twitch_id},'PATCH',{...(on?fields(row):{}),is_enabled:on,should_redemptions_skip_request_queue:false});if(on)await update(a,row.id,{enabled:true})}
   }
  }else throw Error('invalid_request');r.json({ok:true});
 }catch(e){r.status(409).json({error:reason(e)})}finally{locks.delete(a)}});
 let polling=false;
 async function poll(){if(polling)return;polling=true;try{
  const result=await db.from(channels).select('broadcaster,enabled').not('ciphertext','is',null).order('broadcaster');if(result.error)return;
  // Include suspended channels so pending points are refunded and remote rewards disabled.
  for(const entry of result.data||[]){const a=String(entry.broadcaster);if(a===o.broadcaster||locks.has(a))continue;locks.add(a);try{const on=entry.enabled&&await approved(a);const rows=await list(a);let failed=false;for(const row of rows.filter(x=>x.twitch_id)){const id=row.twitch_id!;try{
     if(!on||!row.enabled){if(row.enabled)await update(a,row.id,{enabled:false});const remote=await helix(a,rewardPath,{id});if(remote.data?.[0]?.is_enabled)await helix(a,rewardPath,{id},'PATCH',{is_enabled:false,should_redemptions_skip_request_queue:false})}
     for(const e of (await pending(a,id)))if(valid(a,id,e))try{await settle(a,id,e)}catch(err){failed=true;errors.set(a,row.title+' · '+reason(err))}
    }catch(err){try{if(await confirmedMissingReward(err,()=>helix(a,rewardPath,{id}))){if(row.enabled)await update(a,row.id,{enabled:false});failed=true;errors.set(a,row.title+' · reward_deleted_on_twitch');continue}}catch{}failed=true;errors.set(a,row.title+' · '+reason(err))}}
    if(!failed)errors.delete(a);
   }catch(e){errors.set(a,reason(e))}finally{locks.delete(a)}}
 }catch{/* Old release or unavailable database; retry without exposing credentials. */}finally{polling=false}}
 setInterval(()=>void poll(),15000).unref();
}
