import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {installSeasonAdmin} from '../src/season-two-admin.ts';
import {newRealState,reconcileRealGroup} from '../src/season-two-real.ts';
import {testProgress} from '../src/season-two-test.ts';

test('Season admin edits only the displayed S2 revision and a reset survives synchronization',async()=>{
 const id='10000000-0000-4000-8000-000000000001',season={season:'S2',starts_at:'2026-12-14T21:00:00Z'};
 const state=newRealState('viewer','2026-12-15','S2');
 state.weeks[1]={tasks:[{id:'wBoxWin',label:'Выиграй в Чёрном ящике',sp:600,target:1}],mask:1};
 let profile={user_id:id,revision:0,state};
 const db={from(table){
  let patch=null,single=false;const filters={};
  return {select(){return this},eq(k,v){filters[k]=v;return this},order(){return this},range(){return this},in(){return this},maybeSingle(){single=true;return this},update(data){patch=data;return this},
   then(resolve){
    if(table==='rewards_users')return resolve({data:[{id,twitch_login:'viewer'}]});
    assert.equal(filters.season,'S2');
    if(table==='rewards_s2_live_claims')return resolve({data:[{user_id:id,level:1,track:'free'}]});
    assert.equal(table,'rewards_s2_live_profiles');
    if(patch){assert.equal(filters.revision,profile.revision);profile={...profile,...patch}}
    return resolve({data:structuredClone(single?profile:[profile])});
   }};
 }};
 const app=express();app.use(express.json());const origin='https://dropso.test';
 installSeasonAdmin(app,db,(_q,_r,next)=>next(),origin,async()=>season,async()=>[]);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/api/admin/season-2/users';
 const post=(route,revision,body)=>fetch(url+'/'+id+'/'+route,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({season:'S2',revision,...body})});
 try{
  const before=await (await fetch(url)).json();assert.deepEqual(before.users[0].claimed_levels,['free 1']);assert.equal(before.users[0].sp,600);
  assert.equal((await post('sp',0,{delta:500})).status,200);assert.equal(testProgress(profile.state).level,1);
  assert.equal((await post('sp',0,{delta:500})).status,409);
  const target={task_key:'wBoxWin',period_key:'w1'};
  assert.equal((await post('tasks/reset',1,target)).status,200);
  reconcileRealGroup(profile.state,'w1',profile.state.weeks[1],{mine:[],defuse:[],night:[],word:[],upgrade:[],blackBoxWon:true});
  assert.equal(testProgress(profile.state).sp,500);
  assert.equal((await post('tasks/reset',2,target)).status,200);assert.equal(testProgress(profile.state).sp,1100);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('Season admin reads all user pages without URL-sized UUID lists and retains claims and legacy progress',async()=>{
 const season={season:'S2',starts_at:'2026-12-14T21:00:00Z'};
 const users=Array.from({length:1001},(_,i)=>({id:'10000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),twitch_login:'viewer'+String(i).padStart(2,'0')}));
 const state=newRealState('viewer','2026-12-15','S2');
 state.weeks[1]={tasks:[{id:'wBoxWin',label:'Выиграй в Чёрном ящике',sp:600,target:1}],mask:1};
 delete state.metrics;
 const profiles=[{user_id:users[0].id,revision:1,state},{user_id:users[1000].id,revision:2,state}];
 const claims=[{user_id:users[0].id,level:1,track:'free'},{user_id:users[1000].id,level:2,track:'premium'}];
 profiles.splice(1,0,...users.slice(2,201).map(u=>({user_id:u.id,revision:2,state})));
 claims.splice(1,0,...users.slice(2,501).map(u=>({user_id:u.id,level:2,track:'free'})));
 const batches=[];
 const db={from(table){
  let start=0,end=Infinity,seasonFilter;
  return {select(){return this},eq(k,v){if(k==='season')seasonFilter=v;return this},order(){return this},
   range(a,b){start=a;end=b;return this},in(){assert.fail('unexpected UUID filter')},
   then(resolve){
    if(table==='rewards_users')return resolve({data:users.slice(start,end+1)});
    assert.equal(seasonFilter,'S2');
    batches.push([table,start]);
    assert.ok(['rewards_s2_live_profiles','rewards_s2_live_claims'].includes(table));
    const data=(table==='rewards_s2_live_profiles'?profiles:claims).slice(start,end+1);
    return resolve({data:structuredClone(data)});
   }};
 }};
 const app=express();installSeasonAdmin(app,db,(_q,_r,next)=>next(),'https://dropso.test',async()=>season,async()=>[]);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/admin/season-2/users');
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.season,'S2');assert.equal(data.users.length,1001);
  assert.deepEqual(batches.map(b=>b[1]),[0,100,200,0,500]);
  assert.equal(data.users[0].sp,600);assert.equal(data.users[1000].sp,600);
  assert.deepEqual(data.users[0].claimed_levels,['free 1']);assert.deepEqual(data.users[1000].claimed_levels,['premium 2']);
  assert.ok(data.users[1000].tasks.some(t=>t.task_key==='wBoxWin'&&t.completed_at));
  assert.equal(data.users[1].sp,0);assert.equal(data.users[1].revision,-1);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
