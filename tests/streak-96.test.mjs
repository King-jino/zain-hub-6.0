import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite(),uid='00000000-0000-0000-0000-000000000001';
try{
 await db.exec(`
 create schema auth; create function auth.uid() returns uuid language sql as $$select '${uid}'::uuid$$;
 create function app_today() returns date language sql as $$select current_date$$;
 create table profiles(id uuid primary key,banned boolean default false,last_login_date date,login_streak integer);
 insert into profiles values('${uid}',false,current_date-3,14);
 create table settings(key text,value jsonb); insert into settings values('xp','{"daily_login":5}');
 create function ledger(uuid,integer,text,text,text,text,text,uuid,boolean,boolean) returns integer language sql as $$select $2$$;
 create function ledger(uuid,integer,text,text,text,text,text) returns integer language sql as $$select $2$$;
 create function check_achievements(uuid) returns void language plpgsql as $$begin end$$;
 create schema storage; create table storage.buckets(id text,allowed_mime_types text[]);
 create table chat_messages(id bigint,room_id uuid,body text,created_at timestamptz,sticker_id uuid,image_url text,deleted boolean,user_id uuid);
 create table room_members(room_id uuid,user_id uuid);
 create table notifications(user_id uuid,kind text,title text,body text,link text);
 create function room_access(uuid,uuid default auth.uid()) returns boolean language sql as $$select true$$;
 create role authenticated;
 `);
 const sql=await readFile(new URL('../supabase/migrations/0041_login_streak_96.sql',import.meta.url),'utf8');
 await db.exec(sql);
 const result=async q=>(await db.query('select '+q+' v')).rows[0].v;
 assert.equal((await result('claim_daily_login()')).streak,1);
 let s=await result('login_streak_status()');assert.equal(s.broken,14);assert.equal(s.cost,30);
 s=await result('repair_login_streak()');assert.equal(s.days,15);assert.equal(s.broken,0);
 assert.equal(s.cost,68);
 assert.equal((await result('claim_daily_login()')).claimed,false);
 console.log('Streak break, repair, repeat claim and migration passed.');
}finally{await db.close();}
