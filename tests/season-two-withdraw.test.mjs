import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyTasks,weeklyTasks,normalizeWithdrawalTask} from '../src/season-two-tasks.ts';
import {maxWithdrawalPrice,observedTask,readObserved} from '../src/season-two-observed.ts';

const daily=dailyTasks.flat().find(t=>t.id==='buy15');
const weekly=weeklyTasks.find(t=>t.id==='wBuy250');
const empty={mine:[],defuse:[],night:[],word:[],upgrade:[],bonus:[],live:[]};
const order=(price,patch={})=>({source_type:'win',status:'pending',price_coins:null,win_id:'win1',rewards_wins:{user_id:'player',choice_status:'claimed',rewards_prizes:{sell_price_coins:price}},...patch});
const progress=(task,orders)=>observedTask(task,{...empty,withdrawalPrice:maxWithdrawalPrice(orders,'player')});

test('S2 purchase tasks now require a withdrawal and keep legacy IDs, thresholds and persisted SP',()=>{
 assert.equal(daily.label,'Выведи скин дороже 15 монет');
 assert.equal(weekly.label,'Выведи скин стоимостью от 250 монет');
 for(const [task,sp] of [[daily,125],[weekly,600]]){
  assert.equal(task.requires,'withdraw');assert.equal(task.family,'withdraw');
  const old={...task,label:'Купи скин',requires:'shop',family:'shop',sp};
  assert.deepEqual(normalizeWithdrawalTask(old),{...task,sp});
  assert.equal(normalizeWithdrawalTask(old).id,old.id);
 }
 assert.equal(observedTask(weekly,{...empty,extras:{buyPrice:900,withdrawPrice:900}}),null);
 assert.deepEqual(progress(weekly,[]),{progress:0,complete:false});
 assert.equal(progress(daily,[order(15)]).complete,false);
 assert.equal(progress(daily,[order(16)]).complete,true);
 assert.equal(progress(weekly,[order(249)]).complete,false);
 assert.equal(progress(weekly,[order(140),order(140)]).complete,false);
 assert.equal(progress(weekly,[order(250)]).complete,true);
});

test('only actual non-cancelled withdrawal orders count; use the order price when present',()=>{
 assert.equal(maxWithdrawalPrice([
  order(999,{source_type:'shop',win_id:null,rewards_wins:null}),
  order(900,{source_type:'shop',rewards_wins:{user_id:'player',choice_status:'awaiting_choice',rewards_prizes:{sell_price_coins:900}}}),
  order(800,{status:'cancelled'}),
  order(700,{rewards_wins:{user_id:'other',choice_status:'claimed',rewards_prizes:{sell_price_coins:700}}}),
  order(500,{price_coins:249}),
 ],'player'),249);
 assert.equal(maxWithdrawalPrice([order(250,{status:'pending'})],'player'),250);
 assert.equal(maxWithdrawalPrice([order(251,{status:'sent'})],'player'),251);
 assert.equal(maxWithdrawalPrice([order(252,{source_type:'shop'})],'player'),252);
});

test('S2 reads withdrawal requests for the player within the Moscow task period, not the purchase RPC',async()=>{
 const candidate=order(250),seen=[],filters=new Map();
 const db={from(table){
  const ops=[],q={};filters.set(table,ops);
  for(const k of ['select','eq','in','not','gt','gte','lt','order','range','or','limit'])q[k]=(...args)=>{ops.push([k,...args]);return q};
  q.then=resolve=>{if(table==='rewards_orders'){seen.push(ops);return resolve({data:[candidate],error:null})}return resolve({data:[],error:null})};return q;
 },rpc:async()=>({data:{buyPrice:999,withdrawPrice:0},error:null})};
 const data=await readObserved(db,{id:'player'},'2026-12-15',7);
 assert.deepEqual(observedTask(weekly,data),{progress:1,complete:true});
 assert.equal(seen.length,1);
 for(const game of ['ms','defuse','nr']){
  const ops=filters.get('rewards_'+game+'_games');
  const credit=game==='nr'?'settlement_transaction_id':'reward_transaction_id';
  assert.ok(ops.some(([op,col,kind,val])=>op==='not'&&col===credit&&kind==='is'&&val===null));
  if(game==='nr')assert.ok(ops.some(([op,col,val])=>op==='gt'&&col==='paid_coins'&&val===0));
 }
 assert.ok(seen[0].some(o=>o[0]==='eq'&&o[1]==='user_id'&&o[2]==='player'));
 assert.ok(seen[0].some(o=>o[0]==='gte'&&o[1]==='created_at'&&o[2]==='2026-12-15T00:00:00+03:00'));
 assert.ok(seen[0].some(o=>o[0]==='lt'&&o[1]==='created_at'&&o[2]==='2026-12-22T00:00:00+03:00'));
});
