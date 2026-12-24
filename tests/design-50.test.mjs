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
  const files=readdirSync('supabase/migrations').filter(f=>/^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[0123])_.*sql$/.test(f)).sort();
  for(const f of files) {try {await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));}catch(e){console.error(f,e.message);throw e;}}
  const root=async(sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
  const user=async n=>(await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',[n+'@test.dev',JSON.stringify({username:n})])).rows[0].id;
  const student=await user('student'), other=await user('another'), admin=await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  const as=async(id,sql,args=[])=>{
    await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');
    try{return await db.query(sql,args);}finally{await db.exec('reset role');}
  };
  await as(student,'select save_profile_bio($1)',['أحب التعلم']);
  assert.equal((await as(other,"select get_profile_showcase('student') as p")).rows[0].p.bio,'أحب التعلم');
  await assert.rejects(as(student,'select save_profile_bio($1)',['x'.repeat(161)]));
  const lesson=(await root("insert into lessons(track,position,title,task) values('course',1,'lesson','task') returning id")).rows[0].id;
  const next=(await root("insert into lessons(track,position,title,task) values('course',2,'next','task') returning id")).rows[0].id;
  const paths=[1,2,3,4,5].map(n=>student+'/'+n+'.webm');
  for(const p of paths) await root('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)',
    ['academy-submissions',p,JSON.stringify({size:1024,mimetype:'audio/webm'})]);
  const submit=(id,l,p,k)=>as(id,'select submit_academy_files($1,$2::text[],$3::text[],$4)',[l,p,k,'note']);
  await assert.rejects(submit(student,lesson,paths,Array(5).fill('audio')));
  await assert.rejects(submit(other,lesson,[paths[0]],['audio']));
  await assert.rejects(submit(student,next,[paths[0]],['audio']));
  await submit(student,lesson,paths.slice(0,4),Array(4).fill('audio'));
  const hw=(await root('select id from homework where lesson_id=$1 and user_id=$2',[lesson,student])).rows[0].id;
  assert.equal((await as(student,'select * from homework_media where homework_id=$1',[hw])).rows.length,4);
  assert.equal((await as(other,'select * from homework_media where homework_id=$1',[hw])).rows.length,0);
  await as(admin,'select review_homework($1,true,5,null)',[hw]);
  assert.equal((await as(student,'select get_academy() as r')).rows[0].r.find(l=>l.id===next).open,true);
  await assert.rejects(as(student,"insert into ui_sound_assets(kind,path) values('click','x.mp3')"));
  await as(admin,"insert into ui_sound_assets(kind,path) values('click','click/x.mp3')");
  assert.equal((await as(student,'select * from ui_sound_assets')).rows.length,1);
  console.log('5.0 profiles, four clips, permissions, sequencing and sound settings passed');
} finally {await db.close();}
