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
  const files=readdirSync('supabase/migrations').filter(f => /^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|0020)_.*sql$/.test(f)).sort();
  for(const f of files) { try { await db.exec(readFileSync('supabase/migrations/'+f,'utf8')); } catch(e) { console.error('Migration failed:',f); throw e; } }
  const root=async (sql,args=[]) => { await db.exec('reset role'); return db.query(sql,args); };
  const user=async name => (await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',[name+'@test.dev',JSON.stringify({username:name})])).rows[0].id;
  const a=await user('alice'), b=await user('bobby'), c=await user('carol'), admin=await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  await root('update profiles set level=5 where id=$1',[a]);
  const as=async (id,sql,args=[]) => {
    await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]); await db.exec('set role authenticated');
    try { return await db.query(sql,args); } finally { await db.exec('reset role'); }
  };
  const room=(await as(a,"select create_community_room('غرفة خاصة','وصف','💬',true) id")).rows[0].id;
  await assert.rejects(as(b,'select send_message($1,\'مرحبا\')',[room]));
  await as(a,"select room_member_action($1,$2,'invite',60)",[room,b]);
  const msg=(await as(b,"select send_message($1,'مرحبا') id",[room])).rows[0].id;
  await assert.rejects(as(c,'select edit_chat_message($1,\'تعديل\')',[msg]));
  await as(b,"select edit_chat_message($1,'تعديل')",[msg]);
  await as(a,"select report_message($1,'مراجعة')",[msg]);
  assert.equal((await as(admin,'select reported_body from chat_reports where message_id=$1',[msg])).rows[0].reported_body,'تعديل');
  assert.equal((await as(b,'select save_chat_message($1) ok',[msg])).rows[0].ok,true);
  assert.equal((await as(b,'select * from saved_chat_messages($1)',[room])).rows.length,1);
  await as(b,'select room_presence_ping($1,true)',[room]);
  await as(b,'select room_typing($1)',[room]);
  assert.equal((await as(a,'select room_typing_names($1) names',[room])).rows[0].names.length,1);
  await assert.rejects(as(b,"select room_member_action($1,$2,'kick',60)",[room,a]));
  await as(a,"select room_member_action($1,$2,'kick',60)",[room,b]);
  await assert.rejects(as(b,"select send_message($1,'مرحبا')",[room]));
  assert.equal((await as(b,'select id from chat_messages where room_id=$1',[room])).rows.length,0);
  await as(a,"select set_chat_note('أهلاً')");
  await root("select ledger($1,800,'admin_adjust',null,null,null,null,null,true,false)",[a]);
  await as(a,'select subscribe_chat_premium()');
  assert.equal((await as(a,'select chat_premium_status() ok')).rows[0].ok,true);
  assert.equal((await root('select xp_balance from profiles where id=$1',[a])).rows[0].xp_balance,400);
  await assert.rejects(as(b,'select subscribe_chat_premium()'));
  const premium='00000000-0000-4000-8000-000000000005';
  await as(a,'select send_chat_sticker($1,$2)',[room,premium]);
  await assert.rejects(as(c,'select send_chat_sticker($1,$2)',[room,premium]));
  const direct=(await as(a,'select open_direct_chat($1) id',[b])).rows[0].id;
  assert.equal((await as(b,'select open_direct_chat($1) id',[a])).rows[0].id,direct);
  await as(a,"select send_message($1,'خاص')",[direct]);
  await assert.rejects(as(admin,"select send_message($1,'اختبار')",[direct]));
  assert.equal((await as(admin,'select id from chat_messages where room_id=$1',[direct])).rows.length,0);
  await as(b,'select set_chat_block($1,true)',[a]);
  await assert.rejects(as(a,"select send_message($1,'اختبار')",[direct]));
  await assert.rejects(as(a,'select open_direct_chat($1)',[b]));
  await as(b,'select set_chat_block($1,false)',[a]);
  await as(a,'select room_presence_ping($1,true)',[room]);
  assert.equal((await as(a,'select * from room_online_list($1)',[room])).rows.length,1);
  console.log('Community chat permissions, membership, premium, stickers, direct messages and presence passed.');
} finally { await db.close(); }
