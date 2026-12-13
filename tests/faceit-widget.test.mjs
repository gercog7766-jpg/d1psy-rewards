import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {faceitStats,recentForm,installFaceitWidget} from '../src/faceit-widget.ts';

const profile={player_id:'p',nickname:'Raven',games:{cs2:{faceit_elo:1988,skill_level:9}}};
function match(id,time,winner){
  return {match_id:id,finished_at:time,teams:{faction1:{players:[{player_id:'p'}]},faction2:{players:[]}},results:{winner}};
}
test('Moscow day uses match end, winner side, deduplication and every history page',async()=>{
  const at=Date.parse('2026-12-13T21:03:00Z'),start=at/1000-180;
  const win=match('a',start,'faction1'),loss=match('b',start+1,'faction2');
  const pages=[Array(100).fill(win),[loss,match('old',start-1,'faction2'),match('unfinished',0,'faction1')]];
  const stats=await faceitStats(profile,at,async path=>{
    const url=new URL(path,'https://example.test');
    assert.equal(url.searchParams.get('offset'),pages.length===2?'0':'100');
    return {items:pages.shift()};
  });
  assert.deepEqual(stats,{day:'2026-12-14',nickname:'Raven',elo:1988,level:9,wins:1,losses:1});
});
test('owner connects profile and protected OBS reads cached data with optional opening ELO',async t=>{
  let row,historyReads=0,extendedReads=0;
  const db={from(){return {
    select(){return {eq(){return {maybeSingle:async()=>({data:row})}}}},
    upsert:async value=>{row=value;return {}}
  }}};
  const app=express();app.use(express.json(),(q,r,next)=>{r.locals.session={twitchUserId:q.get('test-user')};next()});
  installFaceitWidget(app,db,'owner','secret','server-only',async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer server-only');
    if(url.includes('/games/cs2/stats?')){extendedReads++;return Response.json({items:[{stats:{'Match Id':'x',Result:'1',Kills:'18'}}]})}
    if(url.includes('/history?')){historyReads++;return Response.json({items:[match('a',Math.floor(Date.now()/1000),'faction1')]})}
    return Response.json(profile);
  });
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
  const get=(path,init)=>fetch('http://127.0.0.1:'+server.address().port+path,init);
  for(const path of ['/admin/faceit','/api/admin/faceit','/api/obs/faceit'])assert.equal((await get(path)).status,403);
  const headers={'test-user':'owner','Content-Type':'application/json'};
  const save=opening=>get('/api/admin/faceit',{method:'POST',headers,body:JSON.stringify({nickname:'Raven',opening})});
  assert.equal((await save(null)).status,200);
  const config=await (await get('/api/admin/faceit',{headers})).json();
  assert.ok(!JSON.stringify(config).includes('server-only'));
  const overlay=(query='')=>get('/api/obs/faceit'+query,{headers:{Authorization:'Bearer '+config.url.split('#')[1]}}).then(r=>r.json());
  assert.equal((await overlay()).stats.delta,null);
  assert.equal((await overlay()).stats.wins,1);
  assert.equal(historyReads,1);
  assert.equal(extendedReads,0);
  assert.equal((await overlay('?stats=1')).recent.kills,18);
  assert.deepEqual((await overlay('?stats=1')).recent.form,['W']);
  assert.equal(extendedReads,1);
  assert.equal((await save(2010)).status,200);
  assert.equal((await overlay()).stats.delta,-22);
});

test('recent form deduplicates games and keeps missing metrics distinct from zero',()=>{
  const game={stats:{'Match Id':'one',Result:'0',Kills:'0',ADR:'','Headshots %':'30','K/D Ratio':'0.5'}};
  const form=recentForm([game,game,{stats:{'Match Id':'two',Result:'1',Kills:20,ADR:'80'}}]);
  assert.deepEqual(form,{count:2,kills:10,adr:80,hs:30,kr:null,kd:0.5,winrate:50,form:['L','W']});
});

test('two approved streamers have isolated configurations, revocable OBS access and a shared server key',async t=>{
 const partners=new Set(['11','22']),configs=new Map();
 const db={from(table){
  const filters={};let change;
  return {update(v){change=v;return this},async single(){const row=configs.get(filters.broadcaster_id);if(!row)return {error:{message:'missing'}};Object.assign(row,change);return {data:row}},select(){return this},eq(k,v){filters[k]=v;return this},
   async maybeSingle(){const id=filters.broadcaster_id;return {data:table==='rewards_streamer_live_profiles'?(partners.has(id)?{broadcaster_id:id}:null):configs.get(id)||null}},
   async upsert(row){configs.set(row.broadcaster_id,row);return {}}
  };
 }};
 const app=express();app.use(express.json());
 const user=(q,r,n)=>{const id=q.get('user');if(!id)return r.sendStatus(401);r.locals.session={twitchUserId:id};n()};
 installFaceitWidget(app,db,'33','secret','key',async url=>{
  if(url.includes('/history?'))return Response.json({items:[]});
  const name=new URL(url).searchParams.get('nickname')||url.split('/').pop();
  return Response.json({...profile,player_id:name,nickname:name});
 },{user,origin:'https://dropso.test'});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port;
 const call=(id,path='/api/streamer/faceit',init={})=>fetch(base+path,{...init,headers:{user:id,...init.headers}});
 const save=(id,name,origin)=>call(id,undefined,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({nickname:name,opening:1700,broadcaster_id:'22'})});
 assert.equal((await call('44','/streamer/faceit')).status,403);
 assert.equal((await call('','/streamer/faceit')).status,401);
 assert.match(await (await call('11','/streamer/faceit')).text(),/api\/streamer\/faceit/);
 assert.equal((await save('11','A','https://other.test')).status,403);
 for(const [id,name] of [['11','A'],['22','B']])assert.equal((await save(id,name,'https://dropso.test')).status,200);
 const a=await (await call('11')).json(),b=await (await call('22')).json();
 assert.equal(a.nickname,'A');assert.equal(b.nickname,'B');assert.notEqual(a.url,b.url);
 const obs=token=>fetch(base+'/api/obs/faceit',{headers:{authorization:'Bearer '+token}});
 const token=a.url.split('#')[1];
 const style={accent:'#6040ff',panel:'#0f1122',glow:false};
 const setTheme=body=>call('11','/api/streamer/faceit/appearance',{method:'POST',headers:{Origin:'https://dropso.test','Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await setTheme({...style,accent:'bad'})).status,400);
 assert.equal((await setTheme(style)).status,200);
 assert.deepEqual((await (await obs(token)).json()).stats.appearance,style);
 assert.deepEqual((await (await call('11')).json()).appearance,style);
 assert.deepEqual((await (await call('22')).json()).appearance,{});
 assert.equal((await (await obs(token)).json()).stats.nickname,'A');
 assert.equal((await (await obs(b.url.split('#')[1])).json()).stats.nickname,'B');
 assert.equal((await obs(token.replace('11.','22.'))).status,403);
 partners.delete('11');assert.equal((await obs(token)).status,403);
});
