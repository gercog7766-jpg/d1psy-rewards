import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {replacementUiJs,replacementUiCss} from './order-replacement-ui.js';
const uuid=z.string().uuid();
const offer=z.object({orderId:uuid,itemId:uuid,variantId:uuid.nullable(),price:z.number().int().positive().max(2147483647),requestId:uuid}).strict();
const decision=z.object({action:z.enum(['accept','decline'])}).strict();
const errors=new Set(['admin_required','invalid_input','order_not_found','user_unavailable','order_not_replaceable','order_already_purchased','replacement_pending','item_not_available','variant_not_available','variant_required','price_changed','same_skin','request_conflict','replacement_not_found','replacement_resolved','order_changed','inventory_changed','insufficient_coins','bank_delivery_blocked','bank_delivery_negative_balance']);
const fields='id,order_id,old_name,old_image,old_wear,old_kind,old_price,new_name,new_image,new_wear,new_kind,new_price,status,created_at,resolved_at';
export function replacementDto(r:any){return {id:r.id,order_id:r.order_id,old_name:r.old_name,old_image:r.old_image,old_wear:r.old_wear,old_kind:r.old_kind,old_price:r.old_price,new_name:r.new_name,new_image:r.new_image,new_wear:r.new_wear,new_kind:r.new_kind,new_price:r.new_price,status:r.status,created_at:r.created_at,resolved_at:r.resolved_at}}
export function installOrderReplacements(app:Express,db:SupabaseClient,user:RequestHandler,admin:RequestHandler,origin:string){
 const noStore:RequestHandler=(_q,r,n)=>{r.set('Cache-Control','private, no-store');n()};
 const guard:RequestHandler=(q,r,n)=>{if(q.get('origin')!==origin||q.get('sec-fetch-site')==='cross-site'||!q.is('application/json'))return void r.sendStatus(403);n()};
 const fail=(r:any,e:any)=>{const code=e?.message;if(errors.has(code))return r.status(code==='admin_required'?403:code==='replacement_not_found'||code==='order_not_found'?404:409).json({error:code});console.error('order_replacement_failed',e?.code||'unknown');return r.status(503).json({error:'replacement_unavailable'})};
 async function current(r:any){const x=await db.from('rewards_users').select('id,banned,participation_restricted').eq('twitch_user_id',r.locals.session.twitchUserId).maybeSingle();if(x.error)throw x.error;if(!x.data)return null;return x.data}
 async function resolve(r:any,id:string,action:string){const result=await db.rpc('rewards_order_replacement_resolve',{p_actor:r.locals.session.twitchUserId,p_id:id,p_action:action});if(result.error)return fail(r,result.error);r.json(replacementDto(result.data))}
 app.get('/order-replacements.js',(_q,r)=>r.type('application/javascript').set('Cache-Control','no-cache').send(replacementUiJs));
 app.get('/order-replacements.css',(_q,r)=>r.type('text/css').set('Cache-Control','no-cache').send(replacementUiCss));
 app.get('/api/admin/order-replacements/catalog',noStore,admin,async(q,r)=>{try{
 const query=typeof q.query.q==='string'?q.query.q.trim():'',page=Number(q.query.page??0),min=Number(q.query.min??1),max=Number(q.query.max??2147483647);
 if(query.length>100||!Number.isSafeInteger(page)||page<0||page>1000||!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<1||max<min||max>2147483647)return void r.sendStatus(400);
 let sel=db.from('rewards_drop_shop_pool').select('item_id,variant_id,name,image_url,price,wear,kind').gte('price',min).lte('price',max);if(query)sel=sel.ilike('name','%'+query.replace(/[\\%_]/g,'\\$&')+'%');
 const result=await sel.order('price').order('item_id').order('variant_id').range(page*30,page*30+30);if(result.error)throw result.error;r.json({items:(result.data||[]).slice(0,30),hasMore:(result.data||[]).length>30});
 }catch(e){fail(r,e)}});
 app.post('/api/admin/order-replacements',noStore,admin,guard,async(q,r)=>{const p=offer.safeParse(q.body);if(!p.success)return void r.sendStatus(400);try{const b=p.data,result=await db.rpc('rewards_order_replacement_offer',{p_actor:r.locals.session.twitchUserId,p_order:b.orderId,p_item:b.itemId,p_variant:b.variantId,p_expected:b.price,p_request:b.requestId});if(result.error)throw result.error;r.json(replacementDto(result.data))}catch(e){fail(r,e)}});
 app.post('/api/admin/order-replacements/:id/withdraw',noStore,admin,guard,async(q,r)=>{if(!uuid.safeParse(q.params.id).success||!q.body||Object.keys(q.body).length!==0)return void r.sendStatus(400);try{await resolve(r,String(q.params.id),'withdraw')}catch(e){fail(r,e)}});
 app.get('/api/me/order-replacements',noStore,user,async(_q,r)=>{try{
 const u=await current(r);if(!u||u.banned)return void r.sendStatus(403);
 const [rows,balance]=await Promise.all([db.from('rewards_order_replacements').select(fields).eq('user_id',u.id).eq('status','pending').order('created_at',{ascending:false}).limit(100),db.rpc('rewards_bank_balance',{p_user:u.id})]);if(rows.error||balance.error)throw rows.error||balance.error;r.json({items:(rows.data||[]).map(replacementDto),balance:Number(balance.data),eligible:!u.participation_restricted})
 }catch(e){fail(r,e)}});
 app.get('/api/me/order-replacements/count',noStore,user,async(_q,r)=>{try{const u=await current(r);if(!u||u.banned)return void r.sendStatus(403);const x=await db.from('rewards_order_replacements').select('id',{count:'exact',head:true}).eq('user_id',u.id).eq('status','pending');if(x.error)throw x.error;r.json({count:x.count??0})}catch(e){fail(r,e)}});
 app.post('/api/me/order-replacements/:id',noStore,user,guard,async(q,r)=>{const p=decision.safeParse(q.body);if(!p.success||!uuid.safeParse(q.params.id).success)return void r.sendStatus(400);try{await resolve(r,String(q.params.id),p.data.action)}catch(e){fail(r,e)}});
}
