import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDonliReader,donliMeters,normalizeDonliDonation,DonliApiError} from '../src/donli-reader.ts';
const actor='10000000-0000-4000-8000-000000000001',id='20000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',from='2026-12-09T10:00:00Z',to='2026-12-09T11:00:00Z';
const paid={id,streamerId:actor,createdAt:'2026-12-09T10:15:00.123456Z',amount:250,currency:'RUB',donorName:'viewer',status:'QUEUED',statusChangedAt:'2026-12-09T10:15:00.123456Z'};
test('Donli metres use integer kopecks, reject wrong channel/currency/outside time',()=>{
 const d=normalizeDonliDonation(paid,actor,from,to);assert.equal(d.amountKopecks,25000);assert.equal(donliMeters(d.amountKopecks),100);assert.equal(donliMeters(249),0);assert.equal(donliMeters(250),1);
 for(const x of [{...paid,streamerId:other},{...paid,currency:'USD'},{...paid,createdAt:to},{...paid,amount:0},{...paid,amount:1.234}])assert.equal(normalizeDonliDonation(x,actor,from,to),null);
 assert.throws(()=>donliMeters(-1));assert.throws(()=>donliMeters(100,0));
});
test('Donli paid history preserves exact cursor and deduplicates status updates',async()=>{
 const urls=[];const reader=createDonliReader('test-token',async(url,opts)=>{urls.push(new URL(url));assert.equal(opts.headers.Authorization,'Bearer test-token');assert.equal(opts.redirect,'error');return Response.json(urls.length===1?{content:[paid],hasNext:true,nextCursor:{at:paid.createdAt,id}}:{content:[{...paid,status:'SHOWN',statusChangedAt:'2026-12-09T10:16:00Z'}],hasNext:false,nextCursor:null})});
 const rows=await reader.history(actor,from,to);assert.equal(rows.length,1);assert.equal(rows[0].status,'SHOWN');assert.equal(urls[1].searchParams.get('lastAt'),paid.createdAt);assert.equal(urls[1].searchParams.get('lastId'),id);
});
test('Donli rate limiting does not turn a failed request into an empty successful list',async()=>{
 const reader=createDonliReader('test-token',async()=>new Response('',{status:429,headers:{'Retry-After':'60'}}));
 await assert.rejects(reader.history(actor,from,to),e=>e instanceof DonliApiError&&e.status===429&&e.retryAfter==='60');
});
