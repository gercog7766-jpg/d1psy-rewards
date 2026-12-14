import {steamMinimums,steamMaximums} from './steam-minimums.js';
import type {Express,RequestHandler} from 'express';
import type {SupabaseClient} from '@supabase/supabase-js';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {steamPage} from './steam-topups-ui.js';

const currency=z.enum(['RUB','KZT','USD']);
const quote=z.object({currency,amount:z.number().positive().max(10000000)});
const withinLimits=(v:z.infer<typeof quote>)=>v.amount>=steamMinimums[v.currency]&&v.amount<=steamMaximums[v.currency];
const submit=quote.extend({login:z.string().regex(/^[A-Za-z0-9_]{2,64}$/),expected:z.number().int().positive(),request:z.string().uuid()});
const rate=z.object({currency,rub:z.number().min(.000001).max(1000000),units:z.number().min(.000001).max(1000000),fee:z.number().min(0).max(1000)});
const review=z.object({id:z.string().uuid(),status:z.enum(['sent','cancelled'])});
export function installSteamTopups(app:Express,db:SupabaseClient,user:RequestHandler,owner:string,origin:string){
 const member:RequestHandler=(q,r,next)=>{r.set('Cache-Control','private, no-store');user(q,r,next)};
 const manage:RequestHandler=(_q,r,next)=>{if(r.locals.session?.twitchUserId===owner)next();else r.sendStatus(403)};
 const write:RequestHandler=(q,r,next)=>{if(q.get('origin')===origin&&q.is('application/json')&&q.get('sec-fetch-site')!=='cross-site')next();else r.sendStatus(403)};
 const messages:Record<string,string>={above_maximum:'Сумма превышает максимум для этой валюты.',below_minimum:'Сумма ниже минимальной для этой валюты.',price_changed:'Цена изменилась. Проверь новый расчёт.',invalid_amount:'Проверь сумму.',invalid_login:'Проверь логин Steam.',insufficient_coins:'Недостаточно монет.',already_reviewed:'Заявка уже обработана.',request_conflict:'Обнови страницу и проверь историю заявок.'};
 function action<S extends z.ZodTypeAny>(schema:S,run:(v:z.infer<S>,actor:string)=>PromiseLike<{data:unknown;error:{message:string}|null}>):RequestHandler{
  return async(q,r)=>{const parsed=schema.safeParse(q.body);if(!parsed.success)return void r.status(400).json({error:'Проверь введённые данные.'});
   try{const {data,error}=await run(parsed.data,r.locals.session.twitchUserId);
    if(error){const message=messages[error.message];r.status(message?409:503).json({error:message||'Операция недоступна.'});return}
    r.json({data});
   }catch{r.status(503).json({error:'Сервис временно недоступен.'})}
  };
 }
 app.get('/steam-topup/art.webp',(_q,r)=>r.sendFile(fileURLToPath(new URL('../assets/home/steam-wallet-reference.webp',import.meta.url))));
 app.get('/steam-topup/login-example.webp',(_q,r)=>r.sendFile(fileURLToPath(new URL('../assets/home/steam-login-guide.webp',import.meta.url))));
 app.get('/steam-topup',member,(_q,r)=>r.send(steamPage(false)));
 app.get('/admin/steam-topup',manage,(_q,r)=>r.send(steamPage(true)));
 app.post('/api/steam-topup/quote',member,write,action(quote.refine(withinLimits),(v,a)=>db.rpc('rewards_steam_quote',{p_actor:a,p_currency:v.currency,p_amount:v.amount})));
 app.post('/api/steam-topup/submit',member,write,action(submit.refine(withinLimits),(v,a)=>db.rpc('rewards_steam_submit',{p_actor:a,p_currency:v.currency,p_amount:v.amount,p_login:v.login,p_request:v.request,p_expected:v.expected})));
 app.get('/api/steam-topup/history',member,async(_q,r)=>{
  const {data:me,error}=await db.from('rewards_users').select('id').eq('twitch_user_id',r.locals.session.twitchUserId).single();
  if(error||!me)return void r.sendStatus(503);
  const rows=await db.from('rewards_steam_topups').select('steam_login,currency,amount,coins,status,created_at').eq('user_id',me.id).order('created_at',{ascending:false}).limit(30);
  if(rows.error)return void r.sendStatus(503);r.json(rows.data);
 });
 app.get('/api/admin/steam-topup',manage,async(q,r)=>{
  const offset=Number(q.query.offset??0);if(!Number.isSafeInteger(offset)||offset<0)return void r.sendStatus(400);
  const status=q.query.status??'pending';if(!['sent','cancelled','pending'].includes(String(status)))return void r.sendStatus(400);
  const [rows,rates]=await Promise.all([db.from('rewards_steam_topups').select('id,steam_login,currency,amount,coins,status,created_at,rewards_users(twitch_login)').eq('status',status).order('created_at',{ascending:true}).order('id').range(offset,offset+49),db.from('rewards_steam_rates').select('*').order('currency')]);
  if(rows.error||rates.error)return void r.sendStatus(503);r.json({rows:rows.data,rates:rates.data});
 });
 app.post('/api/admin/steam-topup/rate',manage,write,action(rate,v=>db.from('rewards_steam_rates').update({rub:v.rub,units:v.units,fee:v.fee}).eq('currency',v.currency).select('currency').single()));
 app.post('/api/admin/steam-topup/review',manage,write,action(review,(v,a)=>db.rpc('rewards_steam_review',{p_actor:a,p_id:v.id,p_status:v.status})));
}
