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
  const files=readdirSync('supabase/migrations').filter(f => /^(0001|0003|000[56]|0008|0009|001[0-5]|001[789]|002[01])_.*sql$/.test(f)).sort();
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

  await root("select ledger($1,5000,'admin_adjust',null,null,null,null,null,true,false)",[a]);
  await as(a,'select subscribe_chat_premium()');
  assert.equal((await as(a,'select claim_daily_login() r')).rows[0].r.xp,10);
  const before=(await root('select xp_balance,exp from profiles where id=$1',[a])).rows[0];
  await root("select ledger($1,10,'homework',null,null,null,'test-reward',null,true,false)",[a]);
  await root("select add_exp($1,7,'homework','test-exp')",[a]);
  const after=(await root('select xp_balance,exp from profiles where id=$1',[a])).rows[0];
  assert.equal(after.xp_balance-before.xp_balance,20);
  assert.ok(after.exp-before.exp>=14);
  assert.equal((await as(a,'select premium_price(100) p')).rows[0].p,85);
  assert.equal((await as(b,'select premium_price(100) p')).rows[0].p,100);
  const product=(await root("insert into products(name,price) values('منتج',100) returning id")).rows[0].id;
  const balance=(await root('select xp_balance from profiles where id=$1',[a])).rows[0].xp_balance;
  await assert.rejects(as(a,'select buy_product_quote($1,100)',[product]));
  assert.equal((await as(a,'select buy_product_quote($1,85) r',[product])).rows[0].r.price,85);
  assert.equal((await root('select xp_balance from profiles where id=$1',[a])).rows[0].xp_balance,balance-85);
  const bubble=(await root("select * from chat_bubble_catalog where code='s01'")).rows[0];
  await as(a,'select buy_chat_bubble($1,$2)',[bubble.code,bubble.price]);
  await as(a,'select equip_chat_bubble($1)',[bubble.code]);
  await assert.rejects(as(b,'select buy_chat_bubble($1,$2)',[bubble.code,bubble.price]));
  await assert.rejects(as(b,'select admin_price_chat_bubble($1,1,true)',[bubble.code]));
  await as(b,'select set_direct_preference(false)');
  await assert.rejects(as(a,'select open_direct_chat($1)',[b]));
  const direct=(await as(admin,'select open_direct_chat($1) id',[b])).rows[0].id;
  await as(admin,"select send_message($1,'مرحبا')",[direct]);
  await as(a,"select publish_chat_note('نوت','gold',null)");
  await as(a,"select publish_chat_note('','blue',$1)",['https://example.com/storage/v1/object/public/chat/'+a+'/'+crypto.randomUUID()+'.webm']);
  await root('update profiles set level=5 where id=$1',[a]);
  const room=(await as(a,"select create_community_room('غرفة','وصف','💬',false) id")).rows[0].id;
  await assert.rejects(as(b,"select send_message($1,'@الكل مرحبا')",[room]));
  const message=(await as(a,"select send_message($1,'@الكل مرحبا') id",[room])).rows[0].id;
  const dest=(await as(a,'select open_direct_chat($1) id',[c])).rows[0].id;
  await as(a,'select forward_chat_message($1,$2)',[message,dest]);
  await as(a,'select hide_chat_message($1)',[message]);
  assert.equal((await as(a,'select message_id from chat_hidden_messages')).rows.length,1);
  await assert.rejects(as(a,'select admin_bulk_award($1,true,10,10,\'سبب\',$2)',[[a],crypto.randomUUID()]));
  const req=crypto.randomUUID();
  assert.equal((await as(admin,"select admin_bulk_award($1,false,10,5,'سبب',$2) n",[[b],req])).rows[0].n,1);
  assert.equal((await as(admin,"select admin_bulk_award($1,false,10,5,'سبب',$2) n",[[b],req])).rows[0].n,0);
  await root("update settings set value=jsonb_build_object('free_per_day',1,'max_per_day',1,'cost',10,'prizes',jsonb_build_array(jsonb_build_object('label','جائزة','xp',5,'weight',1))) where key='wheel'");
  const spin=(await as(a,'select spin_wheel() r')).rows[0].r;
  assert.equal(spin.xp,10);
  const spin2=(await as(a,'select spin_wheel() r')).rows[0].r;
  assert.equal(spin2.cost,0);
  await assert.rejects(as(a,'select spin_wheel()'));
  console.log('4.5 premium rewards, discounts, privacy, bubbles, bulk awards and golden wheel passed.');
} finally { await db.close(); }
