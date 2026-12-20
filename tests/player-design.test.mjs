import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {playerDesign} from '../src/player-design.ts';

test('player styling preserves live account actions and ignores unrelated routes',()=>{
 const html='<html><head></head><body><a href="/account?view=profile" class="ds-header-avatar">A</a><form method="post" action="/logout" id="dropsoLogout"><button type="submit">Выход</button></form><div class="trade-row"><input id="trade" type="url"><button id="saveBtn">OK</button></div><script>saveBtn.onclick=save</script></body></html>';
 for(const path of ['/admin','/battle-pass/season-2','/login'])assert.equal(playerDesign(html,path),html);
 const styled=playerDesign(html,'/account');
 assert.equal(playerDesign(styled,'/account'),styled);
 const doc=new JSDOM(styled).window.document;
 assert.equal(doc.querySelectorAll('#dropsoLogout').length,1);
 assert.ok(doc.querySelector('details form[method=post][action="/logout"] button[type=submit]'));
 assert.ok(doc.querySelector('details #trade[type=url] + #saveBtn'));
 assert.equal(doc.querySelector('script').textContent,'saveBtn.onclick=save');
});
