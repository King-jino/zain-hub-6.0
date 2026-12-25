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
  const files=readdirSync('supabase/migrations').filter(f=>/^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[0123]|002[789])_.*sql$/.test(f)).sort();
  for(const file of files) {try {await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));}
    catch(e){console.error(file,e.message);throw e;}}
  const root=async(sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
  const user=async name=>(await root('insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id',
    [name+'@test.dev',JSON.stringify({username:name})])).rows[0].id;
  const alice=await user('alice'),admin=await user('teacher');
  await root("update profiles set role='admin' where id=$1",[admin]);
  const as=async(id,sql,args=[])=>{
    await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role authenticated');
    try{return await db.query(sql,args);}finally{await db.exec('reset role');}
  };
  const cover=alice+'/cover.jpg';
  await root("insert into storage.objects(bucket_id,name) values('profile-covers',$1)",[cover]);
  await as(alice,'select save_profile_cover($1,8)',[cover]);
  const showcase=(await as(alice,"select get_profile_showcase('alice') as r")).rows[0].r;
  assert.equal(showcase.profile_cover_path,cover);
  assert.equal(showcase.profile_cover_blur,8);
  await assert.rejects(as(admin,'select save_profile_cover($1,8)',[cover]));
  await assert.rejects(as(alice,'select save_profile_cover($1,25)',[cover]));
  await as(alice,'select save_profile_cover(null,0)');
  const lesson=(await root("insert into lessons(track,position,title,task) values('صوت',1,'درس الصوت','تدريب') returning id")).rows[0].id;
  const hits=(await as(alice,"select community_search('الصوت') as r")).rows[0].r;
  assert.ok(hits.some(h=>h.id===lesson && h.kind==='lesson'));
  await as(alice,'select mark_lesson_view($1)',[lesson]);
  await as(alice,'select set_saved_lesson($1,true)',[lesson]);
  const overview=(await as(alice,'select learning_overview() as r')).rows[0].r;
  assert.equal(overview.last_lesson,lesson);assert.ok(overview.saved.includes(lesson));
  const activity=(await as(alice,'select personal_activity() as r')).rows[0].r;
  assert.equal(activity.days.length,7);assert.equal(activity.views,1);
  await assert.rejects(as(alice,"select save_community_event(null,'فعالية','','community',now(),null,'/')"));
  await as(admin,"select save_community_event(null,'فعالية','','community',now(),null,'/')");
  assert.equal((await as(alice,'select * from list_community_events()')).rows.length,1);
  const team=(await as(alice,"select team_create('فريق الصوت') as id")).rows[0].id;
  await assert.rejects(as(alice,"select team_create('فريق ثاني')"));
  await assert.rejects(as(admin,"select team_create('الإدارة')"));
  await root("update learning_team_members set joined_at=now()-interval '1 hour' where team_id=$1",[team]);
  await root("insert into homework(lesson_id,user_id,audio_path,status,created_at) values($1,$2,'test','accepted',now()-interval '30 minutes')",[lesson,alice]);
  const season=(await as(admin,"select season_create('منافسة الصوت',now()-interval '2 hours',now()-interval '1 minute',50) as id")).rows[0].id;
  assert.equal((await as(alice,'select season_scores($1) as r',[season])).rows[0].r[0].score,10);
  await as(admin,'select season_finalize($1)',[season]);
  await as(admin,'select season_finalize($1)',[season]);
  assert.equal((await root("select count(*)::int as n from xp_transactions where kind='team_season' and user_id=$1",[alice])).rows[0].n,1);
  await as(alice,'select team_leave()');
  assert.equal((await as(alice,'select teams_overview() as r')).rows[0].r.mine,null);
  console.log('6.0 search, learning, activity, calendar and team seasons passed');
} finally {await db.close();}
