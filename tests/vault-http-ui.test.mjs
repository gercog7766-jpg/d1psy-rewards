import {waitForTestServer,stopTestServer} from './fixtures/test-server-ready.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {spawn} from 'node:child_process';import {createHmac,randomUUID as uuid} from 'node:crypto';import {JSDOM} from 'jsdom';import {vaultHtml,vaultJs,vaultAdminHtml,vaultAdminJs} from '../src/vault-ui.ts';import {vaultCodeDigest} from '../src/vault.ts';
const wait=ms=>new Promise(r=>setTimeout(r,ms));async function until(f){for(let i=0;i<150;i++){if(f())return;await wait(15)}assert(f(),'UI timeout')}
function state(){return {serverNow:new Date().toISOString(),week:'2026-11-09',startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+3600000).toISOString(),status:'scheduled',pool:1500,funded:true,keyCap:50,total:149,threshold:1300,locks:[150,200,250,300,400],codeSolved:false,codeEntry:false,hasCode:true,closed:false,paid:0,balance:10,earned:15,contributed:5,remainingCap:35,reward:0,leaders:[{displayName:'<img src=x onerror=alert(1)>',contributed:5,isMe:true}],history:[{id:1,kind:'mission',amount:1,details:{},created_at:new Date().toISOString()}]}}
test('vault HTTP binds actors, preserves main account placement, validates code and hashes it server-side, rejects ordinary-user admin access',{timeout:75000},async()=>{const user=uuid(),calls=[];const mock=http.createServer(async(q,r)=>{r.setHeader('Content-Type','application/json');const url=new URL(q.url,'http://test');if(url.pathname.endsWith('/rewards_users'))return r.end(JSON.stringify({id:user,twitch_login:'viewer'}));if(url.pathname.endsWith('/rewards_admins'))return r.end(url.searchParams.get('twitch_user_id')==='eq.owner'?JSON.stringify({twitch_user_id:'owner'}):'[]');if(url.pathname.includes('/rpc/rewards_vault_')){let raw='';for await(const c of q)raw+=c;const body=JSON.parse(raw);calls.push({route:url.pathname,body});return r.end(JSON.stringify(url.pathname.endsWith('_state')?state():{ok:true,accepted:true}))}r.end('[]')});await new Promise(r=>mock.listen(0,'127.0.0.1',r));const reserve=http.createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const port=reserve.address().port;await new Promise(r=>reserve.close(r));const base='http://127.0.0.1:'+port,secret='vault-http-test';const child=spawn(process.execPath,['--import','tsx','src/server-entry.ts'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:String(port),APP_URL:base,SESSION_SECRET:secret,SUPABASE_URL:'http://127.0.0.1:'+mock.address().port,SUPABASE_SECRET_KEY:'test',TWITCH_CLIENT_ID:'',TWITCH_CLIENT_SECRET:'',TWITCH_EVENTSUB_SECRET:'vault-event-test',REWARDS_ENGINE_ENABLED:'false'},stdio:['ignore','ignore','pipe']});function headers(actor){const p=Buffer.from(JSON.stringify({twitchUserId:actor,exp:Date.now()+120000})).toString('base64url');return {Cookie:'rewards_session='+p+'.'+createHmac('sha256',secret).update(p).digest('base64url'),'Content-Type':'application/json',Origin:base}}const viewer=headers('viewer'),owner=headers('owner'),post=(path,body,h=viewer)=>fetch(base+path,{method:'POST',headers:h,body:JSON.stringify(body)});
 try{await waitForTestServer(base,child);for(const path of ['/vault','/vault/','/predict/major-pickem','/predict/major-pickem/']){
  const login=await fetch(base+path,{redirect:'manual'});
  assert.equal(login.status,302);
  assert.equal(login.headers.get('location'),'/auth/twitch');
  assert.equal(login.headers.get('cache-control'),'no-store');
 }
 const invalidSession=await fetch(base+'/vault',{redirect:'manual',headers:{Cookie:'rewards_session=invalid'}});
 assert.equal(invalidSession.headers.get('location'),'/auth/twitch');
 for(const path of ['/api/me/vault','/api/me/major-pickem']){
  const unauthApi=await fetch(base+path,{redirect:'manual'});
  assert.equal(unauthApi.status,401);
  assert.deepEqual(await unauthApi.json(),{error:'authentication_required'});
 }
 assert.equal((await fetch(base+'/predict/major-pickem',{redirect:'manual',headers:viewer})).status,200);const account=await(await fetch(base+'/account',{headers:viewer})).text();assert.equal((account.match(/id="vaultAccountHero"/g)||[]).length,1);
 const accountDom=new JSDOM(account);
 try{
  const doc=accountDom.window.document,tiles=[...doc.querySelectorAll('main #majorPickemBanner, main .seasonAccountHero, main .blackBoxBanner')];
  const seasonTwo=!!doc.querySelector('.ds-home-grid a[href="/battle-pass/season-2"]');
  assert.deepEqual(tiles.map(tile=>tile.id),seasonTwo?['bossAccountHero','adventAccountHero','vaultAccountHero','clanAccountHero']:['bossAccountHero','adventAccountHero','majorPickemBanner','vaultAccountHero','seasonAccountHero','clanAccountHero']);
  if(!seasonTwo)assert(doc.querySelector('#seasonAccountHero .nightShiftArt svg'));
  assert.equal(doc.querySelector('#clanAccountHero .syndicateArt img').getAttribute('src'),'/clans/medals/syndicate-owner.webp');
  assert.equal(tiles[0].getAttribute('href'),'/bosses');
  assert.equal(tiles[1].getAttribute('href'),'/advent');
  assert.equal(tiles[2].getAttribute('href'),seasonTwo?'/vault':'/predict/major-pickem');
  assert.equal(doc.querySelector('main #majorProfileMedal, main #savingsBanner, script[src="/predict/major-profile-medal.js"]'),null);
  assert.equal(doc.querySelectorAll('main .ds-home-tile[href="/savings"]').length,1);
 }finally{accountDom.window.close()}
 const page=await(await fetch(base+'/vault',{headers:viewer})).text();assert(page.includes('vault-door-svg'));assert(page.includes('vaultContributionForm'));assert.equal((await fetch(base+'/admin/vault',{headers:viewer})).status,403);assert.equal((await fetch(base+'/admin/vault',{headers:owner})).status,200);
 await fetch(base+'/api/me/vault',{headers:viewer});assert.equal(calls.at(-1).body.p_user,user);assert.equal((await post('/api/me/vault/contribute',{week:'2026-11-09',requestId:uuid(),amount:2,user_id:uuid()})).status,400);assert.equal((await post('/api/me/vault/contribute',{week:'2026-11-09',requestId:uuid(),amount:2},{...viewer,Origin:'https://evil.test'})).status,403);assert.equal((await post('/api/me/vault/contribute',{week:'2026-11-09',requestId:uuid(),amount:-1})).status,400);assert.equal((await post('/api/me/vault/contribute',{week:'2026-11-09',requestId:uuid(),amount:2})).status,200);assert.equal(calls.at(-1).body.p_amount,2);
 assert.equal((await post('/api/me/vault/code',{week:'2026-11-09',requestId:uuid(),code:'0007'})).status,200);assert.equal(calls.at(-1).body.p_digest,vaultCodeDigest('2026-11-09','0007',secret));assert(!JSON.stringify(calls.at(-1).body).includes('0007'));assert.equal((await post('/api/me/vault/code',{week:'2026-11-09',requestId:uuid(),code:'12345'})).status,400);assert.equal((await post('/api/admin/vault/topup',{amount:1500,requestId:uuid()})).status,403);assert.equal((await post('/api/admin/vault/code',{week:'2026-11-09',requestId:uuid(),code:'0007'},owner)).status,200);const admin=calls.at(-1).body;assert.equal(admin.p_actor,'owner');assert.equal(admin.p_action,'code');assert.equal(admin.p_body.digest,vaultCodeDigest('2026-11-09','0007',secret));assert(!Object.hasOwn(admin.p_body,'code'));assert.equal((await post('/api/admin/vault/threshold',{week:'2026-11-09',requiredKeys:100,requestId:uuid()},owner)).status,200);assert.equal(calls.at(-1).body.p_action,'threshold');assert.equal(calls.at(-1).body.p_body.requiredKeys,100);assert.equal((await post('/api/admin/vault/threshold',{week:'2026-11-09',requiredKeys:4,requestId:uuid()},owner)).status,400);assert.equal((await fetch(base+'/api/admin/vault?week=2026-11-09',{headers:owner})).status,200);assert.equal(calls.at(-1).body.p_action,'state');const event={subscription:{type:'stream.online'},event:{broadcaster_user_id:'111',id:'9001',type:'live',started_at:new Date(Date.now()-60000).toISOString()}},raw=JSON.stringify(event),eventId=uuid(),at=new Date().toISOString(),eventHeaders={'Content-Type':'application/json','Twitch-Eventsub-Message-Id':eventId,'Twitch-Eventsub-Message-Timestamp':at,'Twitch-Eventsub-Message-Type':'notification','Twitch-Eventsub-Message-Signature':'sha256='+createHmac('sha256','vault-event-test').update(eventId+at+raw).digest('hex')};assert.equal((await fetch(base+'/eventsub/twitch',{method:'POST',headers:{...eventHeaders,'Twitch-Eventsub-Message-Signature':'sha256=bad'},body:raw})).status,403);assert.equal((await fetch(base+'/eventsub/twitch',{method:'POST',headers:eventHeaders,body:raw})).status,204);assert(calls.some(x=>x.route.endsWith('rewards_vault_stream')&&x.body.p_stream==='9001'&&x.body.p_online===true));
 }finally{await stopTestServer(child);await new Promise(r=>mock.close(r))}});
test('vault UI shows independent locks, safe names, whole-key contribution retry, share and deadline controls',{timeout:20000},async()=>{const dom=new JSDOM(vaultHtml,{runScripts:'outside-only',url:'https://test.local/vault'}),w=dom.window,s=state(),posts=[];let lost=true,processed=new Set(),closed=false;const q=id=>w.document.getElementById(id);try{w.fetch=async(path,opts)=>{if(opts?.body){const body=JSON.parse(opts.body);posts.push(body);if(path.endsWith('/contribute')){if(!processed.has(body.requestId)){processed.add(body.requestId);s.balance-=body.amount;s.contributed+=body.amount;s.total+=body.amount}if(lost){lost=false;throw Error('lost response')}}}return {ok:true,status:200,json:async()=>({...s})}};w.eval(vaultJs);await until(()=>!q('vaultContribute').disabled);assert.equal(w.document.querySelectorAll('[data-lock]').length,5);assert(w.document.querySelector('[data-lock="0"]').classList.contains('active'));assert.equal(q('vaultLeaders').querySelectorAll('img').length,0);assert(q('vaultLeaders').textContent.includes('<img'));q('vaultAmount').value='3';q('vaultContributionForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>q('vaultMessage').classList.contains('error'));assert.equal(s.total,152);q('vaultContributionForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>q('vaultBalance').textContent==='7');assert.equal(posts[0].requestId,posts[1].requestId);assert.equal(s.total,152);assert.equal(q('vaultContribution').textContent,'8');assert.equal(q('vaultShare'),null);assert(w.document.querySelector('[data-lock="0"]').classList.contains('open'));assert(w.document.querySelector('[data-lock="1"]').classList.contains('active'));assert(q('vaultCode').disabled);s.threshold=100;s.locks=[12,15,19,23,31];q('vaultReload').click();await until(()=>q('vaultTotal').textContent==='152 / 100');assert.equal(w.document.querySelectorAll('.lock.open').length,5);assert.equal(q('vaultGlobalBar').style.width,'100%');
 s.closed=true;s.status='failed';s.balance=0;s.endsAt=new Date(Date.now()-1000).toISOString();q('vaultReload').click();await until(()=>!q('vaultResult').hidden);assert.equal(q('vaultContribution').textContent,'0');assert.equal(q('vaultTotal').textContent,'0 / 100');assert.equal(w.document.querySelectorAll('.lock.open').length,0);assert(q('vaultContribute').disabled);assert.equal(q('vaultPool').textContent,'0 монет');
 }finally{w.close()}});
test('vault admin renders sources and limits safely; code is cleared only after a confirmed save',async()=>{const dom=new JSDOM(vaultAdminHtml,{runScripts:'outside-only'}),w=dom.window,posts=[];try{w.fetch=async(path,opts)=>{if(opts?.body)posts.push(JSON.parse(opts.body));return {ok:true,json:async()=>({week:'2026-11-09',availableFunds:0,seasons:[{week:'2026-11-09',status:'scheduled',pool:1500,key_cap:50,total:0,hasCode:false,code_entry:false}],members:[{displayName:'<script>bad</script>',earned:12,balance:9,contributed:3,remaining:38,expired:0,reward:0,sources:{game_day:1,mission:4,stream_win:2,promo:5}}],fundHistory:[],pendingSources:0,lastStreamSync:null})}};w.eval(vaultAdminJs);await until(()=>w.document.getElementById('vaultAdminMembers').children.length===1);assert.equal(w.document.getElementById('vaultAdminMembers').querySelectorAll('script').length,0);assert(w.document.getElementById('vaultAdminMembers').textContent.includes('1 / 4 / 2 / 5'));w.document.getElementById('vaultAdminCode').value='0007';w.document.getElementById('vaultSetCode').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>posts.length===1&&w.document.getElementById('vaultAdminCode').value==='');assert.equal(posts[0].code,'0007');assert.equal(posts[0].week,'2026-11-09');const input=w.document.getElementById('vaultAdminRequiredKeys');input.value='100';input.dispatchEvent(new w.Event('input',{bubbles:true}));assert(w.document.getElementById('vaultAdminLockPreview').textContent.includes('Энергия: 12'));assert(w.document.getElementById('vaultAdminLockPreview').textContent.includes('Ядро: 31'));w.document.getElementById('vaultThreshold').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>posts.length===2&&!w.document.getElementById('vaultAdminThresholdSave').disabled);assert.equal(posts[1].requiredKeys,100);}finally{w.close()}});

test('future Vault form sends the pool, personal cap and key goal together',async()=>{
 const dom=new JSDOM(vaultAdminHtml,{runScripts:'outside-only'}),w=dom.window,posts=[];
 const el=id=>w.document.getElementById(id);
 try{
  w.fetch=async(path,opts)=>{
   if(opts?.body)posts.push({path,body:JSON.parse(opts.body)});
   return {ok:true,json:async()=>({serverNow:'2026-11-12T09:00:00Z',week:'2026-11-09',availableFunds:5000,
    seasons:[{week:'2026-11-16',starts_at:'2026-11-15T21:00:00Z',status:'scheduled',pool:0,key_cap:50,required_keys:1300,total:0},
      {week:'2026-11-09',starts_at:'2026-11-08T21:00:00Z',status:'scheduled',pool:1500,key_cap:52,required_keys:1300,total:10}],
    members:[],fundHistory:[],pendingSources:0})};
  };
  w.eval(vaultAdminJs);
  await until(()=>el('vaultAdminWeek').value==='2026-11-09');
  assert(el('vaultPrepareGoal').hidden);
  el('vaultAdminWeek').value='2026-11-16';
  el('vaultAdminWeek').dispatchEvent(new w.Event('change'));
  await until(()=>!el('vaultPrepareGoal').hidden);
  el('vaultAdminPool').value='2100';
  el('vaultAdminCap').value='72';
  el('vaultPrepareKeys').value='2600';
  el('vaultPrepareKeys').dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.match(el('vaultPrepareLockPreview').textContent,/Энергия: 300.*Ядро: 800/);
  el('vaultPrepare').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>posts.length===1&&!el('vaultPrepare').querySelector('button').disabled);
  const {requestId,...fields}=posts[0].body;
  assert.match(requestId,/^[0-9a-f-]{36}$/);
  assert.equal(posts[0].path,'/api/admin/vault/prepare');
  assert.deepEqual(fields,{week:'2026-11-16',pool:2100,cap:72,requiredKeys:2600});
 }finally{w.close()}
});

test('contributors can type after the last key and keep their code when the host opens verification',async()=>{
 const dom=new JSDOM(vaultHtml,{runScripts:'outside-only',url:'https://test.local/vault'});
 const w=dom.window,s=state(),q=id=>w.document.getElementById(id),attempts=[];
 Object.assign(s,{total:s.threshold,balance:0,hasCode:true,codeEntry:false});
 w.fetch=async(path,opts)=>{
  if(opts?.body)attempts.push(JSON.parse(opts.body));
  return {ok:true,json:async()=>path.endsWith('/code')?{accepted:true}:{...s}};
 };
 try{
  w.eval(vaultJs);await until(()=>!q('vaultCode').disabled);
  q('vaultCode').value='0007';
  const submit=()=>q('vaultCodeForm').dispatchEvent(new w.Event('submit',{cancelable:true}));
  submit();assert.equal(attempts.length,0);assert(q('vaultCodeSubmit').disabled);
  s.codeEntry=true;q('vaultReload').click();await until(()=>!q('vaultCodeSubmit').disabled);
  assert.equal(q('vaultCode').value,'0007');submit();await until(()=>attempts.length===1);
  assert.equal(attempts[0].code,'0007');
  await until(()=>q('vaultCode').value==='');
 }finally{w.close()}
});
