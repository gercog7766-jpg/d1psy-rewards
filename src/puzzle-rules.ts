import {randomInt} from 'node:crypto';

export type Tiles={cells:number[],energy:number,score:number,peak:number,turns:number,done:boolean};
function spawn(cells:number[]){
 const empty=cells.flatMap((v,i)=>v?[]:[i]);
 if(empty.length)cells[empty[randomInt(empty.length)]]=randomInt(10)<8?2:4;
}
export function initialTiles():Tiles{
 const cells=Array(25).fill(0);
 for(let i=0;i<5;i++)spawn(cells);
 return {cells,energy:0,turns:0,peak:Math.max(...cells),score:0,done:false};
}
// A newly formed tile can immediately combine with its neighbour.
export function slide(state:Tiles,action:string,cell?:number,add=true):Tiles{
 if(state.done)throw Error('finished');
 const cells=state.cells.slice();
 let {score,peak,energy}=state;
 if(action==='clear'){
  if(energy<12||cell===undefined||!Number.isInteger(cell)||!cells[cell]||cells.filter(Boolean).length<2)throw Error('illegal');
  cells[cell]=0;energy=0;
 }else{
  if(!['left','right','up','down'].includes(action))throw Error('illegal');
  for(let i=0;i<5;i++){
   const indices=Array.from({length:5},(_,j)=>action==='up'||action==='down'?j*5+i:i*5+j);
   if(action==='right'||action==='down')indices.reverse();
   const line:number[]=[];
   for(const k of indices){
    let v=cells[k];if(!v)continue;
    while(line.at(-1)===v){line.pop();v*=2;score+=v;peak=Math.max(peak,v);energy=Math.min(12,energy+1)}
    line.push(v);
   }
   indices.forEach((k,j)=>cells[k]=line[j]||0);
  }
  if(cells.every((n,i)=>state.cells[i]===n))return state;
  if(add)spawn(cells);
 }
 const done=energy<12&&cells.every((v,i)=>v&&cells[i+5]!==v&&(i%5===4||cells[i+1]!==v));
 return {cells,energy,score,peak,turns:state.turns+1,done};
}

function shuffle<T>(list:T[]){
 for(let i=list.length-1;i>0;i--){const j=randomInt(i+1);[list[i],list[j]]=[list[j],list[i]]}
 return list;
}
const peers=Array.from({length:81},(_,i)=>Array.from({length:81},(_,j)=>j).filter(j=>
 i!==j&&(i%9===j%9||Math.floor(i/9)===Math.floor(j/9)||
 Math.floor(i/27)===Math.floor(j/27)&&Math.floor(i%9/3)===Math.floor(j%9/3))));
export function solutions(board:number[],limit=2){
 let pos=-1,best=1023;
 for(let i=0;i<81;i++){
  if(board[i]){if(peers[i].some(j=>j<i&&board[j]===board[i]))return 0;continue}
  let mask=1022;
  for(const j of peers[i])mask&=~(1<<board[j]);
  if(!mask)return 0;
  if(bits[mask]<bits[best]){best=mask;pos=i;if(bits[best]===1)break}
 }
 if(pos<0)return 1;
 let total=0;
 for(let d=1;d<=9&&total<limit;d++)if(best&(1<<d)){
  board[pos]=d;total+=solutions(board,limit-total);board[pos]=0;
 }
 return total;
}
const bits=Array.from({length:1024},(_,i)=>i.toString(2).split('1').length-1);
export function sudoku(level:number){
 if(![1,2,3].includes(level))throw Error('level');
 const order=()=>shuffle([0,1,2]).flatMap(i=>shuffle([0,1,2]).map(j=>i*3+j));
 const digits=shuffle([1,2,3,4,5,6,7,8,9]),cols=order();
 const answer=order().flatMap(r=>cols.map(c=>digits[(3*r+Math.floor(r/3)+c)%9]));
 const cells=answer.slice();
 let count=81;
 for(const i of shuffle(cells.map((_,i)=>i))){
  cells[i]=0;
  if(solutions(cells)!==1)cells[i]=answer[i];
  else if(--count===[0,44,35,29][level])break;
 }
 return {cells,answer,level,done:false};
}
