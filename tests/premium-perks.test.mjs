import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {passOfferMarkup,passOfferJs,passOfferStart,passOfferEnd,withPassOfferClock} from '../src/premium-pass-offer.ts';
import {newRealState,assignRealDay,replaceReal,replacementAllowance} from '../src/season-two-real.ts';
import {s2PlayerLiveHtml,s2PlayerLiveJs} from '../src/s2-design-preview.ts';
import {membershipPageHtml,membershipPageJs} from '../src/membership-page.ts';
const flags=new Set(['stream','partner','boss','draw','clan','upgrade','shop','withdraw']);
const seed='premium-test';
function state(){const s=newRealState(seed,'2026-12-15');for(const day of [1,2,8])assignRealDay(s,seed,day,flags);return s}
function replace(s,day,tier,kind){const g=kind==='daily'?s.days[day]:s.weeks[Math.ceil(day/7)];for(let i=0;i<g.tasks.length;i++){try{replaceReal(s,seed,day,i,flags,tier,kind);return}catch(e){if(e.message!=='replacement_unavailable')throw e}}throw Error('replacement_unavailable')}
test('Premium replacement limits persist across days and week rollover; completed assignments cannot be replaced',()=>{
 const lite=state();assert.deepEqual(replacementAllowance(lite,1,'lite'),{daily:3,weekly:1});
 replace(lite,1,'lite','daily');replace(lite,1,'lite','daily');replace(lite,2,'lite','daily');replace(lite,2,'lite','daily');
 assert.equal(replacementAllowance(lite,2,'lite').daily,0);assert.throws(()=>replace(lite,2,'lite','daily'),/replacement_unavailable/);
 replace(lite,1,'lite','weekly');assert.equal(replacementAllowance(lite,2,'lite').weekly,0);assert.equal(replacementAllowance(lite,8,'lite').weekly,1);
 const plus=state();assert.deepEqual(replacementAllowance(plus,1,'plus'),{daily:2,weekly:2});replace(plus,1,'plus','daily');replace(plus,1,'plus','daily');replace(plus,1,'plus','weekly');
 assert.deepEqual(replacementAllowance(plus,1,'plus'),{daily:0,weekly:1});assert.deepEqual(replacementAllowance(plus,2,'plus'),{daily:2,weekly:1});
 plus.weeks[1].mask=1;assert.throws(()=>replaceReal(plus,seed,2,0,flags,'plus','weekly'),/replacement_unavailable/);replace(plus,2,'plus','weekly');assert.equal(replacementAllowance(plus,2,'plus').weekly,0);assert.throws(()=>replace(plus,2,'plus','weekly'),/replacement_unavailable/);assert.equal(replacementAllowance(plus,8,'plus').weekly,2);
 assert.equal(plus.weeks[1].tasks.reduce((sum,t)=>sum+t.sp,0),5400);
});
test('Offer copy starts exactly at 15:00 Moscow and disappears at the end; checkout links to the channel',()=>{
 const from=Date.parse(passOfferStart),until=Date.parse(passOfferEnd),dom=new JSDOM(withPassOfferClock(passOfferMarkup,from-1),{runScripts:'outside-only',url:'https://dropso.site/membership'}),w=dom.window;
 try{let clock=from-1,tick;w.Date.now=()=>clock;w.setInterval=f=>{tick=f;return 0};w.eval(passOfferJs);const root=w.document.getElementById('dropsoPassOffer');assert(root.hidden);clock=from;tick();assert(!root.hidden);assert.match(root.textContent,/−10%.*−20%/);assert.match(root.textContent,/Специальные условия покупки DROPSO LITE и DROPSO PLUS на 30 дней/);assert.match(root.textContent,/Подробности — в личных сообщениях/);assert.doesNotMatch(root.textContent,/₽|199|299|449|399/);clock=until;tick();assert(root.hidden);assert.equal(root.textContent,'');new Function(s2PlayerLiveJs);new Function(membershipPageJs);assert.match(s2PlayerLiveHtml,/id="heroCta" href="https:\/\/t\.me\/dropso_cs2"/);assert.match(membershipPageHtml,/Новые привилегии Lite и Plus/)}finally{w.close()}
});

test('Live season layout keeps the replacement counter outside the mission grid and sends the weekly replacement action',async()=>{
 const dom=new JSDOM(s2PlayerLiveHtml,{runScripts:'outside-only',url:'https://dropso.site/battle-pass/season-2'}),w=dom.window,d=w.document;
 const rows=Array.from({length:50},(_,i)=>['free','premium'].map(track=>({level:i+1,track,kind:'coins',label:'Reward '+(i+1),value:5}))).flat();
 const tasks=(count,sp)=>Array.from({length:count},(_,i)=>({id:'task-'+i,label:'Задание '+i,sp,target:5,unit:'count'}));
 const daily={tasks:tasks(3,125),mask:7,replaced:true},weekly={tasks:tasks(9,600),mask:1},challenge={tasks:tasks(3,1500),mask:0};
 let remaining=2;const commands=[];
 const snapshot=()=>({testOnly:false,day:1,premium:false,ended:false,revision:1,progress:{level:0,sp:375,weekly:1,challenges:0,remainingDaily:59,remainingWeekly:110,remainingChallenges:9},state:{days:{1:daily},weeks:{1:weekly},months:[challenge],receipts:[],metrics:{d1:[],w1:[],m1:[]}},replacements:{daily:0,weekly:remaining}});
 w.fetch=async(_url,opts)=>{if(opts?.method==='POST'){const body=JSON.parse(opts.body);commands.push(body);if(body.action==='replaceWeekly')remaining--;return {ok:true,json:async()=>snapshot()}}return {ok:true,json:async()=>({testOnly:false,startsAt:'2026-12-15T00:00:00+03:00',endsAt:'2027-03-15T00:00:00+03:00',rows,thresholds:Array.from({length:50},(_,i)=>(i+1)*1000)})}};
 const until=async(fn)=>{for(let i=0;i<100&&!fn();i++)await new Promise(r=>setTimeout(r,5));assert(fn())};
 try{w.eval(s2PlayerLiveJs);await until(()=>d.querySelectorAll('#tasks > .task').length===3);assert.equal(d.querySelector('#tasks > p'),null);const count=d.getElementById('missionAllowance');assert.equal(count.textContent,'Доступно замен: 0');assert.equal(d.getElementById('tasks').contains(count),false);assert.equal(count.closest('.mission-heading').parentElement,d.getElementById('tasks').parentElement);
  assert.equal(d.querySelectorAll('#levels .reward').length,100);assert.equal(d.querySelectorAll('#final .reward').length,2);assert.equal(d.querySelectorAll('#dropsoPassOffer').length,1);assert.equal(d.querySelector('#heroCta').getAttribute('href'),'https://t.me/dropso_cs2');
  d.querySelector('[data-group="weekly"]').click();assert.equal(d.querySelectorAll('#tasks > .task').length,9);assert.equal(count.textContent,'Доступно замен: 2');assert.equal(d.querySelectorAll('#tasks .task button').length,8);
  d.querySelector('#tasks .task button').click();await until(()=>count.textContent==='Доступно замен: 1');assert(commands.some(x=>x.action==='replaceWeekly'&&x.slot===1));
  d.querySelector('[data-group="challenge"]').click();assert.equal(count.hidden,true);assert.equal(d.querySelectorAll('#tasks > .task').length,3);assert.equal(d.querySelectorAll('#tasks button').length,0);
 }finally{w.close()}
});
const sources=['20261215110000_collections_admin.sql','20261215130000_collections_single_primary.sql','20261215140000_collections_configurable_primary.sql','20261215160000_collections_market_release.sql',"20261216092000_premium_pass_offer.sql","20261216093000_premium_profile_collection_perks.sql","20261216094000_premium_daily_protection.sql","20261216110000_premium_upgrade_stats_fix.sql"];
test('Premium SQL: entitlement boundaries, exact collection debit, trophy privacy, upgrade statistics and streak protection',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key,twitch_user_id text,twitch_login text,banned boolean default false,profile_private boolean default false,tier text default 'free');
 create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid references rewards_users(id),amount int,transaction_type text,note text);
 create table rewards_messages(id bigint generated always as identity primary key,sender_id uuid,recipient_id uuid,request_id uuid,body text,unique(sender_id,request_id));
 create table rewards_social_blocks(user_id uuid,blocked_id uuid);create table rewards_admins(twitch_user_id text primary key);
 create table rewards_stars_pilot_orders(id uuid primary key default gen_random_uuid(),discount_percent int not null default 0 check(discount_percent in(0,2,5)));
 create table rewards_prizes(id uuid primary key default gen_random_uuid(),name text,image_url text);
 create table rewards_wins(id uuid primary key default gen_random_uuid(),user_id uuid references rewards_users(id),prize_id uuid references rewards_prizes(id),won_at timestamptz not null default now(),source_type text);
 create table rewards_upgrades(id uuid primary key default gen_random_uuid(),user_id uuid,result text,target_value_coins int,chance_bps int,created_at timestamptz default now());
 create table rewards_daily_bonus(user_id uuid primary key,streak_day int,last_claim_date date);
 create function public.rewards_stars_entitlements(p_actor text) returns jsonb language sql set search_path=public,pg_catalog as $$select jsonb_build_object('tier',tier) from rewards_users where twitch_user_id=p_actor$$;
 create function public.rewards_stars_gift_tier(p_user uuid) returns text language sql stable set search_path=public,pg_catalog as $$select tier from rewards_users where id=p_user$$;
 create function public.rewards_social_peer(p_user uuid,p_login text) returns uuid language sql set search_path=public,pg_catalog as $$select id from rewards_users where twitch_login=p_login and id<>p_user and not banned$$;
 create function public.rewards_social_blocked(a uuid,b uuid) returns boolean language sql set search_path=public,pg_catalog as $$select exists(select 1 from rewards_social_blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a))$$;
 create function public.rewards_stars_discount_percent(p_user uuid,p_kind text) returns int language sql stable set search_path=public,pg_catalog as $$select 0$$;
 create function public.rewards_stars_coin_price(p_user uuid,p_kind text,p_base int) returns int language sql stable set search_path=public,pg_catalog as $$select p_base-(p_base::bigint*rewards_stars_discount_percent(p_user,p_kind)/100)::int$$;
 create function public.rewards_claim_daily_bonus(p_user_id uuid) returns jsonb language plpgsql set search_path=public,pg_catalog as $$
 declare t date:=(now() at time zone 'Europe/Moscow')::date; d rewards_daily_bonus;
 begin select * into d from rewards_daily_bonus where user_id=p_user_id for update;
 if d.last_claim_date=t then raise exception 'already_claimed';end if;
 update rewards_daily_bonus set streak_day=case when d.last_claim_date=t-1 and d.streak_day between 1 and 6 then d.streak_day+1 else 1 end,last_claim_date=t where user_id=p_user_id returning * into d;
 insert into rewards_coin_transactions(user_id,amount,transaction_type,note) values(p_user_id,1,'adjustment','Ежедневный бонус · день '||d.streak_day);
 return jsonb_build_object('ok',true,'day',d.streak_day);end $$;`);
 for(const path of sources)await db.exec(await readFile(new URL('../supabase/migrations/'+path,import.meta.url),'utf8'));
 const a=randomUUID(),b=randomUUID(),c=randomUUID(),g=randomUUID(),item=randomUUID(),art='a'.repeat(64);
 const scalar=async(q,args=[])=>(await db.query(q,args)).rows[0].v;
 await db.query("insert into rewards_users(id,twitch_user_id,twitch_login,tier) values($1,'a','alice','lite'),($2,'b','bob','plus'),($3,'c','carol','free')",[a,b,c]);
 assert.equal(await scalar("select rewards_premium_pass_discount('plus','2026-12-16 14:59:59+03') v"),5);
 assert.equal(await scalar("select rewards_premium_pass_discount('plus','2026-12-16 15:00:00+03') v"),20);
 assert.equal(await scalar("select rewards_premium_pass_discount('lite','2026-12-17 14:59:59+03') v"),10);
 assert.equal(await scalar("select rewards_premium_pass_discount('lite','2026-12-17 15:00:00+03') v"),2);
 await db.query("insert into rewards_coin_transactions(user_id,amount,transaction_type) values($1,1000,'adjustment'),($2,1000,'adjustment')",[a,b]);
 await db.query("insert into rewards_collection_groups(id,name) values($1,'Genesis')",[g]);
 await db.query("insert into rewards_collection_art(id,mime,encoded) values($1,'image/png','eA==')",[art]);
 await db.query("insert into rewards_collection_items(id,group_id,art_id,name,rarity,kind,edition_size,price_coins,per_user_limit,status,updated_by,purchase_gift_allowed) values($1,$2,$3,'Crown','legendary','limited',20,100,1,'ready','owner',true)",[item,g,art]);
 await db.exec("update rewards_collections_config set public_enabled=true,sales_enabled=true");
 const catalog=await scalar("select rewards_collection_view($1,'catalog',0,'','','new',null) v",[a]);assert.equal(catalog.items[0].price,99);assert.equal(catalog.items[0].basePrice,100);
 await assert.rejects(db.query("select rewards_collection_purchase($1,$2,$3,100)",[a,item,randomUUID()]),/price_changed/);
 const key=randomUUID(),x=await scalar("select rewards_collection_purchase($1,$2,$3,99) v",[a,item,key]);assert.equal(await scalar("select rewards_collection_purchase($1,$2,$3,99) v",[a,item,key]),x);assert.equal(Number(await scalar("select sum(amount) v from rewards_coin_transactions where user_id=$1",[a])),901);
 const plusDetail=await scalar("select rewards_collection_details($1,$2,null) v",[b,item]);assert.equal(plusDetail.item.price,98);
 await db.query("insert into rewards_upgrades(user_id,result,target_value_coins,chance_bps) values($1,'won',100,500),($1,'lost',900,120),($2,'won',200,200),($2,'won',500,1000),($2,'lost',1000,100)",[a,b]);
 assert.deepEqual(await scalar("select rewards_premium_upgrade_stats('a') v"),{tier:'lite',total:2});
 const stats=await scalar("select rewards_premium_upgrade_stats('b') v");assert.equal(stats.total,3);assert.equal(stats.won,2);assert.equal(stats.lost,1);assert.equal(stats.bestValue.coins,500);assert.equal(stats.bestChance.chanceBps,200);
 await assert.rejects(db.query("select rewards_premium_upgrade_stats('c')"),/premium_required/);
 const prize=await scalar("insert into rewards_prizes(name) values('Trophy') returning id v");
 const win=await scalar("insert into rewards_wins(user_id,prize_id) values($1,$2) returning id v",[a,prize]);
 const win2=await scalar("insert into rewards_wins(user_id,prize_id) values($1,$2) returning id v",[a,prize]);
 await db.query("select rewards_premium_trophies('a','pin',$1,0)",[win]);await assert.rejects(db.query("select rewards_premium_trophies('a','pin',$1,0)",[win2]),/trophy_limit/);
 assert.equal((await scalar("select rewards_premium_trophy_public($1,$2) v",[b,a])).length,1);await db.query("update rewards_users set profile_private=true where id=$1",[a]);assert.equal((await scalar("select rewards_premium_trophy_public($1,$2) v",[b,a])).length,0);
 await db.query("insert into rewards_daily_bonus(user_id,streak_day,last_claim_date) values($1,3,(now() at time zone 'Europe/Moscow')::date-2),($2,3,(now() at time zone 'Europe/Moscow')::date-4),($3,3,(now() at time zone 'Europe/Moscow')::date-2)",[a,b,c]);
 assert.equal((await scalar("select rewards_premium_daily_state($1) v",[a])).protectionWillUse,1);
 assert.equal((await scalar("select rewards_premium_daily_state($1) v",[b])).protectionWillUse,3);
 assert.equal((await scalar("select rewards_premium_daily_claim($1) v",[a])).day,4);
 assert.equal((await scalar("select rewards_premium_daily_claim($1) v",[b])).day,4);
 assert.equal((await scalar("select rewards_premium_daily_claim($1) v",[c])).day,1);
 assert.equal((await scalar("select rewards_premium_daily_state($1) v",[a])).protectionRemaining,0);
 assert.equal((await scalar("select rewards_premium_daily_state($1) v",[b])).protectionRemaining,0);
 await assert.rejects(db.query("select rewards_premium_daily_claim($1)",[b]),/already_claimed/);
 assert.equal(Number(await scalar("select count(*) v from rewards_coin_transactions where note like 'Ежедневный бонус%'")),3);
 await db.exec('set role anon');await assert.rejects(db.query("select rewards_premium_upgrade_stats('b')"),/permission denied/);await db.exec('reset role');
 }finally{await db.close()}
});
