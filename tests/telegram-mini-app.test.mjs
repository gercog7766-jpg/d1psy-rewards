import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';
import express from 'express';
import {createRelay,verifyMiniInitData} from '../scripts/telegram-relay.mjs';
import {installTelegramMiniApp,decodeMiniSession,miniDailyState} from '../src/telegram-mini-app.ts';
import {miniHtml,miniJs} from '../src/telegram-mini-app-ui.ts';
const bot='123456:example_token',relaySecret='r'.repeat(48),sessionSecret='s'.repeat(48),origin='https://dropso.site';
function initData(id=123,when=Math.floor(Date.now()/1000)){
 const params=new URLSearchParams({auth_date:String(when),query_id:'query',user:JSON.stringify({id,first_name:'Tester'})});
 const check=[...params.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 params.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(bot).digest()).update(check).digest('hex'));
 return params.toString()
}
async function listen(app){const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));return {server,base:'http://127.0.0.1:'+server.address().port}}
async function close(server){server.closeAllConnections();await new Promise(r=>server.close(r))}
test('Telegram initData authenticates signed user and rejects forged, stale or duplicate data',()=>{
 const raw=initData();assert.equal(verifyMiniInitData(raw,bot).telegramId,'123');
 const changed=new URLSearchParams(raw);changed.set('user',JSON.stringify({id:456}));assert.equal(verifyMiniInitData(changed.toString(),bot),null);
 assert.equal(verifyMiniInitData(raw,bot+'other'),null);assert.equal(verifyMiniInitData(initData(123,Math.floor(Date.now()/1000)-301),bot),null);assert.equal(verifyMiniInitData(raw+'&user=%7B%7D',bot),null);assert.equal(verifyMiniInitData(initData(123,Math.floor(Date.now()/1000)+60),bot),null)
});
test('relay opens Mini App from a private chat and verifier requires existing shared secret',async()=>{
 const calls=[];const relay=createRelay({token:bot,webhookSecret:'w'.repeat(48),relaySecret,webhookUrl:'https://test.onrender.com/telegram-webhook',fetcher:async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return {ok:true,json:async()=>({ok:true,result:{}})}}});
 await relay.process({message:{chat:{type:'private',id:123},from:{id:123},text:'/app'}});assert.equal(calls.at(-1).body.reply_markup.inline_keyboard[0][0].web_app.url,origin+'/telegram/app');
 const {server,base}=await listen(relay.server);try{const post=(secret,body)=>fetch(base+'/mini-app/verify',{method:'POST',headers:{'Content-Type':'application/json','X-Dropso-Relay-Secret':secret},body:JSON.stringify(body)});assert.equal((await post('wrong',{initData:initData()})).status,403);assert.equal((await post(relaySecret,{initData:initData(),userId:'other'})).status,400);assert.equal((await post(relaySecret,{initData:'user=123'})).status,401);const d=await(await post(relaySecret,{initData:initData()})).json();assert.equal(d.telegramId,'123');assert(!JSON.stringify(d).includes(bot))}finally{await close(server)}
});
test('Mini App authorizes only linked user, serves real paged data, shares bonus RPC and refuses relinked sessions',async()=>{
 const uid=randomUUID(),other=randomUUID(),tables={rewards_bonus_telegram_links:[{telegram_id:'123',user_id:uid}],rewards_users:[{id:uid,twitch_login:'alice',twitch_display_name:'Alice',xp_total:600,banned:false,participation_restricted:false,steam_trade_url:'secret'},{id:other,twitch_login:'bob',xp_total:0,banned:false,participation_restricted:false}],rewards_coin_transactions:[{id:'a',user_id:uid,amount:50},{id:'b',user_id:other,amount:999}],rewards_daily_bonus:[],rewards_season_progress:[{user_id:uid,season_id:'s1',sp:1000}],rewards_wins:[{id:'a',user_id:uid,choice_status:'awaiting_choice',delivery_status:'pending',rewards_prizes:{name:'Skin A',image_url:'https://dropso.site/a.webp',sell_price_coins:10}},{id:'b',user_id:other,choice_status:'awaiting_choice',delivery_status:'pending',rewards_prizes:{name:'Private Bob'}},{id:'c',user_id:uid,choice_status:'sold',delivery_status:'pending',rewards_prizes:{name:'Sold'}}]},calls=[];
 const db={from(name){let rows=tables[name].slice(),count=null,head=false;const q={select(_cols,opts){head=!!opts?.head;if(opts?.count)count=rows.length;return q},eq(k,v){rows=rows.filter(x=>x[k]===v);if(count!==null)count=rows.length;return q},neq(k,v){rows=rows.filter(x=>x[k]!==v);if(count!==null)count=rows.length;return q},or(){return q},order(){return q},range(a,b){rows=rows.slice(a,b+1);return q},maybeSingle:async()=>({data:rows[0]||null,error:null}),then(resolve){return Promise.resolve({data:head?null:rows,count,error:null}).then(resolve)}};return q},rpc:async(name,args)=>{calls.push({name,args});return {data:name==='rewards_claim_daily_bonus'?{amount:1,already_claimed:false}:{linked:true,enabled:{skin:'now'}},error:null}}};
 const old=process.env.BONUS_TELEGRAM_RELAY_SECRET;process.env.BONUS_TELEGRAM_RELAY_SECRET=relaySecret;
 const app=express();app.use(express.json());installTelegramMiniApp(app,db,async()=>({rows:[{userId:uid,tickets:12},{userId:other,tickets:88}]}),origin,sessionSecret,async(url,opts)=>{assert(url.endsWith('/mini-app/verify'));assert.equal(opts.headers['X-Dropso-Relay-Secret'],relaySecret);const d=verifyMiniInitData(JSON.parse(opts.body).initData,bot);return {ok:!!d,status:d?200:401,json:async()=>({ok:!!d,...d})}});
 const {server,base}=await listen(app);try{
 const post=(path,body,token='',from=origin)=>fetch(base+path,{method:'POST',headers:{Origin:from,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 assert.equal((await post('/api/telegram/app/auth',{initData:initData()},'','https://evil.test')).status,403);
 assert.equal((await post('/api/telegram/app/auth',{initData:initData(456)})).status,403);
 const auth=await(await post('/api/telegram/app/auth',{initData:initData()})).json();assert(auth.token);assert.equal(decodeMiniSession(auth.token,sessionSecret).userId,uid);assert.equal(decodeMiniSession(auth.token+'x',sessionSecret),null);assert.equal(decodeMiniSession(auth.token,sessionSecret,Date.now()+31*60000),null);
 assert.equal((await post('/api/telegram/app',{action:'state'})).status,401);
 const d=await(await post('/api/telegram/app',{action:'state'},auth.token)).json();assert.equal(d.balance,50);assert.equal(d.inventoryCount,1);assert.equal(d.profile.login,'alice');assert.equal(d.notifications.skin,true);assert(!JSON.stringify(d).includes('secret'));assert(!JSON.stringify(d).includes(other));
 const list=await(await post('/api/telegram/app',{action:'inventory',page:0},auth.token)).json();assert.equal(list.total,1);assert.deepEqual(list.items.map(x=>x.name),['Skin A']);
 assert.equal((await post('/api/telegram/app',{action:'daily',userId:other},auth.token)).status,400);
 assert.equal((await post('/api/telegram/app',{action:'daily'},auth.token)).status,200);assert(calls.some(x=>x.name==='rewards_claim_daily_bonus'&&x.args.p_user_id===uid));
 assert.equal((await post('/api/telegram/app',{action:'notice',kind:'boss',enabled:true},auth.token)).status,200);assert(calls.some(x=>x.name==='rewards_tg_notice_settings'&&x.args.p_telegram==='123'&&x.args.p_kind==='boss'));
 tables.rewards_bonus_telegram_links[0].user_id=other;assert.equal((await post('/api/telegram/app',{action:'state'},auth.token)).status,403);
 const html=await fetch(base+'/telegram/app');assert.equal(html.status,200);assert((await html.text()).includes('dropso-mini-app-v1'));assert(html.headers.get('cache-control').includes('no-store'));
 }finally{if(old===undefined)delete process.env.BONUS_TELEGRAM_RELAY_SECRET;else process.env.BONUS_TELEGRAM_RELAY_SECRET=old;await close(server)}
});
test('daily series uses Moscow date and actual seven-day reward schedule',()=>{
 const at=Date.parse('2026-12-07T21:05:00Z');assert.deepEqual(miniDailyState({last_claim_date:'2026-12-07',streak_day:3},at).nextAmount,10);assert.equal(miniDailyState({last_claim_date:'2026-12-08',streak_day:4},at).claimed,true)
});
test('Mini App UI renders only authenticated data and navigates to inventory',async()=>{
 const dom=new JSDOM(miniHtml,{url:origin+'/telegram/app',runScripts:'outside-only'}),w=dom.window,d=w.document;const calls=[];w.scrollTo=()=>{};w.Telegram={WebApp:{initData:'signed',ready(){},expand(){}}};w.AbortSignal.timeout=()=>undefined;
 w.fetch=async(path,opts)=>{const body=JSON.parse(opts.body);calls.push({path,body,headers:opts.headers});return {ok:true,json:async()=>path.endsWith('/auth')?{token:'signed-session'}:body.action==='inventory'?{items:[{name:'<img src=x>',value:5}],total:1,page:0}:{profile:{name:'<b>Alice</b>',login:'alice',level:3,rank:'ROOKIE',levelXp:1,nextXp:10},balance:44,inventoryCount:1,daily:{claimed:false,nextDay:1,nextAmount:1,rewards:[1,3,5,10,15,25,40]},season:{name:'S1',level:2,sp:500,status:'active',into:1,next:2},winterfest:{tickets:12},notifications:{skin:true}}}};
 try{w.eval(miniJs);await new Promise(r=>setTimeout(r,25));assert.equal(d.getElementById('content').hidden,false);assert.equal(d.getElementById('balance').textContent,'44');assert.equal(d.getElementById('name').textContent,'<b>Alice</b>');assert.equal(d.getElementById('name').children.length,0);d.querySelector('#nav [data-view="inventory"]').click();await new Promise(r=>setTimeout(r,25));assert.equal(d.getElementById('inventory').hidden,false);assert(d.getElementById('items').textContent.includes('<img src=x>'));assert.equal(d.querySelectorAll('#items img').length,0);assert(calls.every(x=>x.path.endsWith('/auth')||x.headers.Authorization==='Bearer signed-session'));}finally{w.close()}
});
