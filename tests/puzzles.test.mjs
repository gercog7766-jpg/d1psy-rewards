import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {initialTiles,slide,solutions,sudoku} from '../src/puzzle-rules.ts';
import {puzzleScript} from '../src/puzzle-ui.ts';
test('unique sudoku, tile chains and charged removal',()=>{
 new Function(puzzleScript);
 for(const level of [1,2,3]){
  const g=sudoku(level);
  assert.equal(solutions(g.cells),1);assert.equal(solutions(g.answer),1);
  assert.ok(g.cells.filter(Boolean).length>=[0,44,35,29][level]);
 }
 const a=initialTiles();a.cells.fill(0);a.cells.splice(0,5,2,2,4,8,2);
 const b=slide(a,'left',undefined,false);
 assert.deepEqual(b.cells.slice(0,5),[16,2,0,0,0]);assert.equal(b.score,28);
 assert.throws(()=>slide(b,'clear',0));
 assert.equal(slide({...b,energy:12},'clear',0).energy,0);
});
test('atomic milestones, no duplicate daily credits, weekly rankings, frames and clan receipts',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table rewards_users(id uuid primary key default gen_random_uuid(),twitch_user_id text,twitch_login text,twitch_display_name text,banned boolean,participation_restricted boolean);
 insert into rewards_users(twitch_user_id,twitch_login) values('42','Alice');
 create table rewards_coin_transactions(user_id uuid,amount int,transaction_type text,note text);
 create table rewards_clan_task_templates(source text primary key,label text,target int,cxp int);
 create table rewards_clan_tasks(period date,source text,label text,target int,cxp int,scaled boolean,primary key(period,source));
 create table rewards_checkers_rooms(id int);
 create table hits(source text);
 create function rewards_clan_period(timestamptz) returns date language sql as $$select current_date$$;
 create function rewards_clan_record(text,text,uuid,int,timestamptz,uuid) returns void language sql as $$insert into public.hits values($1)$$;
 grant select,update on rewards_users to service_role;grant insert,select on hits,rewards_coin_transactions to service_role;`);
 const sql=await readFile(new URL('../supabase/migrations/20261221153000_dropso_puzzles.sql',import.meta.url),'utf8');
 await db.exec("set test.clock='2026-12-22 20:00:00Z'");
 await db.exec(sql.replaceAll('clock_timestamp()', "current_setting('test.clock')::timestamptz"));
 await db.exec("set role service_role;set test.clock='2026-12-22 20:00:00Z'");
 const call=async(action,data={},kind='tiles')=>(await db.query("select dropso_puzzle_action('42',$1,$2,$3) r",[kind,action,JSON.stringify(data)])).rows[0].r;
 let g=await call('start',{board:initialTiles()});
 await assert.rejects(call('frame',{frame:4096}),/locked/);
 const move=(peak)=>({id:g.id,revision:g.revision,board:{...g.board,peak,score:peak}});
 const first=move(2048);g=await call('move',first);assert.equal(g.earned,5);
 await assert.rejects(call('move',first),/stale/);
 g=await call('move',move(4096));assert.equal(g.earned,5);
 assert.equal((await call('frame',{frame:4096})).frame,4096);
 await db.exec("set test.clock='2026-12-22 20:01:00Z'");
 g=await call('start',{id:g.id,revision:g.revision,board:initialTiles()});
 g=await call('move',move(4096));assert.equal(g.earned,0);
 assert.equal((await call('leaders'))[0].total,8192);
 await db.exec("set test.clock='2026-12-22 21:00:00Z'");
 g=await call('start',{id:g.id,revision:g.revision,board:initialTiles()});
 g=await call('move',move(2048));assert.equal(g.earned,5);
 const d=await call('start',{board:sudoku(2)},'sudoku');
 await db.exec("set test.clock='2026-12-22 21:01:00Z'");
 await call('move',{id:d.id,revision:0,board:{...d.board,done:true}},'sudoku');
 assert.equal((await call('leaders',{level:2},'sudoku'))[0].ms,60000);
 assert.equal((await db.query('select * from hits')).rows.length,4);
 assert.equal((await db.query('select sum(amount)::int n from rewards_coin_transactions')).rows[0].n,15);
 await db.exec("set test.clock='2026-12-27 21:00:00Z'");
 assert.deepEqual(await call('leaders'),[]);
 await db.exec('set role anon');await assert.rejects(call('state'),/permission denied/);
 }finally{await db.close()}
});
