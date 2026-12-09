import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
import express from 'express';
import {steamVault,normalizeSteamKeys,validSteamCover,installSteamKeys} from '../src/steam-keys.ts';
import {steamAdminHtml,steamAdminJs,steamLibraryJs} from '../src/steam-keys-ui.ts';
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const game=id(1),game2=id(2),user=id(3),other=id(4),owner='99';
const vault=steamVault('a'.repeat(64));
const codes=['AAAAA-BBBBB-CCCCC','DDDDD-EEEEE-FFFFF','GGGGG-HHHHH-IIIII'];
test('Steam vault normalizes, deduplicates across games, authenticates ciphertext and rejects a different secret',()=>{
 assert.deepEqual(normalizeSteamKeys('aaaaa-bbbbb-ccccc; DDDDD-EEEEE-FFFFF'),codes.slice(0,2));
 assert.throws(()=>normalizeSteamKeys('invalid'),/invalid_keys/);
 assert.throws(()=>steamVault(''),/vault_not_configured/);
 const a=vault.seal(game,codes[0]),b=vault.seal(game2,codes[0]);
 assert.equal(a.digest,b.digest);assert.notEqual(a.ciphertext,b.ciphertext);
 assert(!JSON.stringify(a).includes(codes[0]));
 assert.equal(vault.open({...a,game_id:game}),codes[0]);
 assert.throws(()=>vault.open({...a,game_id:game2}));
 assert.throws(()=>steamVault('b'.repeat(64)).open({...a,game_id:game}));
});
test('closed stock: persistent drafts, global dedup, idempotent issue, remove/restore and immutable recipient history',async()=>{
 const db=new PGlite(),q=(s,p=[])=>db.query(s,p),v=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0];
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key,banned boolean default false,participation_restricted boolean default false);
 create table rewards_admins(twitch_user_id text primary key);
 grant select on rewards_admins to service_role;grant select,update on rewards_users to service_role;
 insert into rewards_admins values('99');`);
 await db.exec(await readFile(new URL('../scripts/sql/steam-key-store-admin.sql',import.meta.url),'utf8'));
 await q("insert into rewards_users(id) values($1),($2)",[user,other]);
 await db.exec('set role service_role');
 await q("insert into rewards_steam_games(id,title,price_coins) values($1,'Game one',200),($2,'Game two',300)",[game,game2]);
 const imp=(g,keys,fp=vault.fingerprint,actor=owner)=>v('select rewards_steam_import($1,$2,$3,$4)',[actor,g,JSON.stringify(keys.map(k=>vault.seal(g,k))),fp]);
 const issue=(g,u,n,fp=vault.fingerprint,actor=owner)=>v('select rewards_steam_issue($1,$2,$3,$4,$5)',[actor,g,u,id(n),fp]);
 const remove=(rev,restore)=>v('select rewards_steam_remove($1,$2,$3,$4)',[owner,game,rev,restore]);
 const catalog=async()=> (await q('select * from rewards_steam_admin_catalog($1)',[owner])).rows.find(r=>r.id===game);
 await assert.rejects(imp(game,codes,vault.fingerprint,'22'),/admin_required/);
 assert.deepEqual(await imp(game,[codes[0],codes[0],codes[1]]),{added:2,duplicates:1});
 assert.deepEqual(await imp(game2,[codes[0]]),{added:0,duplicates:1});
 await assert.rejects(imp(game,[codes[2]],'b'.repeat(64)),/vault_mismatch/);
 assert.equal(Number((await catalog()).available),2);
 await assert.rejects(issue(game,user,10,'b'.repeat(64)),/vault_mismatch/);
 const first=await issue(game,user,10);assert.deepEqual(await issue(game,user,10),first);
 await assert.rejects(issue(game,other,10),/request_conflict/);
 assert.equal(Number((await catalog()).available),1);
 await q("update rewards_steam_games set title='Renamed',price_coins=250,revision=1 where id=$1",[game]);
 await assert.rejects(remove(0,false),/revision_conflict/);
 await remove(1,false);assert((await catalog()).deleted_at);
 await assert.rejects(issue(game,other,11),/game_unavailable/);
 await assert.rejects(imp(game,[codes[2]]),/game_unavailable/);
 const row=(await q('select * from rewards_steam_keys where id=$1',[first.id])).rows[0];
 assert.equal(row.issued_title,'Game one');assert.equal(row.issued_to,user);assert(codes.slice(0,2).includes(vault.open(row)));
 await assert.rejects(q('update rewards_steam_keys set issued_to=$1 where id=$2',[other,first.id]),/steam_key_immutable/);
 await remove(2,true);assert.equal((await catalog()).deleted_at,null);
 const second=await issue(game,other,12);assert.notEqual(second.id,first.id);
 await assert.rejects(issue(game,user,13),/out_of_keys/);
 assert.equal(Number((await catalog()).issued),2);
 assert.deepEqual(await imp(game,[codes[2]]),{added:1,duplicates:0});
 assert.equal(Number((await catalog()).available),1);
 await db.exec('reset role;set role authenticated');
 await assert.rejects(q('select * from rewards_steam_keys'),/permission denied/);
 await assert.rejects(issue(game,user,14),/permission denied/);
 }finally{await db.close()}
});
test('cover enforces JPEG dimensions and rejects SVG and truncated frames',()=>{
 const jpeg=Buffer.from([255,216,255,192,0,17,8,3,132,2,88,3,1,17,0,2,17,0,3,17,0,255,217]);
 assert(validSteamCover(jpeg));const bad=Buffer.from(jpeg);bad[10]=89;assert(!validSteamCover(bad));assert(!validSteamCover(Buffer.from('<svg></svg>')));assert(!validSteamCover(jpeg.subarray(0,12)));
});
test('draft UI previews current fields, excludes removed cards, never enables buy',async()=>{
 new Function(steamAdminJs);new Function(steamLibraryJs);
 const dom=new JSDOM(steamAdminHtml,{url:'https://dropso.test/admin/steam-keys',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
 const games=[{id:game,title:'Game one',price_coins:200,revision:0,archived:false,deleted_at:null,has_cover:false,total:3,available:2,issued:1},{id:game2,title:'Deleted',price_coins:300,revision:1,archived:true,deleted_at:'2026-12-09',has_cover:false,total:1,available:1,issued:0}];
 try{w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};w.fetch=async p=>({ok:true,json:async()=>p.endsWith('/history')?{items:[]}:{games,vaultReady:true,telegramEnabled:false}});
 w.eval(steamAdminJs);await new Promise(r=>setTimeout(r,25));
 assert.equal(d.querySelectorAll('#steamGames .game').length,1);d.querySelector('#steamAllPreview').click();assert.equal(d.querySelectorAll('.steam-store-card').length,1);assert(d.querySelector('.steam-store-card button').disabled);d.querySelector('#steamStoreClose').click();
 d.querySelector('#steamGames button').click();await new Promise(r=>setTimeout(r,10));d.querySelector('#steamName').value='Edited title';d.querySelector('#steamCost').value='250';d.querySelector('#steamCardPreview').click();assert.match(d.querySelector('#steamStoreCards').textContent,/Edited title/);assert.match(d.querySelector('#steamStoreCards').textContent,/250/);assert(d.querySelector('.steam-store-card button').disabled);d.querySelector('#steamStoreClose').click();
 d.querySelector('#steamShowDeleted').click();assert.equal(d.querySelectorAll('#steamGames .game').length,2);assert.match(d.querySelector('#steamGames').textContent,/Восстановить/);
 }finally{w.close()}
});
test('Steam admin owner-only, closed public catalog, Telegram disabled and session-scoped library',async()=>{
 const app=express();app.use(express.json());
 const auth=(q,r,n)=>{if(!q.get('x-user'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-user')};n()};
 const admin=(q,r,n)=>['99','88'].includes(q.get('x-user'))?auth(q,r,n):r.sendStatus(403);
 const sealed=vault.seal(game,codes[0]);const reads=[];
 const db={rpc:async()=>({data:[],error:null}),from(table){let filter;const q={select(){return q},eq(k,v){filter=v;return q},order(){return q},async maybeSingle(){return {data:{id:filter==='11'?user:other,banned:false,participation_restricted:false},error:null}},async range(){reads.push(filter);return {data:filter===user?[{...sealed,game_id:game,issued_title:'Game one',issued_at:'2026-12-09T00:00:00Z'}]:[],error:null}}};return q}};
 installSteamKeys(app,db,admin,auth,{origin:'https://dropso.test',ownerId:owner,secret:'a'.repeat(64),relaySecret:'r'.repeat(40),telegramEnabled:false});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 try{const get=(p,a)=>fetch(base+p,{headers:a?{'x-user':a}:{}});assert.equal((await get('/admin/steam-keys')).status,403);assert.equal((await get('/admin/steam-keys','88')).status,403);assert.equal((await get('/admin/steam-keys','99')).status,200);assert.equal((await get('/steam-keys')).status,404);assert.equal((await get('/api/steam-keys','11')).status,404);
 assert.equal((await get('/api/me/steam-keys')).status,401);const a=await get('/api/me/steam-keys?user_id='+other,'11');assert.match(a.headers.get('cache-control'),/no-store/);assert.equal((await a.json()).items[0].key,codes[0]);assert.deepEqual((await(await get('/api/me/steam-keys','22')).json()).items,[]);assert.deepEqual(reads,[user,other]);
 const relay=await fetch(base+'/api/telegram/steam-keys/relay',{method:'POST',headers:{'Content-Type':'application/json','X-Dropso-Relay-Secret':'r'.repeat(40)},body:JSON.stringify({telegramId:'123'})});assert.equal(relay.status,403);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
