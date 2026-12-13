import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';

test('retiring IRL twice preserves live and festival callbacks and closes ticket collection',async()=>{
 const db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role;create table log(kind text);create table rewards_irl_event(id boolean,enabled boolean);insert into rewards_irl_event values(true,true)");
  for(const [kind,args] of [['sample','p_at timestamptz,p_channels jsonb'],['message','p_channel text,p_actor text,p_id text,p_at timestamptz']]){
   for(const name of ['rewards_live_economy_'+kind,'rewards_irl_'+kind]){
    await db.exec('create function '+name+'('+args+") returns void language sql as $$insert into public.log values('"+name+"')$$");
   }
  }
  const original=await readFile(new URL('../scripts/sql/irl-xtemplers-admin.sql',import.meta.url),'utf8');
  await db.exec(original.slice(original.indexOf('alter function public.rewards_live_economy_sample')));
  const retire=await readFile(new URL('../supabase/migrations/20261213170000_retire_irl_control.sql',import.meta.url),'utf8');
  await db.exec(retire);await db.exec(retire);
  await db.exec("select rewards_live_economy_sample(now(),'[]');select rewards_live_economy_message('a','b','c',now())");
  assert.deepEqual((await db.query('select kind from log')).rows.map(r=>r.kind),['rewards_live_economy_sample','rewards_live_economy_message']);
  assert.equal((await db.query('select enabled from rewards_irl_event')).rows[0].enabled,false);
  assert.equal((await db.query("select has_function_privilege('service_role','rewards_irl_sample(timestamptz,jsonb)','execute') as allowed")).rows[0].allowed,false);
 }finally{await db.close()}
});
