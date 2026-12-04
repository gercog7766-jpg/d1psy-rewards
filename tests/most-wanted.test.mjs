import test from 'node:test';
import assert from 'node:assert/strict';
import {wantedDraft,wantedComplete,wantedRecipients,wantedTasks,installMostWanted,wantedPeriod} from '../src/most-wanted.ts';
import express from 'express';
import {scopedLiveMetrics,readWantedProgress} from '../src/most-wanted-progress.ts';
import {wantedPlayerHtml,wantedPlayerJs} from '../src/most-wanted-player-ui.ts';

const prizeId='1a28b1e6-74ae-4d34-a78d-e7b46b3a9c01';
const contract={broadcaster:'511100980',prizeId,tasks:[{id:'chat',target:1300},{id:'watch',target:900}]};
const draft={endDate:'2026-12-05',revision:-1,contracts:[contract]};
test('owner can configure weekly tasks and arbitrary positive targets for up to two distinct channels',()=>{
 assert(wantedDraft.safeParse(draft).success);
 assert(wantedDraft.safeParse({...draft,contracts:[contract,{...contract,broadcaster:'2'}]}).success);
 for(const contracts of [[contract,contract],[contract,{...contract,broadcaster:'2'},{...contract,broadcaster:'3'}],[{...contract,tasks:[]}],[{...contract,tasks:[{id:'raid',target:2}]}],[{...contract,tasks:[{id:'chat',target:0}]}],[{...contract,tasks:[{id:'chat',target:1},{id:'chat',target:2}]}]])assert(!wantedDraft.safeParse({...draft,contracts}).success);
 assert(wantedDraft.safeParse({...draft,endDate:'2026-12-08'}).success);
 assert(!wantedDraft.safeParse({...draft,endDate:'2026-12-32'}).success);
 assert(!wantedTasks.some(t=>['raid','bossWin'].includes(t.id)));
});
test('short contract ends at midnight following the selected date in Moscow and preserves its start',()=>{
 const p=wantedPeriod('2026-12-05','2026-12-04');assert.deepEqual(p,{start:'2026-12-04',endDate:'2026-12-05',days:2,end:'2026-12-05T21:00:00.000Z'});
 assert.deepEqual(wantedPeriod('2026-12-05','2026-12-05',p.start),p);
 assert.deepEqual(wantedPeriod('2026-12-05','2026-12-06',p.start),p);
 assert.equal(wantedPeriod('2026-12-13','2026-12-04').start,'2026-12-07');assert.equal(wantedPeriod('2026-12-13','2026-12-04').days,7);
 assert.throws(()=>wantedPeriod('2026-12-05','2026-12-04','2026-11-28'));
});
test('every successful participant qualifies independently; unavailable data never completes a task',()=>{
 assert.deepEqual(wantedRecipients(contract.tasks,{a:{chat:1300,watch:900},b:{chat:1400,watch:900},c:{chat:1299,watch:900},d:{chat:1300,watch:null}}),['a','b']);
 assert(!wantedComplete([],{}));
});
test('channel-scoped watch, chat and distinct broadcast metrics never mix streamers',()=>{
 const rows=[{broadcaster:'1',seconds:120,messages:12},{broadcaster:'1',seconds:61,messages:3},{broadcaster:'2',seconds:9000,messages:1300}];
 const visits=[{broadcaster:'1',stream_id:'a'},{broadcaster:'1',stream_id:'a'},{broadcaster:'1',stream_id:'b'},{broadcaster:'2',stream_id:'c'}];
 assert.deepEqual(scopedLiveMetrics(rows,visits,'1'),{watch:3,chat:15,streams:2});
 assert.deepEqual(scopedLiveMetrics(rows,visits,'2'),{watch:150,chat:1300,streams:1});
});
test('preview queries channel and week explicitly and refuses incomplete tracking history',async()=>{
 const clauses=[];const data={rewards_live_economy_daily:[{broadcaster:'1',seconds:600,messages:30}],rewards_s2_stream_visits:[{broadcaster:'1',stream_id:'a'}],rewards_s2_stream_tracking:{started_at:'2026-12-08T00:00:00Z'}};
 const db={from(table){const q={};for(const method of ['select','eq','gte','lt','limit','maybeSingle'])q[method]=(...args)=>{clauses.push([table,method,...args]);return q};q.then=(resolve)=>resolve({data:data[table],error:null});return q}};
 assert.deepEqual(await readWantedProgress(db,'user','2026-12-07','1','1',['watch','chat','streams']),{watch:10,chat:30,streams:null});
 for(const table of ['rewards_live_economy_daily','rewards_s2_stream_visits']){assert(clauses.some(x=>x[0]===table&&x[1]==='eq'&&x[2]==='broadcaster'&&x[3]==='1'));assert(clauses.some(x=>x[0]===table&&x[1]==='lt'&&x[3]==='2026-12-14'))}
 clauses.length=0;await readWantedProgress(db,'user','2026-12-04','1','1',['watch','chat','streams'],2);for(const table of ['rewards_live_economy_daily','rewards_s2_stream_visits']){assert(clauses.some(x=>x[0]===table&&x[1]==='gte'&&x[3]==='2026-12-04'));assert(clauses.some(x=>x[0]===table&&x[1]==='lt'&&x[3]==='2026-12-06'))}
});
test('player preview has an isolated demo, guaranteed reward, and completed state',()=>{
 assert.doesNotThrow(()=>new Function(wantedPlayerJs));
 assert.match(wantedPlayerHtml,/mwDemo/);assert.match(wantedPlayerHtml,/награды не начисляются/);assert.match(wantedPlayerJs,/КОНТРАКТ ВЫПОЛНЕН/);assert.match(wantedPlayerJs,/Только у этого стримера/);
});
test('all preview resources are restricted to the configured owner',async()=>{
 const app=express();installMostWanted(app,{},(q,r,n)=>{const actor=q.get('x-test-actor');if(!actor)return r.sendStatus(401);r.locals.session={twitchUserId:actor};n()},'511100980','http://localhost');
 const server=app.listen(0,'127.0.0.1');try{await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port;for(const path of ['/most-wanted','/most-wanted/art.webp','/admin/most-wanted-preview.js','/api/admin/most-wanted/preview?week=2026-12-07']){assert.equal((await fetch(url+path)).status,401);assert.equal((await fetch(url+path,{headers:{'x-test-actor':'2'}})).status,403)}const owner=await fetch(url+'/most-wanted',{headers:{'x-test-actor':'511100980'}});assert.equal(owner.status,200);assert.match(await owner.text(),/MOST <em>WANTED/)}finally{await new Promise(r=>server.close(r))}
});
test('saving an end date persists the original start and the default selection finds that active draft',async()=>{
 const today=new Date(Date.now()+3*3600000).toISOString().slice(0,10),endDate=new Date(Date.parse(today)+86400000).toISOString().slice(0,10),records=new Map();
 const db={from(table){let filter=[],mode='select',payload;const q={select(){return q},eq(k,v){filter.push([k,v]);return q},in(k,v){filter.push([k,v]);return q},gt(){return q},limit(){return q},order(){return q},maybeSingle(){return q},single(){return q},insert(v){mode='insert';payload=v;return q},update(v){mode='update';payload=v;return q},then(resolve){let data;if(table==='rewards_s2_test_profiles'){const actor=filter.find(([k])=>k==='actor')?.[1];if(mode==='insert'){records.set(payload.actor,payload);data=payload}else if(mode==='update'){data={...records.get(actor),...payload};records.set(actor,data)}else data=Array.isArray(actor)?[...records.values()].filter(r=>actor.includes(r.actor)):records.get(actor)||null}else if(table==='rewards_streamers')data=[{twitch_broadcaster_id:'511100980',twitch_login:'d1psy_off'}];else if(table==='rewards_prizes')data=[{id:prizeId}];else data=[];return resolve({data,error:null})}};return q}};
 const app=express();app.use(express.json());installMostWanted(app,db,(_q,r,n)=>{r.locals.session={twitchUserId:'511100980'};n()},'511100980','http://localhost');const server=app.listen(0,'127.0.0.1');try{await new Promise(r=>server.once('listening',r));const url='http://127.0.0.1:'+server.address().port+'/api/admin/most-wanted';const post=await fetch(url,{method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},body:JSON.stringify({endDate,revision:-1,contracts:[contract]})});assert.equal(post.status,200);assert.equal((await post.json()).start,today);const get=await fetch(url);assert.equal(get.status,200);const d=await get.json();assert.equal(d.endDate,endDate);assert.equal(d.start,today);assert.equal(d.days,2);assert.equal(d.contracts.length,1)}finally{await new Promise(r=>server.close(r))}
});
