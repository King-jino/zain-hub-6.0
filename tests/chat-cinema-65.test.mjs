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
  const files=readdirSync('supabase/migrations').filter(f=>/^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[0123]|002[789]|003[01234])_.*sql$/.test(f)).sort();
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
  const c=await user('carol');
  await root('update profiles set xp_balance=100 where id=$1',[c]);
  const limited=(await root("insert into chat_stickers(owner_id,label,object_path) values($1,'limited',$2) returning id",[a,a+'/limited.webp'])).rows[0].id;
  const offer=(await as(a,"select list_sticker_pack_v71('limited',5,$1::uuid[],2) as id",[[limited]])).rows[0].id;
  assert.equal((await as(a,'select can_use_sticker($1) as ok',[limited])).rows[0].ok,false);
  await assert.rejects(as(a,"select list_sticker_pack_v71('again',5,$1::uuid[],2)",[[limited]]));
  await assert.rejects(as(c,'select send_chat_sticker($1,$2)',[room,limited]));
  await as(b,'select buy_sticker_pack($1,5)',[offer]);
  await as(c,'select buy_sticker_pack($1,5)',[offer]);
  await assert.rejects(as(c,'select buy_sticker_pack($1,5)',[offer]));
  assert.equal((await root('select stock_sold from sticker_listings where id=$1',[offer])).rows[0].stock_sold,2);
  await assert.rejects(as(a,"select list_sticker_pack_v71('invalid',5,$1::uuid[],100)",[[limited]]));
  const shapedPath=a+'/circle.webp';
  await root("insert into storage.objects(bucket_id,name) values('stickers',$1)",[shapedPath]);
  const shaped=(await as(a,"select create_shaped_sticker('circle',$1,'circle',7) as id",[shapedPath])).rows[0].id;
  assert.equal((await root('select shape from chat_stickers where id=$1',[shaped])).rows[0].shape,'circle');
  const shapedListing=(await root('select listing_id from sticker_listing_items where sticker_id=$1',[shaped])).rows[0].listing_id;
  await as(b,'select buy_sticker_pack($1,7)',[shapedListing]);
  const pack=(await as(b,"select save_personal_sticker_pack(null,'my pack',$1::uuid[]) as id",[[sticker,shaped]])).rows[0].id;
  const collections=(await as(b,'select my_sticker_collections() as r')).rows[0].r;
  assert.equal(collections.find(p=>p.id==='personal:'+pack).items.length,2);
  await assert.rejects(as(a,"select save_personal_sticker_pack($1,'other',$2::uuid[])",[pack,[sticker]]));
  await as(b,'select delete_personal_sticker_pack($1)',[pack]);
  await root("update profiles set equipped_frame='gold',cosmetic_frame='frame_01' where id=$1",[a]);
  assert.equal((await root('select equipped_frame from profiles where id=$1',[a])).rows[0].equipped_frame,null);
  await root("update profiles set equipped_frame='neon' where id=$1",[a]);
  assert.equal((await root('select cosmetic_frame from profiles where id=$1',[a])).rows[0].cosmetic_frame,null);
  await assert.rejects(as(b,"select cinema_start('youtube','abcdefghijk')"));
  await root('update profiles set level=15 where id=$1',[a]);
  const run=(await as(a,"select cinema_start('youtube','abcdefghijk') as id")).rows[0].id;
  await as(b,'select cinema_tick($1,true)',[run]);
  assert.equal((await as(b,'select cinema_live_status() as live')).rows[0].live,true);
  const notice=await root("select body from notifications where user_id=$1 and link='/cinema' and kind='cinema_live'",[b]);
  assert.ok(notice.rows.some(n=>n.body.includes('alice')));
  await as(a,'select cinema_tick($1,true)',[run]);
  await as(b,'select cinema_tick($1,true)',[run]);
  const live=(await as(b,'select cinema_state() as r')).rows[0].r;
  assert.ok(live.viewers.some(v=>v.id===a));
  assert.ok(live.viewers.some(v=>v.id===b));
  await root('update chat_rooms set slow_mode_seconds=0 where id=$1',[room]);
  await as(b,'select send_message($1,$2,null,null)',[room,'مرحبا @alice']);
  assert.ok((await root("select 1 from notifications where user_id=$1 and link='/cinema' and kind='chat_mention'",[a])).rows.length);
  await as(a,'select send_message($1,$2,null,null)',[room,'أهلاً @الكل']);
  assert.ok((await root("select 1 from notifications where user_id=$1 and link='/cinema' and kind='chat_mention'",[b])).rows.length);
  await as(b,'select cinema_leave($1)',[run]);
  assert.ok(!(await as(a,'select cinema_state() as r')).rows[0].r.viewers.some(v=>v.id===b));
  await root("update cinema_runs set host_seconds=120 where id=$1",[run]);
  await root('update cinema_watch set seconds=120 where run_id=$1 and user_id=$2',[run,b]);
  await as(a,'select cinema_stop($1)',[run]);
  const result=(await as(a,'select cinema_pending_results() as r')).rows[0].r[0];
  assert.equal(result.seconds,120);assert.equal(result.audience_minutes,2);assert.ok(result.points>0);
  await assert.rejects(as(b,'select set_cinema_reward_settings($1)',[{}]));
  await as(a,'select cinema_ack($1)',[run]);
  assert.deepEqual((await as(a,'select cinema_pending_results() as r')).rows[0].r,[]);
  assert.equal((await as(b,'select cinema_live_status() as live')).rows[0].live,false);
  await root('update profiles set level=15 where id=$1',[a]);
  const second=(await as(a,"select cinema_start('youtube','abcdefghijk') as id")).rows[0].id;
  await as(a,'select cinema_tick($1,true)',[second]);
  await as(a,'select cinema_leave($1)',[second]);
  assert.equal((await as(b,'select cinema_live_status() as live')).rows[0].live,false);
  console.log('7.1 sticker stock, cinema presence and mentions passed');
} finally {await db.close();}
