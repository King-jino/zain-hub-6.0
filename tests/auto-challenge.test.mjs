import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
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
  const files=readdirSync('supabase/migrations').filter(f => /^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[015])_.*sql$/.test(f)).sort();
  for(const f of files) { const sql=readFileSync('supabase/migrations/'+f,'utf8');
    try { await db.exec(sql); } catch(e) { const p=Number(e.position || 1); console.error('Migration failed:',f,e.message,'at',p,sql.slice(Math.max(0,p-100),p+100)); throw new Error('Migration failed: '+f); } }
  const root=async (sql,args=[]) => { await db.exec('reset role'); return db.query(sql,args); };
  const user=async name => (await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',[name+'@test.dev',JSON.stringify({username:name})])).rows[0].id;
  const a=await user('alice'), b=await user('bobby'), c=await user('carol'), admin=await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  await root('update profiles set level=5 where id=$1',[a]);
  const as=async (id,sql,args=[]) => {
    await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]); await db.exec('set role authenticated');
    try { return await db.query(sql,args); } finally { await db.exec('reset role'); }
  };

  await root('delete from challenges');
  const get=async()=>(await as(a,'select get_daily_challenge() r')).rows[0].r;
  await root('delete from lessons');
  assert.equal(await get(),null);
  await root(`insert into lessons(track,title,body,task) values
    ('t','مخارج الحروف','**مخارج** الحروف تحدد وضوح النطق أثناء التسجيل. التنفس الصحيح يمنح الصوت قوة وثباتا طويلا.','x'),
    ('t','الميكروفون','اضبط المسافة المناسبة بينك وبين الميكروفون لتجنب التشويش المزعج','x')`);
  const ch=await get();
  assert.equal(ch.options.length,4); assert.equal(new Set(ch.options).size,4); assert.ok(ch.question.includes('_____'));
  assert.equal((await get()).id,ch.id);
  const right=(await root('select correct_index i from challenge_answers where challenge_id=$1',[ch.id])).rows[0].i;
  assert.equal((await as(a,'select answer_challenge($1,$2) r',[ch.id,right])).rows[0].r.correct,true);
  await assert.rejects(as(a,'select make_lesson_challenge()'));
  await root('update challenges set active_date=active_date-1');
  assert.notEqual((await get()).id,ch.id);
  console.log('auto challenge: OK', ch.question, ch.options);
} finally { await db.close(); }
