import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import express from 'express';
import {JSDOM} from 'jsdom';
import {checkWinterfestDonliProfile,installWinterfest,winterfestTicketBreakdown,winterfestTicketTotal,winterfestDraft,winterfestRules,winterfestPrizeNames,winterfestPartnerCards,winterfestPublicPrize,winterfestShopKey} from '../src/winterfest.ts';
import {captureWinterfestDonation,observeWinterfestStream} from '../src/winterfest-donation-intake.ts';
import {winterfestAdminHtml,winterfestPreviewHtml,winterfestJs} from '../src/winterfest-ui.ts';

test('Winterfest draft validates ten unique catalog slots and unique partner IDs',()=>{
 const draft={revision:-1,prizes:Array(10).fill(null),partners:[{id:'123',enabled:true,pledged:1500,received:0}]};
 assert(winterfestDraft.safeParse(draft).success);assert(!winterfestDraft.safeParse({...draft,partners:[...draft.partners,...draft.partners]}).success);assert(!winterfestDraft.safeParse({...draft,prizes:Array(9).fill(null)}).success);assert(!winterfestDraft.safeParse({...draft,partners:[{...draft.partners[0],received:-1}]}).success);assert(!winterfestDraft.safeParse({...draft,published:true}).success);
 assert.deepEqual(winterfestRules.map(r=>[r.target,r.tickets]),[[1,1],[120,1],[200,1],[1,2],[1,2],[100,2]]);
});

test('Winterfest is owner-only and has no public event or award endpoint',async()=>{
 const app=express();app.use(express.json());const admin=(q,r,n)=>{if(!q.get('x-actor'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-actor')};n()};installWinterfest(app,{},admin,'123','https://dropso.test');
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port;
 try{for(const path of ['/admin/winterfest','/admin/winterfest/preview','/admin/winterfest.js','/api/admin/winterfest','/api/admin/winterfest/statistics','/api/admin/winterfest/tickets','/api/admin/winterfest/donations','/api/admin/winterfest/donli/profile']){assert.equal((await fetch(base+path)).status,401);assert.equal((await fetch(base+path,{headers:{'x-actor':'456'}})).status,403)}const preview=await fetch(base+'/admin/winterfest/preview',{headers:{'x-actor':'123'}});assert.equal(preview.status,200);assert.match(preview.headers.get('cache-control'),/no-store/);assert.match(await preview.text(),/30 ПРИЗОВ/);assert.equal((await fetch(base+'/winterfest')).status,Date.now()>=Date.parse('2026-12-06T21:00:00Z')?200:404);assert.equal((await fetch(base+'/api/admin/winterfest/publish',{method:'POST',headers:{'x-actor':'123'}})).status,404);assert.equal((await fetch(base+'/api/admin/winterfest',{method:'POST',headers:{'x-actor':'123','Content-Type':'application/json','Origin':'https://other.test'},body:'{}'})).status,403)}finally{await new Promise(r=>server.close(r))}
});

test('preview renders 5 knife slots and 25 additional skins, does not expose partner finances',async()=>{
 const data={revision:0,prizes:Array(10).fill(null),partners:[{id:'456',enabled:true,pledged:1500,received:750}],ownerId:'123',streamers:[{id:'456',login:'private-partner',providers:['ihaq']}],catalog:[],rules:winterfestRules,names:winterfestPrizeNames};
 for(const [html,mode]of [[winterfestPreviewHtml,'preview'],[winterfestAdminHtml,'admin']]){const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest'}),w=dom.window,d=w.document;try{w.fetch=async()=>({ok:true,json:async()=>structuredClone(data)});w.eval(winterfestJs);await new Promise(r=>setTimeout(r,20));if(mode==='preview'){assert.equal(d.querySelectorAll('#wfKnives .wf-card').length,5);assert.equal(d.querySelectorAll('#wfSkins .wf-card').length,5);assert.equal(d.querySelectorAll('#wfTasks .wf-task').length,5);assert(!d.body.textContent.includes('private-partner'));assert(!d.body.textContent.includes('750'));assert([...d.querySelectorAll('button')].every(b=>b.disabled));}else{assert.equal(d.querySelectorAll('#wfPrizeEditor .wf-prize-select').length,10);assert.match(d.getElementById('wfPartners').textContent,/private-partner/);assert.match(d.getElementById('wfTotals').textContent,/750/);assert(!d.getElementById('wfSave').disabled);assert(d.querySelector('a[href="/admin/winterfest/preview"]'))}}finally{w.close()}}
});

test('designer preview renders the four-part countdown, ticket and real exact-match catalog images only',async()=>{
 const dom=new JSDOM(winterfestPreviewHtml,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest/preview'}),w=dom.window,d=w.document;
 try{const name=winterfestPrizeNames[0],other=winterfestPrizeNames[1];w.fetch=async()=>({ok:true,json:async()=>({prizes:Array(10).fill(null),catalog:[],suggestions:[{id:'one',name,image_url:'/real.webp'},{id:'two',name:other,image_url:'/ambiguous.webp'},{id:'three',name:other,image_url:'/ambiguous2.webp'}],rules:winterfestRules,names:winterfestPrizeNames})});w.eval(winterfestJs);await new Promise(r=>setTimeout(r,20));assert.equal(d.querySelectorAll('#wfCountdown b').length,4);assert.match(d.getElementById('wfSeconds').textContent,/^\d{2}$/);assert.equal(d.querySelector('#wfKnives img').getAttribute('src'),'https://dropso.test/real.webp');assert.equal(d.querySelectorAll('#wfKnives img').length,1);assert.equal(d.querySelectorAll('#wfSkins .wf-quantity').length,5);assert.equal(d.querySelectorAll('#wfTasks .wf-task-meter').length,5);assert(d.querySelector('#winterfestPreviewDesign').textContent.includes('/admin/winterfest/art.webp'));assert(d.querySelectorAll('.wf-gold-button:disabled').length===2)}finally{w.close()}
});

test('partner cards include organizer, only approved enabled partners, sort online first, omit finances',()=>{
 const now=Date.now(),partners=[{id:'2',enabled:true,pledged:1500,received:750},{id:'3',enabled:false,pledged:1,received:1},{id:'4',enabled:true,pledged:0,received:0},{id:'5',enabled:true,pledged:0,received:0}],channels=[{id:'1',login:'owner'},{id:'2',login:'live'},{id:'3',login:'disabled'},{id:'4',login:'offline'}],users=[],live=[{broadcaster:'1',live:true,observed_at:new Date(now-400000).toISOString()},{broadcaster:'2',live:true,observed_at:new Date(now-1000).toISOString()},{broadcaster:'4',live:false,observed_at:new Date(now-1000).toISOString()}];
 const cards=winterfestPartnerCards('1',partners,channels,users,live,now);assert.deepEqual(cards.map(c=>[c.id,c.online]),[['2',true],['1',null],['4',false]]);assert(cards[1].organizer);assert(!JSON.stringify(cards).includes('pledged'));assert(!JSON.stringify(cards).includes('received'));
});

test('preview partner carousel sorts online first, links only to Twitch and displays exclusion rule',async()=>{
 const dom=new JSDOM(winterfestPreviewHtml,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest/preview'}),w=dom.window,d=w.document;
 try{w.fetch=async p=>({ok:true,json:async()=>p.endsWith('/partners')?{cards:[{login:'offline',name:'Offline',online:false,organizer:true},{login:'active',name:'Active',online:true,avatar:'https://static-cdn.jtvnw.net/test.png'},{login:'invalid/path',name:'Invalid',online:true}]}:{prizes:Array(10).fill(null),catalog:[],rules:winterfestRules,names:winterfestPrizeNames}});w.eval(winterfestJs);await new Promise(r=>setTimeout(r,25));const cards=[...d.querySelectorAll('#wfPartnerTrack .wf-partner-card')];assert.equal(cards.length,2);assert.equal(cards[0].querySelector('strong').textContent,'Active');assert.equal(cards[0].querySelector('a').href,'https://www.twitch.tv/active');assert.match(d.querySelector('.wf-eligibility').textContent,/не участвуют в розыгрыше/);assert(d.querySelector('#wfPartnerTrack').parentElement.parentElement.previousElementSibling.querySelector('#wfSkins'));assert.match(d.getElementById('winterfestPreviewDesign').textContent,/grid-auto-columns:calc\(\(100% - 40px\)\/5\)/);assert.match(d.getElementById('winterfestPreviewDesign').textContent,/grid-auto-columns:calc\(\(100% - 10px\)\/2\)/)}finally{w.close()}
});

test('full shop variants above 3000 coins remain selectable, old prize IDs remain valid and preview strips quality and price',async()=>{
 const item='11111111-1111-4111-8111-111111111111',variant='22222222-2222-4222-8222-222222222222',legacy='33333333-3333-4333-8333-333333333333',choice={item_id:item,variant_id:variant},row={...choice,name:'★ Нож выживания | Сафари',image_url:'/knife.webp',price:3900,wear:'FT',kind:'normal'},key=winterfestShopKey(choice),choices=Array(10).fill(null),prizes=Array(10).fill(null);choices[0]=choice;prizes[1]=legacy;
 assert(winterfestDraft.safeParse({revision:0,prizes,shopPrizes:choices,partners:[]}).success);const conflict=prizes.slice();conflict[0]=legacy;assert(!winterfestDraft.safeParse({revision:0,prizes:conflict,shopPrizes:choices,partners:[]}).success);assert.deepEqual(winterfestPublicPrize({...row,id:key,name:row.name+' · FT'}),{id:key,name:row.name,image_url:row.image_url});assert.equal(winterfestPublicPrize({id:legacy,name:'AK-47 | Redline (Field-Tested)'}).name,'AK-47 | Redline');
 let record={revision:0,state:{prizes,shopPrizes:choices,partners:[]}},calls=[];
 const db={from(table){const ops=[];const q={select(...a){ops.push(['select',...a]);return q},eq(...a){ops.push(['eq',...a]);return q},in(...a){ops.push(['in',...a]);return q},gt(...a){ops.push(['gt',...a]);return q},ilike(...a){ops.push(['ilike',...a]);return q},order(...a){ops.push(['order',...a]);return q},range(...a){ops.push(['range',...a]);return q},limit(...a){ops.push(['limit',...a]);return q},maybeSingle(){calls.push([table,ops]);return Promise.resolve({data:record,error:null})},then(resolve){calls.push([table,ops]);const data=table==='rewards_drop_shop_pool'?(ops.some(x=>x[0]==='range')?Array.from({length:51},(_,i)=>({...row,variant_id:i===0?variant:String(i)})):[row]):table==='rewards_prizes'&&ops.some(x=>x[0]==='in'&&x[1]==='id')?[{id:legacy,name:'AK-47 | Redline · MW',image_url:'/legacy.webp',sell_price_coins:500}]:[];return Promise.resolve({data,error:null}).then(resolve)}};return q}};
 const app=express();const admin=(_q,r,n)=>{r.locals.session={twitchUserId:'123'};n()};installWinterfest(app,db,admin,'123','https://dropso.test');const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port;
 try{const response=await fetch(base+'/api/admin/winterfest/prizes?q=Нож&wear=FT&kind=normal&page=2'),result=await response.json();assert.equal(response.status,200);assert.equal(result.items.length,50);assert.equal(result.items[0].price,3900);assert(result.hasMore);assert(calls.some(([table,ops])=>table==='rewards_drop_shop_pool'&&ops.some(x=>x[0]==='range'&&x[1]===100&&x[2]===150)));const preview=await(await fetch(base+'/api/admin/winterfest/preview')).json();assert.deepEqual(preview.prizes.slice(0,2),[key,legacy]);assert.equal(preview.catalog[0].name,'AK-47 | Redline');assert.equal(preview.catalog[1].name,row.name);assert(!JSON.stringify(preview).includes('3900'));assert(!JSON.stringify(preview).includes('"wear"'));assert(!JSON.stringify(preview).includes('"price"'));}finally{await new Promise(r=>server.close(r))}
});

test('admin search shows wear and price, pages and saves exact shop variant',async()=>{
 const item='11111111-1111-4111-8111-111111111111',variant='22222222-2222-4222-8222-222222222222',choice={item_id:item,variant_id:variant},row={...choice,id:winterfestShopKey(choice),name:'★ Нож выживания | Сафари',image_url:'/knife.webp',price:3900,wear:'FT',kind:'normal'},dom=new JSDOM(winterfestAdminHtml,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest'}),w=dom.window,d=w.document;const paths=[];let saved;
 try{w.fetch=async(path,opts)=>{paths.push(path);if(opts?.method==='POST'){saved=JSON.parse(opts.body);return {ok:true,json:async()=>({revision:1})}}return {ok:true,json:async()=>path.includes('/prizes?')?{items:[row],hasMore:true}:{revision:0,prizes:Array(10).fill(null),partners:[],streamers:[],catalog:[],rules:winterfestRules,names:winterfestPrizeNames}}};w.eval(winterfestJs);await new Promise(r=>setTimeout(r,20));const box=d.querySelector('#wfPrizeEditor .wf-card'),wear=box.querySelector('[aria-label="Состояние скина 1"]');wear.value='FT';wear.dispatchEvent(new w.Event('change'));await new Promise(r=>setTimeout(r,10));const select=box.querySelector('.wf-prize-select');assert.match(select.options[1].textContent,/FT.*3900 монет/);select.value=row.id;select.dispatchEvent(new w.Event('change'));assert.match(box.textContent,/3900 монет/);[...box.querySelectorAll('button')].find(b=>b.textContent.includes('Далее')).click();await new Promise(r=>setTimeout(r,10));assert(paths.some(p=>p.includes('page=1')));d.getElementById('wfSave').click();await new Promise(r=>setTimeout(r,10));assert.deepEqual(saved.shopPrizes[0],choice);assert.equal(saved.prizes[0],null);assert(!JSON.stringify(saved).includes('3900'))}finally{w.close()}
});

test('Winterfest owner ticket table reuses aggregate rules and excludes ineligible accounts',async()=>{
 const ids=['a','b','c','d','e'],accounts=ids.map((id,i)=>({id,twitch_user_id:['10','11','123','456','12'][i],twitch_login:['alice','bob','owner','partner','banned'][i],banned:i===4,participation_restricted:false}));
 const data={rewards_bonus_claims:ids.map(user_id=>({user_id})),rewards_referrals:[{referrer_user_id:'a'}],rewards_most_wanted_receipts:[{user_id:'a'}],rewards_winterfest_activity_daily:[{user_id:'a',seconds:14400,messages:400},{user_id:'b',seconds:7200,messages:0}],rewards_live_economy_daily:[{user_id:'a',seconds:0,messages:0}],rewards_users:accounts,rewards_winterfest_donations:[{provider:'donationalerts',event_id:'1',broadcaster:'123',user_id:'a',amount_kopecks:6000,status:'confirmed'},{provider:'ihaq',event_id:'2',broadcaster:'456',user_id:'a',amount_kopecks:4000,status:'confirmed'},{provider:'ihaq',event_id:'3',broadcaster:'456',user_id:'b',amount_kopecks:50000,status:'pending'},{provider:'ihaq',event_id:'4',broadcaster:'456',user_id:'d',amount_kopecks:10000,status:'confirmed'}]};
 const db={from(table){let selected=null,offset=0,end=499;const filters=[];const q={select(){return q},eq(k,v){if(table==='rewards_winterfest_donations')filters.push([k,v]);return q},gte(){return q},lt(){return q},lte(){return q},in(key,values){if(key==='id')selected=values;return q},order(){return q},range(a,b){offset=a;end=b;return q},maybeSingle(){return Promise.resolve({error:null,data:{revision:1,state:{prizes:Array(10).fill(null),partners:[{id:'456',enabled:true,pledged:0,received:0}]}}})},then(resolve){const rows=(data[table]||[]).filter(x=>(!selected||selected.includes(x.id))&&filters.every(([k,v])=>x[k]===v));return Promise.resolve({error:null,data:rows.slice(offset,end+1)}).then(resolve)}};return q}};
 const app=express(),admin=(q,r,n)=>{if(!q.get('x-actor'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-actor')};n()};installWinterfest(app,db,admin,'123','https://dropso.test');
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))}),base='http://127.0.0.1:'+server.address().port,headers={'x-actor':'123'};
 try{const response=await fetch(base+'/api/admin/winterfest/tickets',{headers});assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);const d=await response.json();assert.equal(d.participants,2);assert.equal(d.tickets,13);assert.deepEqual(d.items.map(x=>[x.login,x.tickets]),[['alice',11],['bob',2]]);assert.equal(d.items[0].breakdown.find(x=>x.id==='donation').tickets,2);assert(!('userId'in d.items[0]));const filtered=await(await fetch(base+'/api/admin/winterfest/tickets?q=BOB',{headers})).json();assert.equal(filtered.matched,1);assert.equal(filtered.items[0].login,'bob');assert.equal(filtered.tickets,13);assert.equal((await fetch(base+'/api/admin/winterfest/tickets?page=-1',{headers})).status,400);assert.equal((await fetch(base+'/api/admin/winterfest/tickets',{headers:{'x-actor':'456'}})).status,403);assert.equal((await fetch(base+'/api/winterfest/tickets')).status,404)}finally{await new Promise(r=>server.close(r))}
});
test('Winterfest admin renders ticket totals and source counts, public preview has no private table',async()=>{
 const dom=new JSDOM(winterfestAdminHtml,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest'}),w=dom.window,d=w.document;const paths=[];
 try{w.fetch=async path=>{paths.push(path);return {ok:true,json:async()=>path.includes('/tickets?')?{tickets:9,participants:1,at:Date.now(),matched:1,items:[{login:'alice',displayName:'Alice',tickets:9,breakdown:[{id:'bonus',tickets:1},{id:'watch',tickets:2},{id:'chat',tickets:2},{id:'referral',tickets:2},{id:'wanted',tickets:2}]}]}:{revision:0,prizes:Array(10).fill(null),partners:[],streamers:[],catalog:[],rules:winterfestRules,names:winterfestPrizeNames}}};w.eval(winterfestJs);await new Promise(r=>setTimeout(r,25));assert.match(d.getElementById('wfTicketTotal').textContent,/9/);assert.match(d.getElementById('wfTicketRows').textContent,/alice/);assert.deepEqual([...d.querySelectorAll('#wfTicketRows td')].slice(1).map(x=>x.textContent),['9','1','2','2','2','2','0']);const input=d.getElementById('wfTicketSearch');input.value='Alice';input.dispatchEvent(new w.Event('change'));await new Promise(r=>setTimeout(r,10));assert(paths.some(x=>x.includes('q=Alice')));assert(!winterfestPreviewHtml.includes('wfTicketRows'))}finally{w.close()}
});

test('donation tickets use cumulative integer kopecks, floor and existing eligibility',()=>{
 const base={bonus:1,watch:120,chat:200,referral:1,wanted:1};assert.equal(winterfestTicketTotal(base),7);
 for(const [amount,tickets] of [[0,0],[9999,0],[10000,2],[19999,2],[20000,4]]){const p={...base,donationKopecks:amount};assert.equal(winterfestTicketBreakdown(p).find(x=>x.id==='donation').tickets,tickets);assert.equal(winterfestTicketTotal(p),7+tickets);assert.equal(winterfestTicketTotal(p,false),0)}
});
test('donation ledger requires verified stream window, deduplicates events, verifies code and supports rejection',async()=>{
 const db=new PGlite(),id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
 try{await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create table rewards_users(id uuid primary key,twitch_login text);");await db.query("insert into rewards_users values($1,'alice'),($2,'bob')",[id,other]);await db.exec('grant select on rewards_users to service_role');const migration=await readFile(new URL('../supabase/migrations/20261206215000_winterfest_stream_donations.sql',import.meta.url),'utf8');await db.exec(migration.replaceAll('clock_timestamp()', "('2026-12-07T01:00:00Z'::timestamptz)"));
 const capture=(provider,event,amount,code,at)=>db.query('select rewards_winterfest_donation_capture($1,$2,$3,$4,$5,$6,$7,$8)',[provider,event,'123',amount,'donor',code,at,provider==='donationalerts']);
 const review=(provider,event,action,login='',at=null,actor='123')=>db.query('select rewards_winterfest_donation_review($1,$2,$3,$4,$5,$6,$7)',[provider,event,'123',actor,action,login,at]);
 await db.exec('set role service_role');await capture('donationalerts','1',60,id,'2026-12-06T22:00:00Z');await capture('donationalerts','1',60,id,'2026-12-06T22:00:00Z');await capture('donationalerts','2',40,id,'2026-12-06T22:10:00Z');await capture('donationalerts','3',100,id,'2026-12-06T23:30:00Z');await capture('ihaq','4',100,null,'2026-12-06T22:20:00Z');
 assert.equal((await db.query('select count(*)::int as n from rewards_winterfest_donations')).rows[0].n,4);
 await assert.rejects(review('donationalerts','1','confirm'),/stream_not_verified/);
 await db.query("select rewards_winterfest_stream_observe('123','987','2026-12-06T21:30:00Z','2026-12-06T23:00:00Z')");
 await assert.rejects(review('donationalerts','1','confirm','bob'),/donation_code_mismatch/);await assert.rejects(review('donationalerts','1','confirm','',null,'456'),/invalid_review/);
 await review('donationalerts','1','confirm');await review('donationalerts','1','confirm');await review('donationalerts','2','confirm');await assert.rejects(review('donationalerts','3','confirm'),/stream_not_verified/);await assert.rejects(review('ihaq','4','confirm','bob'),/invalid_payment_time/);await review('ihaq','4','confirm','bob','2026-12-06T22:19:00Z');
 assert.deepEqual((await db.query("select user_id,sum(amount_kopecks)::int as amount from rewards_winterfest_donations where status='confirmed' group by user_id order by user_id")).rows,[{user_id:id,amount:10000},{user_id:other,amount:10000}]);
 await review('donationalerts','1','reject');assert.equal((await db.query("select sum(amount_kopecks)::int as amount from rewards_winterfest_donations where status='confirmed' and user_id=$1",[id])).rows[0].amount,4000);
 await db.exec('reset role;set role authenticated');await assert.rejects(db.query('select * from rewards_winterfest_donations'),/permission denied/);await assert.rejects(review('donationalerts','2','reject'),/permission denied/);
 }finally{await db.close()}
});

test('partner ledger accepts approved enabled channels only, verifies their own stream and retains confirmed receipts',async()=>{
 const db=new PGlite(),id='11111111-1111-4111-8111-111111111111',owner='123',partner='456';
 try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create table rewards_users(id uuid primary key,twitch_login text);create table rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean);create table rewards_streamer_live_profiles(broadcaster_id text,status text);create table rewards_s2_test_profiles(actor text,sample int,state jsonb);");
 await db.query("insert into rewards_users values($1,'alice')",[id]);await db.exec("insert into rewards_streamers values('123',true,true);insert into rewards_streamer_live_profiles values('456','approved'),('789','approved'),('999','pending');grant select on rewards_users,rewards_streamers,rewards_streamer_live_profiles,rewards_s2_test_profiles to service_role;");
 await db.query("insert into rewards_s2_test_profiles values('winterfest:2026:123',1,$1::jsonb)",[JSON.stringify({partners:[{id:'456',enabled:true},{id:'789',enabled:false},{id:'999',enabled:true}]})]);
 for(const name of ['20261206215000_winterfest_stream_donations.sql','20261207090000_winterfest_partner_donations.sql']){const migration=await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');await db.exec(migration.replaceAll('clock_timestamp()', "('2026-12-07T01:00:00Z'::timestamptz)"))}
 const allowed=(channel,actor=owner)=>db.query('select rewards_winterfest_partner_allowed($1,$2) as ok',[actor,channel]);
 const capture=(channel,event,amount,actor=owner)=>db.query('select rewards_winterfest_partner_donation_capture($1,$2,$3,$4,$5,$6,$7,$8,$9) as ok',[actor,'donationalerts',event,channel,amount,'donor',id,'2026-12-06T22:00:00Z',true]);
 const review=(channel,event,action='confirm',actor=owner)=>db.query('select rewards_winterfest_partner_donation_review($1,$2,$3,$4,$5,$6,$7)',['donationalerts',event,channel,actor,action,'alice',null]);
 await db.exec('set role service_role');assert.equal((await allowed(partner)).rows[0].ok,true);for(const channel of ['789','999','123','888'])assert.equal((await allowed(channel)).rows[0].ok,false);assert.equal((await allowed(partner,'777')).rows[0].ok,false);
 assert.equal((await capture('789','11',100)).rows[0].ok,false);assert.equal((await capture('999','12',100)).rows[0].ok,false);
 await db.query("select rewards_winterfest_donation_capture('donationalerts','1','123',60,'donor',$1,'2026-12-06T22:00:00Z',true)",[id]);assert.equal((await capture(partner,'1',60)).rows[0].ok,false);
 assert.equal((await capture(partner,'2',40)).rows[0].ok,true);assert.equal((await capture(partner,'2',40)).rows[0].ok,true);
 await db.query("select rewards_winterfest_stream_observe('123','91','2026-12-06T21:30:00Z','2026-12-06T23:00:00Z')");await assert.rejects(review(partner,'2'),/stream_not_verified/);
 await db.query("select rewards_winterfest_stream_observe('456','92','2026-12-06T21:45:00Z','2026-12-06T23:00:00Z')");await assert.rejects(review(partner,'2','confirm','456'),/invalid_review/);
 await db.query("select rewards_winterfest_donation_review('donationalerts','1','123','123','confirm','alice',null)");await review(partner,'2');await review(partner,'2');
 const records=await db.query("select broadcaster,amount_kopecks::int as amount,reviewed_by,stream_id from rewards_winterfest_donations where status='confirmed' order by broadcaster");assert.deepEqual(records.rows,[{broadcaster:'123',amount:6000,reviewed_by:'123',stream_id:'91'},{broadcaster:'456',amount:4000,reviewed_by:'123',stream_id:'92'}]);assert.equal(winterfestTicketTotal({bonus:0,watch:0,chat:0,referral:0,wanted:0,donationKopecks:records.rows.reduce((n,r)=>n+r.amount,0)}),2);
 await db.exec("reset role;update rewards_s2_test_profiles set state=jsonb_build_object('partners','[]'::jsonb);set role service_role");assert.equal((await capture(partner,'3',100)).rows[0].ok,false);assert.equal((await db.query("select count(*)::int n from rewards_winterfest_donations where status='confirmed'")).rows[0].n,2);await review(partner,'2','reject');assert.equal((await db.query("select status from rewards_winterfest_donations where event_id='2'")).rows[0].status,'rejected');await db.exec('reset role;set role authenticated');await assert.rejects(capture(partner,'4',100),/permission denied/);await assert.rejects(review(partner,'2','reject'),/permission denied/);
 }finally{await db.close()}
});
test('partner intake and stream observations are scoped to enabled partner and retain provider identity',async t=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-12-07T01:00:00Z'));const calls=[];const db={rpc:async(name,args)=>{calls.push({name,args});return {data:name==='rewards_winterfest_partner_allowed'?args.p_channel==='987654321':true,error:null}}};const event={p_event:'wf-partner-test',p_rub:100,p_donor:'Alpha',p_code:null,p_at:'2026-12-06T22:00:00Z'};
 await captureWinterfestDonation(db,'ihaq',event,'987654322',true);await captureWinterfestDonation(db,'ihaq',event,'987654321',true);await captureWinterfestDonation(db,'ihaq',event,'987654321',true);await observeWinterfestStream(db,'987654321',{id:'991',startedAt:'2026-12-06T21:30:00Z'},'2026-12-07T00:00:00Z',true);
 const captured=calls.filter(x=>x.name==='rewards_winterfest_partner_donation_capture');assert.equal(captured.length,1);assert.equal(captured[0].args.p_channel,'987654321');assert.equal(captured[0].args.p_provider_timestamp,false);assert.equal(calls.find(x=>x.name==='rewards_winterfest_stream_observe').args.p_channel,'987654321');
});

test('Winterfest public page does not instruct users to use donation codes and confirmation requires a Twitch login',async t=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-12-07T01:00:00Z'));const app=express();app.use(express.json());const calls=[];const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{status:'confirmed'},error:null}}};const admin=(_q,r,n)=>{r.locals.session={twitchUserId:'123'};n()};installWinterfest(app,db,admin,'123','https://dropso.test');
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))}),base='http://127.0.0.1:'+server.address().port;
 try{const html=await(await fetch(base+'/winterfest')).text(),js=await(await fetch(base+'/winterfest.js')).text();assert(!html.includes('wfDonationCode'));assert(!js.includes('wfDonationCode'));assert(!js.includes('Вставь код'));assert.match(js,/Укажи свой Twitch-ник при донате/);
 const post=body=>fetch(base+'/api/admin/winterfest/donations/review',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://dropso.test'},body:JSON.stringify(body)});const payload={provider:'ihaq',eventId:'1',action:'confirm',paidAt:null};assert.equal((await post(payload)).status,400);assert.equal(calls.length,0);assert.equal((await post({...payload,login:'alice'})).status,200);assert.equal(calls[0].args.p_login,'alice');
 }finally{await new Promise(r=>server.close(r))}
});
test('Winterfest intake ignores legacy donation codes without changing provider event parsing',async t=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-12-07T01:00:00Z'));const calls=[],db={rpc:async(name,args)=>{calls.push({name,args});return {data:true,error:null}}};await captureWinterfestDonation(db,'ihaq',{p_event:'wf-no-code-test',p_rub:100,p_donor:'alice',p_code:'11111111-1111-4111-8111-111111111111',p_at:'2026-12-07T00:00:00Z'});assert.equal(calls[0].args.p_code,null);
});

test('Winterfest confirms iHAQ using exact captured timestamp without a date input',async()=>{
 const dom=new JSDOM(winterfestAdminHtml,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest'}),w=dom.window,d=w.document;
 const eventAt='2026-12-07T18:25:15.481Z',calls=[],data={revision:0,ownerId:'123',prizes:Array(10).fill(null),partners:[],streamers:[],catalog:[],rules:winterfestRules,names:winterfestPrizeNames};
 try{
  w.confirm=()=>true;
  w.fetch=async(path,opts)=>{if(opts?.method==='POST')calls.push(JSON.parse(opts.body));return {ok:true,json:async()=>path.includes('/donations?')?{configured:true,items:[{provider:'ihaq',event_id:'one',broadcaster:'123',donor:'alice',amount_kopecks:20000,event_at:eventAt,provider_timestamp:false,status:'pending'}],hasMore:false}:data}};
  w.eval(winterfestJs);await new Promise(r=>setTimeout(r,25));
  const row=d.querySelector('#wfDonationRows tr');assert(row);assert.equal(row.querySelectorAll('input[type=datetime-local]').length,0);assert.equal(row.querySelector('input').value,'alice');
  [...row.querySelectorAll('button')].find(x=>x.textContent==='Подтвердить').click();await new Promise(r=>setTimeout(r,25));
  assert.deepEqual(calls,[{provider:'ihaq',eventId:'one',channel:'123',action:'confirm',login:'alice',paidAt:eventAt}]);
 }finally{w.close()}
});
test('Donli verifies only the documented profile, never echoes key or upstream data',async()=>{
 const calls=[],secret='private-key-do-not-echo';
 const transport=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({id:'0199d2a4-5c3e-7c41-9a51-3f0e2b7c8d10',nickname:'streamer',unexpected:secret}),{status:200})};
 assert.deepEqual(await checkWinterfestDonliProfile('',transport),{status:'not_configured'});
 assert.deepEqual(await checkWinterfestDonliProfile(secret,transport),{status:'verified',nickname:'streamer'});
 assert.equal(calls.length,1);assert.equal(calls[0].url,'https://donli.gg/api/integrations/profiles/me');assert.equal(calls[0].options.headers.Authorization,'Bearer '+secret);assert.equal(calls[0].options.redirect,'error');
 assert.deepEqual(await checkWinterfestDonliProfile(secret,async()=>new Response(secret,{status:401})),{status:'unauthorized'});
 assert.deepEqual(await checkWinterfestDonliProfile(secret,async()=>new Response(JSON.stringify({nickname:secret}),{status:200})),{status:'unavailable'});
});

test('Winterfest separate activity ledger keeps existing totals and ignores disabled partner coin rewards',async()=>{
 const d=new PGlite();
 try{
  await d.exec(`
   create role anon;create role authenticated;create role service_role bypassrls;
   create table public.rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text unique,banned boolean default false,participation_restricted boolean default false);
   create table public.rewards_streamers(twitch_broadcaster_id text,is_primary boolean,enabled boolean);
   create table public.rewards_clan_chat_channels(broadcaster text primary key,authorized_at timestamptz,last_error text);
   create table public.rewards_live_economy_channels(broadcaster text primary key,live boolean,observed_at timestamptz);
   create table public.rewards_live_economy_daily(user_id uuid,day date,broadcaster text,seconds bigint,messages bigint);
   create table public.rewards_partner_live_settings(broadcaster_id text,rewards_enabled boolean);
   create table public.test_clock(at timestamptz);
   insert into public.test_clock values('2026-12-08T13:10:00Z');
   create function public.wf_test_now() returns timestamptz language sql stable as $$select at from public.test_clock$$;
   insert into public.rewards_users(twitch_user_id,banned) values('10',false),('11',true),('456',false);
   insert into public.rewards_streamers values('123',true,true);
   insert into public.rewards_partner_live_settings values('456',false),('789',false);
   insert into public.rewards_clan_chat_channels values('123',public.wf_test_now(),null),('456',public.wf_test_now(),null),('789',public.wf_test_now(),null),('999',public.wf_test_now(),null);
   insert into public.rewards_live_economy_channels values('456',true,public.wf_test_now()),('789',true,public.wf_test_now()),('999',true,public.wf_test_now());
   insert into public.rewards_live_economy_daily select id,'2026-12-07','123',7200,249 from public.rewards_users where twitch_user_id='10';
   create function public.rewards_winterfest_partner_allowed(text,text) returns boolean language sql stable as $$select $1='123' and $2 in ('456','789')$$;
   create table public.old_calls(kind text);
   create function public.rewards_live_economy_sample(timestamptz,jsonb) returns void language sql as $$insert into public.old_calls values('sample')$$;
   create function public.rewards_live_economy_message(text,text,text,timestamptz) returns void language sql as $$insert into public.old_calls values('message')$$;
   grant execute on function public.rewards_live_economy_sample(timestamptz,jsonb),public.rewards_live_economy_message(text,text,text,timestamptz) to service_role;
   grant select on public.rewards_users,public.rewards_streamers,public.rewards_clan_chat_channels,public.rewards_live_economy_channels,public.test_clock to service_role;
   grant insert on public.old_calls to service_role;
  `);
  const sql=(await readFile(new URL('../supabase/migrations/20261208140000_winterfest_independent_activity.sql',import.meta.url),'utf8')).replaceAll('clock_timestamp()','public.wf_test_now()');
  await d.exec('begin');await d.exec(sql);await d.exec('commit');
  const totals=async()=> (await d.query("select coalesce(sum(seconds),0)::int seconds,coalesce(sum(messages),0)::int messages from rewards_winterfest_activity_daily")).rows[0];
  const sample=async(at,channels)=>d.query('select rewards_live_economy_sample($1,$2::jsonb)',[at,JSON.stringify(channels)]);
  const message=async(ch,actor,id,at)=>d.query('select rewards_live_economy_message($1,$2,$3,$4)',[ch,actor,id,at]);
  const channels=[{broadcaster:'456',live:true,viewers:['10','11','456']},{broadcaster:'789',live:true,viewers:['10']},{broadcaster:'999',live:true,viewers:['10']}];
  assert.deepEqual(await totals(),{seconds:7200,messages:249});
  await sample('2026-12-08T13:10:00Z',channels);assert.deepEqual(await totals(),{seconds:7200,messages:249});
  await d.exec("update test_clock set at='2026-12-08T13:15:00Z';update rewards_live_economy_channels set observed_at=public.wf_test_now()");
  await d.exec('set role service_role');
  await sample('2026-12-08T13:15:00Z',channels);await sample('2026-12-08T13:15:00Z',channels);
  await message('456','10','m1','2026-12-08T13:15:00Z');await message('456','10','m1','2026-12-08T13:15:00Z');
  await message('999','10','m2','2026-12-08T13:15:00Z');await message('456','11','m3','2026-12-08T13:15:00Z');
  await message('456','456','m4','2026-12-08T13:15:00Z');await message('456','10','m5','2026-12-08T13:09:59Z');
  assert.deepEqual(await totals(),{seconds:7500,messages:250});
  await d.exec("reset role;update rewards_clan_chat_channels set last_error='authorization_required' where broadcaster='456';update test_clock set at='2026-12-08T13:25:00Z';update rewards_live_economy_channels set observed_at=public.wf_test_now()");
  await sample('2026-12-08T13:25:00Z',channels);await message('456','10','m6','2026-12-08T13:25:00Z');
  assert.deepEqual(await totals(),{seconds:7500,messages:250});
  assert.equal((await d.query('select count(*)::int n from old_calls')).rows[0].n,11);
  assert.equal((await d.query('select count(*)::int n from rewards_live_economy_daily')).rows[0].n,1);
  await d.exec('set role authenticated');await assert.rejects(d.query('select * from rewards_winterfest_activity_daily'),/permission denied/);await assert.rejects(message('456','10','forged','2026-12-08T13:25:00Z'),/permission denied/);
 }finally{await d.close()}
});

test('Winterfest public task rows show cumulative activity and earned tickets even at exact thresholds',async t=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-12-07T01:00:00Z'));
 const app=express(),admin=(_q,r,n)=>{r.locals.session={twitchUserId:'123'};n()};installWinterfest(app,{},admin,'123','https://dropso.test');
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))}),base='http://127.0.0.1:'+server.address().port;
 let dom;
 try{
  const html=await(await fetch(base+'/winterfest')).text(),js=await(await fetch(base+'/winterfest.js')).text();
  const breakdown=winterfestTicketBreakdown({bonus:1,watch:118,chat:249,referral:0,wanted:0,donationKopecks:20000}).reverse(),tickets=breakdown.reduce((n,x)=>n+x.tickets,0);
  dom=new JSDOM(html,{url:'https://dropso.test/winterfest',runScripts:'outside-only'});
  const w=dom.window,d=w.document;
  w.fetch=async path=>({ok:true,json:async()=>path.endsWith('/me')?{eligible:true,tickets,breakdown,donationsEnabled:true}:path.endsWith('/totals')?{tickets,participants:1}:path.endsWith('/partners')?{cards:[]}:{prizes:Array(10).fill(null),catalog:[],suggestions:[],rules:winterfestRules,names:winterfestPrizeNames,donationsEnabled:true,closed:false}});
  w.eval(js);await new Promise(r=>setTimeout(r,40));
  const row=id=>d.querySelector('[data-task="'+id+'"]');
  assert.equal(d.getElementById('wfMyTickets').textContent,'6');
  assert.equal(row('chat').querySelector('.wf-task-total').textContent,'Всего: 249');
  assert.equal(row('chat').querySelector('.wf-task-next').textContent,'Следующий цикл: 49 / 200');
  assert.equal(row('chat').querySelector('.wf-task-reward span').textContent,'🎟 1');
  assert.equal(row('donation').querySelector('.wf-task-total').textContent,'Всего: 200.00 ₽');
  assert.equal(row('donation').querySelector('.wf-task-next').textContent,'Следующий цикл: 0.00 ₽ / 100.00 ₽');
  assert.equal(row('donation').querySelector('.wf-task-reward span').textContent,'🎟 4');
  assert.equal(row('bonus').querySelector('.wf-task-total').textContent,'Всего: 1');
  assert.equal(row('bonus').querySelector('.wf-task-reward span').textContent,'🎟 1');
  assert.equal(row('watch').querySelector('.wf-task-total').textContent,'Всего: 118');
 }finally{dom?.window.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
});
