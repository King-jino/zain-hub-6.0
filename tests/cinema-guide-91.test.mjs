import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const db=new PGlite();
try{
 await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
  create table chat_notes(user_id uuid primary key,body text,color text,audio_url text,expires_at timestamptz);
  create function publish_chat_note(p_body text,p_color text,p_audio text) returns void language plpgsql as $$
  begin
   if p_body='' and p_audio is null then delete from chat_notes where user_id=auth.uid(); return; end if;
   insert into chat_notes values(auth.uid(),p_body,p_color,p_audio,now()+interval '24 hours')
    on conflict(user_id) do update set body=excluded.body;
  end $$;
  create table cinema_runs(id uuid primary key,host_id uuid,host_seconds integer);
  create table cinema_watch(run_id uuid,user_id uuid,seconds integer);
  create table cinema_reward_config(singleton boolean,host_points_min integer,host_exp_min integer,
   audience_points_min integer,audience_exp_min integer,viewer_points_min integer,viewer_exp_min integer,max_points integer,max_exp integer);
  insert into cinema_reward_config values(true,2,1,1,1,3,2,100,100);
  set test.uid='00000000-0000-0000-0000-000000000001';
 `);
 const sql=await readFile(new URL('../supabase/migrations/0039_cinema_notes_guide_91.sql',import.meta.url),'utf8');
 await db.exec(sql.replace(/^grant execute .*;$/gm,''));
 await db.exec(`select publish_chat_note_v91('مرحبا','blue',null,'bubble',6);`);
 const note=(await db.query('select shape,extract(epoch from expires_at-now())/3600 as hours from chat_notes')).rows[0];
 assert.equal(note.shape,'bubble');assert.ok(Math.abs(Number(note.hours)-6)<.01);
 await db.exec(`insert into cinema_runs values('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000001',125);
  insert into cinema_watch values('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002',120);`);
 const preview=()=>db.query("select cinema_reward_preview('00000000-0000-0000-0000-000000000010') as p");
 assert.equal((await preview()).rows[0].p.points,6);
 await db.exec("set test.uid='00000000-0000-0000-0000-000000000002'");
 const viewer=(await preview()).rows[0].p;assert.equal(viewer.points,6);assert.equal(viewer.exp,4);
 console.log('Cinema preview and note persistence passed.');
}finally{await db.close();}
