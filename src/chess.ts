import {createHmac} from 'node:crypto';
import {EventEmitter} from 'node:events';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Express,RequestHandler} from 'express';
import {Chess} from 'chess.js';
import {page,script,cover} from './chess-ui.js';

const key=(c:Chess)=>c.fen().split(' ').slice(0,4).join(' ');
export function start(c=new Chess()){
 return {fen:c.fen(),turn:c.turn(),history:[key(c)]};
}
export function play(pos:ReturnType<typeof start>,uci:string){
 if(typeof uci!=='string'||!/^([a-h][1-8]){2}[qrbn]?$/.test(uci))throw Error('illegal');
 const c=new Chess(pos.fen);
 const m=c.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
 const k=key(c),history=m.piece==='p'||m.captured?[k]:[...pos.history,k];
 const opponentBare=!c.board().flat().some(p=>p&&p.color===m.color&&p.type!=='k');
 const outcome=c.isCheckmate()?'mate':c.isStalemate()?'stalemate':c.isInsufficientMaterial()?'material':
 c.isDrawByFiftyMoves()?'fifty':history.filter(x=>x===k).length>=3?'repetition':null;
 return {position:{fen:c.fen(),turn:c.turn(),history,last:uci,san:m.san,opponentBare},outcome};
}
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function installChess(app:Express,db:SupabaseClient,user:RequestHandler,origin:string,secret:string){
 const events=new EventEmitter(), attempts=new Map<string,number>();
 const fresh:RequestHandler=(_,res,next)=>{res.set('Cache-Control','private, no-store');next()};
 app.get('/games/red-button',(_,res)=>res.redirect('/games'));
 app.use('/api/me/red-button',(_,res)=>res.sendStatus(410));
 app.get('/games/chess',fresh,user,(_,res)=>res.send(page));
 app.get('/games/chess.js',fresh,(_,res)=>res.type('application/javascript').send(script));
 for(const size of [480,960])app.get('/games/chess-'+size+'.svg',(_,res)=>res.type('image/svg+xml').send(
  cover.replace('<svg ','<svg width="'+size+'" height="'+size+'" ')));
 setInterval(()=>attempts.clear(),60000).unref();
 let sweeping=false;
 setInterval(async()=>{
  if(sweeping)return;
  sweeping=true;
  try{const {error}=await db.rpc('dropso_chess_expire');if(error&&error.code!=='PGRST202')console.error('chess_expire',error.code)}
  catch{console.error('chess_expire')}finally{sweeping=false}
 },4000).unref();

 const handle:RequestHandler=async(req,res)=>{
  const post=req.method==='POST',action=post?String(req.params.action):'state';
  const id=req.params.id??req.query.room??null;
  if(id!==null&&(typeof id!=='string'||!uuid.test(id)))return res.sendStatus(400);
  const room=id?.toLowerCase()??null,actor=res.locals.session.twitchUserId;
  const rpc=(a:string,d:object)=>db.rpc('dropso_chess_action',{p_actor:actor,p_room:room,p_action:a,p_data:d});
  const bad=(error:string)=>res.status(409).json({error});
  let details:object={};
  if(post){
   if(req.get('origin')!==origin||!req.is('application/json'))return res.sendStatus(403);
   const {stake,skin,password='',mode,revision,move}=req.body||{};
   if(action==='create'||action==='join'){
    if(typeof password!=='string'||password.length>64||!Number.isInteger(stake)||stake<10||stake>200||stake%5)return bad('invalid_stake');
    if(skin!=null&&(typeof skin!=='string'||!uuid.test(skin)))return bad('invalid_skin');
    const count=(attempts.get(actor)||0)+1;
    attempts.set(actor,count);
    if(count>20)return bad('slow_down');
    const proof=password?createHmac('sha256',secret).update('chess:'+room+':'+password).digest('hex'):null;
    details={stake,skin,proof,...(action==='create'?{mode,position:start()}:{})};
   }else{
    if(!Number.isSafeInteger(revision))return bad('stale_move');
    details={revision};
    if(action==='move'){
     const {data:g,error}=await rpc('state',{});
     if(error||!g||!g.side||g.state!=='active'||g.revision!==revision||g.side!==g.turn)return bad('stale_move');
     try{details={revision,...play(g.position,move)}}catch{return bad('illegal')}
    }else if(action!=='draw'&&action!=='leave')return res.sendStatus(400);
   }
  }
  const {data:g,error}=await rpc(action,details);
  if(error){
   if(/^(user_unavailable|room_not_found|room_closed|not_participant|invalid_stake|invalid_skin|already_in_room|wrong_password|insufficient_coins|stale_move|not_your_turn)$/.test(error.message))return bad(error.message);
   console.error('chess_rpc',error.code);
   return res.status(503).json({error:'unavailable'});
  }
  if(!room)return res.json(g);
  if(req.path.endsWith('/events')){
   if(!g.side||events.listenerCount(room)>=12)return res.sendStatus(403);
   res.set({'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});
   const send=()=>res.write('data: refresh\n\n');
   events.on(room,send);send();
   const ping=setInterval(()=>res.write(': ping\n\n'),15000);
   res.on('close',()=>{clearInterval(ping);events.off(room,send)});
   return;
  }
  if(post)events.emit(room);
  delete g.position.history;
  if(g.state==='active'){
   const c=new Chess(g.position.fen);
   g.check=c.inCheck();
   g.moves=g.side===g.turn?c.moves({verbose:true}).map(m=>m.lan):[];
  }
  return res.json(g);
 };
 app.get('/api/me/chess',fresh,user,handle);
 app.get('/api/me/chess/:id/events',fresh,user,handle);
 app.post('/api/me/chess/:id/:action',fresh,user,handle);
}
