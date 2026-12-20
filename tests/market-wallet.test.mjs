import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startMarketPilot} from '../src/market-pilot.ts';
test('disabled public scope, wrong recipient and disputes stop buy-for; lost response is never repurchased',async t=>{
 const env={DROPSO_MARKET_KEY:'fake',DROPSO_MARKET_TWITCH_ID:'11',DROPSO_MARKET_PARTNER:'123',DROPSO_MARKET_LIVE:'1'};
 const original={...process.env};
 Object.assign(process.env,env);
 delete process.env.DROPSO_MARKET_AUTHORIZED_SCOPE;
 t.after(()=>{process.env=original});
 const calls=[];
 let job,dispute=false,partner='456',next,scheduled;
 t.mock.method(globalThis,'setTimeout',(fn,ms)=>{next=fn;scheduled(ms);return {unref(){}}});
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url.pathname.split('/').pop());
  if(url.pathname.endsWith('/buy-for'))throw Error('connection lost');
  return {ok:true,json:async()=>({success:true,currency:'RUB',money:100})};
 });
 const db={from(table){
  let change,filters={};
  return {
   select(){return this},eq(k,v){filters[k]=v;return this},in(){return this},order(){return this},limit(){return this},
   upsert(){return {data:[]}},update(data){change=data;return this},maybeSingle(){return this},
   then(resolve){
    if(table==='rewards_users')return resolve({data:{steam_trade_url:'https://steamcommunity.com/tradeoffer/new/?partner='+partner+'&token=abcdefgh',steam_trade_url_valid:true,banned:false,participation_restricted:false}});
    if(filters.state==='review')return resolve({data:dispute?[{}]:[]});
    if(change)Object.assign(job,change);
    resolve({data:[job]});
   }
  };
 }};
 function reset(){job={actor:'22',partner:'456',order_id:'abc',hash_name:'skin',cap:500,state:'queued',reserved:new Date().toISOString()}}
 function step(){return new Promise(resolve=>{scheduled=resolve;next()})}
 reset();next=()=>startMarketPilot(db);
 await step();assert.equal(job.state,'manual');
 process.env.DROPSO_MARKET_AUTHORIZED_SCOPE='recipients';next=()=>startMarketPilot(db);
 reset();dispute=true;await step();assert.equal(job.state,'manual');
 reset();dispute=false;partner='789';await step();assert.equal(job.state,'manual');
 assert.equal(calls.includes('buy-for'),false);
 reset();partner='456';assert.equal(await step(),30000);
 assert.equal(job.state,'checking');job.checked=null;
 await step();assert.equal(calls.at(-1),'get-buy-info-by-custom-id');
 assert.equal(calls.filter(x=>x==='buy-for').length,1);
});
