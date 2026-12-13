import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('Major Pick’em gates entry and validates the complete Swiss slate before the deadline', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table rewards_users(id uuid primary key default gen_random_uuid(), twitch_user_id text unique, banned boolean default false, participation_restricted boolean default false);
      create table rewards_coin_transactions(user_id uuid, amount int, transaction_type text, note text);
      grant select,update on rewards_users to service_role;
      grant select,insert on rewards_coin_transactions to service_role;
      insert into rewards_users(twitch_user_id) values('alice'),('bob');
      insert into rewards_coin_transactions select id,500,'adjustment','fixture' from rewards_users where twitch_user_id='alice';
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261115150000_major_pickem.sql',import.meta.url),'utf8'));
    await db.exec(`insert into rewards_major_pickem_entries(user_id,paid)
      select id,250 from rewards_users where twitch_user_id='bob';
      insert into rewards_users(twitch_user_id) values('charlie');`);
    await db.exec(await readFile(new URL('../supabase/migrations/20261115160000_major_pickem_medals.sql',import.meta.url),'utf8'));
    const { rows:[timing] } = await db.query("select extract(epoch from first_match_at-lock_at)::int as seconds from rewards_major_pickem_stages where stage=1");
    assert.equal(timing.seconds,900);
    await db.exec("update rewards_major_pickem_stages set open_at=now()-interval '1 day',lock_at=now()+interval '1 day',first_match_at=now()+interval '2 days' where stage=1; set role service_role");
    const call = async (who,action,stage=null,picks=null) =>
      (await db.query('select rewards_major_pickem($1,$2,$3,$4) as result',[who,action,stage,picks])).rows[0].result;
    const state = await call('alice','state');
    const first = state.stages[0];
    assert.equal(state.stages.length,4);
    assert.equal(first.teams.length,16);
    assert.equal(first.pairs.length,8);
    assert.equal(new Set(first.pairs.flatMap(pair=>[pair.a,pair.b])).size,16);
    await assert.rejects(call('alice','save',1,{}),/entry_required/);
    await assert.rejects(call('charlie','enter'),/insufficient_coins/);
    assert.equal((await call('bob','state')).medal,1);
    assert.equal(state.medal,0);
    const entry=await call('alice','enter');
    assert.equal(entry.medal,1);
    assert.equal(entry.balance,250);
    assert.equal((await call('alice','enter')).balance,250);
    const scores=['3:0','3:0','3:1','3:1','3:1','3:2','3:2','3:2','1:3','1:3','1:3','2:3','2:3','2:3','0:3','0:3'];
    const picks=Object.fromEntries(first.teams.map((team,i)=>[team.id,scores[i]]));
    await assert.rejects(call('alice','save',1,{...picks,[first.teams[0].id]:'0:3'}),/invalid_picks/);
    await assert.rejects(call('alice','save',2,picks),/stage_locked/);
    assert.deepEqual((await call('alice','save',1,picks)).stages[0].picks,picks);
    assert.equal((await call('bob','state')).stages[0].picks,null);
    await db.exec("reset role; update rewards_major_pickem_stages set lock_at=now()-interval '1 second' where stage=1; update rewards_major_pickem_picks set saved_at=now()-interval '2 seconds' where stage=1; set role service_role");
    await assert.rejects(call('alice','save',1,picks),/stage_locked/);
    await assert.rejects(call('charlie','enter'),/entry_closed/);

    const settle=async (stage,results)=>
      (await db.query('select rewards_major_pickem_settle($1,$2) as settled',[stage,results])).rows[0].settled;
    const outcomes=Object.fromEntries(Object.entries(picks).map(([team,score])=>[
      team,({'3:1':'3:2','3:2':'3:1','1:3':'2:3','2:3':'1:3'})[score]??score
    ]));
    await assert.rejects(settle(1,{}),/invalid_results/);
    assert.equal(await settle(1,outcomes),true);
    assert.equal(await settle(1,outcomes),false);
    await assert.rejects(settle(1,picks),/stage_already_settled/);
    const after=await call('alice','state');
    assert.equal(after.medal,2);
    assert.equal(after.tokens,4);
    await db.exec(`reset role;
      update rewards_major_pickem_stages set open_at=now()-interval '2 days',
        lock_at=now()-interval '1 day',first_match_at=now()-interval '12 hours' where stage>1;
      insert into rewards_major_pickem_teams(stage,team,name,logo)
        select stage.id,t.team,t.name,t.logo from rewards_major_pickem_teams t
        cross join (values(2),(3),(4)) stage(id) where t.stage=1;
      insert into rewards_major_pickem_picks(stage,user_id,selections,saved_at)
        select stage.id,p.user_id,p.selections,now()-interval '36 hours' from rewards_major_pickem_picks p
        cross join (values(2),(3)) stage(id) where p.stage=1;
      insert into rewards_major_pickem_picks(stage,user_id,selections,saved_at)
        select 3,u.id,p.selections,now()-interval '36 hours' from rewards_users u
        cross join rewards_major_pickem_picks p where u.twitch_user_id='bob' and p.stage=1;
      set role service_role;`);
    assert.equal(await settle(2,picks),true);
    assert.equal((await call('alice','state')).medal,3);
    assert.equal(await settle(3,picks),true);
    assert.equal((await call('alice','state')).medal,4);
    assert.equal((await call('bob','state')).medal,2);
    const teams=Object.keys(picks);
    const playoffs={'qf-1':teams[0],'qf-2':teams[1],'qf-3':teams[2],'qf-4':teams[3],
      'sf-1':teams[0],'sf-2':teams[2],final:teams[0]};
    await db.query(`insert into rewards_major_pickem_picks(stage,user_id,selections,saved_at)
      select 4,id,case when twitch_user_id='alice' then $1::jsonb else $2::jsonb end,now()-interval '36 hours'
      from rewards_users where twitch_user_id in ('alice','bob')`,
      [{...playoffs,'qf-2':teams[5],'qf-4':teams[7],'sf-2':teams[7]},{...playoffs,final:teams[2]}]);
    await assert.rejects(settle(4,{...playoffs,'sf-1':teams[3]}),/invalid_results/);
    assert.equal(await settle(4,playoffs),true);
    const final=await call('alice','state');
    assert.equal(final.medal,5);
    assert.equal(final.tokens,40);
    assert.equal((await call('bob','state')).medal,2);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(call('alice','state'),/permission denied/);
    await assert.rejects(settle(1,outcomes),/permission denied/);
  } finally {
    await db.close();
  }
});

test('Pick’em shows the awarded artwork as soon as purchase succeeds', async () => {
  const {JSDOM}=await import('jsdom');
  const {majorPickemPage,majorPickemScript}=await import('../src/major-pickem-ui.ts');
  const {window}=new JSDOM(majorPickemPage,{runScripts:'outside-only'});
  try {
    window.fetch=async url=>({ok:true,json:async()=>({
      now:new Date().toISOString(),balance:250,eligible:true,canEnter:true,
      entered:url.endsWith('/enter'),medal:url.endsWith('/enter')?1:0,tokens:0,stages:[]
    })});
    window.eval(majorPickemScript);
    const enter=window.document.getElementById('enter');
    const image=window.document.querySelector('#medal img');
    const medal=window.document.getElementById('medalName');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(image.hidden,true);
    assert.equal(enter.disabled,false);
    enter.click();
    const dialog=window.document.getElementById('pickemConfirm');
    assert.equal(dialog.open,true);
    window.document.getElementById('cancelPass').click();
    assert.equal(dialog.open,false);
    enter.click();
    window.document.getElementById('buyPass').click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(enter.hidden,true);
    assert.equal(medal.textContent,'Медаль: Бронза');
    assert.equal(image.hidden,false);
    assert.equal(image.getAttribute('src'),'/predict/major-medals/bronze.webp');
    const token=window.document.getElementById('tokenIcon');
    assert.equal(token.width,image.width);
    assert.equal(token.height,image.height);
    assert.equal(window.getComputedStyle(token.closest('.tracker-item')).minHeight,
      window.getComputedStyle(image.closest('.tracker-item')).minHeight);

  } finally {
    window.close();
  }
});

const scheduledPairs = [
  ['heroic','imperial'],['9z','lynn-vision'],['nip','m80'],['100t','chinggis'],
  ['liquid','bcgame'],['parivision','dendele'],['faze','wildcard'],['eternal-fire','flyquest'],
].map(([a,b])=>({a,b,at:'2026-11-24T04:00:00Z'}));

const referenceRounds = [
  [['nip','m80'],['parivision','dendele'],['heroic','imperial'],['faze','wildcard'],
    ['liquid','bcgame'],['eternal-fire','flyquest'],['100t','chinggis'],['9z','lynn-vision']],
  [['nip','imperial'],['parivision','9z'],['faze','100t'],['liquid','eternal-fire'],
    ['heroic','lynn-vision'],['m80','chinggis'],['dendele','flyquest'],['wildcard','bcgame']],
  [['eternal-fire','100t'],['imperial','parivision'],['nip','bcgame'],['liquid','m80'],
    ['heroic','flyquest'],['faze','9z'],['dendele','lynn-vision'],['chinggis','wildcard']],
  [['imperial','9z'],['liquid','heroic'],['100t','nip'],
    ['flyquest','chinggis'],['m80','bcgame'],['faze','dendele']],
  [['100t','flyquest'],['9z','m80'],['heroic','faze']],
];
const referenceWinners = [
  ['nip','parivision','imperial','faze','liquid','eternal-fire','100t','9z'],
  ['imperial','parivision','100t','eternal-fire','heroic','m80','flyquest','bcgame'],
  ['eternal-fire','parivision','nip','liquid','heroic','9z','dendele','chinggis'],
  ['imperial','liquid','nip','flyquest','m80','faze'],
  ['100t','9z','heroic'],
];

test('Stage 1 reproduces all five rounds and qualification records in the reference simulator', async () => {
  const {JSDOM}=await import('jsdom');
  const {majorPickemPage,majorPickemScript}=await import('../src/major-pickem-ui.ts');
  const {stageOneSeeds}=await import('../src/major-pickem-swiss.ts');
  const {window}=new JSDOM(majorPickemPage,{runScripts:'outside-only',url:'https://dropso.test'});
  try {
    const lockAt='2026-11-24T03:45:00Z';
    window.fetch=async()=>({ok:true,json:async()=>({
      now:'2026-11-15T20:00:00Z',balance:500,eligible:true,canEnter:true,entered:false,medal:0,tokens:0,
      draftKey:'test',stages:[{id:1,label:'Stage 1',status:'open',lockAt,
        teams:stageOneSeeds.map(id=>({id,name:id})),pairs:scheduledPairs}],
    })});
    // This round-two pair could exist with the previous Stage 1 seed order.
    const validDraft=Object.fromEntries(referenceRounds[0].map((pair,index)=>[
      '0/'+[...pair].sort().join('/'),referenceWinners[0][index],
    ]));
    validDraft['1/imperial/nip']='imperial';
    const key='major-pickem-swiss-v1:test:1';
    window.localStorage.setItem(key,JSON.stringify({...validDraft,'1/chinggis/dendele':'chinggis'}));
    window.eval(majorPickemScript);
    await new Promise(resolve=>setImmediate(resolve));
    const doc=window.document;
    const dateTime=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short'});
    const time=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
    const firstMatch=doc.querySelector('[data-round="0"] .match small');
    assert.equal(doc.getElementById('stageInfo').textContent,'Приём до '+dateTime.format(new Date(lockAt))+' · местное время');
    assert.equal(firstMatch.textContent,time.format(new Date(scheduledPairs[0].at)));
    assert.equal(firstMatch.title,dateTime.format(new Date(scheduledPairs[0].at)));
    assert.deepEqual(JSON.parse(window.localStorage.getItem(key)),validDraft);
    for(const [index,pairs] of referenceRounds.entries()){
      const round=doc.querySelector('[data-round="'+index+'"]');
      assert.deepEqual([...round.querySelectorAll('.match')].map(match=>
        [...match.querySelectorAll('button')].map(team=>team.dataset.team)),pairs);
      // The bracket is rebuilt after each pick, so subsequent clicks use the current DOM.
      for(const winner of referenceWinners[index])doc.querySelector('[data-round="'+index+'"] [data-team="'+winner+'"]').click();
    }
    const result=score=>[...doc.querySelectorAll('[data-result="'+score+'"] .result-team span')].map(node=>node.textContent);
    assert.deepEqual(result('3:0'),['eternal-fire','parivision']);
    assert.deepEqual(result('3:1'),['imperial','liquid','nip']);
    assert.deepEqual(result('3:2'),['100t','9z','heroic']);
    assert.deepEqual(result('1:3'),['chinggis','bcgame','dendele']);
    assert.deepEqual(result('2:3'),['flyquest','m80','faze']);
    assert.deepEqual(result('0:3'),['lynn-vision','wildcard']);
    assert.equal(doc.querySelector('[data-result="3:0"]').closest('.round').dataset.round,'3');
    assert.equal(doc.querySelector('[data-result="3:2"]').closest('.round').dataset.round,'4');
  } finally {window.close();}
});

test('confirmed results are read-only and do not replace personal predictions', async () => {
  const {JSDOM}=await import('jsdom');
  const {majorPickemPage,majorPickemScript}=await import('../src/major-pickem-ui.ts');
  const {stageOneSeeds}=await import('../src/major-pickem-swiss.ts');
  const {window}=new JSDOM(majorPickemPage,{runScripts:'outside-only',url:'https://dropso.test'});
  try {
    const key='major-pickem-swiss-v1:test:1',draft={'0/heroic/imperial':'heroic'};
    window.localStorage.setItem(key,JSON.stringify(draft));
    window.fetch=async()=>({ok:true,json:async()=>({now:'2026-11-24T06:25:00Z',balance:500,eligible:true,entered:true,medal:1,tokens:0,draftKey:'test',stages:[{id:1,label:'Stage 1',status:'locked',lockAt:'2026-11-24T03:45:00Z',teams:stageOneSeeds.map(id=>({id,name:id})),pairs:scheduledPairs,picks:{heroic:'3:0'}}]})});
    window.eval(majorPickemScript);await new Promise(resolve=>setImmediate(resolve));
    const doc=window.document;
    assert.deepEqual([...doc.querySelectorAll('[data-round="0"] [aria-pressed="true"]')].map(b=>b.dataset.team).sort(),['100t','flyquest','imperial','liquid','lynn-vision','nip','parivision','wildcard']);
    assert.equal(doc.querySelector('[data-round="0"] [data-team="imperial"]').disabled,true);
    assert.equal(doc.querySelectorAll('[data-round="1"] button[data-team]').length,16);
    assert.deepEqual([...doc.querySelectorAll('[data-round="1"] [aria-pressed="true"]')].map(b=>b.dataset.team).sort(),['eternal-fire','faze','flyquest','heroic','imperial','liquid','m80','nip']);
    assert.equal(doc.querySelectorAll('[data-round="2"] button[data-team]').length,16);
    assert.deepEqual([...doc.querySelectorAll('[data-round="2"] [aria-pressed="true"]')].map(b=>b.dataset.team).sort(),['9z','chinggis','eternal-fire','flyquest','lynn-vision','m80','nip','parivision']);
    assert.equal(doc.querySelectorAll('[data-round="3"] button[data-team]').length,12);
    assert.equal(doc.querySelectorAll('[data-round="4"] button[data-team]').length,6);
    assert.deepEqual([...doc.querySelectorAll('[data-round="4"] [aria-pressed="true"]')].map(b=>b.dataset.team).sort(),['100t','imperial','lynn-vision']);
    assert.equal(doc.querySelector('#majorShop'),null);
    assert(doc.querySelector('#majorCases'));
    assert.deepEqual(JSON.parse(window.localStorage.getItem(key)),draft);
    doc.getElementById('predictionMode').click();
    assert.equal(doc.querySelector('[data-round="0"] [data-team="heroic"]').getAttribute('aria-pressed'),'true');
    assert.deepEqual(JSON.parse(window.localStorage.getItem(key)),draft);
  } finally {window.close();}
});

test('Swiss bracket pairs the same record with Buchholz seeding and finishes with 16 scored teams', async () => {
  const {swissBracketScript,stageOneSeeds}=await import('../src/major-pickem-swiss.ts');
  const buildSwiss=new Function(swissBracketScript+'\nreturn buildSwiss;')();
  const selected={};
  let bracket=buildSwiss(scheduledPairs,stageOneSeeds,selected);
  assert.equal(bracket.rounds.length,1);
  for(const match of bracket.rounds[0])selected[match.id]=match.a;
  bracket=buildSwiss(scheduledPairs,stageOneSeeds,selected);
  assert.deepEqual(bracket.rounds[1].slice(0,4).map(({a,b})=>[a,b]),
    [['nip','9z'],['parivision','100t'],['heroic','eternal-fire'],['faze','liquid']]);

  for(let run=1;run<=128;run++){
    let random=run;
    const picks={},seen=new Set();
    for(let round=0;round<5;round++){
      bracket=buildSwiss(scheduledPairs,stageOneSeeds,picks);
      const matches=bracket.rounds[round];
      assert.equal(matches.length,[8,8,8,6,3][round]);
      assert.equal(new Set(matches.flatMap(({a,b})=>[a,b])).size,matches.length*2);
      for(const match of matches){
        const pair=[match.a,match.b].sort().join('/');
        assert(!seen.has(pair),'unexpected rematch in simulation '+run);
        seen.add(pair);
        random=(Math.imul(1664525,random)+1013904223)>>>0;
        picks[match.id]=random<2**31?match.a:match.b;
      }
    }
    const {terminal}=buildSwiss(scheduledPairs,stageOneSeeds,picks);
    const counts=Object.values(terminal).reduce((all,record)=>{
      all[record]=(all[record]||0)+1;
      return all;
    },{});
    assert.deepEqual(counts,{'3:0':2,'3:1':3,'3:2':3,'1:3':3,'2:3':3,'0:3':2});
  }
});

test('teams can be selected before purchase, and the completed bracket submits Swiss results', async () => {
  const {JSDOM}=await import('jsdom');
  const {majorPickemPage,majorPickemScript}=await import('../src/major-pickem-ui.ts');
  const {stageOneSeeds}=await import('../src/major-pickem-swiss.ts');
  const {window}=new JSDOM(majorPickemPage,{runScripts:'outside-only',url:'https://dropso.test/predict/major-pickem'});
  try {
    const docs=window.document;
    const query=selector=>docs.querySelector(selector);
    const wait=()=>new Promise(resolve=>setImmediate(resolve));
    const stage={
      id:1,label:'Stage 1',status:'open',lockAt:new Date(Date.now()+3600000).toISOString(),
      teams:stageOneSeeds.map(id=>({id,name:id})),pairs:scheduledPairs,
    };
    const request=[];
    let entered=false;
    window.fetch=async(url,opts)=>{
      if(url.endsWith('/enter'))entered=true;
      if(url.endsWith('/save')){request.push(JSON.parse(opts.body));stage.picks=request[0].selections;}
      return {ok:true,json:async()=>({now:new Date().toISOString(),balance:500,eligible:true,
        canEnter:true,entered,medal:entered?1:0,tokens:0,stages:[stage],draftKey:'test'})};
    };
    window.eval(majorPickemScript);
    await wait();
    assert(query('#save').hidden);
    assert.equal(query('[data-round="1"] button'),null);
    function chooseAll(round){
      const buttons=[...docs.querySelectorAll('[data-round="'+round+'"] .match button:first-child')];
      assert(buttons.length>0);
      for(const {dataset:{match,team}} of buttons)query('[data-match="'+match+'"][data-team="'+team+'"]').click();
    }
    chooseAll(0);
    assert.equal(docs.querySelectorAll('[data-round="1"] .match button').length,16);
    assert.equal(Object.keys(JSON.parse(window.localStorage.getItem('major-pickem-swiss-v1:test:1'))).length,8);
    chooseAll(1);
    const earlier=query('[data-round="0"] .team.lost');
    earlier.click();
    assert.equal(docs.querySelectorAll('[data-round="1"] [aria-pressed="true"]').length,0);
    assert.equal(query('[data-round="2"] button'),null);
    query('#enter').click();
    query('#buyPass').click();
    await wait();
    for(let i=1;i<5;i++)chooseAll(i);
    assert.equal(query('#save').disabled,false);
    query('#save').click();
    await wait();
    assert.equal(request.length,1);
    assert.equal(Object.keys(request[0].selections).length,16);
    assert.equal(query('#saved').textContent,'Прогноз сохранён');
    assert.equal(docs.querySelectorAll('#grid .result-team').length,16);
  } finally {window.close();}
});

test('Major Pick’em admin lists paid players and saved stages with pagination and admin-only access', async () => {
  const {default:express}=await import('express');
  const {createClient}=await import('@supabase/supabase-js');
  const {JSDOM}=await import('jsdom');
  const {installMajorPickem}=await import('../src/major-pickem.ts');
  const requests=[];
  const db=createClient('https://supabase.test','server-key',{global:{fetch:async url=>{
    requests.push(new URL(url));
    const entries=Array.from({length:51},(_,i)=>({
      player:{twitch_display_name:i===0?'<img onerror=alert(1)>':'Player '+i,twitch_login:'player'+i},
      paid:i===0?0:250,tokens:i===0?12:0,picks:i===0?[{stage:1},{stage:3}]:[],
    }));
    return Response.json(entries);
  }}});
  const app=express();
  installMajorPickem(app,db,(_req,res)=>res.sendStatus(401),(req,res,next)=>{
    const role=req.get('x-test-role');
    if(role==='admin')next();
    else res.sendStatus(role?403:401);
  },'https://dropso.test');
  const server=app.listen(0,'127.0.0.1');
  try {
    await new Promise(resolve=>server.once('listening',resolve));
    const url='http://127.0.0.1:'+server.address().port+'/admin/major-pickem';
    assert.equal((await fetch(url)).status,401);
    assert.equal((await fetch(url,{headers:{'x-test-role':'viewer'}})).status,403);
    const headers={'x-test-role':'admin'};
    const editorUrl=url.replace('major-pickem','major-cases');
    assert.equal((await fetch(editorUrl)).status,401);
    assert.equal((await fetch(editorUrl,{headers:{'x-test-role':'viewer'}})).status,403);
    const editor=new JSDOM(await(await fetch(editorUrl,{headers})).text());
    assert.equal(editor.window.document.querySelector('#file').type,'file');
    assert(editor.window.document.querySelector('#rows'));assert(editor.window.document.querySelector('#save'));editor.window.close();
    assert.equal((await fetch(url+'?page=0',{headers})).status,400);
    assert.equal(requests.length,0);
    const response=await fetch(url+'?page=2',{headers});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    const [request]=requests;
    assert.equal(request.pathname,'/rest/v1/rewards_major_pickem_entries');
    assert.match(request.searchParams.get('select'),/paid,tokens,player:rewards_users!.*\(twitch_login,twitch_display_name\),picks:rewards_major_pickem_picks!.*\(stage\)/);
    assert.equal(request.searchParams.get('order'),'entered_at.desc,user_id.asc');
    assert.equal(request.searchParams.get('offset'),'50');
    assert.equal(request.searchParams.get('limit'),'51');
    const {window}=new JSDOM(await response.text());
    try {
      const doc=window.document;
      assert.equal(doc.querySelectorAll('tbody tr').length,50);
      assert.equal(doc.querySelector('tbody img'),null);
      const [player,...values]=doc.querySelector('tbody tr').children;
      assert.equal(player.textContent,'<img onerror=alert(1)>@player0Промокод');
      assert.deepEqual(values.map(cell=>cell.textContent),['Сохранён','—','Сохранён','—','12']);
      assert.equal(doc.querySelector('[rel=prev]').getAttribute('href'),'?page=1');
      assert.equal(doc.querySelector('[rel=next]').getAttribute('href'),'?page=3');
    } finally {window.close();}
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('Stage 2 seed order matches HLTV higher-seed simulator and completes every bracket',async()=>{
 const db=new PGlite();try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text,banned boolean default false,participation_restricted boolean default false);create table rewards_coin_transactions(user_id uuid,amount int,transaction_type text,note text);insert into rewards_users(twitch_user_id) values('test');`);
  for(const m of ['20261115150000_major_pickem.sql','20261115160000_major_pickem_medals.sql'])await db.exec(await readFile(new URL('../supabase/migrations/'+m,import.meta.url),'utf8'));
  await db.exec("update rewards_major_pickem_stages set open_at=now()-interval '2 days',lock_at=now()-interval '1 day',first_match_at=now()-interval '12 hours' where stage=1;insert into rewards_major_pickem_entries(user_id,paid) select id,250 from rewards_users;insert into rewards_major_pickem_picks(stage,user_id,selections,saved_at) select 1,id,'{\"nip\":\"3:0\",\"flyquest\":\"3:0\",\"bcgame\":\"0:3\",\"dendele\":\"0:3\",\"eternal-fire\":\"3:1\",\"liquid\":\"3:1\",\"parivision\":\"3:1\",\"faze\":\"1:3\",\"9z\":\"1:3\",\"chinggis\":\"1:3\",\"imperial\":\"3:2\",\"wildcard\":\"2:3\",\"100t\":\"3:2\",\"m80\":\"2:3\",\"lynn-vision\":\"3:2\",\"heroic\":\"2:3\"}',now()-interval '36 hours' from rewards_users");
  const migration=await readFile(new URL('../supabase/migrations/20261127213000_major_pickem_stage_two.sql',import.meta.url),'utf8');await db.exec(migration);await db.exec(migration);
  assert.equal((await db.query('select tokens from rewards_major_pickem_entries')).rows[0].tokens,16);
  const pairs=(await db.query('select team_a a,team_b b from rewards_major_pickem_pairs where stage=2 order by slot')).rows;const seeds=[...pairs.map(p=>p.a),...pairs.map(p=>p.b)];
  assert.deepEqual(seeds,["fut","nemiga","g2","1win","navi","astralis","mongolz","mibr","flyquest","nip","liquid","eternal-fire","parivision","imperial","lynn-vision","100t"]);
  const {swissBracketScript}=await import('../src/major-pickem-swiss.ts');const build=new Function(swissBracketScript+'\nreturn buildSwiss')();
  const high={};for(let round=0;round<5;round++){const matches=build(pairs,seeds,high).rounds[round];assert.equal(matches.length,[8,8,8,6,3][round]);for(const m of matches)high[m.id]=seeds.indexOf(m.a)<seeds.indexOf(m.b)?m.a:m.b}
  assert.deepEqual(build(pairs,seeds,high).terminal,{"fut":"3:0","nemiga":"3:0","100t":"0:3","lynn-vision":"0:3","g2":"3:1","1win":"3:1","navi":"3:1","imperial":"1:3","parivision":"1:3","eternal-fire":"1:3","astralis":"3:2","nip":"2:3","mongolz":"3:2","flyquest":"2:3","mibr":"3:2","liquid":"2:3"});
  for(let initial=1;initial<=256;initial++){let random=initial;const selected={},seen=new Set();for(let round=0;round<5;round++){const matches=build(pairs,seeds,selected).rounds[round];assert.equal(matches.length,[8,8,8,6,3][round]);for(const m of matches){const pair=[m.a,m.b].sort().join('/');assert(!seen.has(pair));seen.add(pair);random=(Math.imul(1664525,random)+1013904223)>>>0;selected[m.id]=random<2**31?m.a:m.b}}assert.equal(Object.keys(build(pairs,seeds,selected).terminal).length,16)}
 }finally{await db.close()}
});

 test('Stage 2 confirmed rounds match the saved seed order and generate round four',async()=>{
 const {majorMatchResults}=await import('../src/major-pickem-results.ts');
 const {swissBracketScript}=await import('../src/major-pickem-swiss.ts');
 const build=new Function(swissBracketScript+'\nreturn buildSwiss')();
 const pairs=[['fut','flyquest'],['nemiga','nip'],['g2','liquid'],['1win','eternal-fire'],['navi','parivision'],['astralis','imperial'],['mongolz','lynn-vision'],['mibr','100t']].map(([a,b])=>({a,b}));
 const seeds=[...pairs.map(p=>p.a),...pairs.map(p=>p.b)],results=majorMatchResults[2];
 assert.equal(Object.keys(results).length,33);
 const sim=build(pairs,seeds,Object.fromEntries(Object.entries(results).map(([id,r])=>[id,r.winner])));
 assert.equal(sim.rounds[0].filter(m=>m.winner).length,8);assert.equal(sim.rounds[1].filter(m=>m.winner).length,8);
 for(const m of sim.rounds.slice(0,3).flat()){assert(results[m.id]);assert(results[m.id].scores[m.winner]>results[m.id].scores[m.winner===m.a?m.b:m.a]);}
 assert.deepEqual(sim.rounds[2].map(m=>[m.score,m.a,m.b]),[['2:0','fut','astralis'],['2:0','g2','1win'],['1:1','nip','mibr'],['1:1','100t','nemiga'],['1:1','navi','liquid'],['1:1','mongolz','flyquest'],['0:2','eternal-fire','lynn-vision'],['0:2','imperial','parivision']]);assert.equal(sim.rounds[2].filter(m=>m.winner).length,8);
 assert.deepEqual(sim.terminal,{"fut":"3:0","g2":"3:0","lynn-vision":"0:3","imperial":"0:3","astralis":"3:1","1win":"3:1","eternal-fire":"1:3","liquid":"1:3","nip":"3:1","parivision":"1:3","nemiga":"3:2","mibr":"2:3","100t":"3:2","flyquest":"2:3","navi":"3:2","mongolz":"2:3"});
 assert.deepEqual(sim.rounds[3].map(m=>[m.score,m.a,m.b]),[["2:1","1win","nemiga"],["2:1","nip","navi"],["2:1","astralis","mongolz"],["1:2","flyquest","eternal-fire"],["1:2","liquid","mibr"],["1:2","100t","parivision"]]);
 assert.equal(sim.rounds[3].filter(m=>m.winner).length,6);
 assert.equal(sim.rounds[4].filter(m=>m.winner).length,3);
 assert.equal(sim.rounds[4].find(m=>m.id==='4/mongolz/navi').winner,'navi');
 assert.equal(sim.rounds[4].find(m=>m.id==='4/mibr/nemiga').winner,'nemiga');
 assert.equal(sim.rounds[4].find(m=>m.id==='4/100t/flyquest').winner,'100t');
 for(const m of sim.rounds[3].filter(m=>m.winner)){assert(results[m.id]);assert(results[m.id].scores[m.winner]>results[m.id].scores[m.winner===m.a?m.b:m.a]);}
 });

test('Stage 3 all five rounds match confirmed Swiss results',async()=>{
 const {majorMatchResults}=await import('../src/major-pickem-results.ts');const {swissBracketScript}=await import('../src/major-pickem-swiss.ts');const build=new Function(swissBracketScript+'\nreturn buildSwiss')();
 const pairs=[['mouz','fut'],['vitality','g2'],['furia','nip'],['aurora','1win'],['spirit','astralis'],['betboom','nemiga'],['falcons','100t'],['legacy','navi']].map(([a,b])=>({a,b}));const results=majorMatchResults[3],seeds=[...pairs.map(p=>p.a),...pairs.map(p=>p.b)];const sim=build(pairs,seeds,Object.fromEntries(Object.entries(results).map(([id,r])=>[id,r.winner])));
 assert.equal(Object.keys(results).length,33);assert.deepEqual(sim.rounds.map(r=>r.filter(m=>m.winner).length),[8,8,8,6,3]);for(const m of sim.rounds.flat().filter(m=>m.winner))assert(results[m.id].scores[m.winner]>results[m.id].scores[m.winner===m.a?m.b:m.a]);
 assert.deepEqual(sim.rounds[1].map(m=>m.winner),['furia','spirit','1win','fut','mouz','vitality','nip','legacy']);
 assert.deepEqual(sim.rounds[2].map(m=>[m.score,m.a,m.b]),[['2:0','furia','1win'],['2:0','fut','spirit'],['1:1','g2','legacy'],['1:1','navi','vitality'],['1:1','mouz','nemiga'],['1:1','falcons','nip'],['0:2','aurora','100t'],['0:2','astralis','betboom']]);
 assert.deepEqual(sim.rounds[4].map(m=>m.id),['4/legacy/nip','4/aurora/navi','4/mouz/spirit']);
 assert.deepEqual(sim.terminal,{furia:'3:0',fut:'3:0','100t':'0:3',astralis:'0:3',g2:'3:1',vitality:'3:1','1win':'3:1',betboom:'1:3',nemiga:'1:3',falcons:'1:3',nip:'3:2',navi:'3:2',spirit:'3:2',legacy:'2:3',aurora:'2:3',mouz:'2:3'});
});

test('Playoff migration settles Stage 3 exactly once and validates all seven picks',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text unique,banned boolean default false,participation_restricted boolean default false);
 create table rewards_coin_transactions(user_id uuid,amount int,transaction_type text,note text);
 grant select,update on rewards_users to service_role;grant select,insert on rewards_coin_transactions to service_role;
 insert into rewards_users(twitch_user_id) values('alice'),('bob');`);
 for(const name of ['20261115150000_major_pickem.sql','20261115160000_major_pickem_medals.sql'])await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
 const actual={furia:'3:0',fut:'3:0',g2:'3:1',vitality:'3:1','1win':'3:1',spirit:'3:2',navi:'3:2',nip:'3:2',mouz:'2:3',aurora:'2:3',legacy:'2:3',betboom:'1:3',nemiga:'1:3',falcons:'1:3',astralis:'0:3','100t':'0:3'};
 for(const id of Object.keys(actual))await db.query("insert into rewards_major_pickem_teams values(3,$1,$1,'')",[id]);
 await db.exec("update rewards_major_pickem_stages set open_at=now()-interval '3 days',lock_at=now()-interval '1 day',first_match_at=now()-interval '12 hours' where stage=3;insert into rewards_major_pickem_entries(user_id,paid,tokens,medal) select id,250,5,2 from rewards_users where twitch_user_id='alice'");
 await db.query("insert into rewards_major_pickem_picks(stage,user_id,selections,saved_at) select 3,id,$1,now()-interval '2 days' from rewards_users where twitch_user_id='alice'",[actual]);
 const migration=await readFile(new URL('../supabase/migrations/20261206200000_major_pickem_playoffs.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration);
 const entry=(await db.query('select tokens,medal from rewards_major_pickem_entries')).rows[0];assert.deepEqual(entry,{tokens:21,medal:3});
 assert.equal((await db.query('select count(*)::int n from rewards_major_pickem_results where stage=3')).rows[0].n,1);
 assert.deepEqual((await db.query('select team_a,team_b from rewards_major_pickem_pairs where stage=4 order by slot')).rows.map(p=>[p.team_a,p.team_b]),[['g2','nip'],['fut','navi'],['vitality','1win'],['furia','spirit']]);
 await db.exec("update rewards_major_pickem_stages set open_at=now()-interval '1 hour',lock_at=now()+interval '1 hour',first_match_at=now()+interval '2 hours' where stage=4;set role service_role");
 const picks={'qf-1':'g2','qf-2':'navi','qf-3':'vitality','qf-4':'spirit','sf-1':'navi','sf-2':'spirit',final:'spirit'};
 const call=(actor,p)=>db.query("select rewards_major_pickem($1,'save',4,$2) r",[actor,p]);
 await assert.rejects(call('bob',picks),/entry_required/);
 await assert.rejects(call('alice',{...picks,'qf-1':'spirit'}),/invalid_picks/);
 await assert.rejects(call('alice',{...picks,'sf-1':'spirit'}),/invalid_picks/);
 const saved=(await call('alice',picks)).rows[0].r;assert.deepEqual(saved.stages.find(s=>s.id===4).picks,picks);
 assert.equal(saved.tokens,21);assert.equal(saved.medal,3);
 await db.exec("reset role;update rewards_major_pickem_stages set lock_at=now()-interval '1 second' where stage=4;set role service_role");
 await assert.rejects(call('alice',picks),/stage_locked/);
 await db.exec("reset role; update rewards_major_pickem_picks set saved_at=(select lock_at-interval '1 second' from rewards_major_pickem_stages where stage=4) where stage=4; insert into rewards_major_pickem_entries(user_id,paid,tokens,medal) select id,250,2,4 from rewards_users where twitch_user_id='bob'");
 const finalMigration=await readFile(new URL('../supabase/migrations/20261213200000_major_pickem_final.sql',import.meta.url),'utf8');
 await assert.rejects(db.exec(finalMigration),/swiss_stages_not_settled/);
 const winners={"qf-1":"g2","qf-2":"navi","qf-3":"1win","qf-4":"furia","sf-1":"navi","sf-2":"furia","final":"furia"};
 await db.query("insert into rewards_major_pickem_picks(stage,user_id,selections,saved_at) select 4,id,$1,(select lock_at-interval '1 second' from rewards_major_pickem_stages where stage=4) from rewards_users where twitch_user_id='bob'",[winners]);
 // The preceding Swiss stages have already been settled in production.
 await db.exec("insert into rewards_major_pickem_results(stage,results) values(1,'{}'),(2,'{}')");
 await db.exec(finalMigration);await db.exec(finalMigration);
 assert.deepEqual((await db.query("select u.twitch_user_id,e.tokens,e.medal from rewards_major_pickem_entries e join rewards_users u on u.id=e.user_id order by u.twitch_user_id")).rows,[{twitch_user_id:'alice',tokens:24,medal:3},{twitch_user_id:'bob',tokens:9,medal:5}]);
 assert.deepEqual((await db.query("select results from rewards_major_pickem_results where stage=4")).rows[0].results,winners);
 await assert.rejects(db.query('select rewards_major_pickem_settle(4,$1)',[{...winners,final:'navi'}]),/stage_already_settled/);
 }finally{await db.close()}
});
test('Playoff UI opens four quarterfinals, derives two semis and final, and saves seven winners',async()=>{
 const {JSDOM}=await import('jsdom');const {majorPickemPage,majorPickemScript}=await import('../src/major-pickem-ui.ts');
 const {window}=new JSDOM(majorPickemPage,{runScripts:'outside-only',url:'https://dropso.test'});
 try{
 const pairs=[['g2','nip'],['fut','navi'],['vitality','1win'],['furia','spirit']].map(([a,b])=>({a,b,at:'2026-12-10T09:00:00Z'}));
 const stage={id:4,label:'Плей-офф',status:'open',lockAt:new Date(Date.now()+3600000).toISOString(),teams:pairs.flatMap(p=>[p.a,p.b]).map(id=>({id,name:id})),pairs,picks:null};
 const requests=[];window.fetch=async(url,opts)=>{if(url.endsWith('/save')){requests.push(JSON.parse(opts.body));stage.picks=requests[0].selections}return {ok:true,json:async()=>({now:new Date().toISOString(),balance:100,eligible:true,canEnter:true,entered:true,medal:3,tokens:21,stages:[stage],draftKey:'test'})}};
 window.eval(majorPickemScript);await new Promise(r=>setImmediate(r));const d=window.document;
 assert.equal(d.querySelectorAll('[data-round="0"] .match').length,4);assert.equal(d.querySelectorAll('[data-round="1"] .match').length,2);assert.equal(d.querySelectorAll('[data-round="2"] .match').length,1);
 assert.equal(d.querySelector('[data-round="1"] button').disabled,true);
 const card=d.querySelector('.playoff-grid .match'),team=card.querySelector('.team');
 assert.equal(card.children.length,3);
 assert.equal(card.firstElementChild.querySelector('.playoff-format').textContent,'BO3');
 assert.equal(d.querySelector('[data-round="2"] .playoff-format').textContent,'BO5');
 assert.equal(card.children[1].querySelector('span').title,'g2');
 assert.equal(window.getComputedStyle(card).gridTemplateColumns,'minmax(0,1fr)');
 assert.equal(window.getComputedStyle(team.querySelector('span')).whiteSpace,'nowrap');
 assert.equal(window.getComputedStyle(team.querySelector('span')).textOverflow,'ellipsis');

 for(const id of ['qf-1','qf-2','qf-3','qf-4','sf-1','sf-2','final'])d.querySelector('[data-match="'+id+'"]').click();
 assert.equal(d.getElementById('save').disabled,false);d.getElementById('save').click();await new Promise(r=>setImmediate(r));
 assert.equal(requests.length,1);assert.equal(requests[0].stage,4);assert.equal(Object.keys(requests[0].selections).length,7);
 stage.status='locked';d.getElementById('tabs').querySelector('button').click();
 d.getElementById('actualMode').click();
 const teamsIn=round=>Array.from(d.querySelectorAll('[data-round="'+round+'"] [data-team]'),b=>b.dataset.team);
 assert.deepEqual(teamsIn(1),['g2','navi','1win','furia']);
 assert.deepEqual(teamsIn(2),['navi','furia']);
 assert.deepEqual(Array.from(d.querySelectorAll('.map-score'),n=>n.textContent),['2','0','0','2','0','2','2','1','0','2','0','2','1','3']);
 assert.equal(d.querySelector('[data-match="final"][data-team="furia"]').getAttribute('aria-pressed'),'true');
 assert.equal(d.querySelector('[data-match="final"][data-team="navi"]').getAttribute('aria-pressed'),'false');
 assert.equal(d.getElementById('bracketHint').textContent,'Завершено матчей: 7 / 7');
 d.getElementById('predictionMode').click();assert.equal(d.querySelectorAll('.map-score').length,0);
 assert.deepEqual(teamsIn(1),['g2','fut','vitality','furia']);
 }finally{window.close()}
});
