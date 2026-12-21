import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {initialTiles,slide,sudoku,type Tiles} from './puzzle-rules.js';
import {puzzlePage,puzzleScript} from './puzzle-ui.js';

export function installPuzzles(app:Express,db:SupabaseClient,user:RequestHandler,origin:string){
 // Reuse only server-confirmed tile boards. Writes still lock and compare the
 // actor, game UUID and revision in PostgreSQL, including across VPS restarts.
 const latest=new Map<string,{id:string;revision:number;board:Tiles}>();
 setInterval(()=>latest.clear(),60000).unref();
 const attempts=new Map<string,number>();
 setInterval(()=>attempts.clear(),10000).unref();
 app.get('/games/puzzles.js',(_,r)=>r.set('Cache-Control','no-cache').type('application/javascript').send(puzzleScript));
 for(const kind of ['tiles','sudoku']){
  app.get('/games/'+kind,user,(_,r)=>r.set('Cache-Control','no-store').send(puzzlePage(kind)));
  app.post('/api/me/puzzle/'+kind,user,async(q,r)=>{
   r.set('Cache-Control','private,no-store');
   if(q.get('origin')!==origin||!q.is('application/json'))return r.sendStatus(403);
   const actor=String(r.locals.session.twitchUserId);
   const {action,id=null,revision=null,level=1,dir,cell,answer,frame}=q.body||{};
   const fail=(msg:string,status=409)=>r.status(status).json({error:msg});
   if(!['state','start','move','leaders','frame'].includes(action)||![1,2,3].includes(level))return fail('invalid');
   const key=actor+(action==='start'?':start':':all'),n=(attempts.get(key)||0)+1;
   attempts.set(key,n);if(n>(action==='start'?6:130))return fail('slow_down',429);
   const rpc=(a:string,p_data:object)=>db.rpc('dropso_puzzle_action',{p_actor:actor,p_kind:kind,p_action:a,p_data});
   const data:Record<string,unknown>={level};
   if(action==='frame'){
    if(![0,2048,4096].includes(frame))return fail('locked');data.frame=frame;
   }
   if(action==='start'||action==='move'){
    if(id!==null&&(typeof id!=='string'||!/^([a-f0-9]{8})(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)||!Number.isSafeInteger(revision)))return fail('invalid');
    Object.assign(data,{id,revision});
    if(action==='start')data.board=kind==='tiles'?initialTiles():sudoku(level);
    else{
     const saved=kind==='tiles'?latest.get(actor):undefined;
     const {data:g,error}=saved&&saved.id===id&&saved.revision===revision
      ?{data:saved,error:null}:await rpc('state',{});
     if(error)return fail('unavailable',503);
     if(!g?.board||g.id!==id||g.revision!==revision||g.board.done)return fail('stale');
     if(kind==='tiles'){
      try{data.board=slide(g.board,dir,cell)}catch{return fail('illegal')}
      if(data.board===g.board)return fail('unchanged');
     }else{
      if(!Array.isArray(answer)||answer.length!==81||!answer.every((v,i)=>v===g.board.answer[i]))return fail('incorrect');
      data.board={...g.board,cells:answer,done:true};
     }
    }
   }
   const {data:result,error}=await rpc(action,data);
   if(error?.message==='stale')latest.delete(actor);
   if(error)return fail(['locked','slow_down','stale'].includes(error.message)?error.message:'unavailable');
   if(result?.board)delete result.board.answer;
   if(kind==='tiles'&&result?.board){
    if(latest.size>=2000)latest.delete(latest.keys().next().value!);
    latest.set(actor,{id:result.id,revision:result.revision,board:result.board});
   }
   return r.json(result);
  });
 }
}
