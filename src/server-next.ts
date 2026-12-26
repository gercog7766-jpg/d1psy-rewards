import {installIrl} from './irl.js';
import {installPuzzles} from './puzzles.js';
import {installCommunity} from './community-server.js';
import {installMarketTracking} from './market-tracking.js';
import {startMarketPilot} from './market-pilot.js';
import {twitchSession,Reconnect,streamerScopes,streamerSubscriptionScopes,subscriptionGrantMatches,viewerScopes,hasScopes} from './twitch-session.js';
import {installPlayerMembership} from './player-membership.js';
import {installManualPremiumAdmin} from './manual-premium-admin.js';
import {installSteamKeys} from './steam-keys.js';
import {installS2PlayerPreview} from './s2-design-preview.js';
import {installS2PlayerLive} from './season-two-live.js';
import {installDecorativeArtwork} from './decorative-artwork.js';
import {installHomePublicStats} from './home-public-stats.js';
import {installBonuses} from './bonuses.js';
import {installAdvent} from './advent.js';
import {installClans} from './clans.js';
import {installClanChatAuthorization,startClanPresencePoller,registerPresenceGrant} from './clan-chat-presence.js';
import {installLiveBoost} from './live-boost.js';
import {installLiveEconomy} from './live-economy.js';
import {installSteamTopups} from './steam-topups.js';
import {installFaceitWidget} from './faceit-widget.js';
import {installPartnerLive} from './partner-live.js';
import {installPartnerWidgetThemes} from './partner-widget-theme.js';
import {installPartnerBossWebhook,installPartnerBossProviders} from './partner-boss-providers.js';
import {installLiveBoss} from './live-boss.js';
import {installBossTwitchWebhook,installBossTwitchConnect,installBossDonationAlertsOAuth} from './live-boss-events.js';
import {startBossIhaq} from './live-boss-ihaq.js';
import {attachClanProfiles} from './clan-profile.js';
import {installAdventAdmin} from './advent-admin.js';
import {installAdminStatistics} from './admin-statistics.js';
import {installMonetizationDraft} from './monetization-draft.js';
import {installMonetizationTestPayments} from './monetization-test-payments.js';
import {startStarsSandbox} from './telegram-stars-sandbox.js';
import {installMajorPickem} from './major-pickem.js';
import {installChess} from './chess.js';
import {installCheckers} from './checkers.js';
import {installPick} from './pick.js';
import {installThreeDoors} from './three-doors.js';
import {installAdminRoleControls} from './admin-role-controls.js';
import {installLiveChat} from './live-chat.js';
import {installActivityFeed} from './activity-feed.js';
import {installTwitchRewards} from './twitch-rewards.js';
import {installPartnerTwitchRewards} from './partner-twitch-rewards.js';
import {installSavings} from './savings.js';
import {installMostWanted} from './most-wanted.js';
import {installStreamerOversight} from './streamer-oversight.js';
import {installWinterfest} from './winterfest.js';
import {installOrderReplacements} from './order-replacements.js';
import {installPartnerDonli} from './partner-donli.js';
import {installTelegramPersonalNotifications} from './telegram-personal-notifications.js';
import {installTelegramMiniApp} from './telegram-mini-app.js';
import {installChallenges} from './challenges.js';
import {installDropsoBot} from './dropso-bot.js';
import {installBlackBox} from './black-box.js';
import {installMarketCatalog} from './market-catalog-import.js';
import {installAdminGrantRoutes} from './admin-grants-hotfix.js';
import {installDropsoConnect} from './dropso-connect.js';
import {installGuessWord} from './guess-word.js';
import {deploymentRelease} from './deployment-release.js';
import {readSettings,updateSettings} from './settings-cache.js';
import {installPrimaryTwitchConnection} from './primary-twitch-connection.js';
import {installPremiumAvatarHats} from './premium-avatar-hats.js';
import {installProfileCustomization} from './profile-customization.js';
import {registerTwitchIdentity} from './twitch-registration.js';
import { persistentLogin } from './persistent-login.js';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createClient } from '@supabase/supabase-js';
import {installCollectionsAdmin} from './collections-admin.js';
import {installCollections} from './collections.js';
import {installWorkshop} from './workshop.js';
import {installStreamerPilot} from './streamer-live.js';
import { eventSubRouter, subscribeToChat, subscribeToPartnerChat, partnerChatReady } from './eventsub.js';

const PORT=Number(process.env.PORT||10000);
const APP_URL=process.env.APP_URL||`http://localhost:${PORT}`;
const SUPABASE_URL=process.env.SUPABASE_URL||'https://ssqjogdcynmjjgtxknng.supabase.co';
const SUPABASE_SECRET_KEY=process.env.SUPABASE_SECRET_KEY||'not-configured';
const TWITCH_CLIENT_ID=process.env.TWITCH_CLIENT_ID||'';
const TWITCH_CLIENT_SECRET=process.env.TWITCH_CLIENT_SECRET||'';
const TWITCH_REDIRECT_URI=process.env.TWITCH_REDIRECT_URI||`${APP_URL}/auth/twitch/callback`;
const TWITCH_CHANNEL_LOGIN=(process.env.TWITCH_CHANNEL_LOGIN||'d1psy_off').toLowerCase();
const TWITCH_PRIMARY_BROADCASTER_ID=process.env.TWITCH_PRIMARY_BROADCASTER_ID||'511100980';
const SESSION_SECRET=process.env.SESSION_SECRET||crypto.randomBytes(32).toString('hex');
const db=createClient(SUPABASE_URL,SUPABASE_SECRET_KEY,{auth:{persistSession:false}});
const app=express();
installDecorativeArtwork(app);
installHomePublicStats(app,db);
installBossTwitchWebhook(app,db,process.env.TWITCH_EVENTSUB_SECRET||'');
installPartnerBossWebhook(app,db,process.env.TWITCH_EVENTSUB_SECRET||'');
app.use(eventSubRouter); app.use(express.json()); app.use(express.urlencoded({extended:false})); app.use(cookieParser());

type Session={twitchUserId:string;login:string;displayName:string;exp:number};
function sign(p:string){return crypto.createHmac('sha256',SESSION_SECRET).update(p).digest('base64url')}
function encodeSession(s:Session){const p=Buffer.from(JSON.stringify(s)).toString('base64url');return `${p}.${sign(p)}`}
function readSession(req:express.Request):Session|null{try{const raw=req.cookies?.rewards_session;if(!raw)return null;const [p,s]=raw.split('.');if(!p||!s)return null;const expected=sign(p);if(Buffer.byteLength(s)!==Buffer.byteLength(expected)||!crypto.timingSafeEqual(Buffer.from(s),Buffer.from(expected)))return null;const v=JSON.parse(Buffer.from(p,'base64url').toString()) as Session;return typeof v.twitchUserId==='string'&&v.twitchUserId.length>0&&Number.isFinite(v.exp)&&v.exp>Date.now()?v:null}catch{return null}}
const deviceLogin=persistentLogin(db,APP_URL,readSession,encodeSession);
app.use(deviceLogin.middleware);
const twitchAuth=twitchSession(db,{clientId:TWITCH_CLIENT_ID,clientSecret:TWITCH_CLIENT_SECRET,key:SESSION_SECRET});
async function expireTwitch(req:express.Request,res:express.Response){
 res.set({'Cache-Control':'private,no-store','X-Dropso-Reauth':'1'});
 try{await deviceLogin.end(req,res)}catch{res.status(503).send('Не удалось завершить сеанс. Повтори вход позже.');return}
 if(req.path.startsWith('/api/')||!req.get('accept')?.includes('text/html'))res.status(401).json({error:'twitch_reauth_required'});
 else res.redirect('/login-again');
}
app.get('/login-again',(_q,r)=>r.set('Cache-Control','no-store').type('html').send(`<!doctype html><html lang="ru"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Вход · Dropso</title></head><body style="background:#100c19;color:#faf6ff;font:16px system-ui;display:grid;place-items:center;min-height:90vh"><main style="max-width:380px;padding:28px;border:1px solid #774ba5;border-radius:20px;background:#20142f"><b>DROPSO</b><h1>Войди снова</h1><p>Сеанс завершён. Чтобы продолжить, подтверди вход через Twitch.</p><a style="display:block;text-align:center;padding:14px;background:#7623cc;color:white;border-radius:12px" href="/auth/twitch">Войти через Twitch</a></main></body></html>`));
app.use(async(req,res,next)=>{
 if(req.path==='/logout')return next();
 if(res.locals.deviceExpired){
  res.set('X-Dropso-Reauth','1');
  if(req.path.startsWith('/api/')||!req.get('accept')?.includes('text/html'))return void res.status(401).json({error:'authentication_required'});
  return void res.redirect('/login-again');
 }
 if(!res.locals.deviceHash)return next();
 try{
  const action=/^\/api\/streamer-pilot\/(?:seriesStart|start|connect)\/?$/i.test(req.path);
  await twitchAuth.verify(res.locals.deviceActor,res.locals.deviceHash,action&&req.method==='POST'&&trustedWriteOrigin(req));
 }catch(e){
  if(e instanceof Reconnect)return expireTwitch(req,res);
  res.set('Cache-Control','no-store').status(503).json({error:'twitch_temporarily_unavailable'});return;
 }
 next();
});

function requireUser(req:express.Request,res:express.Response,next:express.NextFunction){
 const session=readSession(req);
 if(!session){
  const path=req.route?.path;
  if(path==='/vault'||path==='/predict/major-pickem'||path==='/bonuses')return res.set('Cache-Control','no-store').redirect('/auth/twitch');
  if(req.method==='GET'&&!req.path.startsWith('/api/')&&/\btext\/html\b/i.test(req.get('accept')||''))return res.set('Cache-Control','no-store').redirect('/auth/twitch');
  return res.status(401).json({error:'authentication_required'});
 }
 res.locals.session=session;
 next();
}
async function requireAdmin(req:express.Request,res:express.Response,next:express.NextFunction){const s=readSession(req);if(!s)return res.status(401).json({error:'authentication_required'});const {data,error}=await db.from('rewards_admins').select('twitch_user_id').eq('twitch_user_id',s.twitchUserId).maybeSingle();if(error)return res.status(500).json({error:'admin_lookup_failed'});if(!data)return res.status(403).json({error:'admin_required'});res.locals.session=s;next()}
// Browser-initiated writes require the configured site origin, never an origin derived from Host.
function trustedWriteOrigin(req:express.Request):boolean{
 if(['GET','HEAD','OPTIONS'].includes(req.method))return true;
 if(req.get('sec-fetch-site')==='cross-site')return false;
 const expected=new URL(APP_URL).origin;
 const supplied=req.get('origin');
 if(supplied!==undefined)return supplied===expected;
 try{return new URL(req.get('referer')||'').origin===expected}catch{return false}
}
installPremiumAvatarHats(app,db,requireUser,new URL(APP_URL).origin);
// Legacy purchase and upgrade handlers are installed later by route decorators.
// Enforce the same origin policy before they can invoke the economy.
app.use((req:express.Request,res:express.Response,next:express.NextFunction)=>{
 if(!/^\/api\/me\/(?:upgrader\/run|shop\/[^/]+\/buy|shop\/cart\/checkout)\/?$/i.test(req.path))return next();
 res.set('Cache-Control','private, no-store');
 if(!trustedWriteOrigin(req)){res.status(403).json({error:'invalid_origin'});return}
 next();
});
// Administrative namespaces are private by default, including pages, scripts and future routes.
app.use((req:express.Request,res:express.Response,next:express.NextFunction)=>{
 if(!/^\/(?:api\/)?admin(?:\/|\.|$)/i.test(req.path))return next();
 res.set('Cache-Control','private, no-store');
 res.set('X-Content-Type-Options','nosniff');
 res.set('X-Frame-Options','DENY');
 void requireAdmin(req,res,()=>{
  if(!trustedWriteOrigin(req)){res.status(403).json({error:'invalid_origin'});return}
  next();
 }).catch(()=>{
  if(!res.headersSent)res.status(503).json({error:'admin_lookup_failed'});
 });
});
installSteamTopups(app,db,requireUser,TWITCH_PRIMARY_BROADCASTER_ID,new URL(APP_URL).origin);
installFaceitWidget(app,db,TWITCH_PRIMARY_BROADCASTER_ID,SESSION_SECRET,process.env.FACEIT_API_KEY,fetch,{user:requireUser,origin:new URL(APP_URL).origin});
installPartnerLive(app,db,requireUser,new URL(APP_URL).origin);
installPartnerWidgetThemes(app,db,requireUser,new URL(APP_URL).origin,TWITCH_PRIMARY_BROADCASTER_ID);
const connectBossTwitch=installPartnerBossProviders(app,db,requireUser,{origin:new URL(APP_URL).origin,twitchRedirect:TWITCH_REDIRECT_URI,twitchClient:TWITCH_CLIENT_ID,twitchSecret:TWITCH_CLIENT_SECRET,eventSecret:process.env.TWITCH_EVENTSUB_SECRET||'',daClient:process.env.BOSS_DA_CLIENT_ID||'',daSecret:process.env.BOSS_DA_CLIENT_SECRET||'',encryptionKey:process.env.BOSS_DA_ENCRYPTION_KEY||''});
installLiveEconomy(app,db,requireUser,requireAdmin);
installBonuses(app,db,requireUser,new URL(APP_URL).origin);
installS2PlayerLive(app,db,requireUser,new URL(APP_URL).origin);
installS2PlayerPreview(app,db,requireUser);
installAdvent(app,db,requireUser,new URL(APP_URL).origin);
installAdventAdmin(app,db,requireAdmin);
installCollectionsAdmin(app,db,requireAdmin,new URL(APP_URL).origin,TWITCH_PRIMARY_BROADCASTER_ID);
installCollections(app,db,requireUser,new URL(APP_URL).origin);
installWorkshop(app,db,requireUser,new URL(APP_URL).origin);
installClans(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installClanChatAuthorization(app,db,requireUser,APP_URL,TWITCH_REDIRECT_URI,undefined,TWITCH_PRIMARY_BROADCASTER_ID);
startClanPresencePoller(db);
installLiveBoost(app,db,requireUser);
installLiveBoss(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installBossTwitchConnect(app,db,requireAdmin,{clientId:TWITCH_CLIENT_ID,clientSecret:TWITCH_CLIENT_SECRET,secret:process.env.TWITCH_EVENTSUB_SECRET||'',redirect:TWITCH_REDIRECT_URI,callback:new URL('/eventsub/boss',APP_URL).href});
installBossDonationAlertsOAuth(app,db,requireAdmin,{clientId:process.env.BOSS_DA_CLIENT_ID||'',clientSecret:process.env.BOSS_DA_CLIENT_SECRET||'',encryptionKey:process.env.BOSS_DA_ENCRYPTION_KEY||'',redirect:new URL('/auth/boss/donationalerts',APP_URL).href});
startBossIhaq(db);
installAdminStatistics(app,db,requireAdmin);
app.get(
 ['/admin/monetization', '/admin/monetization/stars', '/admin/monetization/premium', '/admin/monetization/readiness'],
 requireAdmin,
 (_req,res)=>res.set('Cache-Control','private, no-store').redirect('/admin'),
);
installMonetizationDraft(app,db,requireAdmin,new URL(APP_URL).origin);
installPlayerMembership(app,requireUser,db);
installManualPremiumAdmin(app,db,requireAdmin,TWITCH_PRIMARY_BROADCASTER_ID,new URL(APP_URL).origin);

app.get('/api/admin/order-queue',requireAdmin,async(req,res)=>{
 res.set('Cache-Control','private, no-store');
 const page=Number(req.query.page??1),filter=String(req.query.filter??'pending');
 if(!Number.isSafeInteger(page)||page<1||page>100000||!['all','pending','unbought','purchased','sent','cancelled'].includes(filter))return void res.sendStatus(400);
 let query=db.from('rewards_admin_order_queue').select('*',{count:'exact'});
 if(filter==='pending')query=query.eq('status','pending');
 if(filter==='unbought')query=query.eq('queue_rank',0);
 if(filter==='purchased')query=query.eq('queue_rank',1);
 if(filter==='sent'||filter==='cancelled')query=query.eq('status',filter);
 const {data,error,count}=await query.order('queue_rank').order('created_at',{ascending:false}).order('id').range((page-1)*50,page*50-1);
 if(error)return void res.status(503).json({error:'order_queue_unavailable'});
 res.json({orders:data,total:count??0});
});
app.post('/api/admin/order-queue/:id/purchased',requireAdmin,async(req,res)=>{
 if(req.get('origin')!==new URL(APP_URL).origin||!req.is('application/json'))return void res.sendStatus(403);
 if(typeof req.params.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)||typeof req.body?.purchased!=='boolean')return void res.sendStatus(400);
 const {data:order,error:lookup}=await db.from('rewards_orders').select('id,status').eq('id',req.params.id).maybeSingle();
 if(lookup)return void res.sendStatus(503);
 if(!order||order.status!=='pending')return void res.sendStatus(409);
 const {error}=req.body.purchased?await db.from('rewards_admin_order_procurement').upsert({order_id:order.id,purchased_by:res.locals.session.twitchUserId},{onConflict:'order_id',ignoreDuplicates:true}):await db.from('rewards_admin_order_procurement').delete().eq('order_id',order.id);
 if(error)return void res.sendStatus(503);
 res.json({ok:true});
});

installMonetizationTestPayments(app,db,requireAdmin,new URL(APP_URL).origin);
startStarsSandbox(db);
installStreamerPilot(app,requireUser,requireAdmin,subscribeToPartnerChat,partnerChatReady);
installProfileCustomization(app,requireUser,requireAdmin);
installAdminRoleControls(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installGuessWord(app,requireUser,requireAdmin,db);
installThreeDoors(app,db,requireUser,new URL(APP_URL).origin);
installPick(app,db,requireUser,new URL(APP_URL).origin);
installMajorPickem(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installChess(app,db,requireUser,new URL(APP_URL).origin,SESSION_SECRET);
installDropsoConnect(app,requireAdmin,db,requireUser,TWITCH_PRIMARY_BROADCASTER_ID);
installBlackBox(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installMarketCatalog(app,db,requireAdmin,new URL(APP_URL).origin);
installAdminGrantRoutes(app,db,requireAdmin,new URL(APP_URL).origin);
installMarketTracking(app,db,requireUser,requireAdmin);
installOrderReplacements(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installCommunity(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installActivityFeed(app,db,requireUser);
installSteamKeys(app,db,requireAdmin,requireUser,{origin:new URL(APP_URL).origin,ownerId:TWITCH_PRIMARY_BROADCASTER_ID,secret:process.env.STEAM_KEYS_ENCRYPTION_KEY||'',relaySecret:process.env.BONUS_TELEGRAM_RELAY_SECRET||'',telegramEnabled:process.env.STEAM_KEYS_TELEGRAM_ENABLED==='1',botUsername:process.env.BONUS_TELEGRAM_BOT_USERNAME||'',storeEnabled:false});
installLiveChat(app,db,requireUser,new URL(APP_URL).origin,requireAdmin);
installPuzzles(app,db,requireUser,new URL(APP_URL).origin);
for(const [legacy,nextGame] of [['checkers','sudoku'],['tic-tac-toe','tiles']]){
 app.get('/games/'+legacy,(req,res,next)=>req.query.room?next():res.redirect('/games/'+nextGame));
 app.post(['/api/me/'+legacy+'/create','/api/me/'+legacy+'/:id/create','/api/me/'+legacy+'/:id/join'],(_,res)=>res.status(410).json({error:'room_closed'}));
}
installCheckers(app,db,requireUser,new URL(APP_URL).origin,SESSION_SECRET);
installSavings(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installMostWanted(app,db,requireAdmin,TWITCH_PRIMARY_BROADCASTER_ID,new URL(APP_URL).origin,requireUser);
installIrl(app,db,requireUser,requireAdmin,TWITCH_PRIMARY_BROADCASTER_ID,new URL(APP_URL).origin);
const winterfestTickets=installWinterfest(app,db,requireAdmin,TWITCH_PRIMARY_BROADCASTER_ID,new URL(APP_URL).origin,requireUser);
app.get('/irl',(_req,res)=>res.redirect(302,'/winterfest'));
installPartnerDonli(app,db,requireUser,{origin:new URL(APP_URL).origin,encryptionKey:process.env.DONLI_ENCRYPTION_KEY||process.env.BOSS_DA_ENCRYPTION_KEY||''});
installTelegramPersonalNotifications(app,db,winterfestTickets);
installTelegramMiniApp(app,db,winterfestTickets,new URL(APP_URL).origin,SESSION_SECRET);
installPartnerTwitchRewards(app,db,requireUser,{origin:new URL(APP_URL).origin,clientId:TWITCH_CLIENT_ID,clientSecret:TWITCH_CLIENT_SECRET,key:process.env.SESSION_SECRET||'',broadcaster:TWITCH_PRIMARY_BROADCASTER_ID},twitchAuth,expireTwitch);
installTwitchRewards(app,db,requireAdmin,{origin:new URL(APP_URL).origin,clientId:TWITCH_CLIENT_ID,clientSecret:TWITCH_CLIENT_SECRET,key:process.env.SESSION_SECRET||'',broadcaster:TWITCH_PRIMARY_BROADCASTER_ID});
installChallenges(app,db,requireUser,requireAdmin,new URL(APP_URL).origin);
installDropsoBot(app,db,requireAdmin,{origin:new URL(APP_URL).origin,clientId:TWITCH_CLIENT_ID,clientSecret:TWITCH_CLIENT_SECRET,key:process.env.SESSION_SECRET||'',eventSecret:process.env.TWITCH_EVENTSUB_SECRET||'',broadcaster:TWITCH_PRIMARY_BROADCASTER_ID,user:requireUser,partnerChatReady});
installStreamerOversight(app,db,requireUser,requireAdmin,TWITCH_PRIMARY_BROADCASTER_ID);
function validTradeUrl(v:string){try{const u=new URL(v);return u.protocol==='https:'&&u.hostname==='steamcommunity.com'&&u.pathname==='/tradeoffer/new/'&&!!u.searchParams.get('partner')&&!!u.searchParams.get('token')}catch{return false}}
function randomIndex(count:number){if(count<=0)throw new Error('invalid_count');return crypto.randomInt(count)}

app.get('/health',(_req,res)=>res.json({ok:true,service:'d1psy-rewards',release:deploymentRelease,eventsubConfigured:!!process.env.TWITCH_EVENTSUB_SECRET}));
const streamerStates=new Map<string,{expires:number;subscriptionActor?:string}>();
app.get('/auth/twitch',(req,res)=>{if(!TWITCH_CLIENT_ID||!TWITCH_CLIENT_SECRET)return res.status(503).send('Twitch OAuth is not configured');const state=crypto.randomBytes(24).toString('hex');res.cookie('oauth_state',state,{httpOnly:true,secure:APP_URL.startsWith('https:'),sameSite:'lax',maxAge:600000});const subscriptionActor=req.query.subscriptions==='1'?readSession(req)?.twitchUserId:undefined;if(req.query.subscriptions==='1'&&!subscriptionActor)return res.sendStatus(401);const streaming=!!subscriptionActor||req.query.streamer==='1'||req.cookies.dropso_streamer==='1';if(streaming){for(const [k,v] of streamerStates)if(v.expires<Date.now())streamerStates.delete(k);if(streamerStates.size>=5000)return res.sendStatus(429);streamerStates.set(state,{expires:Date.now()+600000,subscriptionActor})}const q=new URLSearchParams({client_id:TWITCH_CLIENT_ID,redirect_uri:TWITCH_REDIRECT_URI,response_type:'code',scope:subscriptionActor?streamerSubscriptionScopes:streaming?streamerScopes:viewerScopes,state});res.redirect(`https://id.twitch.tv/oauth2/authorize?${q}`)});
app.get('/auth/twitch/callback',async(req,res)=>{try{if(typeof req.query.code!=='string'||!req.query.code||typeof req.query.state!=='string'||!req.query.state||req.query.state!==req.cookies.oauth_state)return res.status(400).send('Invalid OAuth state');res.clearCookie('oauth_state',{path:'/'});const tokenRes=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:TWITCH_CLIENT_ID,client_secret:TWITCH_CLIENT_SECRET,code:String(req.query.code),grant_type:'authorization_code',redirect_uri:TWITCH_REDIRECT_URI})});if(!tokenRes.ok)throw new Error(`OAuth token exchange failed ${tokenRes.status}`);const token:any=await tokenRes.json();const userRes=await fetch('https://api.twitch.tv/helix/users',{headers:{Authorization:`Bearer ${token.access_token}`,'Client-Id':TWITCH_CLIENT_ID}});if(!userRes.ok)throw new Error('Twitch user lookup failed');const user:any=(await userRes.json()).data?.[0];if(!user)throw new Error('Twitch user missing');
 const attempt=streamerStates.get(req.query.state);streamerStates.delete(req.query.state);
 const streaming=!!attempt&&attempt.expires>Date.now();
 const actor=String(user.id);
 const profile=await db.from('rewards_streamer_live_profiles').select('status').eq('broadcaster_id',actor).maybeSingle();
 if(profile.error)throw Error('profile_unavailable');
 let partner=actor!==TWITCH_PRIMARY_BROADCASTER_ID&&profile.data?.status==='approved';
 if(partner){
  const u=await db.from('rewards_users').select('banned,participation_restricted').eq('twitch_user_id',actor).maybeSingle();
  if(u.error||!u.data||u.data.banned)throw Error('account_unavailable');
  partner=!u.data.participation_restricted;
 }
 if(attempt?.subscriptionActor&&(!streaming||!subscriptionGrantMatches(attempt.subscriptionActor,actor,partner,token.scope)))return res.status(403).send('Для подключения подписок подтверди доступ к своему каналу Twitch.');
 if(partner&&!hasScopes(token.scope,true)&&!streaming)return res.redirect('/auth/twitch?streamer=1');
 const grant=await twitchAuth.login(actor,token,partner);
 if(partner){
  res.cookie('dropso_streamer','1',{path:'/',secure:APP_URL.startsWith('https:'),httpOnly:true,sameSite:'lax',maxAge:180*86400000});
  // Persist the verified presence grant independently of optional integrations.
  try{await registerPresenceGrant(db,actor)}catch{console.warn('partner_twitch_setup_failed','presence')}
  void subscribeToPartnerChat(actor).catch(()=>console.warn('partner_twitch_setup_failed','chat'));
  if(streaming&&subscriptionGrantMatches(attempt?.subscriptionActor,actor,partner,token.scope))try{await connectBossTwitch(actor)}catch{console.warn('partner_twitch_setup_failed','subscriptions')}
 }else res.clearCookie('dropso_streamer',{path:'/'});
 await registerTwitchIdentity(db,user,req.cookies?.rewards_ref);res.clearCookie('rewards_ref',{path:'/'});delete req.cookies.rewards_ref;if(String(user.id)===TWITCH_PRIMARY_BROADCASTER_ID){const {error:a}=await db.from('rewards_admins').upsert({twitch_user_id:user.id},{onConflict:'twitch_user_id'});if(a)throw a}await deviceLogin.create(req,res,{twitchUserId:user.id,login:user.login,displayName:user.display_name,exp:Date.now()+7*86400000},grant);res.clearCookie('oauth_state');res.redirect(attempt?.subscriptionActor?'/streamer/live':'/account')}catch(e){if(e instanceof Reconnect)return res.redirect('/login-again');console.error('twitch_login_failed');res.status(500).send('Twitch authentication failed')}});
app.post('/logout',(req,res,next)=>{if(!trustedWriteOrigin(req))return void res.sendStatus(403);res.clearCookie('dropso_streamer',{path:'/'});next()},deviceLogin.logout);
app.get('/api/me',requireUser,async(_req,res)=>{const s=res.locals.session as Session;const {data,error}=await db.from('rewards_users').select('id,twitch_user_id,twitch_login,twitch_display_name,twitch_avatar_url,steam_trade_url,steam_trade_url_valid').eq('twitch_user_id',s.twitchUserId).single();if(error)return res.status(500).json({error:error.message});if(data){const profile:any={login:data.twitch_login,isSelf:true};try{await attachClanProfiles(db,[profile]);if(profile.clan)Object.assign(data,{clan:profile.clan})}catch{}}res.json(data)});
app.put('/api/me/trade-url',requireUser,async(req,res)=>{const s=res.locals.session as Session;const url=String(req.body?.steamTradeUrl||'').trim();if(!validTradeUrl(url))return res.status(400).json({error:'invalid_steam_trade_url'});const {error}=await db.from('rewards_users').update({steam_trade_url:url,steam_trade_url_valid:true,updated_at:new Date().toISOString()}).eq('twitch_user_id',s.twitchUserId);if(error)return res.status(500).json({error:error.message});res.json({ok:true})});
app.get('/api/me/wins',requireUser,async(_req,res)=>{const s=res.locals.session as Session;const {data:u}=await db.from('rewards_users').select('id').eq('twitch_user_id',s.twitchUserId).single();if(!u)return res.json([]);const {data,error}=await db.from('rewards_wins').select('id,won_at,delivery_status,delivered_at,choice_status,sold_for_coins,rewards_prizes(name,image_url,sell_price_coins)').eq('user_id',u.id).or('source_type.is.null,source_type.neq.promo_upgrade').order('won_at',{ascending:false});if(error)return res.status(500).json({error:error.message});res.json(data)});
app.post('/api/me/wins/:id/claim',requireUser,async(req,res)=>{const s=res.locals.session as Session;const {data:u,error:uErr}=await db.from('rewards_users').select('id').eq('twitch_user_id',s.twitchUserId).single();if(uErr||!u)return res.status(404).json({error:'user_not_found'});const {data,error}=await db.rpc('rewards_claim_win',{p_win_id:req.params.id,p_user_id:u.id});if(error){if(['bank_delivery_blocked','bank_delivery_negative_balance'].includes(error.message))return res.status(409).json({error:error.message});console.error('claim_win_failed',error);return res.status(409).json({error:'claim_failed',detail:error.message})}res.json({ok:true,result:data})});
app.post('/api/me/wins/:id/sell',requireUser,async(req,res)=>{const s=res.locals.session as Session;const {data:u,error:uErr}=await db.from('rewards_users').select('id').eq('twitch_user_id',s.twitchUserId).single();if(uErr||!u)return res.status(404).json({error:'user_not_found'});const {data,error}=await db.rpc('rewards_sell_win',{p_win_id:req.params.id,p_user_id:u.id});if(error){console.error('sell_win_failed',error);return res.status(409).json({error:'sell_failed',detail:error.message})}res.json({ok:true,result:data})});
app.get('/api/public/state',async(_req,res)=>{const [{data:settings},{data:round},{data:win}]=await Promise.all([readSettings(db),db.from('rewards_rounds').select('id,mode,status,started_at,interval_seconds,message_threshold,message_count').eq('status','active').maybeSingle(),db.from('rewards_wins').select('id,won_at,rewards_users(twitch_display_name),rewards_prizes(name,image_url)').order('won_at',{ascending:false}).limit(1).maybeSingle()]);res.json({enabled:!!settings?.enabled,twitchConnectionStatus:settings?.twitch_connection_status||'disconnected',round,latestWin:win})});
app.get('/api/admin/state',requireAdmin,async(_req,res)=>{const compact=_req.get('X-Dropso-Summary')==='1';const [{data:settings},{data:round},{data:prizes},{data:wins}]=await Promise.all([readSettings(db),db.from('rewards_rounds').select('*,rewards_prizes(name,image_url)').eq('status','active').maybeSingle(),compact?Promise.resolve({data:[]}):db.from('rewards_prizes').select('id,name,image_url,sell_price_coins,status,unlimited').eq('status','available').order('name'),compact?db.from('rewards_wins').select('won_at,rewards_users(twitch_login),rewards_prizes(name)').order('won_at',{ascending:false}).limit(8):db.from('rewards_wins').select('*,rewards_users(twitch_login,twitch_user_id,steam_trade_url),rewards_prizes(name,image_url)').order('won_at',{ascending:false}).limit(100)]);res.json({settings,round,prizes,wins})});
installPrimaryTwitchConnection(app,requireAdmin,db,subscribeToChat,partnerChatReady,TWITCH_CHANNEL_LOGIN);
app.post('/api/admin/wins/:id/delivered',requireAdmin,async(req,res)=>{const {error}=await db.from('rewards_wins').update({delivery_status:'received',delivered_at:new Date().toISOString()}).eq('id',req.params.id);if(error)return res.status(500).json({error:error.message});res.json({ok:true})});
app.post('/api/admin/round/start',requireAdmin,async(req,res)=>{const session=res.locals.session as Session;const {data:settings,error:sErr}=await db.from('rewards_settings').select('twitch_connection_status').single();if(sErr)return res.status(500).json({error:sErr.message});if(settings.twitch_connection_status!=='connected')return res.status(409).json({error:'twitch_not_connected'});const mode=req.body?.mode==='messages'?'messages':'time';const n=Number(mode==='messages'?req.body?.messageThreshold:req.body?.intervalSeconds);const low=mode==='messages'?5:1,high=mode==='messages'?5000:3600;if(!Number.isInteger(n)||n<low||n>high)return res.status(400).json({error:'invalid_round_limit'});const min=Number(req.body?.minPrizeCoins??2),max=Number(req.body?.maxPrizeCoins??1000);if(!Number.isInteger(min)||!Number.isInteger(max)||min<2||max>3000||min>max)return res.status(400).json({error:'invalid_prize_price_range'});const {data:active,error:activeErr}=await db.from('rewards_rounds').select('id').eq('status','active').limit(1);if(activeErr)return res.status(500).json({error:activeErr.message});if(active?.length)return res.status(409).json({error:'round_already_active'});const {data:prizes,error:pErr}=await db.from('rewards_prizes').select('id,name,sell_price_coins').eq('status','available').gte('sell_price_coins',min).lte('sell_price_coins',max);if(pErr)return res.status(500).json({error:pErr.message});if(!prizes?.length)return res.status(409).json({error:'no_prizes_in_price_range'});const prize=prizes[randomIndex(prizes.length)];const interval=mode==='time'?n:300,threshold=mode==='messages'?n:100;const {data,error}=await db.from('rewards_rounds').insert({mode,interval_seconds:interval,message_threshold:threshold,status:'active',prize_id:prize.id}).select('*,rewards_prizes(name,image_url,sell_price_coins)').single();if(error)return res.status(409).json({error:error.message});const {error:settingsErr}=await updateSettings(db,{enabled:true,mode,interval_seconds:interval,message_threshold:threshold,drop_min_price_coins:min,drop_max_price_coins:max,selected_prize_id:null,updated_at:new Date().toISOString()});if(settingsErr){console.error('Failed to persist giveaway price range',settingsErr.message);return res.status(500).json({error:'settings_save_failed',round_id:data.id})}await db.from('rewards_audit_log').insert({actor_twitch_user_id:session.twitchUserId,action:'round_prize_randomized',entity_type:'rewards_rounds',entity_id:data.id,details:{prize_id:prize.id,prize_name:prize.name,min_price:min,max_price:max,rng:'node_crypto_randomInt'}});res.status(201).json(data)});
app.post('/api/admin/round/stop',requireAdmin,async(_req,res)=>{await db.from('rewards_rounds').update({status:'cancelled',ended_at:new Date().toISOString(),completion_reason:'manual_stop'}).eq('status','active');await updateSettings(db,{enabled:false,updated_at:new Date().toISOString()});res.json({ok:true})});

const shell=(title:string,body:string)=>`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{margin:0;background:#0c0912;color:#eee;font:16px system-ui}main{max-width:1150px;margin:auto;padding:36px}button,select,input,a{font:inherit}button,a{color:white;background:#6d28d9;border:0;border-radius:10px;padding:10px 16px;text-decoration:none;cursor:pointer}select,input{padding:10px;border-radius:8px;border:1px solid #3b3150;background:#171020;color:white}.card{background:#15101e;border:1px solid #2c213e;border-radius:16px;padding:22px;margin:18px 0}.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.muted{color:#a99dbb}.ok{color:#86efac}.bad{color:#fca5a5}pre{white-space:pre-wrap}.wins{display:grid;gap:10px}.win{display:grid;grid-template-columns:1.2fr 1.5fr 2fr 1fr auto;gap:12px;align-items:center;padding:12px;border:1px solid #302440;border-radius:12px}.trade{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#c4b5fd}.secondary{background:#312444}.status{font-size:14px}.label{font-size:13px;color:#a99dbb;margin-bottom:5px}@media(max-width:800px){.win{grid-template-columns:1fr}.trade{white-space:normal;word-break:break-all}}</style></head><body><main>${body}</main></body></html>`;
app.get('/',(_req,res)=>res.send(shell('d1psy Rewards','<h1>d1psy Rewards</h1><p class="muted">Розыгрыши CS2-скинов для зрителей Twitch.</p><p><a href="/auth/twitch">Войти через Twitch</a></p>')));
app.get('/account',(_req,res)=>res.send(shell('Личный кабинет','<h1>Личный кабинет</h1><div class="card"><p id="who">Загрузка…</p><input id="trade" placeholder="Steam Trade URL"><button onclick="save()">Сохранить</button></div><div class="card"><h2>Мои выигрыши</h2><div id="wins"></div></div><script>async function load(){let r=await fetch("/api/me");if(r.status===401)return location="/";let u=await r.json();who.textContent=u.twitch_display_name;trade.value=u.steam_trade_url||"";let w=await(await fetch("/api/me/wins")).json();wins.innerHTML=w.length?w.map(x=>`<p>${x.rewards_prizes?.name||"Приз"} — ${x.delivery_status==="received"?"Получено":"Ожидает отправки"}</p>`).join(""):"Пока пусто"}async function save(){let r=await fetch("/api/me/trade-url",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({steamTradeUrl:trade.value})});window.dropsoNotice(r.ok?"Сохранено":"Проверьте Trade URL")}load()</script>')));
app.get('/obs',(_req,res)=>res.send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden;background:transparent;font-family:Inter,system-ui,sans-serif;color:white}.wrap{height:100%;display:flex;align-items:center;justify-content:center;padding:24px}.box{min-width:520px;max-width:850px;background:linear-gradient(135deg,rgba(13,8,22,.94),rgba(35,15,58,.94));border:2px solid #7c3aed;border-radius:26px;padding:26px 34px;text-align:center;box-shadow:0 0 45px rgba(124,58,237,.32)}.brand{font-size:20px;letter-spacing:.18em;text-transform:uppercase;color:#c4b5fd}.prize{font-size:34px;font-weight:900;margin:10px 0}.main{font-size:56px;font-weight:950;line-height:1}.sub{font-size:20px;color:#ddd6fe;margin-top:12px}.winner{display:none}.winner.show{display:block;animation:pop .45s ease}.round.hidden{display:none}.winnerName{font-size:48px;font-weight:950;color:#fff;margin:8px 0}.tag{font-size:18px;color:#c4b5fd;text-transform:uppercase;letter-spacing:.12em}@keyframes pop{from{opacity:0;transform:scale(.9)}to{opacity:1;transform:scale(1)}}@media(max-width:600px){.box{min-width:0;width:100%}.main{font-size:42px}.prize{font-size:26px}.winnerName{font-size:36px}}</style></head><body><div class="wrap"><div class="box"><div class="brand">d1psy Rewards</div><div id="round" class="round"><div id="prize" class="prize">РОЗЫГРЫШ</div><div id="main" class="main">—</div><div id="sub" class="sub">Подключение…</div></div><div id="winner" class="winner"><div class="tag">Победитель</div><div id="winnerName" class="winnerName">—</div><div id="winnerPrize" class="prize">—</div></div></div></div><script>let lastWinId=null;let hideWinnerAt=0;function showWin(w){if(!w||!w.id||w.id===lastWinId)return;lastWinId=w.id;winnerName.textContent=w.rewards_users?.twitch_display_name||'Победитель';winnerPrize.textContent=w.rewards_prizes?.name||'Приз';winner.classList.add('show');round.classList.add('hidden');hideWinnerAt=Date.now()+7000}async function tick(){try{const s=await(await fetch('/api/public/state',{cache:'no-store'})).json();if(s.latestWin&&Date.now()-new Date(s.latestWin.won_at).getTime()<9000)showWin(s.latestWin);if(hideWinnerAt&&Date.now()>=hideWinnerAt){winner.classList.remove('show');round.classList.remove('hidden');hideWinnerAt=0}if(s.twitchConnectionStatus!=='connected'){main.textContent='OFFLINE';sub.textContent='Twitch не подключён';prize.textContent='РОЗЫГРЫШ'}else if(s.round){prize.textContent='РОЗЫГРЫШ';if(s.round.mode==='messages'){main.textContent=s.round.message_count+' / '+s.round.message_threshold;sub.textContent='сообщений до розыгрыша'}else{const end=new Date(s.round.started_at).getTime()+s.round.interval_seconds*1000;const left=Math.max(0,Math.ceil((end-Date.now())/1000));const m=Math.floor(left/60);const sec=String(left%60).padStart(2,'0');main.textContent=m+':'+sec;sub.textContent='до определения победителя'}}else{prize.textContent='РОЗЫГРЫШ';main.textContent=s.enabled?'ОЖИДАНИЕ':'СТОП';sub.textContent=s.enabled?'Подготовка следующего раунда':'Розыгрыш остановлен'}}catch{main.textContent='ERROR';sub.textContent='Нет связи с сервером'}}tick();setInterval(tick,500)</script></body></html>`));
app.get('/admin',requireAdmin,(_req,res)=>res.send(shell('Admin — d1psy Rewards',`<h1>Rewards Admin</h1><div class="card"><h2>Управление</h2><p class="muted">Приз для каждого нового раунда выбирается сервером случайно из активных призов.</p><div class="row"><button onclick="connect()">Подключить Twitch-чат</button><select id="mode" onchange="syncAmount()"><option value="time">По времени</option><option value="messages">По сообщениям</option></select><input id="amount" type="number" value="60" min="60" max="900"><span id="unit" class="muted">секунд (60–900)</span><button onclick="start()">Старт</button><button onclick="stop()" class="secondary">Стоп</button></div><p id="msg" class="muted"></p></div><div class="card"><h2>Состояние</h2><pre id="out">Загрузка…</pre></div><div class="card"><h2>Победители и отправка</h2><p class="muted">Steam Trade URL виден только администратору. После ручной отправки скина отметьте выигрыш как отправленный.</p><div id="wins" class="wins">Загрузка…</div></div><script>let state=null;function e(v){return String(v??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]))}function syncAmount(){if(mode.value==='messages'){amount.min='50';amount.max='200';amount.value=Math.max(50,Math.min(200,Number(amount.value)||100));unit.textContent='сообщений (50–200)'}else{amount.min='60';amount.max='900';amount.value=Math.max(60,Math.min(900,Number(amount.value)||60));unit.textContent='секунд (60–900)'}}function renderWins(list){wins.innerHTML=list?.length?list.map(w=>{const u=w.rewards_users||{};const p=w.rewards_prizes||{};const pending=w.delivery_status!=='received';const trade=u.steam_trade_url||'';return '<div class="win"><div><div class="label">Победитель</div><b>'+e(u.twitch_login||u.twitch_user_id||'—')+'</b></div><div><div class="label">Приз</div>'+e(p.name||'Приз')+'</div><div><div class="label">Steam Trade URL</div>'+(trade?'<a class="trade" href="'+e(trade)+'" target="_blank" rel="noopener noreferrer">Открыть Trade URL</a>':'<span class="bad">Нет ссылки</span>')+'</div><div class="status '+(pending?'bad':'ok')+'">'+(pending?'Ожидает отправки':'Получено')+'</div><div>'+(pending?'<button onclick="delivered(\''+e(w.id)+'\')">Отправлено</button>':'')+'</div></div>'}).join(''):'Победителей пока нет'}async function load(){let r=await fetch('/api/admin/state',{cache:'no-store'});if(!r.ok){out.textContent='Нет доступа';wins.textContent='Нет доступа';return}state=await r.json();const round=state.round;out.textContent=JSON.stringify({twitch:state.settings.twitch_connection_status,enabled:state.settings.enabled,round:round?{id:round.id,mode:round.mode,prize:round.rewards_prizes?.name,message_count:round.message_count}:null,wins:state.wins.length},null,2);renderWins(state.wins)}async function connect(){msg.textContent='Подключение…';let r=await fetch('/api/admin/twitch/connect',{method:'POST'});let j=await r.json().catch(()=>({}));msg.textContent=r.ok?'Twitch-чат подключён':'Ошибка: '+(j.detail||j.error);setTimeout(load,1200)}async function start(){const m=mode.value;const n=Number(amount.value);msg.textContent='Случайно выбираем приз и запускаем раунд…';let body=m==='messages'?{mode:m,messageThreshold:n}:{mode:m,intervalSeconds:n};let r=await fetch('/api/admin/round/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});let j=await r.json().catch(()=>({}));msg.textContent=r.ok?'Раунд запущен. Приз: '+(j.rewards_prizes?.name||'выбран'):'Старт запрещён: '+(j.error||r.status);load()}async function stop(){await fetch('/api/admin/round/stop',{method:'POST'});msg.textContent='Остановлено';load()}async function delivered(id){if(!await window.dropsoConfirm('Отметить приз как отправленный?'))return;const r=await fetch('/api/admin/wins/'+encodeURIComponent(id)+'/delivered',{method:'POST'});msg.textContent=r.ok?'Выигрыш отмечен как отправленный':'Не удалось обновить статус';load()}syncAmount();load();setInterval(load,5000)</script>`)));

app.listen(PORT,'0.0.0.0',()=>console.log(`d1psy Rewards listening on ${PORT}; channel=${TWITCH_CHANNEL_LOGIN}; eventsub=${!!process.env.TWITCH_EVENTSUB_SECRET}`));



startMarketPilot(db);
