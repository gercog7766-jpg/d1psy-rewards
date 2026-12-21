import express from 'express';
import {createClient} from '@supabase/supabase-js';
import {minesweeperHtml,minesweeperJs} from './minesweeper-ui.js';
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
// Encode only already public information. Closed cells carry no neighbour count.
export function compactField(data:any){
 const g=data?.game;
 if(!Array.isArray(g?.cells))return data;
 const {cells,...rest}=g;
 const field=cells.map((c:any)=>String.fromCharCode(65+(c.open?1:0)+(c.flag?2:0)+(c.mine?4:0)+
  (c.open&&!c.mine?(c.value||0)*8:0))).join('');
 return {...data,game:{...rest,field}};
}
export function installMinesweeper(){
 const proto:any=(express as any).application,get=proto.get,listen=proto.listen,response:any=(express as any).response,send=response.send;let auth:any,adminAuth:any;
 proto.get=function(path:any,...hs:any[]){if(path==='/api/me'&&hs.length>1)auth=hs[0];if(path==='/api/admin/state'&&hs.length>1)adminAuth=hs[0];return get.call(this,path,...hs)};
 response.send=function(body:any){if(this.req?.path==='/admin'&&typeof body==='string'&&!body.includes('id="msAdminLink"'))body=body.replace('<div class="tabs">','<div class="tabs"><a id="msAdminLink" href="/admin/minesweeper" style="padding:10px 14px;border-radius:10px;background:#30243f;color:white;text-decoration:none">Сапёр</a>');return send.call(this,body)};
 proto.listen=function(...args:any[]){const app:any=this;if(!app.locals.__minesweeper&&auth&&adminAuth){app.locals.__minesweeper=true;
 const db=createClient(process.env.SUPABASE_URL||'https://ssqjogdcynmjjgtxknng.supabase.co',process.env.SUPABASE_SECRET_KEY||'not-configured',{auth:{persistSession:false}});
 const noStore=(_req:any,res:any,next:any)=>{res.set('Cache-Control','no-store');next()};
 const origin=(req:any,res:any,next:any)=>{const expected=new URL(process.env.APP_URL||'http://localhost:'+String(process.env.PORT||10000)).origin;if(req.get('sec-fetch-site')==='cross-site'||(req.get('origin')&&req.get('origin')!==expected))return res.sendStatus(403);if(!req.is('application/json'))return res.sendStatus(415);next()};
 async function user(res:any){const{data,error}=await db.from('rewards_users').select('id').eq('twitch_user_id',res.locals.session.twitchUserId).single();if(error||!data){res.status(503).json({error:'game_unavailable'});return null}return data.id}
 async function rpc(res:any,name:string,params:any){const{data,error}=await db.rpc(name,params);if(error){const reason=['user_unavailable','invalid_request','game_not_found','stale_move','request_conflict','settings_changed'].find(x=>error.message?.includes(x));if(!reason)console.error('minesweeper_rpc_failed',name,error.code);return res.status(reason?409:503).json({error:reason||'game_unavailable'})}res.json(res.req.get('X-MS-Field')==='1'?compactField(data):data)}
 const rate=new Map<string,{count:number,until:number}>();function limited(id:string){const now=Date.now(),r=rate.get(id);if(r&&r.until>now&&r.count>=180)return true;rate.set(id,{count:r&&r.until>now?r.count+1:1,until:r&&r.until>now?r.until:now+60000});if(rate.size>5000)for(const[k,v]of rate)if(v.until<now)rate.delete(k);return false}
 app.get('/games/minesweeper',noStore,auth,(_req:any,res:any)=>res.send(minesweeperHtml()));
 app.get('/admin/minesweeper',noStore,adminAuth,(_req:any,res:any)=>res.send(minesweeperHtml(true)));
 app.get('/games/minesweeper.js',(_req:any,res:any)=>res.type('application/javascript').set('Cache-Control','no-cache').send(minesweeperJs));
 app.get('/api/me/minesweeper',noStore,auth,async(_req:any,res:any)=>{const id=await user(res);if(id)await rpc(res,'rewards_ms_state',{p_user:id})});
 app.post('/api/me/minesweeper/start',noStore,auth,origin,async(req:any,res:any)=>{const b=req.body;if(!b||Object.keys(b).some(k=>!['difficulty','requestId'].includes(k))||!['easy','medium','hard'].includes(b.difficulty)||!uuid(b.requestId))return res.status(400).json({error:'invalid_request'});const id=await user(res);if(!id)return;if(limited(id))return res.status(429).json({error:'too_many_requests'});await rpc(res,'rewards_ms_start',{p_user:id,p_id:b.requestId,p_difficulty:b.difficulty})});
 app.post('/api/me/minesweeper/move',noStore,auth,origin,async(req:any,res:any)=>{const b=req.body;if(!b||Object.keys(b).some(k=>!['gameId','version','action','cell','requestId'].includes(k))||!uuid(b.gameId)||!uuid(b.requestId)||!Number.isInteger(b.version)||b.version<0||!['open','flag','chord','giveup'].includes(b.action)||!Number.isInteger(b.cell)||b.cell<0||b.cell>624)return res.status(400).json({error:'invalid_request'});const id=await user(res);if(!id)return;if(limited(id))return res.status(429).json({error:'too_many_requests'});await rpc(res,'rewards_ms_move',{p_user:id,p_game:b.gameId,p_version:b.version,p_action:b.action,p_cell:b.cell,p_request:b.requestId})});
 app.get('/api/admin/minesweeper',noStore,adminAuth,async(_req:any,res:any)=>{const{data,error}=await db.from('rewards_ms_settings').select('difficulty,mines,reward,version,width,height,time_seconds');if(error)return res.status(503).json({error:'game_unavailable'});res.json({levels:data})});
 app.post('/api/admin/minesweeper/:difficulty',noStore,adminAuth,origin,async(req:any,res:any)=>{const b=req.body;if(!['easy','medium','hard'].includes(req.params.difficulty)||!b||Object.keys(b).some(k=>!['mines','version','width','height','timeSeconds'].includes(k))||!Number.isInteger(b.mines)||b.mines<1||b.mines>616||!Number.isInteger(b.width)||b.width<5||b.width>25||!Number.isInteger(b.height)||b.height<5||b.height>25||b.mines>b.width*b.height-9||!Number.isInteger(b.timeSeconds)||b.timeSeconds<1||b.timeSeconds>3600||!Number.isInteger(b.version)||b.version<0)return res.status(400).json({error:'invalid_request'});await rpc(res,'rewards_ms_configure',{p_difficulty:req.params.difficulty,p_mines:b.mines,p_version:b.version,p_width:b.width,p_height:b.height,p_seconds:b.timeSeconds})});
 }return listen.apply(this,args)};
}
