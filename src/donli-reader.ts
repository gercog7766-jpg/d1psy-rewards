// Read-only Donli API adapter. Does not grant tickets or mutate user wallets.
import {z} from 'zod';
const base='https://donli.gg/api/integrations';
const profileSchema=z.object({id:z.string().uuid(),nickname:z.string().min(1).max(200),donationPageUrl:z.string().url()});
const donationSchema=z.object({id:z.string().uuid(),streamerId:z.string().uuid(),createdAt:z.string().datetime({offset:true}),amount:z.number().positive().max(10000000),currency:z.string().length(3),donorName:z.string().max(500).nullable(),status:z.string().max(64),statusChangedAt:z.string().datetime({offset:true})});
const pageSchema=z.object({content:z.array(donationSchema).max(50),hasNext:z.boolean(),nextCursor:z.object({at:z.string().datetime({offset:true}),id:z.string().uuid()}).nullable().optional()});
export type DonliDonation=z.infer<typeof donationSchema>;
export class DonliApiError extends Error{constructor(public readonly status:number,public readonly retryAfter:string|null=null){super('donli_api_'+status)}}
export function normalizeDonliDonation(raw:unknown,streamerId:string,from:string,to?:string){
 const p=donationSchema.safeParse(raw);if(!p.success)return null;const d=p.data,stamp=Date.parse(d.createdAt);
 if(d.streamerId!==streamerId||d.currency!=='RUB'||stamp<Date.parse(from)||(to&&stamp>=Date.parse(to)))return null;
 const kopecks=Math.round(d.amount*100);if(!Number.isSafeInteger(kopecks)||kopecks<=0||Math.abs(d.amount*100-kopecks)>0.00001)return null;
 return {id:d.id,streamerId:d.streamerId,createdAt:d.createdAt,amountKopecks:kopecks,donorName:d.donorName,status:d.status,statusChangedAt:d.statusChangedAt};
}
export function donliMeters(amountKopecks:number,meterKopecks=250){
 if(!Number.isSafeInteger(amountKopecks)||amountKopecks<0||!Number.isSafeInteger(meterKopecks)||meterKopecks<=0)throw Error('invalid_meter_amount');
 return Math.floor(amountKopecks/meterKopecks);
}
export function createDonliReader(token:string,fetcher:typeof fetch=fetch){
 if(!token||token.length>4096||/[\r\n]/.test(token))throw Error('invalid_donli_token');
 async function request(path:string,method='GET'){
  const r=await fetcher(base+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new DonliApiError(r.status,r.headers.get('Retry-After'));return r.json();
 }
 return {
  async profile(){return profileSchema.parse(await request('/profiles/me'))},
  async realtimeToken(){return z.object({token:z.string().min(1).max(16384)}).parse(await request('/realtime-tokens','POST')).token},
  // Catch-up after reconnect. Preserve the exact cursor string (including microseconds).
  async history(streamerId:string,from:string,to?:string){
   const seen=new Map<string,ReturnType<typeof normalizeDonliDonation>>();let cursor:{at:string;id:string}|null=null;const cursors=new Set<string>();
   if(!Number.isFinite(Date.parse(from))||(to&&(!Number.isFinite(Date.parse(to))||Date.parse(to)<=Date.parse(from))))throw Error('invalid_donli_period');
   for(let i=0;i<1000;i++){
    const q=new URLSearchParams({size:'50',from});if(to)q.set('to',to);if(cursor){q.set('lastAt',cursor.at);q.set('lastId',cursor.id)}
    const page=pageSchema.parse(await request('/donations?'+q));
    for(const raw of page.content){const d=normalizeDonliDonation(raw,streamerId,from,to);if(d){const prev=seen.get(d.id);if(!prev||d.statusChangedAt>prev.statusChangedAt)seen.set(d.id,d)}}
    if(!page.hasNext)return [...seen.values()].filter((x):x is NonNullable<typeof x>=>x!==null);
    if(!page.nextCursor)throw Error('missing_donli_cursor');cursor=page.nextCursor;const key=cursor.at+'/'+cursor.id;if(cursors.has(key))throw Error('repeated_donli_cursor');cursors.add(key);
   }
   throw Error('donli_history_limit');
  }
 };
}
