import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import {avatarHatEditorHtml,avatarHatScript,avatarHatCss,hatPlacement} from '../src/premium-avatar-hats-ui.ts';
import {composedAvatar,validAvatarHat} from '../src/premium-avatar-hats.ts';

const migration=new URL('../supabase/migrations/20261216133000_premium_avatar_hats.sql',import.meta.url);
test('Premium hat SQL gates both subscriptions, persists one choice, rejects FREE and hides expired equipment',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create table public.rewards_users(id uuid primary key,twitch_user_id text,twitch_login text,twitch_display_name text,twitch_avatar_url text,banned boolean default false,tier text,expires_at timestamptz);
   create function public.rewards_stars_gift_tier(p_user uuid) returns text language sql stable as $$
    select case when expires_at>now() then tier else 'free' end from public.rewards_users where id=p_user
   $$;
   insert into public.rewards_users values
   ('00000000-0000-4000-8000-000000000001','1','liteuser','Lite','https://static-cdn.jtvnw.net/shared.png',false,'lite',now()+interval '1 day'),
   ('00000000-0000-4000-8000-000000000002','2','plususer','Plus','https://static-cdn.jtvnw.net/shared.png',false,'plus',now()+interval '1 day'),
   ('00000000-0000-4000-8000-000000000003','3','freeuser','Free','https://static-cdn.jtvnw.net/free.png',false,'free',now()+interval '1 day');`);
  await db.exec(await readFile(migration,'utf8'));
  const rpc=async(actor,action,hat=null)=>(await db.query('select public.rewards_premium_avatar_hat($1,$2,$3) as data',[actor,action,hat])).rows[0].data;
  const render=async(login)=>(await db.query('select public.rewards_premium_avatar_render($1) as data',[login])).rows[0].data;
  assert.equal((await rpc('1','save','santa')).hat,'santa');
  assert.equal((await rpc('2','save','antlers')).hat,'antlers');
  assert.equal((await rpc('1','save','elf')).hat,'elf');
  assert.equal((await rpc('1','state')).hat,'elf');
  assert.equal((await render('liteuser')).hat,'elf');
  await assert.rejects(rpc('3','save','santa'),/premium_required/);
  await assert.rejects(rpc('2','save','bad'),/invalid_hat/);
  const hits=(await db.query("select public.rewards_premium_avatar_matches(array['https://static-cdn.jtvnw.net/shared.png'],array['liteuser','plususer']) as data")).rows[0].data;
  assert.equal(hits.length,2);assert(hits.every(x=>x.uniqueUrl===false));assert.equal(hits.find(x=>x.login==='liteuser').hat,'elf');
  await db.exec("update public.rewards_users set expires_at=now()-interval '1 second' where twitch_user_id='1'");
  assert.equal((await rpc('1','state')).hat,null);assert.equal((await render('liteuser')).hat,null);
  await assert.rejects(rpc('1','save','santa'),/premium_required/);
  const after=(await db.query("select public.rewards_premium_avatar_matches(array[]::text[],array['liteuser','plususer']) as data")).rows[0].data;
  assert.deepEqual(after.map(x=>x.login),['plususer']);
  assert.equal((await rpc('2','save',null)).hat,null);
  assert.equal((await render('plususer')).hat,null);
  const grants=(await db.query("select has_table_privilege('authenticated','public.rewards_premium_avatar_hats','INSERT') as write,has_function_privilege('anon','public.rewards_premium_avatar_hat(text,text,text)','EXECUTE') as execute")).rows[0];
  assert.deepEqual(grants,{write:false,execute:false});
 }finally{await db.close()}
});
test('Original assets are the only supported hats and SVG keeps the face and decoration separate',()=>{
 assert(['santa','antlers','elf'].every(validAvatarHat));assert(!validAvatarHat('free'));assert(!validAvatarHat('../elf'));
 const base='data:image/png;base64,AAAA',hat='data:image/webp;base64,BBBB';
 const svg=composedAvatar(base,'DU','elf',hat);assert.match(svg,/AAAA/);assert.match(svg,/BBBB/);assert.doesNotMatch(composedAvatar('','<&',null),/<&/);
 assert.doesNotMatch(composedAvatar(base,'DU',null),/BBBB/);
});
test('All hat placements fit the intended upper face and use the exact same preview geometry',()=>{
 const images={santa:[1254,1254,52,264,1210,1013],antlers:[1536,1024,108,64,1429,953],elf:[1254,1254,191,239,1192,1047]};
 for(const [name,[x,y,w,h]] of Object.entries(hatPlacement)){
  const [sw,sh,left,top,right,bottom]=images[name];
  assert(Math.abs(w/h-sw/sh)<.001,'preserve original artwork aspect ratio');
  assert(x+left*w/sw>=0&&y+top*h/sh>=0&&x+right*w/sw<=128&&y+bottom*h/sh<=128);
  if(name!=='antlers')assert(y+bottom*h/sh<=54,'brim stays above the middle of the face');
  const svg=composedAvatar('data:image/png;base64,AAAA','DU',name,'data:image/webp;base64,BBBB');
  assert(svg.includes('x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"'));
  assert(avatarHatCss.includes('[data-hat='+name+']{left:'+x/128*100+'%;top:'+y/128*100+'%;width:'+w/128*100+'%;height:'+h/128*100+'%}'));
 }
});
test('Shared client decorates avatar images and initial fallback by identity, not a shared Twitch URL, and removes expired hat',async()=>{
 const raw='https://static-cdn.jtvnw.net/shared.png';
 const html='<div class="avatar" data-avatar-login="liteuser"><img id="paid" src="'+raw+'"></div><div class="avatar" data-avatar-login="freeuser"><img id="free" src="'+raw+'"></div><img id="unknown" src="'+raw+'"><div id="fallback" class="avatar" data-avatar-login="liteuser">LI</div>'+avatarHatEditorHtml;
 const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://dropso.site/profile/customize'}),w=dom.window,d=w.document;
 let active=true,selected='santa',tick;
 const until=async(fn)=>{for(let i=0;i<100&&!fn();i++)await new Promise(r=>setTimeout(r,15));assert(fn())};
 w.setInterval=f=>{tick=f;return 1};
 w.fetch=async(path,opts)=>{
  if(path==='/api/me/avatar-hat'){if(opts?.method==='POST')selected=JSON.parse(opts.body).hat;return {ok:true,json:async()=>({tier:'lite',login:'liteuser',hat:selected,avatar:raw,name:'Lite'})}}
  if(path==='/api/avatar-hats/matches')return {ok:true,json:async()=>active&&selected?[{login:'liteuser',url:raw,hat:selected,uniqueUrl:false}]:[]};
  throw Error(path);
 };
 try{
  w.eval(avatarHatScript);
  await until(()=>d.getElementById('paid').getAttribute('src').includes('/avatar-hats/face/liteuser?hat=santa'));
  assert.equal(d.getElementById('free').getAttribute('src'),raw);assert.equal(d.getElementById('unknown').getAttribute('src'),raw);
  assert(d.querySelector('#fallback [data-ds-hat-fallback]'));assert(!d.getElementById('dsHatEditor').hidden);
  d.querySelector('button[data-hat="elf"]').click();d.querySelector('.ds-hat-save').click();
  await until(()=>d.getElementById('paid').getAttribute('src').endsWith('hat=elf'));
  active=false;tick();await until(()=>d.getElementById('paid').getAttribute('src')===raw);
  assert(!d.querySelector('#fallback [data-ds-hat-fallback]'));
 }finally{w.close()}
});
