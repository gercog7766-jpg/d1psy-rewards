import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {donliVault,installPartnerDonli} from '../src/partner-donli.ts';
const id='10000000-0000-4000-8000-000000000001',event='20000000-0000-4000-8000-000000000001';
test('Donli credentials use authenticated encryption bound to partner and profile',()=>{
 const v=donliVault('test-secret'),c=v.seal('456',id,'private-token');assert(!c.includes('private-token'));assert.equal(v.unseal('456',id,c),'private-token');assert.throws(()=>v.unseal('789',id,c));assert.throws(()=>v.unseal('456',event,c));assert.throws(()=>donliVault('other').unseal('456',id,c));
});
test('Donli schema isolates credentials and draft configuration from client roles',async()=>{
 const db=new PGlite();try{await db.exec("create role anon;create role authenticated;create role service_role;create table public.rewards_streamer_live_profiles(broadcaster_id text primary key);insert into public.rewards_streamer_live_profiles values('456'),('789');");await db.exec(await readFile(new URL('../scripts/sql/partner-donli-credentials.sql',import.meta.url),'utf8'));await db.exec("set role service_role;insert into public.rewards_partner_donli_credentials values('456','10000000-0000-4000-8000-000000000001','demo','cipher',now());");await assert.rejects(db.exec("insert into public.rewards_partner_donli_credentials values('789','10000000-0000-4000-8000-000000000001','demo','cipher',now());"));await db.exec("reset role;set role anon;");await assert.rejects(db.query('select * from public.rewards_partner_donli_credentials'));await assert.rejects(db.query('select * from public.rewards_irl_preview_config'));}finally{await db.close()}
});
test('only approved partners can connect Donli and a profile cannot be claimed twice',async()=>{
 const records=new Map(),configs=new Map(),approved=new Set(['456','789']),requests=[];
 const db={from(table){let filter={},operation='read',payload;const rows=()=>table==='rewards_streamer_live_profiles'?[...approved].map(broadcaster_id=>({broadcaster_id,login:'p'+broadcaster_id,status:'approved'})):table==='rewards_partner_donli_credentials'?[...records.values()]:[...configs.values()];const get=()=>rows().filter(x=>Object.entries(filter).every(([k,v])=>x[k]===v));const q={select(){return q},eq(k,v){filter[k]=v;return q},limit(){return q},upsert(p){operation='upsert';payload=p;return q},delete(){operation='delete';return q},maybeSingle(){return Promise.resolve({data:get()[0]||null,error:null})},then(resolve){let data=get();if(operation==='upsert'){if(table==='rewards_partner_donli_credentials'){if([...records.values()].some(x=>x.streamer_id===payload.streamer_id&&x.broadcaster_id!==payload.broadcaster_id))return Promise.resolve({error:{code:'23505'}}).then(resolve);records.set(payload.broadcaster_id,payload)}else configs.set(payload.owner_id,payload);data=[]}if(operation==='delete'){for(const row of data)records.delete(row.broadcaster_id);data=[]}return Promise.resolve({data,error:null}).then(resolve)}};return q}};
 const app=express();app.use(express.json());const auth=(q,r,n)=>{const a=q.get('x-actor');if(!a)return r.sendStatus(401);r.locals.session={twitchUserId:a};n()};const admin=(q,r,n)=>auth(q,r,()=>q.get('x-actor')==='123'?n():r.sendStatus(403));
 const from=new Date(Date.now()-60000).toISOString(),createdAt=new Date(Date.now()-30000).toISOString();const donation={id:event,streamerId:id,createdAt,amount:250,currency:'RUB',donorName:'unverified',status:'QUEUED',statusChangedAt:createdAt};
 installPartnerDonli(app,db,auth,{origin:'https://dropso.test',encryptionKey:'secret',fetcher:async(url,opts)=>{requests.push(String(url));assert.equal(opts.headers.Authorization,'Bearer token-value');if(String(url).includes('/profiles/me'))return Response.json({id,nickname:'demo',donationPageUrl:'https://donli.gg/d/demo'});if(String(url).includes('/realtime-tokens'))return Response.json({token:'rt'});return Response.json({content:[donation,donation],hasNext:false})}});
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port;
 const call=(path,a,body)=>fetch(base+path,{headers:{...(a?{'x-actor':a}:{}),...(body?{'Content-Type':'application/json','Origin':'https://dropso.test'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 try{
  assert.equal((await call('/api/partner-live/donli','999',{token:'token-value'})).status,403);
  const c=await call('/api/partner-live/donli','456',{token:'token-value'});assert.equal(c.status,200);assert(!JSON.stringify(await c.json()).includes('token-value'));assert(!records.get('456').ciphertext.includes('token-value'));
  assert.equal((await call('/api/partner-live/donli','789',{token:'token-value'})).status,409);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
