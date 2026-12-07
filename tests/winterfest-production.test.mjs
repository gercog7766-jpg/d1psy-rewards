import {test} from 'node:test';
import assert from 'node:assert/strict';
import {winterfestIsPublished,winterfestStartsAt,winterfestTicketBreakdown,winterfestTicketTotal,winterfestPublicPrize} from '../src/winterfest.ts';
const zero={bonus:0,watch:0,chat:0,referral:0,wanted:0};
test('publication starts exactly at midnight Moscow, not before',()=>{
 assert.equal(winterfestStartsAt,Date.parse('2026-12-07T00:00:00+03:00'));
 assert.equal(winterfestIsPublished(winterfestStartsAt-1),false);
 assert.equal(winterfestIsPublished(winterfestStartsAt),true);
});
test('partial watch and chat thresholds do not earn tickets',()=>{
 assert.equal(winterfestTicketTotal({...zero,watch:119,chat:199}),0);
 assert.equal(winterfestTicketTotal({...zero,watch:120,chat:200}),2);
});
test('each completed threshold is credited; only confirmed ledger kopecks count toward donations',()=>{
 const progress={bonus:3,watch:361,chat:401,referral:2,wanted:1,donation:999999};
 assert.equal(winterfestTicketTotal(progress),14);
 assert.deepEqual(winterfestTicketBreakdown(progress).map(x=>[x.id,x.tickets]),[['bonus',3],['watch',3],['chat',2],['referral',4],['wanted',2]]);
 assert.equal(winterfestTicketTotal({...progress,donationKopecks:999999}),212);
 assert.equal(winterfestTicketTotal({...progress,donationKopecks:999999},false),0);
});
test('public prize strips wear and does not disclose value',()=>{
 assert.deepEqual(winterfestPublicPrize({id:'1',name:'Skin · FN',image_url:'https://example.com/a.png',price:100}),{id:'1',name:'Skin',image_url:'https://example.com/a.png'});
});
