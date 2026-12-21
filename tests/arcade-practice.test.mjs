import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
test('paid task sources, unlimited replays, fixed reward windows and free weekly scores',{timeout:30000},async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table rewards_users(id uuid primary key,banned boolean default false,twitch_login text,twitch_display_name text);create table rewards_coin_transactions(id uuid primary key default gen_random_uuid(),user_id uuid,amount int,transaction_type text,note text);grant select,insert,update on rewards_users,rewards_coin_transactions to service_role;
 `);
 await db.exec(await readFile(new URL('../supabase/migrations/20261106035441_defuse_game.sql',import.meta.url),'utf8'));
 for(const name of ['20261106234339_minesweeper_game.sql','20261107000553_minesweeper_time_limits.sql','20261107152707_minesweeper_board_and_time_settings.sql','20261108093641_night_run_arcade.sql','20261108100118_night_run_v2_movement_and_pickups.sql','20261108102254_night_run_top_ten.sql','20261105201910_games_wordly.sql','20261105203147_wordly_win_reward.sql','20261108125019_game_timed_leaderboards_and_nr_cooldown.sql','20261108131406_night_run_reserve_collisions_and_cashout.sql','20261108131909_night_run_progressive_collision_penalties.sql','20261108190625_weekly_game_tournaments_and_prizes.sql','20261108194644_night_run_pickup_speed_and_three_lives.sql'])await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));

 for(const file of ["20261106040950_defuse_shorter_timers.sql","20261106041635_defuse_eight_hour_cooldown.sql","20261120113000_game_performance_night_run_v5.sql","20261123100000_live_economy_game_rewards.sql"])await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 const clanSql=await readFile(new URL('../supabase/migrations/20261120100000_clans.sql',import.meta.url),'utf8');
 await db.exec(`create table task_hits(kind text);
 create function public.rewards_clan_record(text,text,uuid,int,timestamptz,uuid) returns void language sql as $$insert into public.task_hits values($1)$$;
 ${clanSql.slice(clanSql.indexOf('create function public.rewards_clan_capture()'),clanSql.indexOf('create trigger rewards_clan_vault'))}
 create trigger rewards_clan_records after insert on rewards_game_week_results for each row execute function rewards_clan_capture();
 create trigger rewards_clan_ms after update on rewards_ms_games for each row execute function rewards_clan_capture();
 create trigger rewards_clan_defuse after update on rewards_defuse_games for each row execute function rewards_clan_capture();
 create function rewards_most_wanted_metrics() returns bigint language sql as $$select count(*) from public.rewards_ms_games where status='won'$$;
 grant insert on task_hits to service_role;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261221123000_arcade_practice.sql',import.meta.url),'utf8'));
 const u=randomUUID(),q=async(sql,...args)=>(await db.query(sql,args)).rows[0];
 await q("insert into rewards_users(id,twitch_login) values($1,'alice')",u);
 await q("update rewards_ms_settings set mines=1 where difficulty='easy'");
 const rpc=async(sql,...args)=>(await q('select '+sql+' r',u,...args)).r;
 await db.exec(await readFile(new URL('../supabase/migrations/20261221170000_ms_performance.sql',import.meta.url),'utf8'));
 let cooldown,def,nr;
 for(let i=0;i<10;i++){
  const id=randomUUID();
  let m=await rpc("rewards_ms_start($1,$2,'easy')",id);
  assert.equal(m.game.practice,i>0);
  await q('update rewards_ms_games set mines=array[0] where id=$1',id);
  m=await rpc("rewards_ms_move($1,$2,0,'open',1,$3)",id,randomUUID());
  if(m.game.status==='playing')m=await rpc("rewards_ms_move($1,$2,1,'open',$3,$4)",id,m.game.cells.length-1,randomUUID());
  assert.equal(m.game.status,'won');cooldown??=m.cooldownUntil;assert.equal(m.cooldownUntil,cooldown);
 }
 for(let i=0;i<3;i++){
  const id=randomUUID(),puzzles=JSON.stringify(Array(3).fill({answer:'7',kind:'code'}));
  let d=await rpc("rewards_defuse_start($1,$2,'rookie',$3)",id,puzzles);
  assert.equal(d.game.practice,i>0);def??=d.game.next_available_at;assert.equal(d.game.next_available_at,def);
  for(let j=0;j<3;j++){
   await q("update rewards_defuse_games set ready_at=now()-interval '1 second' where id=$1",id);
   d=await rpc("rewards_defuse_answer($1,$2,$3,'7',$4)",id,j,randomUUID());
  }
  assert.equal(d.game.status,'won');
  const run=await rpc("rewards_nr_start_v5($1,$2,1234)",id);
  assert.equal(run.game.practice,i>0);nr??=run.nextAvailableAt;assert.equal(run.nextAvailableAt,nr);
  await q("update rewards_nr_games set collected_coins=1,coins=1,tick=10,distance=$2,status='stopped' where id=$1",id,i?40000000:400);
  await rpc("rewards_nr_settle_v3($1,$2)",id);
 }
 assert.equal(Number((await q("select rewards_most_wanted_metrics() n")).n),1);
 assert.equal(Number((await q('select count(*) n from task_hits')).n),2);
 assert.equal(Number((await q('select sum(distance)/40 n from dropso_paid_nr')).n),10);
 assert.equal(Number((await q('select count(*) n from rewards_coin_transactions')).n),3);
 await q("update rewards_ms_games set started_at=started_at-interval '60 seconds' where not practice");
 await q("update rewards_defuse_games set started_at=started_at-interval '60 seconds' where not practice");
 const ranks=(await db.query("select * from rewards_game_week_rankings(date_trunc('week',now() at time zone 'Europe/Moscow')::date)")).rows;
 assert.equal(ranks.length,3);
 for(const r of ranks)assert.equal((await q('select practice from rewards_'+({'night-run':'nr',minesweeper:'ms',defuse:'defuse'})[r.game]+'_games where id=$1',r.result_key)).practice,true);
 await db.exec(`insert into rewards_game_weeks values('2026-12-21',null);
 insert into rewards_game_week_results(week_start,game,category,rank,user_id,score,elapsed_ms,attempts,completed_at,result_key,reward)
 select '2026-12-21','night-run','overall',1,user_id,1000000,1000,0,now(),id::text,0 from rewards_nr_games where practice limit 1;`);
 assert.equal(Number((await q('select count(*) n from task_hits')).n),2);
 const before=await rpc("rewards_ms_start($1,$2,'easy')",randomUUID());
 await q("update rewards_ms_cycles set cooldown_until=now()-interval '1 second'");
 assert.equal((await rpc('rewards_ms_state($1)')).game.id,before.game.id);
 await q("update rewards_ms_games set mines=array[0] where id=$1",before.game.id);
 const late=await rpc("rewards_ms_move($1,$2,0,'open',$3,$4)",before.game.id,before.game.cells.length-1,randomUUID());
 assert.equal(late.game.status,'won');assert.equal(late.game.practice,true);
 assert.equal(Number((await q('select count(*) n from rewards_coin_transactions')).n),3);
 await q("update rewards_defuse_games set next_available_at=clock_timestamp()-interval '1 second'");
 assert.equal((await rpc("rewards_defuse_start($1,$2,'rookie',$3)",randomUUID(),'[{}, {}, {}]')).game.practice,false);
 await q("update rewards_nr_games set started_at=started_at-interval '5 hours' where not practice");
 const zero=await rpc("rewards_nr_start_v5($1,$2,1234)",randomUUID());
 assert.equal(zero.game.practice,false);
 await q("update rewards_nr_games set status='stopped',tick=10,distance=40000000 where id=$1",zero.game.id);
 await rpc("rewards_nr_settle_v3($1,$2)",zero.game.id);
 assert.equal(Number((await q('select sum(distance)/40 n from dropso_paid_nr')).n),10);
 assert.equal((await rpc("rewards_ms_start($1,$2,'easy')",randomUUID())).game.practice,false);
 }finally{await db.close()}
});


