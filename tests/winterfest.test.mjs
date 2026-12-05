import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {JSDOM} from 'jsdom';
import {installWinterfest,winterfestDraft,winterfestRules,winterfestPrizeNames,winterfestPartnerCards} from '../src/winterfest.ts';
import {winterfestAdminHtml,winterfestPreviewHtml,winterfestJs} from '../src/winterfest-ui.ts';

test('Winterfest draft validates ten unique catalog slots and unique partner IDs',()=>{
 const draft={revision:-1,prizes:Array(10).fill(null),partners:[{id:'123',enabled:true,pledged:1500,received:0}]};
 assert(winterfestDraft.safeParse(draft).success);assert(!winterfestDraft.safeParse({...draft,partners:[...draft.partners,...draft.partners]}).success);assert(!winterfestDraft.safeParse({...draft,prizes:Array(9).fill(null)}).success);assert(!winterfestDraft.safeParse({...draft,partners:[{...draft.partners[0],received:-1}]}).success);assert(!winterfestDraft.safeParse({...draft,published:true}).success);
 assert.deepEqual(winterfestRules.map(r=>[r.target,r.tickets]),[[1,1],[120,1],[200,1],[1,2],[1,2],[100,2]]);
});

test('Winterfest is owner-only and has no public event or award endpoint',async()=>{
 const app=express();app.use(express.json());const admin=(q,r,n)=>{if(!q.get('x-actor'))return r.sendStatus(401);r.locals.session={twitchUserId:q.get('x-actor')};n()};installWinterfest(app,{},admin,'123','https://dropso.test');
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});const base='http://127.0.0.1:'+server.address().port;
 try{for(const path of ['/admin/winterfest','/admin/winterfest/preview','/admin/winterfest.js','/api/admin/winterfest','/api/admin/winterfest/statistics']){assert.equal((await fetch(base+path)).status,401);assert.equal((await fetch(base+path,{headers:{'x-actor':'456'}})).status,403)}const preview=await fetch(base+'/admin/winterfest/preview',{headers:{'x-actor':'123'}});assert.equal(preview.status,200);assert.match(preview.headers.get('cache-control'),/no-store/);assert.match(await preview.text(),/30 ПРИЗОВ/);assert.equal((await fetch(base+'/winterfest')).status,404);assert.equal((await fetch(base+'/api/admin/winterfest/publish',{method:'POST',headers:{'x-actor':'123'}})).status,404);assert.equal((await fetch(base+'/api/admin/winterfest',{method:'POST',headers:{'x-actor':'123','Content-Type':'application/json','Origin':'https://other.test'},body:'{}'})).status,403)}finally{await new Promise(r=>server.close(r))}
});

test('preview renders 5 knife slots and 25 additional skins, does not expose partner finances',async()=>{
 const data={revision:0,prizes:Array(10).fill(null),partners:[{id:'456',enabled:true,pledged:1500,received:750}],ownerId:'123',streamers:[{id:'456',login:'private-partner',providers:['ihaq']}],catalog:[],rules:winterfestRules,names:winterfestPrizeNames};
 for(const [html,mode]of [[winterfestPreviewHtml,'preview'],[winterfestAdminHtml,'admin']]){const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest'}),w=dom.window,d=w.document;try{w.fetch=async()=>({ok:true,json:async()=>structuredClone(data)});w.eval(winterfestJs);await new Promise(r=>setTimeout(r,20));if(mode==='preview'){assert.equal(d.querySelectorAll('#wfKnives .wf-card').length,5);assert.equal(d.querySelectorAll('#wfSkins .wf-card').length,5);assert.equal(d.querySelectorAll('#wfTasks .wf-task').length,5);assert(!d.body.textContent.includes('private-partner'));assert(!d.body.textContent.includes('750'));assert([...d.querySelectorAll('button')].every(b=>b.disabled));}else{assert.equal(d.querySelectorAll('#wfPrizeEditor select').length,10);assert.match(d.getElementById('wfPartners').textContent,/private-partner/);assert.match(d.getElementById('wfTotals').textContent,/750/);assert(!d.getElementById('wfSave').disabled);assert(d.querySelector('a[href="/admin/winterfest/preview"]'))}}finally{w.close()}}
});

test('designer preview renders the four-part countdown, ticket and real exact-match catalog images only',async()=>{
 const dom=new JSDOM(winterfestPreviewHtml,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest/preview'}),w=dom.window,d=w.document;
 try{const name=winterfestPrizeNames[0],other=winterfestPrizeNames[1];w.fetch=async()=>({ok:true,json:async()=>({prizes:Array(10).fill(null),catalog:[],suggestions:[{id:'one',name,image_url:'/real.webp'},{id:'two',name:other,image_url:'/ambiguous.webp'},{id:'three',name:other,image_url:'/ambiguous2.webp'}],rules:winterfestRules,names:winterfestPrizeNames})});w.eval(winterfestJs);await new Promise(r=>setTimeout(r,20));assert.equal(d.querySelectorAll('#wfCountdown b').length,4);assert.match(d.getElementById('wfSeconds').textContent,/^\d{2}$/);assert.equal(d.querySelector('#wfKnives img').getAttribute('src'),'https://dropso.test/real.webp');assert.equal(d.querySelectorAll('#wfKnives img').length,1);assert.equal(d.querySelectorAll('#wfSkins .wf-quantity').length,5);assert.equal(d.querySelectorAll('#wfTasks .wf-task-meter').length,5);assert(d.querySelector('#winterfestPreviewDesign').textContent.includes('/admin/winterfest/art.webp'));assert(d.querySelectorAll('.wf-gold-button:disabled').length===2)}finally{w.close()}
});

test('partner cards include organizer, only approved enabled partners, sort online first, omit finances',()=>{
 const now=Date.now(),partners=[{id:'2',enabled:true,pledged:1500,received:750},{id:'3',enabled:false,pledged:1,received:1},{id:'4',enabled:true,pledged:0,received:0},{id:'5',enabled:true,pledged:0,received:0}],channels=[{id:'1',login:'owner'},{id:'2',login:'live'},{id:'3',login:'disabled'},{id:'4',login:'offline'}],users=[],live=[{broadcaster:'1',live:true,observed_at:new Date(now-400000).toISOString()},{broadcaster:'2',live:true,observed_at:new Date(now-1000).toISOString()},{broadcaster:'4',live:false,observed_at:new Date(now-1000).toISOString()}];
 const cards=winterfestPartnerCards('1',partners,channels,users,live,now);assert.deepEqual(cards.map(c=>[c.id,c.online]),[['2',true],['1',null],['4',false]]);assert(cards[1].organizer);assert(!JSON.stringify(cards).includes('pledged'));assert(!JSON.stringify(cards).includes('received'));
});

test('preview partner carousel sorts online first, links only to Twitch and displays exclusion rule',async()=>{
 const dom=new JSDOM(winterfestPreviewHtml,{runScripts:'outside-only',url:'https://dropso.test/admin/winterfest/preview'}),w=dom.window,d=w.document;
 try{w.fetch=async p=>({ok:true,json:async()=>p.endsWith('/partners')?{cards:[{login:'offline',name:'Offline',online:false,organizer:true},{login:'active',name:'Active',online:true,avatar:'https://static-cdn.jtvnw.net/test.png'},{login:'invalid/path',name:'Invalid',online:true}]}:{prizes:Array(10).fill(null),catalog:[],rules:winterfestRules,names:winterfestPrizeNames}});w.eval(winterfestJs);await new Promise(r=>setTimeout(r,25));const cards=[...d.querySelectorAll('#wfPartnerTrack .wf-partner-card')];assert.equal(cards.length,2);assert.equal(cards[0].querySelector('strong').textContent,'Active');assert.equal(cards[0].querySelector('a').href,'https://www.twitch.tv/active');assert.match(d.querySelector('.wf-eligibility').textContent,/не участвуют в розыгрыше/);assert(d.querySelector('#wfPartnerTrack').parentElement.parentElement.previousElementSibling.querySelector('#wfSkins'));assert.match(d.getElementById('winterfestPreviewDesign').textContent,/grid-auto-columns:calc\(\(100% - 40px\)\/5\)/);assert.match(d.getElementById('winterfestPreviewDesign').textContent,/grid-auto-columns:calc\(\(100% - 10px\)\/2\)/)}finally{w.close()}
});
