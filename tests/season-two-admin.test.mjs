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
