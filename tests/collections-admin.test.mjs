import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {JSDOM} from 'jsdom';
import {collectionsAdminHtml,collectionsAdminJs,collectionImage,installCollectionsAdmin} from '../src/collections-admin.ts';

test('collection preparation: owner-only routes, empty admin form, no public shop route',async()=>{
 const dom=new JSDOM(collectionsAdminHtml);try{const d=dom.window.document;assert(d.getElementById('itemForm'));assert(d.getElementById('groupForm'));assert(d.getElementById('edition'));assert.equal(d.getElementById('catalog').children.length,0);new Function(collectionsAdminJs)}finally{dom.window.close()}
 assert.equal(collectionImage(Buffer.from('<svg></svg>'),'image/svg+xml'),null);
 const app=express();app.use(express.json());const admin=(q,r,next)=>{if(!q.get('x-user'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-user')};next()};
 installCollectionsAdmin(app,{},admin,'https://dropso.test','owner');
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 try{assert.equal((await fetch(base+'/admin/collections')).status,401);assert.equal((await fetch(base+'/admin/collections',{headers:{'x-user':'other'}})).status,403);assert.equal((await fetch(base+'/admin/collections',{headers:{'x-user':'owner'}})).status,200);assert.equal((await fetch(base+'/collections')).status,404);assert.equal((await fetch(base+'/api/admin/collections/items',{method:'POST',headers:{'x-user':'owner','Content-Type':'application/json'},body:'{}'})).status,403)}finally{await new Promise(r=>server.close(r))}
});
test('collections DB: closed release, fixed editions, price checks, idempotent purchases, limits, and exact ledger debit',async()=>{
 const db=new PGlite();try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create table rewards_users(id uuid primary key,banned boolean default false);create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid references rewards_users(id),amount int,transaction_type text,note text);grant select,update on rewards_users to service_role;grant select,insert on rewards_coin_transactions to service_role;");
 await db.exec(await readFile(new URL('../supabase/migrations/20261215110000_collections_admin.sql',import.meta.url),'utf8'));
 const a=randomUUID(),b=randomUUID(),c=randomUUID(),g=randomUUID(),i=randomUUID(),u=randomUUID(),art='a'.repeat(64),req=randomUUID();
 await db.query('insert into rewards_users(id) values($1),($2),($3)',[a,b,c]);
 await db.query("insert into rewards_coin_transactions(user_id,amount,transaction_type) values($1,100,'adjustment'),($2,100,'adjustment'),($3,100,'adjustment')",[a,b,c]);
 await db.query("insert into rewards_collection_groups(id,name) values($1,'Genesis')",[g]);
 await db.query("insert into rewards_collection_art(id,mime,encoded) values($1,'image/png','eA==')",[art]);
 await db.query("insert into rewards_collection_items(id,group_id,art_id,name,rarity,kind,edition_size,price_coins,per_user_limit,status,updated_by) values($1,$2,$3,'Crown','legendary','limited',2,20,1,'ready','owner'),($4,$2,$3,'Gift','common','unlimited',null,1,null,'ready','owner')",[i,g,art,u]);
 await db.query('update rewards_collection_items set per_user_limit=null where id=$1',[i]);
 await db.exec(await readFile(new URL('../supabase/migrations/20261215130000_collections_single_primary.sql',import.meta.url),'utf8'));
 assert.equal((await db.query('select per_user_limit from rewards_collection_items where id=$1',[i])).rows[0].per_user_limit,1);
 await assert.rejects(db.query('update rewards_collection_items set per_user_limit=null where id=$1',[i]),/rewards_collection_limited_single_primary/);
 await assert.rejects(db.query('update rewards_collection_items set per_user_limit=2 where id=$1',[i]),/rewards_collection_limited_single_primary/);
 await db.exec(await readFile(new URL('../supabase/migrations/20261215140000_collections_configurable_primary.sql',import.meta.url),'utf8'));
 await assert.rejects(db.query('update rewards_collection_items set per_user_limit=null where id=$1',[i]),/rewards_collection_limited_primary_cap/);
 await assert.rejects(db.query('update rewards_collection_items set per_user_limit=3 where id=$1',[i]),/rewards_collection_limited_primary_cap/);
 const multi=randomUUID();await db.query("insert into rewards_collection_items(id,group_id,art_id,name,rarity,kind,edition_size,price_coins,per_user_limit,status,updated_by) values($1,$2,$3,'Multi','rare','limited',4,1,2,'ready','owner')",[multi,g,art]);
 const buy=(user,item,request,price)=>db.query('select rewards_collection_purchase($1,$2,$3,$4) as id',[user,item,request,price]);
 await db.exec('set role service_role');await assert.rejects(buy(a,i,req,20),/collections_not_launched/);
 await assert.rejects(db.query('update rewards_collection_items set edition_size=3 where id=$1',[i]),/edition_locked/);
 await db.exec('reset role;update rewards_collections_config set sales_enabled=true;set role service_role');
 await assert.rejects(buy(a,i,req,19),/price_changed/);const first=await buy(a,i,req,20);assert.deepEqual(first.rows,(await buy(a,i,req,20)).rows);
 await assert.rejects(buy(a,i,randomUUID(),20),/purchase_limit/);await assert.rejects(buy(a,u,req,1),/request_conflict/);
 // Simulate a later secondary transfer. It never restores the original buyer's entitlement.
 await db.exec('reset role');await db.query('update rewards_collection_instances set owner_id=$1 where id=$2',[b,first.rows[0].id]);await db.exec('set role service_role');
 await assert.rejects(buy(a,i,randomUUID(),20),/purchase_limit/);
 await buy(b,i,randomUUID(),20);await assert.rejects(buy(c,i,randomUUID(),20),/sold_out/);
 assert.equal(Number((await db.query('select count(*) as n from rewards_collection_instances where item_id=$1 and owner_id=$2',[i,b])).rows[0].n),2);
 await buy(a,u,randomUUID(),1);await buy(a,u,randomUUID(),1);
 assert.deepEqual((await db.query('select serial from rewards_collection_instances where item_id=$1 order by serial',[i])).rows,[{serial:1},{serial:2}]);
 assert.equal(Number((await db.query('select sum(amount) as balance from rewards_coin_transactions where user_id=$1',[a])).rows[0].balance),78);
 assert.equal(Number((await db.query('select count(*) as n from rewards_collection_events')).rows[0].n),4);
 const m1=await buy(c,multi,randomUUID(),1);await buy(c,multi,randomUUID(),1);await assert.rejects(buy(c,multi,randomUUID(),1),/purchase_limit/);
 await db.exec('reset role');await db.query('update rewards_collection_instances set owner_id=$1 where id=$2',[b,m1.rows[0].id]);await db.exec('set role service_role');await assert.rejects(buy(c,multi,randomUUID(),1),/purchase_limit/);
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from rewards_collection_items'),/permission denied/);await assert.rejects(buy(c,u,randomUUID(),1),/permission denied/);
 }finally{await db.close()}
});
