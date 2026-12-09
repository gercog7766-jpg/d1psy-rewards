import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDonliRealtimeFrame,createDonliPreviewRealtime} from '../src/donli-realtime.ts';
test('Donli Centrifugo frames only wake paid history for the selected streamer',()=>{
 const streamer='a',encode=v=>JSON.stringify(v),pub=(type,streamerId)=>encode({push:{pub:{data:{type,payload:{streamerId}}}}});
 assert.deepEqual(parseDonliRealtimeFrame('{}\n'+encode({id:1,connect:{subs:{'donations:a':{}}}})+'\n'+pub('CREATED','a')+'\n'+pub('CREATED','b')+'\n'+pub('REPEATED','a'),streamer),['ping','connected','changed']);
 assert.deepEqual(parseDonliRealtimeFrame(encode({id:1,error:{code:101}}),streamer),['failed']);assert.deepEqual(parseDonliRealtimeFrame(encode({push:{unsubscribe:{}}}),streamer),['failed']);assert.deepEqual(parseDonliRealtimeFrame('invalid',streamer),[]);
});
test('Donli wake-up connects with a short-lived token, pongs and never counts a socket payload as money',async()=>{
 const events=new Map(),sent=[];let closed=false,changes=0;const socket={addEventListener(k,f){events.set(k,f)},send(v){sent.push(v)},close(){closed=true}};
 const rt=createDonliPreviewRealtime('a',async()=>'rt-secret',()=>changes++,url=>{assert.equal(url,'wss://donli.gg/connection/websocket');return socket});
 try{rt.touch();await new Promise(r=>setImmediate(r));events.get('open')();assert.deepEqual(JSON.parse(sent[0]),{id:1,connect:{token:'rt-secret'}});events.get('message')({data:'{}'});assert.equal(sent[1],'{}');events.get('message')({data:JSON.stringify({id:1,connect:{subs:{'donations:a':{}}}})});assert.equal(rt.state,'connected');assert.equal(changes,1);events.get('message')({data:JSON.stringify({push:{pub:{data:{type:'CREATED',payload:{streamerId:'a',amount:999999999}}}}})});assert.equal(changes,2);events.get('message')({data:JSON.stringify({push:{pub:{data:{type:'REPEATED',payload:{streamerId:'a'}}}}})});assert.equal(changes,2);events.get('close')();assert.equal(rt.state,'polling');assert(closed)}finally{rt.stop()}
});
