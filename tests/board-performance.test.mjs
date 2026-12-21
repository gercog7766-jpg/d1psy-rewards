import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {compactField} from '../src/minesweeper-hotfix.ts';
import {minesweeperJs,minesweeperHtml} from '../src/minesweeper-ui.ts';
import {puzzlePage,puzzleScript} from '../src/puzzle-ui.ts';
const settle=()=>new Promise(r=>setTimeout(r,10));

test('large compact fields, changed cells only, queued clicks keep confirmed revisions',async()=>{
 const dom=new JSDOM(minesweeperHtml(),{runScripts:'outside-only'});
 const w=dom.window,d=w.document,requests=[],pending=[];
 const cells=Array.from({length:625},(_,index)=>({index,open:false,mine:false,flag:false,value:null}));
 const game={width:25,height:25,cells,mineCount:50,id:'game',version:0,difficulty:'easy',status:'playing',deadlineAt:new Date(Date.now()+90000).toISOString()};
 const snapshot=()=>compactField({game,levels:[{difficulty:'easy',mines:50,width:25,height:25}],serverNow:new Date().toISOString()});
 assert.equal(snapshot().game.field.length,625);
 assert(!snapshot().game.cells);
 assert(JSON.stringify(snapshot()).length<1200);
 w.fetch=async(path,opts)=>{
  if(path.endsWith('/move')){
   requests.push(JSON.parse(opts.body));await new Promise(r=>pending.push(r));
   game.version++;
  }
  return {ok:true,json:async()=>path.includes('leaderboard')?{entries:[]}:snapshot()};
 };
 try{
  w.eval(minesweeperJs);await settle();
  const field=d.getElementById('msBoard'),buttons=[...field.children];
  assert.equal(buttons.length,625);
  assert.match(d.getElementById('msTimer').textContent,/^01:(29|30)$/);
  let mutations=0;
  new w.MutationObserver(records=>mutations+=records.length).observe(buttons[624],{subtree:true,attributes:true,childList:true});
  buttons[0].click();buttons[1].click();buttons[2].click();
  assert.equal(requests.length,1);assert.equal(d.getElementById('msRetry').hidden,true);
  Object.assign(cells[0],{open:true,value:0});Object.assign(cells[1],{open:true,value:8});
  pending.shift()();await settle();
  assert.deepEqual(requests.map(x=>[x.version,x.cell]),[[0,0],[1,2]]);
  assert.equal(buttons[1].textContent,'8');
  pending.shift()();await settle();
  d.getElementById('msFlag').click();buttons[42].click();
  cells[42].flag=true;pending.shift()();await settle();
  assert.equal(buttons[42].textContent,'⚑');assert.equal(d.getElementById('msMines').textContent,'49');
  assert.equal(mutations,0);assert.equal(field.children[624],buttons[624]);
 }finally{w.close()}
});
test('puzzle boards have fixed rows and no content-based track size',()=>{
 new Function(puzzleScript);
 for(const [kind,n] of [['tiles',5],['sudoku',9]]){
  assert(puzzlePage(kind).includes('grid-template:repeat('+n+',minmax(0,1fr))/repeat('+n+',minmax(0,1fr))'));
 }
});