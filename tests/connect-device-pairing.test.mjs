import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createHash} from 'node:crypto';
import {installConnectDevicePairing} from '../src/connect-device-pairing.ts';
test('browser pairing requires own device proof, explicit authenticated approval and correct actor',async()=>{
 const app=express();app.use(express.json());const issued=[];
 const db={rpc:async(name,b)=>name==='rewards_connect_channel_allowed'?{data:b.p_actor==='100'||b.p_actor==='200',error:null}:(issued.push(b),{data:{ok:true},error:null})};
 const user=(q,r,n)=>{if(!q.get('x-actor'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-actor')};n()};
 installConnectDevicePairing(app,db,user,'https://dropso.test');
 const s=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))}),base='http://127.0.0.1:'+s.address().port;
 const post=(path,b,headers={})=>fetch(base+'/api/connect/pair/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(b)});
 try{
  const begin=await post('begin',{});assert.equal(begin.status,200);assert.match(begin.headers.get('cache-control'),/no-store/);const {id,proof}=await begin.json();assert.notEqual(id,proof);
  const proofHeader={Authorization:'Bearer '+proof},body={id},approval={'x-actor':'200',Origin:'https://dropso.test'};
  assert.deepEqual(await(await post('finish',body,proofHeader)).json(),{status:'pending'});
  assert.equal((await post('approve',body,{Origin:'https://dropso.test'})).status,401);
  assert.equal((await post('approve',body,{'x-actor':'200',Origin:'https://wrong.test'})).status,403);
  assert.equal((await post('approve',body,{'x-actor':'999',Origin:'https://dropso.test'})).status,403);
  assert.equal(issued.length,0);
  assert.deepEqual(await(await post('approve',body,approval)).json(),{ok:true});
  assert.equal(issued.length,1);assert.equal(issued[0].p_actor,'200');assert.equal(issued[0].p_action,'device_key');
  assert.equal((await post('finish',body,{Authorization:'Bearer '+id})).status,404);
  assert.equal((await post('approve',body,{'x-actor':'100',Origin:'https://dropso.test'})).status,409);
  const result=await(await post('finish',body,proofHeader)).json();assert.equal(result.status,'approved');assert.equal(createHash('sha256').update(result.token).digest('hex'),issued[0].p_body.hash);
  assert.deepEqual(await(await post('finish',body,proofHeader)).json(),result);assert.equal(issued.length,1);
 }finally{s.closeAllConnections();await new Promise(r=>s.close(r))}
});
