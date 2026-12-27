import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite(),u='00000000-0000-0000-0000-000000000001';
try{
 await db.exec(`
 create schema auth; create function auth.uid() returns uuid language sql as $$select '${u}'::uuid$$;
 create function app_today() returns date language sql as $$select current_date$$;
 create table profiles(id uuid primary key,banned boolean,last_login_date date,login_streak integer);
 insert into profiles values('${u}',false,current_date,6);
 create table awards(kind text,amount integer);
 create function ledger(uuid,integer,text,text,text,text,text,uuid,boolean,boolean) returns integer language plpgsql as $$
 begin insert into awards values($3,$2); return $2; end $$;
 create function add_exp(uuid,integer,text,text) returns integer language plpgsql as $$
 begin insert into awards values($3,$2); return $2; end $$;
 create role authenticated;
 `);
 await db.exec(await readFile(new URL('../supabase/migrations/0042_golden_spin.sql',import.meta.url),'utf8'));
 const value=async q=>(await db.query('select '+q+' v')).rows[0].v;
 assert.equal((await value('golden_spin_status()')).available,false);
 await db.exec('update profiles set login_streak=7');
 assert.equal((await value('golden_spin_status()')).available,true);
 const r=await value('spin_golden_roulette()');
 assert.ok(r.points>=500&&r.points<=20000&&r.exp>=1000&&r.exp<=10000);
 assert.equal((await value('golden_spin_status()')).available,false);
 await assert.rejects(()=>value('spin_golden_roulette()'));
 console.log('Golden roulette eligibility, prize bounds and repeat prevention passed.');
}finally{await db.close();}
