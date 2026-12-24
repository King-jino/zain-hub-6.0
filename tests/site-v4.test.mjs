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
  `);
  const files = readdirSync('supabase/migrations').filter(f => /^(0001|0003|0005|0008|0009|001[0-5]|001[789])_.*sql$/.test(f)).sort();
  for (const f of files) await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
  const root = async (sql,args=[]) => { await db.exec('reset role'); return db.query(sql,args); };
  const user = async name => (await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',
    [name+'@test.dev',JSON.stringify({username:name})])).rows[0].id;
  const a=await user('alice'), b=await user('bobby'), admin=await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  const as = async (id,sql,args=[]) => {
    await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role authenticated'); try { return await db.query(sql,args); } finally { await db.exec('reset role'); }
  };
  const lesson=(await root("insert into lessons(track,title,task,duration_minutes) values('مسار','درس','واجب',25) returning id")).rows[0].id;
  assert.equal(Number((await root('select count(*) n from academy_mail_deliveries')).rows[0].n),3);
  await root("update lessons set title='عنوان معدل' where id=$1",[lesson]);
  assert.equal(Number((await root('select count(*) n from academy_mail_events')).rows[0].n),1);
  const mail=(await root('select * from claim_academy_mail()')).rows;
  assert.equal(mail.length,3); assert.equal(mail[0].duration_minutes,25);
  await root('select finish_academy_mail($1,true)',[mail[0].batch_id]);
  await as(a,'select track_chat_time(true)');
  await root("update chat_activity_clock set last_ping=now()-interval '31 seconds' where user_id=$1",[a]);
  const seconds=(await as(a,'select track_chat_time(true) n')).rows[0].n; assert.ok(seconds>=30 && seconds<=40);
  await as(a,'select track_chat_time(false)');
  assert.equal((await as(a,'select track_chat_time(true) n')).rows[0].n,seconds);
  await as(a,'select mark_lesson_view($1)',[lesson]);
  const idea=(await as(a,"select submit_member_idea('suggestion','اقتراح مفيد','تفاصيل الاقتراح الجديد') id")).rows[0].id;
  await assert.rejects(as(b,'select review_member_idea($1,true,50,10,null)',[idea]));
  await as(admin,'select review_member_idea($1,true,50,10,null)',[idea]);
  await assert.rejects(as(admin,'select review_member_idea($1,true,50,10,null)',[idea]));
  await root('update profiles set login_streak=3 where id=$1',[a]);
  assert.equal(Number((await root('select count(*) n from login_streak_claims where user_id=$1',[a])).rows[0].n),1);
  await root("select ledger($1,2000,'admin_adjust',null,null,null,null,null,true,false)",[a]);
  await root("select ledger($1,-1000,'purchase',null,null,null,null,null,false,false)",[a]);
  const accounting=(await root('select xp_balance,(select sum(amount) from xp_transactions where user_id=$1) total from profiles where id=$1',[a])).rows[0];
  assert.equal(Number(accounting.xp_balance),Number(accounting.total));
  const rich=(await as(a,"select * from v3_leaderboard('rich',100)")).rows;
  const balance=(await root('select xp_balance from profiles where id=$1',[a])).rows[0].xp_balance;
  assert.equal(Number(rich.find(r=>r.user_id===a).score),balance);
  assert.ok(!rich.some(r=>r.user_id===admin));
  assert.equal((await as(a,"select claim_site_task('read_1') ok")).rows[0].ok,true);
  assert.equal((await as(a,"select claim_site_task('read_1') ok")).rows[0].ok,false);
  await assert.rejects(as(b,"select claim_site_task('read_1')"));
  await root("select ledger($1,-10,'purchase',null,null,null,null,null,false,false)",[a]);
  assert.equal((await as(a,"select claim_site_task('buy_1') ok")).rows[0].ok,true);
  const room=(await root("insert into dubbing_rooms(title,video_url,music_url) values('مقطع','https://example.com/v.mp4','https://example.com/m.mp3') returning id")).rows[0].id;
  await root('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)',
    ['homework',a+'/dub.webm',JSON.stringify({size:1024,mimetype:'audio/webm'})]);
  await as(a,'select submit_dubbing_room($1,$2,0)',[room,a+'/dub.webm']);
  const sub=(await root('select id from dubbing_submissions where room_id=$1',[room])).rows[0].id;
  await assert.rejects(as(b,'select review_dubbing_room($1,true,null)',[sub]));
  await as(admin,'select review_dubbing_room($1,true,null)',[sub]);
  assert.equal((await as(a,"select claim_site_task('dub_1') ok")).rows[0].ok,true);
  console.log('V4 site tasks, dubbing and prior feature checks passed.');
} finally { await db.close(); }
