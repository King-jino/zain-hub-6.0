import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to authenticated,anon;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
  `);
  const files = readdirSync('supabase/migrations').filter(f => /^(0001|0003|0005|0008|0009|001[0-5]|0017)_.*sql$/.test(f)).sort();
  for (const f of files) await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
  const root = async (sql,params=[]) => { await db.exec('reset role'); return db.query(sql,params); };
  const user = async name => (await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',
    [name+'@test.dev',JSON.stringify({username:name})])).rows[0].id;
  const student = await user('student'), admin = await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  const as = async (id,sql,params=[]) => {
    await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role authenticated');
    try { return await db.query(sql,params); } finally { await db.exec('reset role'); }
  };
  const first = (await root("insert into lessons(track,position,title,task) values('مسار',1,'الأول','واجب') returning id")).rows[0].id;
  const second = (await root("insert into lessons(track,position,title,task) values('مسار',2,'الثاني','واجب') returning id")).rows[0].id;
  const academy = async () => (await as(student,'select get_academy() as r')).rows[0].r;
  assert.equal((await academy())[0].open,true);
  assert.equal((await academy())[1].open,false);
  assert.equal((await academy())[1].task,null);
  await assert.rejects(as(student,'select submit_academy_file($1,$2,$3)',[second,student+'/x.mp4','video']));
  await root('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)',
    ['academy-submissions',student+'/x.mp4',JSON.stringify({size:1024,mimetype:'video/mp4'})]);
  await as(student,'select submit_academy_file($1,$2,$3)',[first,student+'/x.mp4','video']);
  assert.equal((await academy())[1].open,false);
  const hw = (await root('select id,media_kind,storage_bucket from homework where lesson_id=$1',[first])).rows[0];
  assert.equal(hw.media_kind,'video'); assert.equal(hw.storage_bucket,'academy-submissions');
  await as(admin,'select review_homework($1,true,5,null)',[hw.id]);
  assert.equal((await academy())[1].open,true);
  await root("select add_exp($1,3,'chat',null)",[student]);
  const status = (await as(student,'select earning_status() as r')).rows[0].r;
  assert.equal(status.find(x => x.kind==='chat' && x.unit==='exp').used,3);
  assert.equal(status.find(x => x.kind==='chat' && x.unit==='exp').cap,20);
  console.log('Academy sequencing, video submission and earning limits passed.');
} finally { await db.close(); }
