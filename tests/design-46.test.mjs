import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz default now(),raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to authenticated,anon;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
    create publication supabase_realtime;
  `);
  const files = readdirSync('supabase/migrations').filter(f => /^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[012])_.*sql$/.test(f)).sort();
  for (const file of files) {
    try { await db.exec(readFileSync('supabase/migrations/' + file, 'utf8')); }
    catch (error) { console.error('Migration failed:', file, error.message); throw error; }
  }
  const root = async (sql, args = []) => { await db.exec('reset role'); return db.query(sql,args); };
  const user = async name => (await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',
    [name+'@test.dev',JSON.stringify({username:name})])).rows[0].id;
  const alice=await user('alice'), bob=await user('bobby'), admin=await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  const as = async (id,sql,args=[]) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role authenticated');
    try { return await db.query(sql,args); } finally { await db.exec('reset role'); }
  };
  const session='11111111-1111-4111-8111-111111111111';
  const tab='22222222-2222-4222-8222-222222222222';
  await as(alice,'select track_site_time($1)',[session]);
  await root("update site_activity_sessions set last_ping=now()-interval '20 seconds' where user_id=$1",[alice]);
  await root("update site_activity_clock set credited_at=now()-interval '20 seconds' where user_id=$1",[alice]);
  const seconds=(await as(alice,'select track_site_time($1) as n',[session])).rows[0].n;
  assert.ok(seconds>=19 && seconds<=22);
  await as(alice,'select track_site_time($1)',[tab]);
  const same=(await as(alice,'select track_site_time($1) as n',[tab])).rows[0].n;
  assert.ok(same<=seconds+1,'parallel tabs must not double count');
  await root("insert into site_activity_days values($1,app_today(),500),($2,app_today(),900)",[bob,admin]);
  const ranking=(await as(alice,"select * from v46_leaderboard('active',100)")).rows;
  assert.equal(ranking[0].user_id,bob);
  assert.ok(ranking.every(r=>r.user_id!==admin));
  assert.equal((await as(alice,"select earning_status_v46() as r")).rows[0].r.length>0,true);
  await root('select ledger($1,5000,\'admin_adjust\',null,null,null,null,null,true,false)',[alice]);
  await as(alice,'select subscribe_chat_premium()');
  const rows=(await as(alice,'select earning_status_v46() as r')).rows[0].r;
  assert.ok(rows.some(r=>r.base_cap!=null && r.cap===r.base_cap*2));
  console.log('4.6 migration, daily ranking, tab deduplication and premium limits passed');
} finally { await db.close(); }
