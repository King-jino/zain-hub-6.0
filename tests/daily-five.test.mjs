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
  const files=readdirSync('supabase/migrations').filter(f => /^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[0156])_.*sql$/.test(f)).sort();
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

  await root('delete from lessons');
  const words=['التنفس','الميكروفون','النطق','الإيقاع','المشاعر','التزامن','الصوت','الحنجرة','الوقفات','النبرة','الأداء','التسجيل'];
  await root(`insert into lessons(track,title,body,task) values('t','درس',$1,'x')`,[words.map((w,i)=>`تدريب ${w} يمنح المؤدي قدرة واضحة رقم${i}`).join('. ')]);
  const state=async id=>(await as(id,'select daily_run_state() r')).rows[0].r;
  const bal=async()=>(await root('select xp_balance n from profiles where id=$1',[a])).rows[0].n;
  const play=async id=>{ await as(id,'select start_daily_run()'); const seen=[];
    for(let i=0;i<5;i++){ const q=(await state(id)).question; seen.push(q.text);
      const c=(await root('select correct c from daily_run_questions where run_id=$1 and idx=$2',[q.run,i])).rows[0].c;
      if(i===4) assert.equal(await bal(),before);
      await as(id,'select answer_daily_run($1,$2,$3)',[q.run,i,c]);
      await assert.rejects(as(id,'select answer_daily_run($1,$2,$3)',[q.run,i,c])); }
    return seen; };
  let before=await bal(); const first=await play(a);
  assert.equal(await bal(),before+50);
  before=await bal(); const second=await play(a);
  assert.equal(await bal(),before);
  assert.notDeepEqual(first,second);
  assert.equal((await state(a)).ranking.length,1);
  await assert.rejects(as(a,'select * from daily_run_questions'));
  await root('update daily_runs set day=day-1'); await state(a);
  assert.equal(await bal(),before+100); await state(a); assert.equal(await bal(),before+100);
  console.log('daily five: OK');
} finally { await db.close(); }
