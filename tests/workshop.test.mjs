import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHash,randomFillSync} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {JSDOM} from 'jsdom';
import {workshopImage,WORKSHOP_PNG_MAX,WORKSHOP_SOURCE_MAX} from '../src/workshop-image.ts';
import {workshopHtml,workshopJs} from '../src/workshop-ui.ts';
import {installWorkshop} from '../src/workshop.ts';
import {collectionsAdminHtml,collectionsAdminJs} from '../src/collections-admin.ts';
const migrations=['20261215110000_collections_admin.sql','20261215130000_collections_single_primary.sql','20261215140000_collections_configurable_primary.sql','20261215160000_collections_market_release.sql','20261216210000_collection_workshop.sql','20261217001000_workshop_gallery.sql','20261217013000_workshop_image_transport.sql'];
function png(w=8,h=8,alpha=true,detailed=false){
 const crc=b=>{let c=0xffffffff;for(const byte of b){c^=byte;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1}return (c^0xffffffff)>>>0};
 const chunk=(type,data)=>{const head=Buffer.alloc(8);head.writeUInt32BE(data.length);head.write(type,4);const checksum=Buffer.alloc(4);checksum.writeUInt32BE(crc(Buffer.concat([head.subarray(4),data])));return Buffer.concat([head,data,checksum])};
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 const scan=Buffer.alloc(h*(1+w*4));if(detailed)randomFillSync(scan);for(let y=0;y<h;y++){scan[y*(1+w*4)]=0;for(let x=0;x<w;x++){let i=y*(1+w*4)+1+4*x;if(!detailed)scan[i]=200;scan[i+3]=alpha&&x<Math.max(1,Math.ceil(w*.02))?0:255}}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
}
let detailedPng;const expanded=()=>detailedPng??=png(1024,1024,true,true);
test('Workshop validates decoded transparency, image dimensions, CRC and size, has a custom upload form and protected endpoints',async()=>{
 const good=png();assert.equal(workshopImage(good).width,8);assert.equal(workshopImage(good).id,createHash('sha256').update('image/png').update(good).digest('hex'));
 assert.equal(workshopImage(png(8,8,false)),null);assert.equal(workshopImage(png(1025,8)),null);assert.equal(workshopImage(Buffer.alloc(WORKSHOP_PNG_MAX+1)),null);const expandedPng=expanded();assert(expandedPng.length>WORKSHOP_SOURCE_MAX&&expandedPng.length<WORKSHOP_PNG_MAX);assert.equal(workshopImage(expandedPng).width,1024);const corrupt=Buffer.from(good);corrupt[35]^=255;assert.equal(workshopImage(corrupt),null);assert.equal(workshopImage(good.subarray(0,good.length-1)),null);
 new Function(workshopJs);new Function(collectionsAdminJs);const dom=new JSDOM(workshopHtml);try{const d=dom.window.document;assert(d.getElementById('wsDrop'));assert(d.getElementById('wsRights'));assert(d.getElementById('wsQuota'));assert(d.getElementById('wsPublished'))}finally{dom.window.close()}
 assert(collectionsAdminHtml.includes('id="authorLogin"'));assert(collectionsAdminHtml.includes('id="workshopQueue"'));
 const app=express();app.use(express.json());const user=(q,r,n)=>{if(!q.get('x-user'))return r.sendStatus(401);r.locals.session={twitchUserId:'1'};n()};let calls=0;
 installWorkshop(app,{rpc:async()=>{calls++;return {data:{id:randomUUID()}}}},user,'https://dropso.test');
 const s=app.listen(0,'127.0.0.1');await new Promise(r=>s.once('listening',r));const base='http://127.0.0.1:'+s.address().port;
 try{
  assert.equal((await fetch(base+'/workshop')).status,401);assert.equal((await fetch(base+'/workshop',{headers:{'x-user':'1'}})).status,200);
  const headers={'x-user':'1','Content-Type':'image/png','X-Workshop-Name':'Test','X-Workshop-Description':'','X-Workshop-Request':randomUUID(),'X-Workshop-Rights':'yes'};
  assert.equal((await fetch(base+'/api/me/workshop',{method:'POST',headers,body:good})).status,403);
  headers.Origin='https://dropso.test';assert.equal((await fetch(base+'/api/me/workshop',{method:'POST',headers,body:png(8,8,false)})).status,400);
  assert.equal((await fetch(base+'/api/me/workshop',{method:'POST',headers,body:good})).status,201);assert.equal(calls,1);
  const largeHeaders={...headers,'X-Workshop-Request':randomUUID()};
  assert.equal((await fetch(base+'/api/me/workshop',{method:'POST',headers:largeHeaders,body:expandedPng})).status,413);
  largeHeaders['X-Workshop-Source-Size']=String(WORKSHOP_SOURCE_MAX+1);
  assert.equal((await fetch(base+'/api/me/workshop',{method:'POST',headers:largeHeaders,body:expandedPng})).status,413);
  largeHeaders['X-Workshop-Source-Size']=String(1500000);
  assert.equal((await fetch(base+'/api/me/workshop',{method:'POST',headers:largeHeaders,body:expandedPng})).status,201);
  assert.equal(calls,2);

  const voteHeaders={'x-user':'1','Content-Type':'application/json'},voteBody=JSON.stringify({id:randomUUID(),value:1});
  assert.equal((await fetch(base+'/api/me/workshop/gallery/vote',{method:'POST',headers:voteHeaders,body:voteBody})).status,403);
  voteHeaders.Origin='https://dropso.test';assert.equal((await fetch(base+'/api/me/workshop/gallery/vote',{method:'POST',headers:voteHeaders,body:voteBody})).status,200);
  assert.equal((await fetch(base+'/api/me/workshop/gallery?sort=top',{headers:{'x-user':'1'}})).status,200);
  assert.equal(calls,4);

 }finally{await new Promise(r=>s.close(r))}
});
test('Workshop weekly quota, moderation, dynamic royalties, idempotency and conservation of coins',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key,twitch_user_id text,twitch_login text,banned boolean default false,profile_private boolean default false,tier text default 'free',expires_at timestamptz);
 create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid references rewards_users(id),amount int,transaction_type text,note text);
 create table rewards_messages(id bigint generated always as identity primary key,sender_id uuid,recipient_id uuid,request_id uuid,body text,unique(sender_id,request_id));
 create table rewards_social_blocks(user_id uuid,blocked_id uuid);create table rewards_admins(twitch_user_id text primary key);
 grant select,update on rewards_users to service_role;grant select,insert on rewards_coin_transactions,rewards_messages to service_role;grant usage,select on sequence rewards_messages_id_seq to service_role;grant select on rewards_social_blocks,rewards_admins to service_role;
 create function public.rewards_stars_gift_tier(p_user uuid) returns text language sql stable security invoker set search_path='' as $$select case when expires_at>now() then tier else 'free' end from public.rewards_users where id=p_user and not banned$$;
 create function public.rewards_stars_entitlements(text) returns jsonb language sql security invoker set search_path='' as $$select jsonb_build_object('tier','free')$$;
 create function public.rewards_social_peer(p_user uuid,p_login text) returns uuid language sql security invoker set search_path='' as $$select id from public.rewards_users where twitch_login=p_login and id<>p_user and not banned$$;
 create function public.rewards_social_blocked(a uuid,b uuid) returns boolean language sql security invoker set search_path='' as $$select exists(select 1 from public.rewards_social_blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a))$$;`);
 for(const f of migrations)await db.exec(await readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
 const author=randomUUID(),a=randomUUID(),b=randomUUID(),lite=randomUUID(),group=randomUUID(),item=randomUUID();
 await db.query("insert into rewards_users(id,twitch_user_id,twitch_login,tier,expires_at) values($1,'author','creator','plus',now()+interval '1 day'),($2,'a','alice','free',null),($3,'b','bob','free',null),($4,'lite','liteuser','lite',now()+interval '1 day')",[author,a,b,lite]);
 await db.query("insert into rewards_coin_transactions(user_id,amount,transaction_type) values($1,1000,'adjustment'),($2,1000,'adjustment')",[a,b]);
 await db.query("insert into rewards_collection_groups(id,name) values($1,'Workshop')",[group]);
 await db.exec("update rewards_collections_config set public_enabled=true,sales_enabled=true,market_fee_bps=1500;set role service_role");
 const submit=async(actor,n,key=randomUUID())=>(await db.query("select public.rewards_workshop_publish_upload($1,$2,'Art','Description',$3,'eA==') v",[actor,key,n.toString(16).padStart(64,'0')])).rows[0].v;
 const state=async(actor)=>(await db.query('select public.rewards_workshop_state($1,0) v',[actor])).rows[0].v;
 const key=randomUUID(),sub=await submit('author',1,key);assert.deepEqual(await submit('author',1,key),sub);
 const gallery=async(actor,login=null,sort='new')=>(await db.query('select public.rewards_workshop_gallery($1,$2,$3,0) v',[actor,login,sort])).rows[0].v;
 const vote=async(actor,id,value)=>(await db.query('select public.rewards_workshop_vote($1,$2,$3) v',[actor,id,value])).rows[0].v;
 const art=async(actor,id)=>(await db.query('select public.rewards_workshop_gallery_art($1,$2) v',[actor,id])).rows[0].v;
 const listingBefore=await gallery('a','CREATOR');assert.equal(listingBefore.author,'creator');assert.equal(listingBefore.items[0].id,sub.id);assert.equal(listingBefore.items[0].selected,false);assert.equal(await art('a',sub.id),'eA==');
 await assert.rejects(vote('author',sub.id,1),/workshop_self_vote/);
 assert.deepEqual(await vote('a',sub.id,1),{likes:1,dislikes:0,vote:1});
 assert.deepEqual(await vote('a',sub.id,1),{likes:1,dislikes:0,vote:1});
 assert.deepEqual(await vote('a',sub.id,-1),{likes:0,dislikes:1,vote:-1});
 assert.deepEqual(await vote('a',sub.id,0),{likes:0,dislikes:0,vote:0});
 await vote('b',sub.id,1);assert.equal((await gallery('a','creator','top')).items[0].likes,1);assert.equal((await gallery('b','creator')).items[0].vote,1);
 const own=(await db.query("select public.rewards_workshop_personal_gallery('author',0) v")).rows[0].v;assert.equal(own.author,'creator');assert.equal(own.items[0].likes,1);assert.equal(own.limit,7);
 await db.exec('reset role');await db.query('insert into rewards_social_blocks(user_id,blocked_id) values($1,$2)',[author,a]);await db.exec('set role service_role');await assert.rejects(gallery('a','creator'),/workshop_author_unavailable/);assert.equal(await art('a',sub.id),null);await assert.rejects(vote('a',sub.id,1),/workshop_work_unavailable/);await db.exec('reset role;delete from rewards_social_blocks;set role service_role');


 for(let i=2;i<=7;i++)await submit('author',i);assert.equal((await state('author')).used,7);assert.equal((await state('author')).limit,7);await assert.rejects(submit('author',8),/workshop_weekly_limit/);
 const largeImage=workshopImage(expanded());assert(largeImage.encoded.length>2796204);
 const largeSubmission=(await db.query("select public.rewards_workshop_publish_upload('lite',$1,'Detailed','',$2,$3) v",[randomUUID(),largeImage.id,largeImage.encoded])).rows[0].v;
 assert.equal((await db.query("select char_length(encoded)::int size from rewards_collection_art where id=$1",[largeImage.id])).rows[0].size,largeImage.encoded.length);
 assert.equal((await state('lite')).items[0].id,largeSubmission.id);
 for(let i=11;i<13;i++)await submit('lite',i);assert.equal((await state('lite')).limit,3);await assert.rejects(submit('lite',13),/workshop_weekly_limit/);
 const first=(await db.query("select public.rewards_workshop_submit('a',$1,'Art','Description',$2,'eA==') v",[randomUUID(),'14'.padStart(64,'0')])).rows[0].v;
 assert.equal((await gallery('b','alice')).total,0);assert.equal(await art('b',first.id),null);
 await assert.rejects(db.query("select public.rewards_workshop_publish_existing('b',$1)",[first.id]),/workshop_work_unavailable/);
 await db.query("select public.rewards_workshop_publish_existing('a',$1)",[first.id]);assert.equal((await gallery('b','alice')).total,1);assert.equal((await state('a')).used,1);
 await db.query("update rewards_workshop_submissions set status='rejected' where id=$1",[first.id]);await assert.rejects(submit('a',21),/workshop_weekly_limit/);
 assert.equal((await gallery('b','alice')).total,0);assert.equal(await art('b',first.id),null);await assert.rejects(vote('b',first.id,1),/workshop_work_unavailable/);

 await db.query("update rewards_workshop_submissions set created_at=public.rewards_workshop_week_start()-interval '1 second' where id=$1",[first.id]);await submit('a',21);assert.equal((await state('a')).used,1);
 await db.query("insert into rewards_collection_items(id,group_id,art_id,name,rarity,kind,edition_size,price_coins,per_user_limit,status,updated_by,resale_allowed,direct_allowed,gift_allowed,author_id,workshop_submission_id) values($1,$2,$3,'Art','rare','limited',20,100,1,'ready','owner',true,true,true,$4,$5)",[item,group,'1'.padStart(64,'0'),author,sub.id]);
 assert.equal((await state('author')).items.find(x=>x.id===sub.id).status,'accepted');assert.equal((await gallery('a','creator','top')).items[0].selected,true);assert.equal((await db.query("select public.rewards_collection_card($1) v",[item])).rows[0].v.author,'creator');
 const run=async(user,action,args,req=randomUUID())=>(await db.query('select public.rewards_collection_command($1,$2,$3,$4::jsonb) v',[user,req,action,JSON.stringify(args)])).rows[0].v;
 const balance=async user=>Number((await db.query('select coalesce(sum(amount),0) v from rewards_coin_transactions where user_id=$1',[user])).rows[0].v);
 const req=randomUUID(),bought=await run(a,'purchase',{item,price:100},req);assert.deepEqual(await run(a,'purchase',{item,price:100},req),bought);
 assert.equal(await balance(author),5);assert.equal(await balance(a),900);
 await db.query("update rewards_users set expires_at=now()-interval '1 second' where id=$1",[author]);assert.equal((await state('author')).rate,1);assert.equal((await state('author')).limit,1);
 let listing=await run(a,'list',{instance:bought.id,price:200});await run(b,'accept',{offer:listing.id,price:200});
 assert.equal(await balance(a),1070);assert.equal(await balance(b),800);assert.equal(await balance(author),7);
 await db.query("update rewards_users set tier='lite',expires_at=now()+interval '1 day' where id=$1",[author]);
 listing=await run(b,'list',{instance:bought.id,price:150});await run(a,'accept',{offer:listing.id,price:150});
 assert.equal(await balance(author),11);assert.equal((await state('author')).remainder,50);
 listing=await run(a,'list',{instance:bought.id,price:50});await run(b,'accept',{offer:listing.id,price:50});
 assert.equal(await balance(author),13);assert.equal((await state('author')).remainder,0);
 const stats=await state('author');assert.equal(stats.earnings.primarySales,1);assert.equal(stats.earnings.secondarySales,3);assert.equal(stats.earnings.paid,13);
 assert.equal(await balance(a)+await balance(b)+await balance(author),2000-100-30-23-8+13);
 const events=await db.query("select id from rewards_collection_events where action='sale' order by created_at,id");const flags=(await db.query("select public.rewards_workshop_repeat_sales($1::uuid[]) v",[events.rows.map(x=>x.id)])).rows[0].v;assert(flags.length>=1);
 await assert.rejects(db.exec("update rewards_collections_config set market_fee_bps=400"),/workshop_fee_too_low/);
 await run(b,'gift',{instance:bought.id,peer:'alice',fee:5});assert.equal(await balance(author),13);
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from rewards_workshop_votes'),/permission denied/);await assert.rejects(db.query("select public.rewards_workshop_gallery('a',null,'new',0)"),/permission denied/);await assert.rejects(db.query('select * from rewards_workshop_submissions'),/permission denied/);await assert.rejects(db.query("select public.rewards_workshop_state('author',0)"),/permission denied/);
 }finally{await db.close()}
});


test('Community Workshop opens the author gallery and toggles one vote without exposing moderation statuses',async()=>{
 const id=randomUUID();const dom=new JSDOM(workshopHtml,{url:'https://dropso.test/workshop?author=creator',runScripts:'outside-only'}),w=dom.window,d=w.document;const values=[];
 const item={id,name:'Art',description:'Original work',author:'creator',mine:false,created:'2026-12-17T00:00:00Z',selected:false,likes:1,dislikes:0,vote:0};
 w.fetch=async(url,options)=>{if(String(url).includes('/vote')){const body=JSON.parse(options.body);values.push(body.value);return {ok:true,json:async()=>({likes:body.value===1?2:1,dislikes:body.value===-1?1:0,vote:body.value})}}assert.match(String(url),/author=creator/);return {ok:true,json:async()=>({author:'creator',total:1,items:[item]})}};
 const flush=()=>new Promise(r=>setTimeout(r,10));
 try{w.eval(workshopJs);await flush();assert.equal(d.getElementById('wsGallery').hidden,false);assert.equal(d.getElementById('wsPersonal').hidden,true);assert.equal(d.getElementById('wsGalleryTitle').textContent,'Мастерская @creator');const up=d.querySelector('.ws-vote[data-value="1"]'),down=d.querySelector('.ws-vote[data-value="-1"]');assert.equal(d.querySelector('.ws-gallery-author').getAttribute('href'),'/workshop?author=creator');up.click();await flush();assert.equal(up.getAttribute('aria-pressed'),'true');down.click();await flush();assert.equal(up.getAttribute('aria-pressed'),'false');assert.equal(down.getAttribute('aria-pressed'),'true');down.click();await flush();assert.deepEqual(values,[1,-1,0]);assert.equal(down.getAttribute('aria-pressed'),'false');assert(!d.getElementById('wsGallery').textContent.includes('модерации'))}finally{w.close()}
});


test('Workshop accepts an under-limit source when normalized PNG grows and distinguishes invalid format',async()=>{
 const dom=new JSDOM(workshopHtml,{url:'https://dropso.test/workshop?view=mine',runScripts:'outside-only'}),w=dom.window,d=w.document;const sent=[];
 const pngBlob=new w.Blob([expanded()],{type:'image/png'});
 const pixels=new Uint8ClampedArray(8*8*4);for(let i=0;i<64;i++)pixels[i*4+3]=i%8===0?0:255;
 w.createImageBitmap=async()=>({width:8,height:8,close(){}});w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){},getImageData(){return {data:pixels}}});w.HTMLCanvasElement.prototype.toBlob=cb=>cb(pngBlob);
 w.URL.createObjectURL=()=> 'blob:preview';w.URL.revokeObjectURL=()=>{};Object.defineProperty(w.crypto,'randomUUID',{value:randomUUID,configurable:true});
 const personal={author:'creator',tier:'plus',limit:7,used:0,rate:5,reset:'2026-12-21T00:00:00Z',earnings:{},remainder:0,items:[],total:0,published:[]};
 w.fetch=async(_url,opts)=>{if(opts?.method==='POST'){sent.push(opts);return {ok:true,json:async()=>({id:randomUUID()})}}return {ok:true,json:async()=>personal}};
 const flush=()=>new Promise(r=>setTimeout(r,15));
 const choose=async(bytes,size=1500000)=>{const file={size,type:'',name:'art.webp',slice(){return {arrayBuffer:async()=>Uint8Array.from(bytes).buffer}}};Object.defineProperty(d.getElementById('wsFile'),'files',{value:[file],configurable:true});d.getElementById('wsFile').onchange();await flush()};
 try{w.eval(workshopJs);await flush();
  await choose([255,216,255]);assert.match(d.getElementById('wsStatus').textContent,/Неподдерживаемый формат/);assert(d.getElementById('wsSubmit').disabled);
  await choose([82,73,70,70,0,0,0,0,87,69,66,80],WORKSHOP_SOURCE_MAX+1);assert.match(d.getElementById('wsStatus').textContent,/Максимум/);
  await choose([82,73,70,70,0,0,0,0,87,69,66,80]);assert.match(d.getElementById('wsStatus').textContent,/готово к публикации/);assert(!d.getElementById('wsSubmit').disabled);
  d.getElementById('wsName').value='Artwork';d.getElementById('wsRights').checked=true;await d.getElementById('wsForm').onsubmit({preventDefault(){}});assert.equal(sent[0].headers['X-Workshop-Source-Size'],'1500000');assert(sent[0].body.size>WORKSHOP_SOURCE_MAX);
 }finally{w.close()}
});
