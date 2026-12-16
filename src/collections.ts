import type {Express,RequestHandler,Response} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {collectionsHtml,collectionsJs,collectionsCss,collectionShowcaseJs} from './collections-ui.js';

const root='/api/me/collections';
const uuid=z.string().uuid(),price=z.number().int().min(1).max(1000000),fee=z.number().int().min(0).max(1000000),login=z.string().regex(/^[A-Za-z0-9_]{1,25}$/),message=z.string().max(400);
const empty=z.object({instance:uuid}).strict();
const commands=z.discriminatedUnion('action',[
 z.object({action:z.literal('purchase'),args:z.object({item:uuid,price,peer:login.optional(),message:message.optional()}).strict()}).strict(),
 z.object({action:z.literal('list'),args:z.object({instance:uuid,price,peer:login.optional()}).strict()}).strict(),
 z.object({action:z.literal('bid'),args:z.object({instance:uuid,price,peer:login}).strict()}).strict(),
 z.object({action:z.literal('swap'),args:z.object({instance:uuid,other:uuid,peer:login}).strict()}).strict(),
 z.object({action:z.literal('gift'),args:z.object({instance:uuid,peer:login,fee,message:message.optional()}).strict()}).strict(),
 z.object({action:z.literal('accept'),args:z.object({offer:uuid,price:z.number().int().min(0).max(1000000)}).strict()}).strict(),
 z.object({action:z.literal('cancel'),args:z.object({offer:uuid}).strict()}).strict(),
 z.object({action:z.literal('decline'),args:z.object({offer:uuid}).strict()}).strict(),
 z.object({action:z.literal('pin'),args:empty}).strict(),
 z.object({action:z.literal('unpin'),args:empty}).strict()
]);
const errors=new Set(['collections_not_launched','sales_paused','user_unavailable','profile_not_found','self_action','contact_unavailable','item_not_available','price_changed','sold_out','purchase_limit','insufficient_coins','request_conflict','not_owner','gift_disabled','item_locked','resale_disabled','offer_limit','offer_unavailable','showcase_full','invalid_request','invalid_amount','workshop_fee_too_low']);
const view=z.object({tab:z.enum(['catalog','market','mine','offers','history','showcase']).default('catalog'),page:z.coerce.number().int().min(0).max(10000).default(0),search:z.string().max(100).default(''),rarity:z.enum(['','common','uncommon','rare','epic','legendary','mythic']).default(''),sort:z.enum(['new','price','expensive']).default('new'),peer:login.optional()}).strict();
export function installCollections(app:Express,db:SupabaseClient,user:RequestHandler,origin:string){
 const noStore:RequestHandler=(_q,r,next)=>{r.set('Cache-Control','private,no-store');next()};
 const actor=async(r:Response)=>{const u=await db.from('rewards_users').select('id,banned').eq('twitch_user_id',String(r.locals.session.twitchUserId)).maybeSingle();if(u.error)throw u.error;if(!u.data||u.data.banned)throw Error('user_unavailable');return String(u.data.id)};
 const fail=(r:Response,e:unknown)=>{const msg=(e as {message?:string})?.message||'';if(errors.has(msg)){r.status(msg==='user_unavailable'?403:409).json({error:msg});return}console.error('[collections] player request failed',JSON.stringify({code:(e as {code?:string})?.code||'unknown'}));r.status(503).json({error:'collections_unavailable'})};
 app.get('/collections',noStore,user,(_q,r)=>{r.type('html').send(collectionsHtml)});
 app.get('/collections/script',noStore,user,(_q,r)=>{r.type('application/javascript').send(collectionsJs)});
 app.get('/collections/style',(_q,r)=>{r.type('text/css').set('Cache-Control','public,max-age=300').send(collectionsCss)});
 app.get('/collections/showcase-script',noStore,user,(_q,r)=>{r.type('application/javascript').send(collectionShowcaseJs)});
 app.get(root,noStore,user,async(q,r)=>{
  const p=view.safeParse(q.query);if(!p.success){r.status(400).json({error:'invalid_request'});return}
  try{const id=await actor(r),d=p.data;const result=await db.rpc('rewards_collection_view',{p_user:id,p_tab:d.tab,p_page:d.page,p_search:d.search,p_rarity:d.rarity,p_sort:d.sort,p_peer:d.peer??null});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.get(root+'/details',noStore,user,async(q,r)=>{
  const p=z.object({item:uuid,instance:uuid.optional()}).strict().safeParse(q.query);
  if(!p.success){r.status(400).json({error:'invalid_request'});return}
  try{const id=await actor(r);const result=await db.rpc('rewards_collection_details',{p_user:id,p_item:p.data.item,p_instance:p.data.instance??null});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.post(root,noStore,user,async(q,r)=>{
  if(q.get('origin')!==origin||!q.is('application/json')){r.sendStatus(403);return}
  const p=commands.safeParse({action:q.body?.action,args:q.body?.args}),key=uuid.safeParse(q.body?.request);
  if(!p.success||!key.success||Object.keys(q.body||{}).length!==3){r.status(400).json({error:'invalid_request'});return}
  try{const id=await actor(r);const result=await db.rpc('rewards_collection_command',{p_user:id,p_request:key.data,p_action:p.data.action,p_args:p.data.args});if(result.error)throw result.error;r.json(result.data)}catch(e){fail(r,e)}
 });
 app.get('/collections/art/:id',noStore,user,async(q,r)=>{
  const id=String(q.params.id);if(!/^[a-f0-9]{64}$/.test(id)){r.sendStatus(404);return}
  try{
   const cfg=await db.from('rewards_collections_config').select('public_enabled').eq('id',true).single();if(cfg.error)throw cfg.error;if(!cfg.data.public_enabled){r.sendStatus(404);return}
   const item=await db.from('rewards_collection_items').select('id').eq('art_id',id).or('status.eq.ready,issued.gt.0').limit(1);if(item.error)throw item.error;if(!item.data?.length){r.sendStatus(404);return}
   const art=await db.from('rewards_collection_art').select('mime,encoded').eq('id',id).maybeSingle();if(art.error)throw art.error;if(!art.data){r.sendStatus(404);return}
   if(!['image/png','image/webp'].includes(art.data.mime)){r.sendStatus(404);return}
   r.set('X-Content-Type-Options','nosniff').set('Cache-Control','private,max-age=300').type(art.data.mime).send(Buffer.from(art.data.encoded,'base64'));
  }catch(e){fail(r,e)}
 });
}

