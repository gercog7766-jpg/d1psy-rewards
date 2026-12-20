import {waitForTestServer,stopTestServer} from './fixtures/test-server-ready.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {createHmac,randomUUID} from 'node:crypto';
import {JSDOM,VirtualConsole} from 'jsdom';

test('full shop UI: variant favorites, goal, budget/quality filters, sort, persistence and existing cart purchase',{timeout:75000},async()=>{
 const user=randomUUID(),item=randomUUID(),fixed=randomUUID(),ft=randomUUID(),st=randomUUID(),fn=randomUUID(),bs=randomUUID();
 let balance=80,goal=null,favorites=[],rpcParams,buyRequests=[],shopDiscount=0,cartRequests=[];
 const products=[{id:item,name:'AK-47 | Test',image_url:'/test.png',price_coins:90,stock:null},{id:fixed,name:'Sticker | Test',image_url:'/sticker.png',price_coins:30,stock:null}];
 const variants=[{id:ft,wear:'FT',variant_kind:'normal',price_coins:100,available:true},{id:st,wear:'FN',variant_kind:'stattrak',price_coins:200,available:true},{id:fn,wear:'FN',variant_kind:'normal',price_coins:150,available:true},{id:bs,wear:'BS',variant_kind:'normal',price_coins:60,available:true}];
 function data(){return {balance,goalFavoriteId:goal,favorites:favorites.map(f=>{const p=products.find(x=>x.id===f.itemId),v=variants.find(x=>x.id===f.variantId);return {...f,name:p.name,image:p.image_url,wear:v?.wear||null,kind:v?.variant_kind||'normal',price:v?v.price_coins:p.price_coins,available:p.stock!==0&&(!v||v.available)}})}}
 const mock=http.createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json');const url=new URL(req.url,'http://test');
  if(url.pathname.endsWith('/rewards_users'))return res.end(JSON.stringify({id:user,twitch_login:'viewer',steam_trade_url_valid:true}));
  if(url.pathname.endsWith('/rpc/rewards_stars_purchase_cart')){let raw='';for await(const c of req)raw+=c;const b=JSON.parse(raw);assert.equal(b.p_user,user);assert.equal(b.p_expected_total,98);return res.end(JSON.stringify({ok:true,paid:98,discount:2,count:2}));}
  if(url.pathname.includes('/rpc/rewards_market_')){let raw='';for await(const c of req)raw+=c;rpcParams=JSON.parse(raw);assert.equal(rpcParams.p_user,user);
   if(url.pathname.endsWith('_set')){const key=String(rpcParams.p_item)+'|'+String(rpcParams.p_variant),found=favorites.find(f=>f.itemId+'|'+f.variantId===key);
    if(rpcParams.p_action==='clear_goal')goal=null;
    if(['favorite','goal'].includes(rpcParams.p_action)){const f=found||{id:randomUUID(),itemId:rpcParams.p_item,variantId:rpcParams.p_variant};if(!found)favorites.push(f);if(rpcParams.p_action==='goal')goal=f.id}
    if(rpcParams.p_action==='unfavorite'&&found){favorites=favorites.filter(f=>f.id!==found.id);if(goal===found.id)goal=null}
   }return res.end(JSON.stringify(data()));
  }
  res.end('[]');
 });
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));const mockPort=mock.address().port;
 const reserve=http.createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const port=reserve.address().port;await new Promise(r=>reserve.close(r));
 const server=spawn(process.execPath,['--import','tsx','src/server-entry.ts'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:String(port),APP_URL:'http://127.0.0.1:'+port,SESSION_SECRET:'market-ui-test',SUPABASE_URL:'http://127.0.0.1:'+mockPort,SUPABASE_SECRET_KEY:'test-key',TWITCH_CLIENT_ID:'',TWITCH_EVENTSUB_SECRET:''},stdio:['ignore','ignore','pipe']});
 const base='http://127.0.0.1:'+port,payload=Buffer.from(JSON.stringify({twitchUserId:'viewer',exp:Date.now()+120000})).toString('base64url'),cookie='rewards_session='+payload+'.'+createHmac('sha256','market-ui-test').update(payload).digest('base64url');
 let dom;
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 async function until(fn){for(let i=0;i<150;i++){if(fn())return;await pause(20)}assert(fn(),'UI condition timed out')}
 try{
  await waitForTestServer(base,server);
  const checkout={requestId:randomUUID(),expectedTotal:98,items:[{itemId:item,variantId:ft,qty:2,expectedPrice:50}]};const sendCart=(body,headers={})=>fetch(base+'/api/me/shop/cart/checkout',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json',Origin:base,...headers},body:JSON.stringify(body)});assert.equal((await sendCart({...checkout,user_id:randomUUID()})).status,400);assert.equal((await sendCart(checkout,{Origin:'https://evil.test'})).status,403);assert.equal((await sendCart(checkout)).status,200);
  assert.equal((await fetch(base+'/api/me/market')).status,401);
  const spoof=await fetch(base+'/api/me/market',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'clear_goal',user_id:randomUUID()})});assert.equal(spoof.status,200);assert.equal(rpcParams.p_user,user);
  const invalid=await fetch(base+'/api/me/market',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'favorite',itemId:item,variantId:'bad'})});assert.equal(invalid.status,400);
  const html=await(await fetch(base+'/shop',{headers:{Cookie:cookie}})).text(),client=await(await fetch(base+'/shop-v2.js')).text(),account=await(await fetch(base+'/account')).text();
  assert(html.includes('Dropso Market'));assert(html.includes('id="shopMarketDesign"'));assert(html.includes('data-market-design="cards"'));assert(html.includes('marketHeading'));assert(html.includes('id="marketModalActions"'));assert(html.includes('id="cartTop"'));assert(account.includes('id="marketProfileLink"'));assert(client.includes('marketVariantsReady=vr.ok;'));
  const errors=[];
  async function mount(view=''){
   if(dom)dom.window.close();const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));dom=new JSDOM(html,{runScripts:'outside-only',url:base+'/shop'+view,virtualConsole:vc});const w=dom.window;
   w.alert=()=>{throw Error('Unexpected native alert')};w.confirm=()=>{throw Error('Unexpected native confirmation')};w.Response=Response;
   w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
   w.HTMLDialogElement.prototype.close=function(value){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'))};
   w.fetch=async(url,opts)=>{
    if(String(url).startsWith('/api/me/economy'))return new Response(JSON.stringify({balance,shop:products,shopDiscount}),{status:200});
    if(String(url).startsWith('/api/me/shop-variant-test'))return new Response(JSON.stringify({items:[{itemId:item,name:products[0].name,variants}],balance,hiddenNames:[]}),{status:200});
    if(String(url).startsWith('/api/me/market'))return fetch(base+url,{...opts,headers:{...opts?.headers,Cookie:cookie}});
    if(String(url)==='/api/me/shop/cart/checkout'){const b=JSON.parse(opts.body);cartRequests.push(b);const total=b.items.reduce((n,x)=>n+x.qty*x.expectedPrice,0),discount=Math.floor(total*shopDiscount/100);assert.equal(b.expectedTotal,total-discount);balance-=b.expectedTotal;return new Response(JSON.stringify({ok:true,discount,paid:b.expectedTotal}),{status:200})}
    if(String(url).includes('/buy')){buyRequests.push(String(url));const fixedBought=products.find(p=>String(url).includes('/shop/'+p.id+'/buy'));const price=fixedBought?Number(fixedBought.price_coins):String(url).includes(st)?variants.find(v=>v.id===st).price_coins:100;if(balance<price)return new Response(JSON.stringify({error:'insufficient_coins'}),{status:409});balance-=price;return new Response(JSON.stringify({ok:true}),{status:200})}
    return new Response('{}',{status:200});
   };
   for(const s of w.document.querySelectorAll('script:not([src])'))w.eval(s.textContent);
   assert.equal(typeof w.dropsoConfirm,'function');
   assert.equal(typeof w.dropsoNotice,'function');
   w.eval(client);
   await until(()=>w.document.querySelectorAll('#grid .marketCardActions').length>0&&w.document.querySelector('#grid .marketCardActions [data-market-action]:not(:disabled)'));
   return w;
  }
  let w=await mount();const q=s=>w.document.querySelector(s),all=s=>[...w.document.querySelectorAll(s)],cards=()=>all('#grid .item');
  function closeDropsoDialog(value='accept'){
   const dialog=q('#dropso-dialog[open]');
   assert(dialog,'Dropso dialog should be open');
   assert(dialog.querySelector('button[value="'+value+'"]:not([hidden])'));
   dialog.close(value);
  }
  assert.equal(w.getComputedStyle(q('main')).maxWidth,'var(--ds-page-max)');assert.match(w.getComputedStyle(q('main')).width,/100%|--ds-page-max/);assert.equal(cards().length,2);assert.equal(cards().find(c=>c.textContent.includes('AK-47')).dataset.marketCard,'true');assert(cards().every(c=>c.querySelector('.buy').hidden));assert.equal(cards().find(c=>c.textContent.includes('AK-47')).querySelector('.mkt-open-card').getAttribute('aria-haspopup'),'dialog');assert.equal(cards().find(c=>c.textContent.includes('AK-47')).querySelector('.mkt-model').textContent,'AK-47');assert.equal(cards().find(c=>c.textContent.includes('AK-47')).querySelector('.mkt-finish').textContent,'Test');assert.equal(cards().find(c=>c.textContent.includes('AK-47')).querySelector('.mkt-currency').textContent,' монет');assert(cards().find(c=>c.textContent.includes('AK-47')).textContent.includes('Обычный · FT'));assert(cards().find(c=>c.textContent.includes('AK-47')).querySelector('.coins').textContent.includes('100'));
  assert(cards()[0].textContent.includes('Sticker'),'default order uses the actual displayed prices');
  q('#lo').value='140';q('#hi').value='160';q('#lo').dispatchEvent(new w.Event('input'));assert.equal(cards().length,1);assert(cards()[0].textContent.includes('Обычный · FN'));assert(cards()[0].querySelector('.coins').textContent.includes('150'));
  q('[data-kind="stattrak"]').checked=true;q('[data-kind="stattrak"]').dispatchEvent(new w.Event('change'));assert.equal(cards().length,0,'price and kind must match the same variant');q('#reset').click();
  q('[data-market-budget="near"]').click();assert.equal(cards().length,1);assert(cards()[0].textContent.includes('AK-47'));
  q('[data-market-budget="affordable"]').click();assert.equal(cards().length,2);assert(cards().some(c=>c.textContent.includes('Sticker')));const affordableSkin=cards().find(c=>c.textContent.includes('AK-47'));assert(affordableSkin.textContent.includes('Обычный · BS'));await until(()=>cards().find(c=>c.textContent.includes('AK-47'))?.querySelector('.dropso-card-shop'));cards().find(c=>c.textContent.includes('AK-47')).querySelector('.dropso-card-shop').click();await until(()=>q('#wears .on'));assert.equal(q('#wears .on').dataset.w,'BS');assert(q('#mp').textContent.includes('60'));q('#close').click();
  q('#reset').click();q('[data-kind="normal"]').checked=true;q('[data-kind="normal"]').dispatchEvent(new w.Event('change',{bubbles:true}));q('[data-market-budget="affordable"]').click();assert(cards().some(c=>c.textContent.includes('Sticker')));q('#reset').click();q('[data-wear="FN"]').checked=true;q('[data-wear="FN"]').dispatchEvent(new w.Event('change',{bubbles:true}));q('[data-kind="stattrak"]').checked=true;q('[data-kind="stattrak"]').dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(cards().length,1);assert(cards()[0].textContent.includes('StatTrak™ · FN'));assert(cards()[0].querySelector('.coins').textContent.includes('200'));
  await until(()=>cards()[0].querySelector('[data-market-action="favorite"]:not(:disabled)'));cards()[0].querySelector('[data-market-action="favorite"]').click();await until(()=>favorites.length===1&&q('#grid .marketCardActions [data-market-action]:not(:disabled)'));assert.equal(favorites[0].variantId,st);assert.equal(buyRequests.length,0);
  q('#reset').click();cards().find(c=>c.textContent.includes('AK-47')).querySelector('[data-market-action="favorite"]').click();await until(()=>favorites.length===2&&q('#grid .marketCardActions [data-market-action]:not(:disabled)'));
  q('[data-market-view="favorites"]').click();assert.equal(cards().length,2);assert(cards().some(c=>c.textContent.includes('StatTrak™ · FN')));assert(cards().some(c=>c.textContent.includes('Обычный · FT')));
  cards().find(c=>c.textContent.includes('StatTrak™ · FN')).querySelector('[data-market-action="goal"]').click();await until(()=>goal&&q('#marketGoal .marketProgress'));assert.equal(q('#marketGoal .marketProgress').getAttribute('aria-valuenow'),'40');assert(q('#marketGoal').textContent.includes('StatTrak™ · FN'));assert.equal(buyRequests.length,0);
  w=await mount('?view=favorites');assert.equal(cards().length,2);assert(q('#marketGoal').textContent.includes('StatTrak™ · FN'));
  balance=200;w.dispatchEvent(new w.Event('focus'));await until(()=>q('#marketGoal .marketProgress')?.getAttribute('aria-valuenow')==='100');assert(q('#marketGoal').textContent.includes('Цель достигнута!'));
  q('[data-market-goal-open]').click();assert(q('#modal').classList.contains('on'));assert.equal(q('#tabs .on').dataset.k,'stattrak');assert.equal(q('#wears .on').dataset.w,'FN');assert(q('#mp').textContent.includes('200'));
  q('#addCart').click();q('#cartTop').click();assert(q('#cartList').textContent.includes('StatTrak™ · FN'));assert(q('#cartList').textContent.includes('200'));
  q('#cartClose').click();q('[data-market-goal-open]').click();q('#mb').click();assert.equal(buyRequests.length,0);
  closeDropsoDialog('cancel');await pause(0);assert.equal(buyRequests.length,0);
  q('#mb').click();closeDropsoDialog();await until(()=>buyRequests.length===1);assert(buyRequests[0].includes('/variant/'+st+'/buy'));await until(()=>q('#bal').textContent.includes('0 Монет')&&q('#dropso-dialog[open]'));closeDropsoDialog();
  await until(()=>q('#marketGoal').textContent.includes('Осталось')&&q('#marketGoal').getAttribute('aria-busy')!=='true');
  // Current price/stock changes are reflected after refresh, not stored snapshots.
  balance=200;variants.find(v=>v.id===st).price_coins=250;w.dispatchEvent(new w.Event('focus'));await until(()=>q('#marketGoal .marketProgress')?.getAttribute('aria-valuenow')==='80');assert(q('#marketGoal').textContent.includes('250'));await until(()=>q('#marketGoal').getAttribute('aria-busy')!=='true');
  q('#marketSort').value='desc';q('#marketSort').dispatchEvent(new w.Event('change'));assert(cards()[0].textContent.includes('StatTrak™ · FN'));
  q('[data-market-goal-open]').click();assert(q('#mp').textContent.includes('250'));variants.find(v=>v.id===st).price_coins=300;w.dispatchEvent(new w.Event('focus'));await until(()=>q('#mp').textContent.includes('300'));assert.equal(q('#tabs .on').dataset.k,'stattrak');assert.equal(q('#wears .on').dataset.w,'FN');await until(()=>q('#marketGoal').getAttribute('aria-busy')!=='true');q('#close').click();
  variants.find(v=>v.id===st).available=false;w.dispatchEvent(new w.Event('focus'));await until(()=>q('[data-market-goal-open]')?.disabled);assert(cards().find(c=>c.textContent.includes('StatTrak™ · FN')).querySelector('.buy').disabled);assert(q('#marketGoal').textContent.includes('нет в наличии'));
  cards().find(c=>c.textContent.includes('StatTrak™ · FN')).querySelector('[data-market-action="unfavorite"]').click();await until(()=>goal===null&&!q('#marketGoal .marketProgress'));assert.equal(favorites.length,1);
  // Fixed items share the same product dialog, quantity and cart flow.
  balance=1000;const agent=randomUUID(),charm=randomUUID();products.push({id:agent,name:'Агент | Test',image_url:'/agent.png',price_coins:20,stock:null},{id:charm,name:'Брелок | Test',image_url:'/charm.png',price_coins:15,stock:null});
  q('#cartTop').click();q('#cartClear').click();closeDropsoDialog();await until(()=>q('#cartList .cartEmpty'));q('#cartClose').click();
  w.dispatchEvent(new w.Event('focus'));await until(()=>q('#bal').textContent.includes('1000'));q('#reset').click();await until(()=>cards().length===4&&cards().every(c=>c.querySelector('.mkt-open-card')));
  const beforeFixed=buyRequests.length;
  for(const name of ['Sticker | Test','Агент | Test','Брелок | Test']){await until(()=>cards().find(c=>c.textContent.includes(name.split(' | ')[0]))?.querySelector('.mkt-open-card'));cards().find(c=>c.textContent.includes(name.split(' | ')[0])).querySelector('.mkt-open-card').click();assert(q('#modal').classList.contains('on'));assert.equal(q('#mt').textContent,name);assert.equal(q('#tabs').hidden,true);assert.equal(q('#wears').hidden,true);assert.equal(q('#shopQty').textContent,'1');assert.equal(buyRequests.length,beforeFixed);q('#qtyMinus').click();assert.equal(q('#shopQty').textContent,'1');q('#qtyPlus').click();assert.equal(q('#shopQty').textContent,'2');q('#addCart').click();assert(!q('#modal').classList.contains('on'))}
  q('#cartTop').click();assert.equal(q('#cartList').querySelectorAll('.cartRow').length,3);assert.equal(q('#cartPanelTotal').textContent,'130 Монет');assert([...q('#cartList').querySelectorAll('.qtyNum')].every(n=>n.textContent==='2'));q('#cartBuy').click();closeDropsoDialog();await until(()=>buyRequests.length===beforeFixed+6&&!q('#cartPanel').classList.contains('on'));await until(()=>q('#bal').textContent.includes('870')&&q('#dropso-dialog[open]'));closeDropsoDialog();assert(buyRequests.slice(beforeFixed).every(url=>!url.includes('/variant/')));
  await until(()=>cards().find(c=>c.textContent.includes('Sticker'))?.querySelector('.mkt-open-card'));cards().find(c=>c.textContent.includes('Sticker')).querySelector('.mkt-open-card').click();q('#qtyPlus').click();q('#mb').click();closeDropsoDialog();await until(()=>buyRequests.length===beforeFixed+8);await until(()=>q('#bal').textContent.includes('810')&&q('#dropso-dialog[open]'));closeDropsoDialog();assert(!q('#modal').classList.contains('on'));
  await until(()=>cards().find(c=>c.textContent.includes('AK-47'))?.querySelector('.mkt-open-card'));cards().find(c=>c.textContent.includes('AK-47')).querySelector('.mkt-open-card').click();assert.equal(q('#tabs').hidden,false);assert.equal(q('#wears').hidden,false);assert.equal(q('#shopQty').textContent,'1');q('#close').click();
  await pause(150);await until(()=>q('#marketGoal').getAttribute('aria-busy')!=='true');
  shopDiscount=2;balance=1000;w=await mount();const beforePaid=buyRequests.length;for(const name of ['Sticker','Агент']){cards().find(c=>c.textContent.includes(name)).querySelector('.mkt-open-card').click();q('#qtyPlus').click();q('#addCart').click()}q('#cartTop').click();assert.match(q('#cartPanelTotal').textContent,/98 Монет/);assert.match(q('#cartPanelTotal').textContent,/2%/);q('#cartBuy').click();closeDropsoDialog();await until(()=>cartRequests.length===1&&q('#bal').textContent.includes('902')&&q('#dropso-dialog[open]'));closeDropsoDialog();assert.equal(cartRequests[0].expectedTotal,98);assert.equal(buyRequests.length,beforePaid);shopDiscount=0;
  // A six-column catalog must contain complete rows and keep every product reachable.
  for(let i=1;i<=71;i++)products.push({id:randomUUID(),name:'Sticker | Page '+String(i).padStart(2,'0'),image_url:'/sticker.png',price_coins:30,stock:null});
  w=await mount();w.document.querySelector('#grid').style.gridTemplateColumns='repeat(6,minmax(0,1fr))';w.dispatchEvent(new w.Event('resize'));await pause(180);await until(()=>cards().length===24);
  const names=new Set();for(let page=1;page<=4;page++){if(page>1)q('#pager [aria-label="Следующая страница"]').click();assert.equal(q('#pager [aria-current="page"]').dataset.p,String(page));assert.equal(cards().length,page===4?products.length-72:24);for(const c of cards())names.add(c.querySelector('.name').textContent);}
  assert.equal(names.size,products.length);assert(q('#pager [aria-label="Следующая страница"]').disabled);q('#pager [data-p="1"]').click();assert.equal(cards().length,24);assert(q('#pager [aria-label="Предыдущая страница"]').disabled);
  q('#search').value='Page 01';q('#search').dispatchEvent(new w.Event('input'));assert.equal(cards().length,1);assert(q('#pager .shop-page-info').textContent.includes('1–1 из 1'));assert(q('#pager [aria-label="Следующая страница"]').disabled);
  q('#search').value='';q('#search').dispatchEvent(new w.Event('input'));q('#pager [aria-label="Следующая страница"]').click();w.document.querySelector('#grid').style.gridTemplateColumns='repeat(4,minmax(0,1fr))';w.dispatchEvent(new w.Event('resize'));await pause(180);assert.equal(cards().length,16);assert.equal(q('#pager [aria-current="page"]').dataset.p,'2');
  for(const [price,count] of [[5,192],[6,79],[7,12]]){
   for(let i=1;i<=count;i++)products.push({id:randomUUID(),name:'AK-47 | Budget'+price+'-'+String(i).padStart(3,'0'),image_url:'/skin.png',price_coins:price,stock:null});
  }
  w=await mount();
  const search=value=>{q('#search').value=value;q('#search').dispatchEvent(new w.Event('input'))};
  search('Budget');
  assert(q('#pager .shop-page-info').textContent.includes('из 32'));
  const listed=[];
  for(let n=0;n<10;n++){
   listed.push(...cards().map(c=>c.textContent));
   const next=q('#pager [aria-label="Следующая страница"]');
   if(next.disabled)break;
   next.click();
  }
  for(const [price,count] of [[5,10],[6,10],[7,12]])assert.equal(listed.filter(name=>name.includes('Budget'+price+'-')).length,count);
  search('Budget5-192');assert.equal(cards().length,1);
  assert.deepEqual(errors,[]);
 }catch(error){console.error('MARKET REGRESSION DETAIL',error.stack);throw error;}finally{dom?.window.close();await stopTestServer(server);mock.closeAllConnections();await new Promise(r=>mock.close(r));}
});
