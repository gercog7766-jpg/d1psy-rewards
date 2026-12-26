import test from 'node:test';
import assert from 'node:assert/strict';
import {twitchSession,Reconnect,streamerScopes,streamerSubscriptionScopes,subscriptionScope,presenceScope,hasScopes,subscriptionGrantMatches,viewerScopes} from '../src/twitch-session.ts';
import {persistentLogin} from '../src/persistent-login.ts';
import {presenceJs} from '../src/users-ui.ts';
import {JSDOM} from 'jsdom';
import {accountDesignHtml} from '../src/account-design.ts';

function fixture(t,partner=false){
 const rows={},actor='42',scope=(partner?streamerScopes:viewerScopes).split(' ');
 const token={access_token:'first',refresh_token:'secret',expires_in:3600,scope};
 const state={refreshes:0,validations:0,status:200,refreshStatus:200,actor};
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url.endsWith('/validate')){
   state.validations++;
   if(state.status!==200&&init.headers.Authorization==='OAuth first')return Response.json({},{status:state.status});
   return Response.json({client_id:'client',user_id:state.actor,scopes:scope});
  }
  assert.ok(url.endsWith('/token'));state.refreshes++;
  assert.equal(init.body.get('refresh_token'),'secret');
  return Response.json(state.refreshStatus===200?{...token,access_token:'second'}:{message:'Invalid refresh token'},{status:state.refreshStatus});
 });
 const db={from(name){let patch;return {update(p){patch=p;return this},eq(){return this},select(){if(patch){Object.assign(rows[name],patch);return {data:[{}]}}return this},maybeSingle(){return {data:rows[name]}},upsert(value){rows[name]=value;return {}}}}};
 const auth=twitchSession(db,{key:'key',clientId:'client',clientSecret:'server'});
 async function login(){const seal=await auth.login(actor,token,partner);rows.rewards_device_sessions={twitch_grant:seal('hash')}}
 return {state,auth,login,rows,token,actor};
}
test('device grant is encrypted, bound to device, refreshed once across concurrent requests',async t=>{
 const {auth,login,state,rows}=fixture(t);await login();
 assert.ok(!JSON.stringify(rows).includes('secret'));await assert.rejects(auth.verify('42','wrong'));
 state.status=401;
 await Promise.all(Array.from({length:8},()=>auth.verify('42','hash',true)));
 assert.equal(state.refreshes,1);await auth.verify('42','hash',true);assert.equal(state.refreshes,1);
});
test('revoked refresh ends session, transient failures preserve login',async t=>{
 const {auth,login,state}=fixture(t);await login();
 for(const status of [429,503]){state.status=status;await assert.rejects(auth.verify('42','hash',true),e=>!(e instanceof Reconnect))}
 state.status=401;state.refreshStatus=400;await assert.rejects(auth.verify('42','hash',true),Reconnect);
});
test('partner rewards and login use one grant, revoked channel can recover on next login',async t=>{
 const {auth,login,state,token}=fixture(t,true);
 await assert.rejects(auth.login('42',{...token,scope:viewerScopes.split(' ')},true),Reconnect);
 await login();await auth.verify('42','hash');
 assert.equal((await auth.tokens('42','first')).access,'second');
 await assert.rejects(auth.denied('42','second'),Reconnect);
 await assert.rejects(auth.verify('42','hash'),Reconnect);
 await login();await auth.verify('42','hash',true);state.actor='other';
 await assert.rejects(auth.verify('42','hash',true),Reconnect);
});
test('series endpoints restore device login and logout removes only this device',async()=>{
 const cleared=[];let deleted;
 const db={rpc:async()=>({data:{twitchUserId:'42'}}),from:()=>({delete:()=>({eq:(col,v)=>{deleted=v;return {}}})})};
 const api=persistentLogin(db,'https://dropso.site',()=>null,()=> 'signed');
 const res={locals:{},cookie(){},clearCookie(n){cleared.push(n)}};
 const req={method:'POST',cookies:{rewards_device:'one'}};
 for(const action of ['seriesStart','seriesStop','start','connect']){
  req.path='/api/streamer-pilot/'+action;delete req.cookies.rewards_session;
  await api.middleware(req,res,()=>{});assert.equal(req.cookies.rewards_session,'signed');
 }
 await api.end(req,res);assert.equal(deleted,res.locals.deviceHash);assert.equal(cleared.length,3);
});
test('account logout uses POST and presence script parses',()=>{
 const html=accountDesignHtml('<html><head><title>Личный кабинет — d1psy Rewards</title></head><body><main></main></body></html>');
 const dom=new JSDOM(html);assert.ok(dom.window.document.querySelector('form[method="post"][action="/logout"] button'));
 dom.window.close();new Function(presenceJs);
});

test('visible boss and streamer pages leave on expired login but not on unrelated failures',async()=>{
 const redirects=[],events={},pending=[];
 const window={fetch:async()=>pending.shift(),addEventListener(){}};
 const doc={currentScript:{dataset:{session:'active'}},addEventListener(k,f){events[k]=f}};
 const location={href:'https://dropso.site/bosses',origin:'https://dropso.site',replace:url=>redirects.push(url)};
 function response(status,data,marker=false){
  const r=Response.json(data,{status,headers:marker?{'X-Dropso-Reauth':'1'}:{}});
  Object.defineProperty(r,'url',{value:'https://dropso.site/api/me/boss'});pending.push(r);
 }
 response(200,{});
 new Function('window','document','location','crypto','setInterval','fetch',presenceJs)(window,doc,location,globalThis.crypto,()=>{},(...args)=>window.fetch(...args));
 response(503,{});await window.fetch('/api/me/boss');
 response(401,{error:'invalid_obs'});await window.fetch('/api/me/boss');
 assert.deepEqual(redirects,[]);
 response(401,{error:'twitch_reauth_required'},true);await window.fetch('/api/me/boss');
 response(401,{error:'authentication_required'});await window.fetch('/api/me/boss');
 assert.deepEqual(redirects,['/login-again']);
});

test('partner sign-in requires presence and channel rewards; subscription grant is optional and existing grants remain valid',()=>{
 const core=streamerScopes.split(' '),extra=streamerSubscriptionScopes.split(' ');
 assert.ok(core.includes(presenceScope));assert.ok(core.includes('channel:manage:redemptions'));
 assert.ok(!core.includes(subscriptionScope));assert.ok(extra.includes(subscriptionScope));
 assert.equal(hasScopes(core,true),true);
 assert.equal(hasScopes(extra,true),true);
 assert.equal(hasScopes(core.filter(x=>x!==presenceScope),true),false);
 assert.equal(hasScopes(viewerScopes.split(' '),true),false);
 assert.equal(subscriptionGrantMatches(undefined,'42',true,extra),false);
 assert.equal(subscriptionGrantMatches('43','42',true,extra),false);
 assert.equal(subscriptionGrantMatches('42','42',false,extra),false);
 assert.equal(subscriptionGrantMatches('42','42',true,core),false);
 assert.equal(subscriptionGrantMatches('42','42',true,extra),true);
});
