import test from 'node:test';
import assert from 'node:assert/strict';
import {wantedDraft,wantedComplete,wantedRecipients,wantedTasks} from '../src/most-wanted.ts';

const prizeId='1a28b1e6-74ae-4d34-a78d-e7b46b3a9c01';
const contract={broadcaster:'511100980',prizeId,tasks:[{id:'chat',target:1300},{id:'watch',target:900}]};
const draft={week:'2026-12-07',revision:-1,contracts:[contract]};
test('owner can configure weekly tasks and arbitrary positive targets for up to two distinct channels',()=>{
 assert(wantedDraft.safeParse(draft).success);
 assert(wantedDraft.safeParse({...draft,contracts:[contract,{...contract,broadcaster:'2'}]}).success);
 for(const contracts of [[contract,contract],[contract,{...contract,broadcaster:'2'},{...contract,broadcaster:'3'}],[{...contract,tasks:[]}],[{...contract,tasks:[{id:'raid',target:2}]}],[{...contract,tasks:[{id:'chat',target:0}]}],[{...contract,tasks:[{id:'chat',target:1},{id:'chat',target:2}]}]])assert(!wantedDraft.safeParse({...draft,contracts}).success);
 assert(!wantedDraft.safeParse({...draft,week:'2026-12-08'}).success);
 assert(!wantedTasks.some(t=>['raid','bossWin'].includes(t.id)));
});
test('every successful participant qualifies independently; unavailable data never completes a task',()=>{
 assert.deepEqual(wantedRecipients(contract.tasks,{a:{chat:1300,watch:900},b:{chat:1400,watch:900},c:{chat:1299,watch:900},d:{chat:1300,watch:null}}),['a','b']);
 assert(!wantedComplete([],{}));
});
