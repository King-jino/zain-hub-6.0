import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const db=new PGlite();
const user=(n)=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
try{
 await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
  create function public._require_admin() returns void language plpgsql as $$ begin return; end $$;
  create table profiles(id uuid primary key,created_at timestamptz,level integer,banned boolean default false);
  insert into profiles values
   ('${user(1)}',now(),1,false),('${user(2)}',now()-interval '30 days',8,false),
   ('${user(3)}',now()-interval '30 days',4,false);
  set test.uid='${user(1)}';
 `);
 const sql=await readFile(new URL('../supabase/migrations/0040_guide_tours_93.sql',import.meta.url),'utf8');
 await db.exec(sql.replace(/grant execute[\s\S]*?;/i,''));
 const value=async(sql)=>(await db.query(sql)).rows[0].v;
 assert.equal(await value('select claim_guide_tour() v'),true);
 assert.equal(await value('select claim_guide_tour() v'),false);
 await db.exec('select complete_guide_tour()');
 assert.equal(await value(`select admin_launch_guide_tour(array['${user(2)}'::uuid]) v`),1);
 await db.exec(`set test.uid='${user(2)}'`);
 assert.equal(await value('select claim_guide_tour() v'),true);
 assert.equal(await value('select claim_guide_tour() v'),false);
 assert.equal(await value('select admin_launch_guide_tour(null) v'),1);
 await db.exec(`set test.uid='${user(3)}'`);
 assert.equal(await value('select claim_guide_tour() v'),true);
 assert.equal(await value('select admin_launch_guide_tour(null) v'),0);
 const catalog=await readFile(new URL('../lib/guide-recordings.ts',import.meta.url),'utf8');
 const ids=[...catalog.matchAll(/\{id:'([^']+)',title:'[^']+',key:'([^']+)'/g)];
 assert.equal(ids.length,29);
 assert.equal(new Set(ids.map(x=>x[2])).size,29);
 console.log('29 recordings and guide tour delivery flows passed.');
}finally{await db.close();}
