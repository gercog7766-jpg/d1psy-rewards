import type {Express,RequestHandler} from 'express';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {liveControlPreviewHtml,liveControlPreviewJs,liveControlObsHtml,liveControlObsJs} from './live-control-preview-ui.js';

export const liveControlAlert=z.object({
 name:z.string().trim().min(1).max(45),viewer:z.string().trim().min(1).max(25),
 price:z.number().int().min(1).max(1000000),duration:z.number().int().min(3).max(20),
 volume:z.number().int().min(0).max(100),
 position:z.enum(['top','center','bottom']),theme:z.enum(['purple','gold','red']),
 effect:z.enum(['sound','meme','challenge','ultra','message']),
 message:z.string().trim().max(120)
}).strict();
export type LiveControlAlert=z.infer<typeof liveControlAlert>;
type Event={id:string;createdAt:number;alert:LiveControlAlert};
type Session={token:string;expiresAt:number;event:Event|null;lastSeen:number};
export function createLiveControlDemo(now:()=>number=Date.now){
 let session:Session|null=null;
 const current=()=>{if(session&&session.expiresAt<=now())session=null;return session};
 return {
  create(){session={token:randomBytes(32).toString('base64url'),expiresAt:now()+30*60000,event:null,lastSeen:0};return {token:session.token,expiresAt:session.expiresAt}},
  status(){const s=current();return {active:!!s,connected:!!s?.lastSeen&&now()-s.lastSeen<6000,expiresAt:s?.expiresAt??null}},
  trigger(alert:unknown){const parsed=liveControlAlert.safeParse(alert);if(!parsed.success)return null;const s=current();if(!s)return null;if(s.event&&s.event.createdAt+s.event.alert.duration*1000>now())return null;s.event={id:randomBytes(12).toString('hex'),createdAt:now(),alert:parsed.data};return s.event},
  stop(){const s=current();if(s)s.event=null},
  poll(token:string){const s=current();if(!s||s.token!==token)return null;s.lastSeen=now();const e=s.event;return {event:e&&e.createdAt+e.alert.duration*1000>now()?e:null,serverNow:now()}},
  revoke(){session=null}
 };
}
export function installLiveControlPreview(app:Express,admin:RequestHandler,o:{origin:string;ownerId:string;enabled:boolean}){
 if(!o.enabled)return;
 const demo=createLiveControlDemo();
 const headers:RequestHandler=(_q,r,n)=>{r.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' blob: data:; media-src blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});n()};
 const owner:RequestHandler=(_q,r,n)=>{if(!o.ownerId||r.locals.session?.twitchUserId!==o.ownerId)return void r.sendStatus(403);n()};
 const guard:RequestHandler=(q,r,n)=>{if(q.get('origin')!==o.origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);n()};
 const a=[headers,admin,owner];
 app.get('/admin/live-control-preview',...a,(_q,r)=>r.type('html').send(liveControlPreviewHtml));
 app.get('/admin/live-control-preview.js',...a,(_q,r)=>r.type('application/javascript').send(liveControlPreviewJs));
 app.get('/api/admin/live-control-preview',...a,(_q,r)=>r.json(demo.status()));
 app.post('/api/admin/live-control-preview/session',...a,guard,(_q,r)=>{const s=demo.create();r.json({url:o.origin+'/obs/live-control-demo#'+s.token,expiresAt:s.expiresAt})});
 app.post('/api/admin/live-control-preview/trigger',...a,guard,(q,r)=>{if(!liveControlAlert.safeParse(q.body).success)return void r.sendStatus(400);const event=demo.trigger(q.body);if(!event)return void r.sendStatus(409);r.json({event})});
 app.post('/api/admin/live-control-preview/stop',...a,guard,(_q,r)=>{demo.stop();r.json({ok:true})});
 app.post('/api/admin/live-control-preview/revoke',...a,guard,(_q,r)=>{demo.revoke();r.json({ok:true})});
 // Only inert demo shell is public. Token stays in URL fragment and POST body.
 app.get('/obs/live-control-demo',headers,(_q,r)=>r.type('html').send(liveControlObsHtml));
 app.get('/obs/live-control-demo.js',headers,(_q,r)=>r.type('application/javascript').send(liveControlObsJs));
 app.post('/api/obs/live-control-demo/poll',headers,guard,(q,r)=>{const p=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().safeParse(q.body);if(!p.success)return void r.sendStatus(400);const state=demo.poll(p.data.token);if(!state)return void r.sendStatus(403);r.json(state)});
}
