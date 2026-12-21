import type {Express,RequestHandler,Response} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {communityClient} from './community-client.js';

// Only invalidations travel over SSE. Every read rechecks the signed-in session.
export function installCommunity(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler,origin:string){
 const listeners=new Map<Response,string>();
 function notify(kind:'chat'|'inbox'|'state'|'read',logins?:string[]){
  for(const [client,login] of listeners){
   if(!client.destroyed&&!client.writableNeedDrain&&(!logins||logins.includes(login)))client.write('data: '+kind+'\n\n');
  }
 }
 app.get('/community-dock.js',(_q,r)=>r.type('application/javascript').set('Cache-Control','no-cache').send(communityClient));
 const management:RequestHandler=(q,r)=>{r.set('Cache-Control','private, no-store').type('html').send('<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Сообщество · Dropso</title></head><body style="margin:0;background:#100d19;color:white"><a style="color:#ddd;font:14px system-ui;display:inline-block;margin:18px" href="/admin">← Админка</a><script src="/community-dock.js" defer></script></body></html>'.replace('href="/admin">← Админка',q.path.startsWith('/admin/')?'href="/admin">← Админка':'href="/community">← Сообщество'))};
 app.get('/admin/community',admin,management);
 app.get('/community/moderation',user,management);
 app.get('/api/me/community/events',user,(q,r)=>{
  if(q.get('sec-fetch-site')==='cross-site')return void r.sendStatus(403);
  const session=r.locals.session;
  r.set({'Content-Type':'text/event-stream','Cache-Control':'private, no-store, no-transform','X-Accel-Buffering':'no'});
  r.flushHeaders();r.write('retry: 5000\n\n');
  listeners.set(r,String(session.login).toLowerCase());
  const timer=setInterval(()=>{
   if(Date.now()>session.exp||r.writableNeedDrain)return void r.end();
   r.write(': ping\n\n');
  },24000);
  r.on('close',()=>{clearInterval(timer);listeners.delete(r)});
 });
 app.post('/api/me/social/:verb/:peer',(q,r,next)=>{
  const peer=String(q.params.peer).toLowerCase();
  const read=q.params.verb==='read';
  if(read||['message','friend','gift'].includes(String(q.params.verb))){
   r.once('finish',()=>{
    const login=r.locals.session?.login;
    if(r.statusCode<300&&login)notify(read?'read':'inbox',[String(login).toLowerCase(),peer]);
   });
  }
  next();
 });
 app.post('/api/me/live-chat',(q,r,next)=>{
  if(q.query.room===undefined)r.once('finish',()=>{if(r.statusCode<300)notify('chat')});
  next();
 });
 const reads=['state','feed','panel','archive'];
 const writes=['settings','post','seen','delete','report','warn','mute','ban','restore','grant','revoke','config','resolve','announce'];
 app.all('/api/me/community/:action',user,async(q,r)=>{
  r.set('Cache-Control','private, no-store');
  const action=String(q.params.action);
  if(q.method==='POST'&&writes.includes(action)){
   if(q.get('origin')!==origin||!q.is('application/json')||q.get('sec-fetch-site')==='cross-site')return void r.sendStatus(403);
   if(!q.body||Array.isArray(q.body)||typeof q.body!=='object'||JSON.stringify(q.body).length>4096)return void r.sendStatus(400);
   if(action==='post'&&(typeof q.body.message!=='string'||Array.from(q.body.message).length>250))return void r.sendStatus(400);
  }else if(q.method!=='GET'||!reads.includes(action))return void r.sendStatus(405);
  try{
   const {data,error}=await db.rpc('dropso_chat',{p_actor:r.locals.session.twitchUserId,p_action:action,p_data:q.method==='GET'?{}:q.body});
   if(error){
    const reason=['chat_rate_limit','forbidden','gone','invalid_message','links','restricted','reason_required'].find(x=>x===error.message);
    return void r.status(reason==='forbidden'?403:reason==='chat_rate_limit'?429:reason?400:error.code==='23505'?409:503)
     .json({error:reason||(error.code==='23505'?'duplicate':'unavailable')});
   }
   if(action==='post'||action==='delete')notify('chat');
   else if(writes.includes(action)&&!['report','resolve','seen','settings'].includes(action))notify('state');
   r.json(data);
  }catch{r.sendStatus(503)}
 });
}
