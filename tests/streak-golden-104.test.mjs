import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const read=f=>readFileSync('supabase/migrations/'+f,'utf8');
try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth;
 create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz default now(),raw_user_meta_data jsonb default '{}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to authenticated,anon;
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
 create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
 `);
 const files=readdirSync('supabase/migrations').filter(f=>/^(0001|0003|0005|0008|0009|001[0-5]|001[789])_.*sql$/.test(f)).sort();
 for(const f of files)await db.exec(read(f));
 // Install the streak functions against the real profile, ledger and reward triggers.
 const streak=read('0041_login_streak_96.sql');
 await db.exec(streak.slice(0,streak.indexOf('update storage.buckets')));
 await db.exec(read('0042_golden_spin.sql'));
 const uid=(await db.query("insert into auth.users(email,raw_user_meta_data) values('test@test.dev','{\"username\":\"tester\"}') returning id")).rows[0].id;
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
 await db.query('update profiles set login_streak=6,last_login_date=app_today()-1 where id=$1',[uid]);
 const value=async q=>(await db.query('select '+q+' v')).rows[0].v;
 await assert.rejects(()=>value('claim_daily_login()'),e=>e.code==='42702');
 await db.exec(read('0043_streak_golden_fix.sql'));
 assert.equal((await value('claim_daily_login()')).streak,7);
 assert.equal((await value('login_streak_status()')).days,7);
 assert.equal((await value('golden_spin_status()')).available,true);
 // Force the upper edge of the random range in this isolated test database.
 await db.exec("create function public.random() returns double precision language sql as $$select 0.999999::double precision$$; alter function public.spin_golden_roulette() set search_path=public,pg_catalog;");
 const prize=await value('spin_golden_roulette()');
 assert.ok(prize.slot>=0&&prize.slot<8);
 assert.equal(prize.slot,7);assert.equal(prize.points,20000);assert.equal(prize.exp,10000);
 assert.ok(prize.points>=500&&prize.exp>=1000);
 assert.equal((await value('golden_spin_status()')).available,false);
 assert.equal((await value('golden_spin_status()')).days_until,7);
 await assert.rejects(()=>value('spin_golden_roulette()'));
 assert.equal((await value('claim_daily_login()')).claimed,false);
 assert.deepEqual((await value('login_streak_status()')).milestones,[3,7]);
 console.log('Day-seven login, golden spin and repeat protection passed.');
}finally{await db.close();}
