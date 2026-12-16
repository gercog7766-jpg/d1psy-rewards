import express,{type Express,type RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {createHash} from 'node:crypto';
import {z} from 'zod';

const path='/admin/collections',api='/api/admin/collections';
const uuid=z.string().uuid();
const asset=z.string().regex(/^[0-9a-f]{64}$/);
const groupInput=z.object({name:z.string().trim().min(1).max(100),description:z.string().max(2000)}).strict();
const itemInput=z.object({group_id:uuid,art_id:asset,name:z.string().trim().min(1).max(120),description:z.string().max(2000),rarity:z.enum(['common','uncommon','rare','epic','legendary','mythic']),kind:z.enum(['limited','unlimited']),edition_size:z.number().int().min(1).max(1000000).nullable(),price_coins:z.number().int().min(1).max(1000000),per_user_limit:z.number().int().min(1).max(1000000).nullable(),starts_at:z.iso.datetime({offset:true}),status:z.enum(['draft','ready','paused']),resale_allowed:z.boolean(),gift_allowed:z.boolean(),distribution:z.enum(['shop','award']),direct_allowed:z.boolean(),swap_allowed:z.boolean(),purchase_gift_allowed:z.boolean(),author_login:z.string().regex(/^[A-Za-z0-9_]{1,25}$/).nullable().optional(),workshop_submission_id:uuid.nullable().optional()}).strict().refine(x=>x.kind==='limited'?x.edition_size!==null&&(x.per_user_limit??1)<=x.edition_size:x.edition_size===null&&x.distribution==='shop'&&!x.resale_allowed&&!x.direct_allowed&&!x.swap_allowed);
const itemCommand=z.object({id:uuid.nullable(),revision:z.number().int().nonnegative().nullable(),item:itemInput}).strict().refine(x=>(x.id===null)===(x.revision===null));
const columns='id,group_id,art_id,name,description,rarity,kind,edition_size,issued,price_coins,per_user_limit,starts_at,status,edition_locked,resale_allowed,gift_allowed,distribution,direct_allowed,swap_allowed,purchase_gift_allowed,revision,updated_at,author_id,workshop_submission_id,author:rewards_users!rewards_collection_items_author_id_fkey(twitch_login)';
export function collectionImage(body:unknown,mime:string){
 if(!Buffer.isBuffer(body)||body.length<24||body.length>5*1024*1024)return null;
 const png=mime==='image/png'&&body.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&body.toString('ascii',12,16)==='IHDR';
 const webp=mime==='image/webp'&&body.toString('ascii',0,4)==='RIFF'&&body.toString('ascii',8,12)==='WEBP'&&body.readUInt32LE(4)===body.length-8&&['VP8 ','VP8L','VP8X'].includes(body.toString('ascii',12,16));
 if(!png&&!webp)return null;
 let w=0,h=0;
 if(png){if(body.length<33)return null;w=body.readUInt32BE(16);h=body.readUInt32BE(20)}
 else {const kind=body.toString('ascii',12,16);if(kind==='VP8X'&&body.length>=30){w=1+body.readUIntLE(24,3);h=1+body.readUIntLE(27,3)}else if(kind==='VP8L'&&body.length>=25&&body[20]===47){const n=body.readUInt32LE(21);w=1+(n&16383);h=1+((n>>>14)&16383)}else if(kind==='VP8 '&&body.length>=30&&body[23]===157&&body[24]===1&&body[25]===42){w=body.readUInt16LE(26)&16383;h=body.readUInt16LE(28)&16383}}
 if(w<1||h<1||w>4096||h>4096)return null;
 return {id:createHash('sha256').update(mime).update(body).digest('hex'),mime,encoded:body.toString('base64')};
}
export function installCollectionsAdmin(app:Express,db:SupabaseClient,admin:RequestHandler,origin:string,ownerId:string){
 const owner:RequestHandler=(_q,r,next)=>{r.set('Cache-Control','private,no-store');if(r.locals.session?.twitchUserId!==ownerId){r.sendStatus(403);return}next()};
 const json:RequestHandler=(q,r,next)=>{if(q.get('origin')!==origin||!q.is('application/json')){r.sendStatus(403);return}next()};
 const error=(r:express.Response,e:unknown)=>{
  const message=(e as {message?:string})?.message||'';
  if(/workshop_/.test(message)){const labels:Record<string,string>={workshop_fee_too_low:'Для перепродажи предметов с автором комиссия рынка должна быть не ниже 5%',workshop_link_locked:'Связь с заявкой уже зафиксирована',workshop_submission_unavailable:'Заявка недоступна или изображение не совпадает',workshop_author_unavailable:'Автор недоступен'};r.status(409).json({error:labels[message]||'Не удалось сохранить данные мастерской'});return}
  if(/edition_locked|issued_identity_locked|duplicate key/.test(message)){r.status(409).json({error:message.includes('edition_locked')?'Тираж уже зафиксирован':message.includes('issued_identity_locked')?'Предмет уже выпускался: его внешний вид и название зафиксированы':'Такая запись уже существует'});return}
  r.status(503).json({error:'Не удалось обратиться к БД коллекций. Проверьте применение миграции.'});
 };
 app.get(path,admin,owner,(_q,r)=>{r.type('html').send(collectionsAdminHtml)});
 app.get(api+'/script',admin,owner,(_q,r)=>{r.type('application/javascript').send(collectionsAdminJs)});
 app.get(api,admin,owner,async(q,r)=>{
  const page=Number(q.query.page??0);
  if(!Number.isSafeInteger(page)||page<0||page>10000){r.sendStatus(400);return}
  try{
   const [cfg,groups,items]=await Promise.all([
    db.from('rewards_collections_config').select('sales_enabled,public_enabled,market_fee_bps,limited_gift_fee,swap_fee').eq('id',true).single(),
    db.from('rewards_collection_groups').select('id,name,description').order('name').limit(1000),
    db.from('rewards_collection_items').select(columns,{count:'exact'}).order('created_at',{ascending:false}).order('id').range(page*50,page*50+49)
   ]);
   if(cfg.error||groups.error||items.error)throw cfg.error||groups.error||items.error;
   r.json({config:cfg.data,groups:groups.data,items:items.data,total:items.count,page});
  }catch(e){error(r,e)}
 });
 app.post(api+'/award',admin,owner,json,async(q,r)=>{
  const p=z.object({item:uuid,recipient:z.string().regex(/^[A-Za-z0-9_]{1,25}$/),request:uuid}).strict().safeParse(q.body);if(!p.success){r.status(400).json({error:'Проверь получателя'});return}
  try{
   const u=await db.from('rewards_users').select('id,banned').eq('twitch_user_id',r.locals.session.twitchUserId).single();if(u.error)throw u.error;if(u.data.banned){r.sendStatus(403);return}
   const result=await db.rpc('rewards_collection_award',{p_actor:u.data.id,p_recipient:p.data.recipient,p_item:p.data.item,p_request:p.data.request});
   if(result.error){const labels:Record<string,string>={profile_not_found:'Пользователь не найден',purchase_limit:'Лимит выдачи исчерпан',sold_out:'Тираж исчерпан',item_not_available:'Предмет не готов к выдаче',request_conflict:'Конфликт запроса'};if(labels[result.error.message]){r.status(409).json({error:labels[result.error.message]});return}throw result.error}
   r.json(result.data);
  }catch(e){error(r,e)}
 });
 app.post(api+'/launch',admin,owner,json,async(q,r)=>{
  const p=z.object({enabled:z.boolean()}).strict().safeParse(q.body);if(!p.success){r.sendStatus(400);return}
  try{
   if(p.data.enabled){
    const ready=await db.from('rewards_collection_items').select('id').eq('status','ready').limit(1);
    if(ready.error)throw ready.error;if(!ready.data?.length){r.status(409).json({error:'Подготовь хотя бы один предмет к релизу'});return}
   }
   const result=await db.from('rewards_collections_config').update(p.data.enabled?{sales_enabled:true,public_enabled:true}:{sales_enabled:false}).eq('id',true);if(result.error)throw result.error;r.json({ok:true});
  }catch(e){error(r,e)}
 });
 app.post(api+'/settings',admin,owner,json,async(q,r)=>{
  const p=z.object({market_fee_bps:z.number().int().min(0).max(10000),limited_gift_fee:z.number().int().min(0).max(1000000),swap_fee:z.number().int().min(0).max(1000000)}).strict().safeParse(q.body);
  if(!p.success){r.status(400).json({error:'Проверь комиссии'});return}
  try{const result=await db.from('rewards_collections_config').update(p.data).eq('id',true);if(result.error)throw result.error;r.json({ok:true})}catch(e){error(r,e)}
 });
 app.post(api+'/groups',admin,owner,json,async(q,r)=>{
  const parsed=groupInput.safeParse(q.body);if(!parsed.success){r.status(400).json({error:'Проверьте название и описание коллекции'});return}
  try{const result=await db.from('rewards_collection_groups').insert(parsed.data).select('id,name,description').single();if(result.error)throw result.error;r.status(201).json(result.data)}catch(e){error(r,e)}
 });
 app.post(api+'/art',admin,owner,(q,r,next)=>{if(q.get('origin')!==origin||!q.is(['image/png','image/webp'])){r.sendStatus(403);return}next()},express.raw({type:['image/png','image/webp'],limit:'5mb'}),async(q,r)=>{
  const image=collectionImage(q.body,q.get('content-type')||'');
  if(!image){r.status(400).json({error:'Допустим PNG/WebP до 5 МБ и 4096×4096'});return}
  try{
   const existing=await db.from('rewards_collection_art').select('id').eq('id',image.id).maybeSingle();
   if(existing.error)throw existing.error;
   if(!existing.data){
    const result=await db.from('rewards_collection_art').insert(image);
    if(result.error&&result.error.code!=='23505')throw result.error;
   }
   r.json({id:image.id,url:api+'/art/'+image.id});
  }catch(e){
   const failure=e as {code?:string;message?:string};
   const code=typeof failure.code==='string'&&/^[A-Z0-9]{5,10}$/.test(failure.code)?failure.code:'UPLOAD_FAILED';
   console.error('[collections] artwork insert failed',JSON.stringify({code,bytes:Buffer.isBuffer(q.body)?q.body.length:0}));
   r.status(503).json({error:'Не удалось сохранить изображение ('+code+'). '+(code==='42501'?'Недостаточно прав записи.':code==='23514'?'Ограничение базы данных.':'Проверьте журнал сервера.')});
  }
 });
 app.get(api+'/art/:id',admin,owner,async(q,r)=>{
  if(!asset.safeParse(q.params.id).success){r.sendStatus(404);return}
  try{const result=await db.from('rewards_collection_art').select('mime,encoded').eq('id',q.params.id).maybeSingle();if(result.error)throw result.error;if(!result.data){r.sendStatus(404);return}r.set('X-Content-Type-Options','nosniff').type(result.data.mime).send(Buffer.from(result.data.encoded,'base64'))}catch(e){error(r,e)}
 });
 app.post(api+'/items',admin,owner,json,async(q,r)=>{
  const parsed=itemCommand.safeParse(q.body);if(!parsed.success){r.status(400).json({error:'Проверьте все поля предмета, дату, тираж и стоимость'});return}
  const {id,revision,item}=parsed.data,{author_login,...fields}=item;
  try{
   let authorId:string|null|undefined;
   if(author_login===null)authorId=null;
   else if(author_login!==undefined){const author=await db.from('rewards_users').select('id,banned').eq('twitch_login',author_login.toLowerCase()).maybeSingle();if(author.error)throw author.error;if(!author.data||author.data.banned){r.status(400).json({error:'Автор с таким Twitch-ником не найден или недоступен'});return}authorId=author.data.id}
   const values={...fields,per_user_limit:item.kind==='limited'?(item.per_user_limit??1):item.per_user_limit,updated_by:r.locals.session.twitchUserId,...(authorId===undefined?{}:{author_id:authorId})};
   const result=id?await db.from('rewards_collection_items').update(values).eq('id',id).eq('revision',revision).select(columns).maybeSingle():await db.from('rewards_collection_items').insert(values).select(columns).single();
   if(result.error)throw result.error;if(!result.data){r.status(409).json({error:'Карточка изменилась. Обновите список перед сохранением.'});return}r.json(result.data);
  }catch(e){error(r,e)}
 });
 app.get(api+'/workshop',admin,owner,async(q,r)=>{
  const p=z.object({page:z.coerce.number().int().min(0).max(10000).default(0),status:z.enum(['pending','accepted','rejected']).default('pending')}).strict().safeParse(q.query);
  if(!p.success)return void r.sendStatus(400);
  try{const result=await db.from('rewards_workshop_submissions').select('id,art_id,name,description,status,review_note,created_at,author:rewards_users!rewards_workshop_submissions_user_id_fkey(twitch_login)',{count:'exact'}).eq('status',p.data.status).order('created_at',{ascending:false}).order('id').range(p.data.page*24,p.data.page*24+23);if(result.error)throw result.error;r.json({items:result.data,total:result.count,page:p.data.page})}catch(e){error(r,e)}
 });
 app.post(api+'/workshop/reject',admin,owner,json,async(q,r)=>{
  const p=z.object({id:uuid,note:z.string().trim().min(1).max(500)}).strict().safeParse(q.body);if(!p.success)return void r.status(400).json({error:'Укажи причину скрытия'});
  try{const result=await db.from('rewards_workshop_submissions').update({status:'rejected',review_note:p.data.note,reviewed_at:new Date().toISOString()}).eq('id',p.data.id).eq('status','pending').select('id').maybeSingle();if(result.error)throw result.error;if(!result.data)return void r.status(409).json({error:'Работа уже выбрана или скрыта'});r.json({ok:true})}catch(e){error(r,e)}
 });
 app.get(api+'/activity',admin,owner,async(q,r)=>{
  const page=Number(q.query.page??0);if(!Number.isSafeInteger(page)||page<0||page>10000){r.sendStatus(400);return}
  try{
   const result=await db.from('rewards_collection_events').select('id,action,price_coins,fee_coins,created_at,sender:rewards_users!rewards_collection_events_from_user_fkey(twitch_login),recipient:rewards_users!rewards_collection_events_to_user_fkey(twitch_login),instance:rewards_collection_instances!rewards_collection_events_instance_id_fkey(serial,item:rewards_collection_items(name)),offer:rewards_collection_offers!rewards_collection_events_offer_id_fkey(kind),royalty:rewards_workshop_royalties(rate,earned_hundredths,paid_coins,author:rewards_users!rewards_workshop_royalties_author_id_fkey(twitch_login))',{count:'exact'}).order('created_at',{ascending:false}).order('id').range(page*50,page*50+49);
   if(result.error)throw result.error;let flagged:string[]=[];if(result.data?.length)try{const flags=await db.rpc('rewards_workshop_repeat_sales',{p_events:result.data.map(x=>x.id)});if(!flags.error&&Array.isArray(flags.data))flagged=flags.data}catch{}r.json({events:result.data,total:result.count,page,flagged});
  }catch(e){error(r,e)}
 });
 app.get(api+'/items/:id/instances',admin,owner,async(q,r)=>{
  const page=Number(q.query.page??0);if(!uuid.safeParse(q.params.id).success||!Number.isSafeInteger(page)||page<0||page>10000){r.sendStatus(400);return}
  try{const result=await db.from('rewards_collection_instances').select('id,serial,owner_id,primary_price,minted_at,rewards_users!rewards_collection_instances_owner_id_fkey(twitch_login)',{count:'exact'}).eq('item_id',q.params.id).order('minted_at',{ascending:false}).order('id').range(page*50,page*50+49);if(result.error)throw result.error;r.json({instances:result.data,total:result.count,page})}catch(e){error(r,e)}
 });
}
export const collectionsAdminHtml=String.raw`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dropso · Коллекции · Админка</title><style>
*[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;background:#100b1b;color:#f5ecff;font:15px/1.5 system-ui,sans-serif}main{max-width:1250px;margin:auto;padding:24px}a{color:#d9b2ff}h1{font-size:clamp(28px,4vw,44px);margin:8px 0}h2{font-size:20px;margin-top:0}.panel{background:#1b1229;border:1px solid #5b3878;border-radius:16px;padding:20px;margin:16px 0}.notice{border-left:3px solid #bb83ff;padding:12px;background:#281a3c}.muted{color:#b8a8ca}.layout{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:20px}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}label{display:flex;flex-direction:column;gap:6px;min-width:0}label.wide{grid-column:1/-1}input,select,textarea,button{font:inherit;border:1px solid #65448a;border-radius:9px;padding:10px;color:#fff;background:#211531;min-width:0}textarea{min-height:80px;resize:vertical}button{cursor:pointer;background:#7135be;font-weight:650}button.secondary{background:#342346}button:disabled{opacity:.55;cursor:not-allowed}.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:16px}.check{flex-direction:row;align-items:center}.check input{width:18px;height:18px;accent-color:#c17dff}.preview{max-width:210px;width:100%;aspect-ratio:1;object-fit:contain;background:#130b20;border:1px solid #59416c;border-radius:12px}.card{display:grid;grid-template-columns:78px minmax(0,1fr);gap:12px;border:1px solid #52366d;border-radius:12px;margin:10px 0;padding:12px}.card img{width:78px;height:78px;object-fit:contain}.card h3{margin:0;font-size:16px;overflow-wrap:anywhere}.card p{margin:4px 0}.card button{font-size:13px;padding:7px}.error{color:#ffb1b1}.ok{color:#a7f3b9}#feedback{white-space:pre-wrap;min-height:24px}dialog{max-width:min(720px,94vw);width:100%;background:#1b1229;color:#fff;border:1px solid #a477df;border-radius:16px;padding:20px}dialog::backdrop{background:#080510bd}#ownersList{max-height:55vh;overflow:auto}@media(max-width:850px){.layout{grid-template-columns:1fr}}@media(max-width:520px){main{padding:12px}.panel{padding:14px}.fields{grid-template-columns:1fr}}
</style></head><body><main><a href="/admin">← Админка</a><h1>Коллекции</h1><p id="releaseState" class="notice">Проверка статуса релиза…</p><div class="actions"><button id="launch" type="button" disabled>Открыть продажи</button><a href="/collections">Пользовательская страница →</a></div><p id="feedback" role="status" aria-live="polite"></p>
<section class="panel"><h2>Комиссии коллекций</h2><form id="feeForm"><div class="fields"><label>Рынок и личные продажи, %<input id="marketFee" type="number" min="0" max="100" step="0.01" required></label><label>Передача лимитированного предмета, монеты<input id="giftFee" type="number" min="0" max="1000000" step="1" required></label><label>Обмен, монеты с участника<input id="swapFee" type="number" min="0" max="1000000" step="1" required></label></div><div class="actions"><button type="submit">Сохранить комиссии</button></div></form></section><section class="panel"><h2>Создать тематическую коллекцию</h2><form id="groupForm"><div class="fields"><label>Название<input id="groupName" maxlength="100" required></label><label>Описание<input id="groupDescription" maxlength="2000"></label></div><div class="actions"><button type="submit">Создать коллекцию</button></div></form></section>
<section class="panel" id="workshopQueue"><h2>Мастерская · работы сообщества</h2><p class="muted">Публичные работы игроков. Если работа нравится, открой её в редакторе коллекций. Неподходящее содержимое можно скрыть из мастерской.</p><div class="actions"><label>Статус<select id="workshopFilter"><option value="pending">Не выбраны для коллекций</option><option value="accepted">Выбраны для коллекций</option><option value="rejected">Скрыты</option></select></label><button id="workshopRefresh" type="button" class="secondary">Обновить</button></div><div id="workshopList"></div><div class="actions"><button id="workshopPrev" type="button" class="secondary">←</button><span id="workshopPage"></span><button id="workshopNext" type="button" class="secondary">→</button></div></section>
<div class="layout"><section class="panel"><h2 id="editorTitle">Новый предмет</h2><form id="itemForm"><div class="fields">
<label>Коллекция<select id="group" required></select></label><label>Название<input id="name" maxlength="120" required></label>
<label class="wide">Описание<textarea id="description" maxlength="2000"></textarea></label><label class="wide">Автор (Twitch-ник, необязательно)<input id="authorLogin" maxlength="25" pattern="[A-Za-z0-9_]{1,25}" autocomplete="off" placeholder="Пусто — без авторской комиссии"><small class="muted">Автор получает 1/3/5% в зависимости от действующей подписки при продаже.</small></label><p class="muted wide" id="workshopLink" hidden></p>
<label>Изображение PNG/WebP (до 5 МБ, 4096×4096)<input type="file" id="file" accept="image/png,image/webp"></label><img id="preview" class="preview" alt="Предпросмотр предмета" hidden>
<label>Редкость<select id="rarity"><option value="common">Common</option><option value="uncommon">Uncommon</option><option value="rare">Rare</option><option value="epic">Epic</option><option value="legendary">Legendary</option><option value="mythic">Mythic</option></select></label>
<label>Тип<select id="kind"><option value="unlimited">Обычный</option><option value="limited">Лимитированный</option></select></label><label>Способ получения<select id="distribution"><option value="shop">Продажа в каталоге</option><option value="award">Эксклюзивная награда (выдача владельцем)</option></select></label>
<label id="editionLabel" hidden>Тираж<input id="edition" type="number" min="1" max="1000000" step="1"></label>
<label>Цена (монеты)<input id="price" type="number" min="1" max="1000000" step="1" required></label>
<label><span id="limitLabel">Лимит покупок на аккаунт (пусто — без лимита)</span><input id="limit" type="number" min="1" max="1000000" step="1"><small id="limitHint" class="muted" hidden>Общий лимит первичных покупок за весь выпуск. По умолчанию 1. Продажа или подарок не сбрасывают лимит.</small></label>
<label>Начало продаж (МСК)<input id="starts" type="datetime-local" required></label>
<label>Состояние<select id="status"><option value="draft">Черновик</option><option value="ready">Готов к релизу</option><option value="paused">Приостановлен</option></select></label>
<label class="check"><input id="resale" type="checkbox"> Публичная перепродажа</label><label class="check"><input id="direct" type="checkbox"> Личные продажи и предложения покупки</label><label class="check"><input id="swap" type="checkbox"> Обмен экземплярами</label><label class="check"><input id="purchaseGift" type="checkbox"> Покупка в подарок</label><label class="check"><input id="gift" type="checkbox"> Передача своего экземпляра</label>
</div><p class="muted" id="lockHint">После перехода в «Готов к релизу» тип и тираж фиксируются навсегда. Продажи пока закрыты глобально.</p><div class="actions"><button id="save" type="submit">Сохранить</button><button type="button" class="secondary" id="clear">Новый предмет</button></div></form></section>
<section class="panel"><h2>Каталог предметов <span id="total" class="muted"></span></h2><p class="muted">Здесь только созданные тобой позиции. Никаких демонстрационных предметов.</p><div id="catalog"></div><div class="actions"><button id="prev" class="secondary">←</button><span id="pageLabel"></span><button id="next" class="secondary">→</button><button id="refresh" class="secondary">Обновить</button></div></section></div>
<section class="panel"><h2>Журнал операций</h2><p class="muted">Фактические выдачи, подарки и сделки. Цены и комиссии указаны в монетах.</p><div id="activity"></div><div class="actions"><button id="activityPrev" type="button" class="secondary">←</button><span id="activityPage"></span><button id="activityNext" type="button" class="secondary">→</button><button id="activityRefresh" type="button" class="secondary">Обновить журнал</button></div></section><dialog id="owners"><h2 id="ownersTitle">Выпущенные экземпляры</h2><div id="ownersList"></div><div class="actions"><button id="ownersPrev" class="secondary">←</button><button id="ownersNext" class="secondary">→</button><button id="ownersClose">Закрыть</button></div></dialog>
</main><script src="/api/admin/collections/script" defer></script></body></html>`;
export const collectionsAdminJs=String.raw`(()=>{
 const $=id=>document.getElementById(id),api='/api/admin/collections',el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n};
 let page=0,items=[],groups=[],editing=null,art=null,objectUrl=null,busy=false,ownerPage=0,ownerItem=null,salesEnabled=false,workshopSubmission=null,workshopPage=0;
 const feedback=(text,ok=false)=>{$('feedback').textContent=text;$('feedback').className=ok?'ok':'error'};
 async function request(url,options){const r=await fetch(url,{cache:'no-store',...options});if(!r.ok){let msg='Ошибка '+r.status;try{msg=(await r.json()).error||msg}catch{}throw Error(msg)}return r.json()}
 const post=(url,body)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const msk=iso=>new Date(new Date(iso).getTime()+10800000).toISOString().slice(0,16);
 const num=id=>$(id).value===''?null:Number($(id).value);
 function showArt(id){if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null}art=id;$('preview').hidden=!id;if(id)$('preview').src=api+'/art/'+id;else $('preview').removeAttribute('src')}
 function kind(){const limited=$('kind').value==='limited';$('editionLabel').hidden=!limited;$('edition').required=limited;$('edition').disabled=!limited||!!editing?.edition_locked;if(limited&&!$('limit').value)$('limit').value='1';$('limit').disabled=false;$('limit').required=limited;$('limit').max=limited&&Number($('edition').value)>0?$('edition').value:'1000000';$('limitLabel').textContent=limited?'Лимит первичных покупок на аккаунт':'Лимит покупок на аккаунт (пусто — без лимита)';$('limitHint').hidden=!limited;for(const id of ['resale','direct','swap']){$(id).disabled=!limited;if(!limited)$(id).checked=false}if(!limited)$('distribution').value='shop';$('distribution').disabled=!limited||!!editing?.edition_locked;distribution()}
 function distribution(){const award=$('distribution').value==='award';$('price').disabled=award;$('price').required=!award;if(award&&!$('price').value)$('price').value='1';$('purchaseGift').disabled=award;if(award)$('purchaseGift').checked=false}
 function reset(){editing=null;workshopSubmission=null;$('workshopLink').hidden=true;$('workshopLink').textContent='';$('itemForm').reset();$('editorTitle').textContent='Новый предмет';$('starts').value=msk(new Date());$('kind').disabled=false;for(const id of ['group','name','rarity','file'])$(id).disabled=false;showArt(null);kind()}
 function edit(x){reset();editing=x;$('editorTitle').textContent='Редактирование · '+x.name;for(const [id,key] of Object.entries({group:'group_id',name:'name',description:'description',rarity:'rarity',kind:'kind',distribution:'distribution',edition:'edition_size',price:'price_coins',limit:'per_user_limit',status:'status'}))$(id).value=x[key]??'';$('starts').value=msk(x.starts_at);$('resale').checked=x.resale_allowed;$('direct').checked=x.direct_allowed;$('swap').checked=x.swap_allowed;$('purchaseGift').checked=x.purchase_gift_allowed;$('gift').checked=x.gift_allowed;$('kind').disabled=x.edition_locked;for(const id of ['group','name','rarity','file'])$(id).disabled=x.issued>0;const author=Array.isArray(x.author)?x.author[0]:x.author;$('authorLogin').value=author?.twitch_login||'';workshopSubmission=x.workshop_submission_id||null;if(workshopSubmission){$('file').disabled=true;$('workshopLink').hidden=false;$('workshopLink').textContent='Связано с заявкой мастерской; изображение зафиксировано.'}showArt(x.art_id);kind();$('editorTitle').scrollIntoView({block:'start',behavior:'smooth'})}
 function button(label,fn){const b=el('button',label);b.type='button';b.className='secondary';b.onclick=fn;return b}
 async function load(){const d=await request(api+'?page='+page);items=d.items;groups=d.groups;const selected=$('group').value;$('group').replaceChildren(el('option','Выбери коллекцию'));$('group').firstChild.value='';for(const g of groups){const o=el('option',g.name);o.value=g.id;$('group').append(o)}if(groups.some(g=>g.id===selected))$('group').value=selected;
 $('marketFee').value=d.config.market_fee_bps/100;$('giftFee').value=d.config.limited_gift_fee??5;$('swapFee').value=d.config.swap_fee??5;
 salesEnabled=d.config.sales_enabled;$('launch').disabled=false;$('launch').textContent=salesEnabled?'Приостановить продажи':'Открыть продажи';$('releaseState').textContent=salesEnabled?'Продажи открыты · покупатели видят только готовые к релизу предметы.':(d.config.public_enabled?'Продажи приостановлены · коллекции и витрины остаются доступны.':'Подготовка к релизу · публичные продажи закрыты. Карточки видны только владельцу.');
 $('total').textContent='· '+d.total;$('pageLabel').textContent='Страница '+(page+1);$('prev').disabled=page===0;$('next').disabled=(page+1)*50>=d.total;
 const root=$('catalog');root.replaceChildren();if(!items.length)root.append(el('p','Каталог пока пуст. Создай первый предмет.'));
 for(const x of items){const card=el('article');card.className='card';const image=el('img');image.src=api+'/art/'+x.art_id;image.alt='';image.loading='lazy';const info=el('div');const group=groups.find(g=>g.id===x.group_id);info.append(el('h3',x.name),el('p',(group?.name||'Коллекция')+' · '+x.rarity+' · '+(x.distribution==='award'?'Награда':x.price_coins+' монет')),el('p',({draft:'Черновик',ready:'Готов к релизу',paused:'Приостановлен'})[x.status]+' · выпущено '+x.issued+(x.edition_size===null?' · без лимита':' / '+x.edition_size)),el('p','Старт: '+msk(x.starts_at).replace('T',' ')+' МСК'),el('p',x.kind==='limited'?'Первичные покупки: '+x.per_user_limit+' на аккаунт':x.per_user_limit===null?'Без лимита на аккаунт':'На аккаунт: '+x.per_user_limit));const author=Array.isArray(x.author)?x.author[0]:x.author;if(author?.twitch_login)info.append(el('p','Автор: @'+author.twitch_login));const actions=el('div');actions.className='actions';actions.append(button('Изменить',()=>{if(!busy)edit(x)}),button('Экземпляры',()=>{ownerItem=x;ownerPage=0;void owners()}));if(x.distribution==='award'&&x.status==='ready'&&x.issued<x.edition_size)actions.append(button('Выдать награду',()=>void award(x)));info.append(actions);card.append(image,info);root.append(card)}
 }
 async function workshopQueue(){try{
  const d=await request(api+'/workshop?page='+workshopPage+'&status='+$('workshopFilter').value),root=$('workshopList');root.replaceChildren();
  if(!d.items.length)root.append(el('p','Работ нет.'));
  for(const x of d.items){const row=el('article');row.className='card';const image=el('img');image.src=api+'/art/'+x.art_id;image.alt='';image.loading='lazy';const info=el('div'),author=Array.isArray(x.author)?x.author[0]:x.author;info.append(el('h3',x.name),el('p','@'+(author?.twitch_login||'—')+' · '+msk(x.created_at).replace('T',' ')+' МСК'),el('p',x.description||'Без описания'));if(x.review_note)info.append(el('p','Причина: '+x.review_note));const full=el('a','Открыть в полном размере');full.href=api+'/art/'+x.art_id;full.target='_blank';full.rel='noopener';info.append(full);
   if(x.status==='pending'){const buttons=el('div');buttons.className='actions';buttons.append(button('В редактор',()=>{if(busy)return;reset();workshopSubmission=x.id;$('name').value=x.name;$('description').value=x.description;$('authorLogin').value=author?.twitch_login||'';showArt(x.art_id);$('file').disabled=true;$('workshopLink').hidden=false;$('workshopLink').textContent='Работа мастерской: '+x.name+'. Выбери параметры и сохрани предмет.';$('editorTitle').scrollIntoView?.({block:'start',behavior:'smooth'})}),button('Скрыть из мастерской',()=>{const reason=prompt('Причина скрытия (видна автору)');if(!reason||!reason.trim())return;void run(async()=>{await post(api+'/workshop/reject',{id:x.id,note:reason.trim()});await workshopQueue();feedback('Работа скрыта',true)})}));info.append(buttons)}
   row.append(image,info);root.append(row)
  }
  $('workshopPage').textContent='Страница '+(workshopPage+1)+' · '+d.total;$('workshopPrev').disabled=workshopPage===0;$('workshopNext').disabled=(workshopPage+1)*24>=d.total;
 }catch(e){$('workshopList').textContent=e.message}}
 $('workshopFilter').onchange=()=>{workshopPage=0;void workshopQueue()};$('workshopRefresh').onclick=()=>void workshopQueue();$('workshopPrev').onclick=()=>{workshopPage=Math.max(0,workshopPage-1);void workshopQueue()};$('workshopNext').onclick=()=>{workshopPage++;void workshopQueue()};
 let activityPage=0;
 async function activity(){try{const d=await request(api+'/activity?page='+activityPage);const root=$('activity');root.replaceChildren();if(!d.events.length)root.append(el('p','Операций пока нет.'));for(const x of d.events){const action=x.offer?.kind==='swap'?'Обмен':({issue:'Выпуск',gift:'Подарок',sale:'Продажа'})[x.action];root.append(el('p',msk(x.created_at).replace('T',' ')+' МСК · '+action+' · '+(x.instance?.item?.name||'Предмет')+(x.instance?.serial==null?'':' #'+x.instance.serial)+' · '+(x.sender?.twitch_login||'Dropso')+' → '+(x.recipient?.twitch_login||'—')+' · '+x.price_coins+' монет, комиссия '+x.fee_coins+(x.royalty?' · автор: '+((Array.isArray(x.royalty)?x.royalty[0]:x.royalty)?.author?.twitch_login||'—')+' · начислено '+(Number((Array.isArray(x.royalty)?x.royalty[0]:x.royalty)?.earned_hundredths||0)/100).toLocaleString('ru-RU')+' мон.':'')+(d.flagged?.includes(x.id)?' · ⚠ Повторные продажи между аккаунтами':'')))}$('activityPage').textContent='Страница '+(activityPage+1)+' · '+d.total;$('activityPrev').disabled=activityPage===0;$('activityNext').disabled=(activityPage+1)*50>=d.total}catch(e){$('activity').textContent=e.message}}
 $('activityPrev').onclick=()=>{activityPage=Math.max(0,activityPage-1);void activity()};$('activityNext').onclick=()=>{activityPage++;void activity()};$('activityRefresh').onclick=()=>void activity();
 let pendingAward=null;
 async function award(x){const recipient=prompt('Twitch-ник получателя награды');if(!recipient||!confirm('Выдать '+x.name+' пользователю '+recipient+' без списания монет?'))return;await run(async()=>{const key=x.id+':'+recipient.trim().toLowerCase();if(!pendingAward||pendingAward.key!==key)pendingAward={key,request:crypto.randomUUID()};await post(api+'/award',{item:x.id,recipient:recipient.trim(),request:pendingAward.request});pendingAward=null;await load();feedback('Награда выдана',true)})}
 async function owners(){try{const d=await request(api+'/items/'+ownerItem.id+'/instances?page='+ownerPage);$('ownersTitle').textContent=ownerItem.name+' · '+d.total+' экз.';$('ownersList').replaceChildren();if(!d.instances.length)$('ownersList').append(el('p','Экземпляров пока нет.'));for(const x of d.instances)$('ownersList').append(el('p',(x.serial===null?'Без номера':'#'+x.serial)+' · '+(x.rewards_users?.twitch_login||x.owner_id)+' · '+x.primary_price+' монет · '+msk(x.minted_at).replace('T',' ')+' МСК'));$('ownersPrev').disabled=ownerPage===0;$('ownersNext').disabled=(ownerPage+1)*50>=d.total;if(!$('owners').open)$('owners').showModal()}catch(e){feedback(e.message)}}
 async function run(fn){if(busy)return;busy=true;$('save').disabled=true;try{await fn()}catch(e){feedback(e.message)}finally{busy=false;$('save').disabled=false}}
 $('launch').onclick=()=>void run(async()=>{if(!confirm(salesEnabled?'Приостановить покупки, сделки и подарки?':'Открыть покупки и сделки для всех пользователей? Черновики не будут опубликованы.'))return;await post(api+'/launch',{enabled:!salesEnabled});await load();feedback(salesEnabled?'Продажи открыты':'Продажи приостановлены',true)});
 $('feeForm').onsubmit=e=>{e.preventDefault();void run(async()=>{await post(api+'/settings',{market_fee_bps:Math.round(Number($('marketFee').value)*100),limited_gift_fee:Number($('giftFee').value),swap_fee:Number($('swapFee').value)});await load();feedback('Комиссии сохранены',true)})};
 $('groupForm').onsubmit=e=>{e.preventDefault();void run(async()=>{const g=await post(api+'/groups',{name:$('groupName').value,description:$('groupDescription').value});$('groupForm').reset();await load();$('group').value=g.id;feedback('Коллекция создана',true)})};
 $('file').onchange=()=>{const file=$('file').files[0];if(!file)return;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(file);$('preview').hidden=false;$('preview').src=objectUrl};
 $('distribution').onchange=distribution;$('kind').onchange=()=>{$('limit').value=$('kind').value==='limited'?'1':'';kind()};$('edition').oninput=()=>{if($('kind').value==='limited')$('limit').max=Number($('edition').value)>0?$('edition').value:'1000000'};$('clear').onclick=()=>{if(!busy)reset()};
 $('itemForm').onsubmit=e=>{e.preventDefault();void run(async()=>{
 if($('status').value==='ready'&&!editing?.edition_locked&&!confirm('Зафиксировать тип и тираж? Публичные продажи при этом не откроются.'))return;
 const file=$('file').files[0],id=editing?.id??null,revision=editing?.revision??null;const item={group_id:$('group').value,art_id:art,name:$('name').value,description:$('description').value,rarity:$('rarity').value,kind:$('kind').value,edition_size:$('kind').value==='limited'?num('edition'):null,price_coins:$('distribution').value==='award'?1:num('price'),per_user_limit:$('kind').value==='limited'?(num('limit')??1):num('limit'),starts_at:$('starts').value+':00+03:00',status:$('status').value,resale_allowed:$('resale').checked,gift_allowed:$('gift').checked,distribution:$('distribution').value,direct_allowed:$('direct').checked,swap_allowed:$('swap').checked,purchase_gift_allowed:$('purchaseGift').checked,author_login:$('authorLogin').value.trim().toLowerCase()||null,workshop_submission_id:workshopSubmission};
 if(file){if(!['image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Выберите PNG/WebP до 5 МБ');const r=await request(api+'/art',{method:'POST',headers:{'Content-Type':file.type},body:file});item.art_id=r.id;art=r.id}if(!item.art_id)throw Error('Загрузи изображение');
 const saved=await post(api+'/items',{id,revision,item});await load();edit(saved);await workshopQueue();feedback('Предмет сохранён',true)
 })};
 $('prev').onclick=()=>void run(async()=>{page=Math.max(0,page-1);await load()});$('next').onclick=()=>void run(async()=>{page++;await load()});$('refresh').onclick=()=>void run(load);
 $('ownersClose').onclick=()=>$('owners').close();$('ownersPrev').onclick=()=>{ownerPage=Math.max(0,ownerPage-1);void owners()};$('ownersNext').onclick=()=>{ownerPage++;void owners()};
 reset();void run(load);void activity();void workshopQueue();
})();`;


