import { PGlite } from '@electric-sql/pglite';
import { readFileSync,readdirSync } from 'node:fs';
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
  const files=readdirSync('supabase/migrations').filter(f=>/^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[0123]|002[789]|003[012])_.*sql$/.test(f)).sort();
  for(const file of files) {
    try {await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));}
    catch(e){console.error(file,e.message);throw e;}
  }
  const root=async(sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
  const user=async name=>(await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',
    [name+'@test.dev',JSON.stringify({username:name})])).rows[0].id;
  const a=await user('alice'),b=await user('bobby'),admin=await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  const as=async(id,sql,args=[])=>{
    await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role authenticated');try{return await db.query(sql,args);}finally{await db.exec('reset role');}
  };
  const room='00000000-0000-4000-8000-000000000065', path=a+'/photo.png';
  await root("insert into storage.objects(bucket_id,name) values('chat-once',$1)",[path]);
  const msg=(await as(a,'select send_limited_image($1,$2,2) as id',[room,path])).rows[0].id;
  assert.equal((await as(b,'select claim_chat_image($1) as p',[msg])).rows[0].p,path);
  await as(b,'select claim_chat_image($1)',[msg]);
  await assert.rejects(as(b,'select claim_chat_image($1)',[msg]));
  await as(b,'select mark_chat_read($1,$2)',[room,msg]);
  assert.equal((await as(a,'select chat_read_markers($1) as r',[room])).rows[0].r[0].user_id,b);
  await root('update profiles set xp_balance=1000 where id=$1',[a]);
  await as(a,'select subscribe_chat_premium()');
  const sticker=(await root("insert into chat_stickers(owner_id,label,object_path) values($1,'test',$2) returning id",[a,a+'/sticker.webp'])).rows[0].id;
  const listing=(await as(a,"select list_sticker_pack('one',5,$1::uuid[]) as id",[[sticker]])).rows[0].id;
  await assert.rejects(as(b,'select send_chat_sticker($1,$2)',[room,sticker]));
  await root('update profiles set xp_balance=100 where id=$1',[b]);
  await as(b,'select buy_sticker_pack($1,5)',[listing]);
  await as(b,'select send_chat_sticker($1,$2)',[room,sticker]);
  await root("update profiles set equipped_frame='gold',cosmetic_frame='frame_01' where id=$1",[a]);
  assert.equal((await root('select equipped_frame from profiles where id=$1',[a])).rows[0].equipped_frame,null);
  await root("update profiles set equipped_frame='neon' where id=$1",[a]);
  assert.equal((await root('select cosmetic_frame from profiles where id=$1',[a])).rows[0].cosmetic_frame,null);
  await assert.rejects(as(b,"select cinema_start('youtube','abcdefghijk')"));
  await root('update profiles set level=15 where id=$1',[a]);
  const run=(await as(a,"select cinema_start('youtube','abcdefghijk') as id")).rows[0].id;
  await as(b,'select cinema_tick($1,true)',[run]);
  await root("update cinema_runs set host_seconds=120 where id=$1",[run]);
  await root('update cinema_watch set seconds=120 where run_id=$1 and user_id=$2',[run,b]);
  await as(a,'select cinema_stop($1)',[run]);
  const result=(await as(a,'select cinema_pending_results() as r')).rows[0].r[0];
  assert.equal(result.seconds,120);assert.equal(result.audience_minutes,2);assert.ok(result.points>0);
  await assert.rejects(as(b,'select set_cinema_reward_settings($1)',[{}]));
  await as(a,'select cinema_ack($1)',[run]);
  assert.deepEqual((await as(a,'select cinema_pending_results() as r')).rows[0].r,[]);
  console.log('6.5 chat, sticker market and cinema rewards passed');
} finally {await db.close();}
