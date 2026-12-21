export function puzzlePage(kind:string){
 const tiles=kind==='tiles';
 return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${tiles?'2048':'Судоку'} · Dropso</title><link rel="stylesheet" href="/live-chat.css"><style>
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;color:#faf6ff;background:radial-gradient(ellipse at 30% 0,#32134e,transparent 58%),#100b1b;font:16px/1.45 system-ui}main{max-width:980px;padding:18px;margin:auto}a{color:#d8b8ff}#layout{display:grid;grid-template-columns:1.55fr 1fr;align-items:start;gap:20px}#layout>div{min-width:0}h1,h2,p{margin:8px 0}h2{font-size:18px}.bar{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin:10px 0}.pane{border:1px solid #54316a;background:#21152fec;border-radius:20px;padding:16px;margin-bottom:12px}button,select{border:1px solid #6c4986;color:inherit;background:#38204f;font:600 15px system-ui;border-radius:10px;padding:10px;cursor:pointer}button:disabled{opacity:.52}button:hover{filter:brightness(1.18)}.accent{background:linear-gradient(110deg,#b041f3,#7133cf)}#stats,#notice{color:#ffdc76;font-variant-numeric:tabular-nums}#notice{min-height:24px}#board{display:grid;grid-template:repeat(5,minmax(0,1fr))/repeat(5,minmax(0,1fr));width:100%;aspect-ratio:1;gap:6px;padding:8px;container-type:inline-size;border-radius:16px;border:1px solid #9247c8;background:#180e26;touch-action:none;user-select:none;box-shadow:0 6px 36px #a129fb20}#board button{min-width:0;min-height:0;width:100%;height:100%;overflow:hidden;padding:0;position:relative;font-size:5cqw;font-weight:800;line-height:1;border:0;background:#302041;font-variant-numeric:tabular-nums}#board .wide{font-size:3.9cqw}#board .big{color:#31132c;background:linear-gradient(140deg,#fff1ad,#ffb216);box-shadow:0 0 16px #fcac3288}
#board.sdk{grid-template:repeat(9,minmax(0,1fr))/repeat(9,minmax(0,1fr));gap:1px;padding:3px;background:#60436e;border-radius:10px;overflow:hidden;touch-action:manipulation}#board.sdk button{border-radius:0;font-size:5.7cqw;background:#21162e;color:#ffe9ff}#board.sdk .edgeX{border-right:2px solid #c299ef}#board.sdk .edgeY{border-bottom:2px solid #c299ef}#board.sdk .editable{color:#e1a1ff;font-weight:500}#board.sdk .peer{background:#38234d}#board.sdk .same{background:#553076}#board.sdk .picked{background:#8041ba;box-shadow:inset 0 0 0 2px #fdce67}#board.sdk .bad{color:#ff918e}#board.sdk .notes{font:500 2.5cqw/1 monospace;white-space:pre;color:#dcc2fc}
#keys{display:flex;gap:4px;margin:12px 0}#keys button{flex:1;padding:10px 0;font-size:20px;touch-action:manipulation}#rules,small{font-size:14px;color:#d4c4e3}#ranking{width:100%;font-size:14px;border-collapse:collapse}#ranking td,#ranking th{padding:7px 3px;text-align:right;border-bottom:1px solid #ffffff15}#ranking :is(td,th):first-child{text-align:left;overflow-wrap:anywhere;max-width:115px}#ranking th{color:#cdb4e6}#ranking tbody tr:first-child{color:#ffe18a}#awards button{font-size:13px}#awards .chosen{border-color:#ffdc76}#stats{font-weight:bold}
@media(max-width:740px){main{padding:10px}#layout{grid-template-columns:1fr;gap:10px}.bar{margin:7px 0}h1{font-size:25px}#board{gap:4px;padding:5px}}
</style></head><body><main id="puzzle" data-kind="${kind}"><a href="/games">← Все игры</a>
<div id="layout"><div><div class="bar"><h1>${tiles?'2048':'Судоку'}</h1><select aria-label="Сложность новой игры" id="level" ${tiles?'hidden':''}><option value="1">Лёгкий</option><option value="2">Средний</option><option value="3">Сложный</option></select><button class="accent" id="start" disabled>Новая игра</button></div>
<div class="bar"><span id="stats"></span><span id="clock"></span></div><div id="board" class="${tiles?'':'sdk'}"></div><div id="keys"></div>
<div class="bar">${tiles?'<button id="clear">Убрать плитку</button>':'<button id="notes">Заметки</button><button id="erase">Стереть</button><button id="undo">Отменить</button><button id="check" class="accent">Проверить</button>'}</div>
<div role="status" id="notice"></div></div><div>
<div class="pane"><h2>${tiles?'Цепочки слияний':'Правила'}</h2><p id="rules">${tiles?'Сдвигай поле свайпом или стрелками. Одинаковые плитки складываются. В одном ходе возможна цепочка 2 + 2 + 4 → 8. За 12 слияний можно убрать одну плитку. Для заданий собери 256 один раз за партию.':'Заполни строки, столбцы и блоки 3×3 числами от 1 до 9 без повторов. Время идёт и при закрытой вкладке. Для зачёта нажми «Проверить». Решения идут в задания и рейтинг без монет.'}</p></div>
${tiles?'<div class="pane"><h2>Награды и рамки</h2><small>По 5 монет за каждую цель раз в сутки с 00:00 МСК. Рамки остаются навсегда.</small><div id="awards"></div></div>':''}
<div class="pane"><div class="bar"><h2>Топ недели</h2><button id="refresh" aria-label="Обновить топ">↻</button></div><small id="scope"></small><table id="ranking"></table><p id="empty"></p></div></div></div>
</main><script src="/games/puzzles.js" defer></script><script src="/live-chat.js" defer></script></body></html>`;
}

export const puzzleScript=String.raw`(()=>{
const $=id=>document.getElementById(id),kind=$('puzzle').dataset.kind,tiles=kind==='tiles',names=['','Лёгкий','Средний','Сложный'];
let state,busy=false,remove=false,selected=-1,pencil=false,values=[],notes=[],undo=[],offset=0,touch,seq=0;
const msg=s=>$('notice').textContent=s;
const duration=n=>Math.floor(n/60000)+':'+String(Math.floor(n/1000)%60).padStart(2,'0')+'.'+Math.floor(n%1000/100);
const labels={stale:'Партия изменилась в другой вкладке. Обнови страницу.',incorrect:'Есть ошибки или пустые клетки.',slow_down:'Подожди пару секунд.',unchanged:'',illegal:'Выбери другую плитку.',locked:'Рамка ещё закрыта.'};
async function call(action,data={}){
 const r=await fetch('/api/me/puzzle/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:state?.id,revision:state?.revision,level:Number($('level').value),...data}),signal:AbortSignal.timeout(10000)});
 const x=await r.json();if(!r.ok)throw Error(labels[x.error]??'Игра пока недоступна');return x;
}
function tick(){
 if(tiles||!state?.board)return;
 const value=duration(state.elapsed??Math.max(0,Date.now()+offset-Date.parse(state.started)));if($('clock').textContent!==value)$('clock').textContent=value;
}
const directionsPending=[];
async function run(action,data){
 if(busy)return;
 busy=true;msg('');
 try{
  const fresh=await call(action,data),changed=fresh.id!==state?.id;
  state=fresh;offset=Date.parse(state.now)-Date.now();remove=false;
  if(!tiles&&state.board){
   if(changed||state.board.done){
    values=state.board.cells.slice();notes=Array(81).fill('');undo=[];selected=-1;pencil=false;
    if(!state.board.done)try{
     const cached=JSON.parse(localStorage.getItem('sdk:'+state.id));
     if(cached?.v.length===81&&cached.n.length===81){values=cached.v;notes=cached.n}
    }catch{}
    $('level').value=String(state.board.level);
   }
  }
  render();
  if(state.earned)msg('Начислено +'+state.earned+' монет. Рамка доступна в наградах.');
  if(action!=='move'||state.board.done||state.earned)leaders();
 }catch(e){if(e.message!=='')directionsPending.length=0;msg(e.message&&/[а-я]/i.test(e.message)?e.message:e.message===''?'':'Связь прервалась. Обнови страницу.');if(e.message===labels.stale)setTimeout(()=>run('state'),500)}
 finally{busy=false;$('start').disabled=!state;if(state?.board?.done)directionsPending.length=0;if(directionsPending.length)move(directionsPending.shift())}
}
function button(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=fn;return b}
let awardsKey='';
const tileValues=[];
function render(){
 const g=state.board;
 $('start').textContent=g?'Новая игра':'Начать';
 $('keys').hidden=!g||g.done;
 if(tiles){
  const awardState=JSON.stringify([state.today,state.unlocked,state.frame]);
  if(awardState!==awardsKey){
  awardsKey=awardState;
  $('awards').replaceChildren();
  for(const n of [2048,4096]){
   const line=document.createElement('div');line.className='bar';line.textContent=n+(state.today.includes(n)?' · +5 ✓':' · +5');
   const active=state.frame===n,unlocked=state.unlocked.includes(n);
   const item=button(active?'Снять рамку':unlocked?'Надеть рамку':'Закрыто',()=>run('frame',{frame:active?0:n}));
   item.disabled=!unlocked;item.classList.toggle('chosen',active);line.append(item);$('awards').append(line);
  }
  }
  $('clear').disabled=!g||g.done||g.energy<12;
  $('clear').textContent=remove?'Отмена выбора':'Убрать плитку · '+(g?.energy||0)+'/12';
  $('stats').textContent='Счёт '+(g?.score||0)+' · Плитка '+(g?.peak||0);
 }else{
  $('stats').textContent=g?names[g.level]+' · '+values.filter(Boolean).length+' / 81':'Выбери сложность';
  $('notes').classList.toggle('accent',pencil);
  for(const key of ['notes','erase','undo','check'])$(key).disabled=!g||g.done||key==='undo'&&!undo.length;
  tick();
 }
 if(!g)msg('Нажми «Начать», чтобы открыть поле.');
 if(g?.done)msg(tiles?'Больше нет ходов. Счёт '+g.score:'Судоку решено за '+duration(state.elapsed));
 const board=$('board'),size=tiles?5:9;
 if(!board.children.length)for(let i=0;i<size*size;i++){
  const el=button('',()=>pick(i));el.setAttribute('aria-label','Ячейка '+(i+1));board.append(el);
 }
 Array.from(board.children).forEach((el,i)=>{
  const v=tiles?g?.cells[i]:values[i],r=Math.floor(i/9),c=i%9;
  if(tiles){
   if(tileValues[i]===v)return;
   tileValues[i]=v;
   el.style.background='';
  }
  el.className='';
  const value=String(v||'');
  if(el.textContent!==value)el.textContent=value;
  if(tiles){
   if(v>=2048)el.className='big';else if(v)el.style.background='hsl('+(269+Math.log2(v)*8)+' 69% '+(29+Math.log2(v)*2)+'%)';
   if(v>=1000)el.classList.add('wide');
  }else{
   if(c===2||c===5)el.classList.add('edgeX');if(r===2||r===5)el.classList.add('edgeY');
   if(!g)return;
   if(!g.cells[i])el.classList.add('editable');
   if(i===selected)el.classList.add('picked');
   else if(v&&values[selected]===v)el.classList.add('same');
   else if(selected>=0&&related(i,selected))el.classList.add('peer');
   if(v&&values.some((x,j)=>j!==i&&x===v&&related(i,j)))el.classList.add('bad');
   if(!v&&notes[i]){el.classList.add('notes');el.textContent=Array.from('123456789',n=>notes[i].includes(n)?n:' ').join('').match(/.../g).join('\n')}
  }
 });
}
function related(i,j){return i%9===j%9||Math.floor(i/9)===Math.floor(j/9)||Math.floor(i/27)===Math.floor(j/27)&&Math.floor(i%9/3)===Math.floor(j%9/3)}
function pick(i){
 if(!state?.board||state.board.done)return;
 if(tiles){if(remove)run('move',{dir:'clear',cell:i});return}
 selected=i;render();
}
function save(){try{localStorage.setItem('sdk:'+state.id,JSON.stringify({v:values,n:notes}))}catch{}render()}
function input(n){
 if(!state?.board||state.board.done||selected<0||state.board.cells[selected])return;
 undo.push([values.slice(),notes.slice()]);if(undo.length>150)undo.shift();
 if(pencil&&n&&!values[selected]){
  const s=notes[selected];notes[selected]=s.includes(n)?s.replace(n,''):s+n;
 }else{values[selected]=n;notes[selected]=''}
 msg('');save();
}
function move(dir){
 if(!state?.board||state.board.done||remove)return;
 if(busy){if(directionsPending.length<3)directionsPending.push(dir);return}
 run('move',{dir});
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)directionsPending.length=0;else tick()});
const directions=['left','up','down','right'];
if(tiles){
 directions.forEach((dir,i)=>$('keys').append(button('←↑↓→'[i],()=>move(dir))));
 $('clear').onclick=()=>{if(busy)return;remove=!remove;render();msg(remove?'Выбери плитку для удаления.':'')};
 $('board').onpointerdown=e=>{touch=[e.clientX,e.clientY];if(!remove)$('board').setPointerCapture(e.pointerId)};
 $('board').onpointerup=e=>{if(!touch)return;const x=e.clientX-touch[0],y=e.clientY-touch[1];touch=null;if(Math.max(Math.abs(x),Math.abs(y))>22)move(Math.abs(x)>Math.abs(y)?x>0?'right':'left':y>0?'down':'up')};
}else{
 for(let i=1;i<=9;i++)$('keys').append(button(i,()=>input(i)));
 $('notes').onclick=()=>{pencil=!pencil;render()};
 $('erase').onclick=()=>input(0);
 $('undo').onclick=()=>{if(undo.length){[values,notes]=undo.pop();save()}};
 $('check').onclick=()=>run('move',{answer:values});
 setInterval(()=>{if(!document.hidden)tick()},100);
}
document.addEventListener('keydown',e=>{
 if(e.target.tagName==='SELECT'||e.metaKey||e.ctrlKey||e.altKey)return;
 const dir=e.key.slice(5).toLowerCase();
 if(tiles&&e.key.startsWith('Arrow')&&directions.includes(dir)){e.preventDefault();move(dir)}
 if(!tiles&&/^[1-9]$/.test(e.key))input(+e.key);
 if(!tiles&&['Delete','Backspace'].includes(e.key))input(0);
});
async function leaders(){
 const token=++seq;
 try{
  const rows=await call('leaders');if(seq!==token)return;
  $('scope').textContent=(tiles?'По лучшему счёту':names[$('level').value]+' · лучшее время')+' · с понедельника, МСК';
  const table=$('ranking');table.replaceChildren();
  const head=table.createTHead().insertRow();
  for(const title of tiles?['Игрок','Рекорд','Сумма','Плитка']:['Игрок','Время']){
   const th=document.createElement('th');th.textContent=title;head.append(th);
  }
  const body=table.createTBody();rows.forEach((row,i)=>{
   const tr=body.insertRow();for(const v of tiles?[(i+1)+'. '+row.nick,row.best,row.total,row.peak]:[(i+1)+'. '+row.nick,duration(row.ms)])tr.insertCell().textContent=v;
  });
  $('empty').textContent=rows.length?'':'Пока нет результатов';
 }catch{$('empty').textContent='Рейтинг временно недоступен'}
}
$('level').onchange=leaders;$('refresh').onclick=leaders;
$('start').onclick=()=>{if(busy)return;if(!state?.board||state.board.done||confirm('Завершить текущую партию и начать заново?'))run('start')};
run('state');
})();`;
