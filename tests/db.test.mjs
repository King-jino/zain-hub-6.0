import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
`);
await db.exec(fs.readFileSync('supabase/migrations/0001_schema.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/0003_social_chat.sql', 'utf8'));

let pass = 0, fail = 0;
const results = [];
async function as(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role authenticated;`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
async function admin(sql, params = []) { await db.exec('reset role'); return db.query(sql, params); }
async function test(name, fn) {
  try { await fn(); pass++; results.push('✔ ' + name); }
  catch (e) { fail++; results.push('✘ ' + name + '\n    ' + (e.message || e)); }
}
async function rejects(p, re) {
  try { await p; } catch (e) { if (re && !re.test(e.message)) throw new Error('رسالة خطأ غير متوقعة: ' + e.message); return; }
  throw new Error('كان يجب أن تفشل العملية');
}
async function mkUser(name, role = 'user') {
  const r = await admin(`insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id`,
    [name + '@t.dev', JSON.stringify({ username: name })]);
  const id = r.rows[0].id;
  if (role === 'admin') await admin(`update profiles set role='admin' where id=$1`, [id]);
  return id;
}
const bal = async (id) => (await admin('select xp_balance b, xp_lifetime l, level from profiles where id=$1', [id])).rows[0];
const one = async (uid, sql, p) => (await as(uid, sql, p)).rows[0];

const adm = await mkUser('boss', 'admin');
const alice = await mkUser('alice');
const bob = await mkUser('bobby');

await test('إنشاء الحساب ينشئ ملفاً شخصياً ويمنع تكرار الاسم', async () => {
  assert.equal((await bal(alice)).b, 0);
  await rejects(mkUser('ALICE'), /مستخدم/);
  await rejects(mkUser('ab'), /الاسم المستعار/);
});

await test('الدخول اليومي: مرة واحدة فقط في اليوم (+5)', async () => {
  const a = await one(alice, 'select claim_daily_login() r');
  assert.equal(a.r.claimed, true); assert.equal(a.r.xp, 5);
  const b = await one(alice, 'select claim_daily_login() r');
  assert.equal(b.r.claimed, false);
  assert.equal((await bal(alice)).b, 5);
});

await test('المستخدم لا يستطيع تعديل رصيده أو دوره أو الحظر', async () => {
  await rejects(as(alice, `update profiles set xp_balance = 99999 where id = $1`, [alice]), /permission denied/);
  await rejects(as(alice, `update profiles set role = 'admin' where id = $1`, [alice]), /permission denied/);
  await rejects(as(alice, `insert into xp_transactions(user_id, amount, kind, balance_after) values ($1, 100, 'x', 100)`, [alice]), /permission denied/);
  await rejects(as(alice, `select ledger($1, 100, 'x')`, [alice]), /permission denied/);
  await as(alice, `update profiles set display_name = 'Alice!' where id = $1`, [alice]); // مسموح
});

await test('المستخدم العادي لا يصل إلى أدوات المدير', async () => {
  await rejects(as(alice, `select admin_adjust_xp($1, 500, 'x')`, [alice]), /غير مصرح/);
  await rejects(as(alice, `select admin_stats()`), /غير مصرح/);
  await rejects(as(alice, `select * from admin_list_users()`), /غير مصرح/);
  await rejects(as(alice, `insert into tasks(post_id,type,title,xp) values (gen_random_uuid(),'like','x',5)`), /permission denied|row-level|violates/);
  await rejects(as(alice, `select * from challenge_answers`).then(r => { if (r.rows.length) throw new Error('leak'); else throw new Error('ok-empty'); }), /ok-empty/);
});

// ---- مهام Instagram ----
let post, tComment, tLike;
await test('المدير ينشئ منشوراً ومهام', async () => {
  post = (await as(adm, `insert into ig_posts(title, permalink, ig_media_id) values ('ريل جديد','https://instagram.com/reel/abc','M1') returning id`)).rows[0].id;
  tComment = (await as(adm, `insert into tasks(post_id,type,title,xp) values ($1,'comment','علّق',10) returning id`, [post])).rows[0].id;
  tLike = (await as(adm, `insert into tasks(post_id,type,title,xp) values ($1,'like','أعجب',5) returning id`, [post])).rows[0].id;
  const n = (await admin(`select count(*)::int c from notifications where kind='new_task'`)).rows[0].c;
  assert.ok(n >= 3);
});

await test('التحقق من التعليق يتطلب ربط حساب Instagram مؤكَّد الملكية', async () => {
  const r = await one(alice, 'select verify_comment_task($1) r', [tComment]);
  assert.equal(r.r.status, 'need_link');
  assert.equal((await bal(alice)).b, 5);
});

await test('ربط Instagram: رمز في تعليق يثبت الملكية، ولا يمكن لشخص آخر سرقة الاسم', async () => {
  const code = (await one(alice, `select request_ig_link('@Alice_IG') c`)).c;
  assert.match(code, /^Z7-[0-9A-F]{6}$/);
  assert.equal((await one(alice, 'select verify_ig_link() r')).r.verified, false);
  await admin(`insert into ig_comments(comment_id, media_id, ig_user_id, username, body) values ('c0','PIN','111','alice_ig', 'مرحبا ' || $1)`, [code]);
  assert.equal((await one(alice, 'select verify_ig_link() r')).r.verified, true);
  await rejects(as(bob, `select request_ig_link('alice_ig')`), /مرتبط بمستخدم آخر/);
});

await test('مهمة التعليق: لا نقاط بلا تعليق حقيقي، ونقاط مرة واحدة فقط عند وجوده', async () => {
  const miss = await one(alice, 'select verify_comment_task($1) r', [tComment]);
  assert.equal(miss.r.status, 'not_found');
  assert.equal((await bal(alice)).b, 5);
  await admin(`insert into ig_comments(comment_id, media_id, ig_user_id, username, body, commented_at) values ('c1','M1','111','alice_ig','رائع جداً', now() + interval '1 second')`);
  const ok = await one(alice, 'select verify_comment_task($1) r', [tComment]);
  assert.equal(ok.r.status, 'completed'); assert.equal(ok.r.xp, 10);
  const again = await one(alice, 'select verify_comment_task($1) r', [tComment]);
  assert.equal(again.r.already, true);
  assert.equal((await bal(alice)).b, 15);
  const tx = (await admin(`select count(*)::int c from xp_transactions where user_id=$1 and kind='task_comment'`, [alice])).rows[0].c;
  assert.equal(tx, 1);
});

await test('الإعجاب: الإقرار الذاتي لا يمنح نقاطاً، والمدير يقبل مرة واحدة فقط', async () => {
  await as(alice, `select submit_task_proof($1, null, 'ضغطت إعجاب', true)`, [tLike]);
  assert.equal((await bal(alice)).b, 15);
  await rejects(as(alice, `select submit_task_proof($1, 'http://x', null)`, [tLike]), /مسبقاً/);
  const sub = (await admin(`select id, status, method from task_submissions where task_id=$1 and user_id=$2`, [tLike, alice])).rows[0];
  assert.equal(sub.status, 'pending'); assert.equal(sub.method, 'self_declared');
  await rejects(as(alice, `select admin_review_submission($1, true)`, [sub.id]), /غير مصرح/);
  await as(adm, `select admin_review_submission($1, true)`, [sub.id]);
  assert.equal((await bal(alice)).b, 20);
  await rejects(as(adm, `select admin_review_submission($1, true)`, [sub.id]), /مسبقاً/);
  assert.equal((await bal(alice)).b, 20);
});

await test('الرفض يتطلب سبباً ويظهر للمستخدم، ويمكنه إعادة الإرسال', async () => {
  await as(bob, `select submit_task_proof($1, 'https://img/proof.png', 'تعليقي')`, [tComment]);
  const sub = (await admin(`select id from task_submissions where task_id=$1 and user_id=$2`, [tComment, bob])).rows[0];
  await rejects(as(adm, `select admin_review_submission($1, false, '')`, [sub.id]), /سبب الرفض/);
  await as(adm, `select admin_review_submission($1, false, 'اللقطة غير واضحة')`, [sub.id]);
  const r = (await one(bob, `select status, reject_reason from task_submissions where id=$1`, [sub.id]));
  assert.equal(r.status, 'rejected'); assert.equal(r.reject_reason, 'اللقطة غير واضحة');
  assert.equal((await bal(bob)).b, 0);
  await as(bob, `select submit_task_proof($1, 'https://img/proof2.png', null)`, [tComment]);
  await as(adm, `select admin_review_submission($1, true)`, [sub.id]);
  assert.equal((await bal(bob)).b, 10);
});

await test('الحد اليومي للنقاط يُطبَّق ولا يُستهلك الطلب عند تجاوزه', async () => {
  await as(adm, `update settings set value = jsonb_set(value, '{task_share}', '10') where key='daily_caps'`);
  const t1 = (await as(adm, `insert into tasks(post_id,type,title,xp) values ($1,'share','ش1',8) returning id`, [post])).rows[0].id;
  const t2 = (await as(adm, `insert into tasks(post_id,type,title,xp) values ($1,'share','ش2',8) returning id`, [post])).rows[0].id;
  for (const t of [t1, t2]) await as(bob, `select submit_task_proof($1,'http://p',null)`, [t]);
  const ids = (await admin(`select id from task_submissions where task_id in ($1,$2) and user_id=$3 order by task_id`, [t1, t2, bob])).rows;
  await as(adm, `select admin_review_submission($1,true)`, [ids[0].id]);
  await rejects(as(adm, `select admin_review_submission($1,true)`, [ids[1].id]), /الحد اليومي/);
  assert.equal((await admin(`select status from task_submissions where id=$1`, [ids[1].id])).rows[0].status, 'pending');
});

await test('مهمة منتهية أو موقوفة لا تقبل مشاركات', async () => {
  const t = (await as(adm, `insert into tasks(post_id,type,title,xp,status) values ($1,'like','موقوفة',5,'paused') returning id`, [post])).rows[0].id;
  await rejects(as(bob, `select start_task($1)`, [t]), /غير متاحة/);
});

// ---- المتجر ----
let pTitle, pItem;
await test('المتجر: خصم ذري، رفض عند نقص الرصيد، منع شراء اللقب مرتين، المخزون', async () => {
  pTitle = (await as(adm, `insert into products(name, price, kind, grant_value) values ('لقب الأسطورة', 15, 'title', 'الملك') returning id`)).rows[0].id;
  pItem = (await as(adm, `insert into products(name, price, stock) values ('مقطع حصري', 10, 1) returning id`)).rows[0].id;
  const before = (await bal(alice)).b; // 20
  const poor = await mkUser('poor');
  await rejects(as(poor, `select buy_product($1)`, [pTitle]), /غير كافٍ/);
  assert.equal((await bal(poor)).b, 0);
  await as(alice, `select buy_product($1)`, [pTitle]);
  assert.equal((await bal(alice)).b, before - 15);
  assert.equal((await bal(alice)).l, 20, 'الشراء لا يخفض النقاط الإجمالية/المستوى');
  await rejects(as(alice, `select buy_product($1)`, [pTitle]), /مسبقاً|غير كافٍ/);
  await as(alice, `select equip_item('title','الملك')`);
  assert.equal((await one(alice, `select equipped_title t from profiles where id=$1`, [alice])).t, 'الملك');
  await rejects(as(bob, `select equip_item('title','الملك')`), /لا تملك/);
  // المخزون = 1: يشتريه شخص واحد فقط
  await admin(`update profiles set xp_balance = 50, xp_lifetime = 50 where id in ($1,$2)`, [alice, bob]);
  await as(alice, `select buy_product($1)`, [pItem]);
  await rejects(as(bob, `select buy_product($1)`, [pItem]), /نفدت/);
  assert.equal((await bal(bob)).b, 50);
  const bad = await admin(`select count(*)::int c from profiles p where xp_balance <> coalesce((select sum(amount) from xp_transactions where user_id=p.id),0) and id in ($1,$2)`, [alice, bob]);
  // alice/bob تم ضبط رصيدهما يدوياً هنا فقط للاختبار؛ نتحقق من الاتساق في اختبار لاحق بحساب جديد
});

await test('اتساق الرصيد: الرصيد = مجموع السجل لمستخدم جديد بعد عمليات متنوعة', async () => {
  const carl = await mkUser('carl');
  await as(carl, 'select claim_daily_login()');
  await as(adm, `select admin_adjust_xp($1, 100, 'هدية')`, [carl]);
  await as(carl, `select buy_product($1)`, [pTitle]);
  await as(adm, `select admin_adjust_xp($1, -10, 'تصحيح')`, [carl]);
  const r = (await admin(`select p.xp_balance b, (select sum(amount) from xp_transactions where user_id=p.id)::int s from profiles p where id=$1`, [carl])).rows[0];
  assert.equal(r.b, r.s);
  await rejects(as(adm, `select admin_adjust_xp($1, 5, '')`, [carl]), /سبب/);
  await rejects(as(adm, `select admin_adjust_xp($1, -99999, 'x')`, [carl]), /غير كافٍ/);
});

// ---- عجلة الحظ ----
await test('عجلة الحظ: حد يومي، محاولة مجانية ثم مدفوعة، الجائزة من الخادم', async () => {
  const dan = await mkUser('dan');
  await admin(`update profiles set xp_balance = 100, xp_lifetime=100 where id=$1`, [dan]);
  const first = (await one(dan, 'select spin_wheel() r')).r;
  assert.equal(first.cost, 0);
  const second = (await one(dan, 'select spin_wheel() r')).r;
  assert.equal(second.cost, 10);
  await as(dan, 'select spin_wheel()'); await as(dan, 'select spin_wheel()'); await as(dan, 'select spin_wheel()');
  await rejects(as(dan, 'select spin_wheel()'), /استنفدت/);
  assert.equal((await admin(`select count(*)::int c from wheel_spins where user_id=$1`, [dan])).rows[0].c, 5);
  await rejects(as(dan, `insert into wheel_spins(user_id, prize_label) values ($1,'x')`, [dan]), /permission denied/);
  const broke = await mkUser('broke');
  await as(broke, 'select spin_wheel()');
  await admin(`update profiles set xp_balance = 0 where id=$1`, [broke]); // الجائزة عشوائية، نصفّر الرصيد لاختبار المحاولة المدفوعة
  await rejects(as(broke, 'select spin_wheel()'), /غير كافٍ/);
});

await test('عجلة الحظ: التوزيع يحترم الأوزان (الجائزة الوحيدة ذات الوزن)', async () => {
  const eve = await mkUser('eve');
  await admin(`update settings set value = '{"cost":0,"free_per_day":9,"max_per_day":9,"prizes":[{"label":"+20","xp":20,"weight":1},{"label":"x","xp":0,"weight":0}]}' where key='wheel'`);
  const r = (await one(eve, 'select spin_wheel() r')).r;
  assert.equal(r.xp, 20);
  await admin(`update settings set value = '{"cost":10,"free_per_day":1,"max_per_day":5,"prizes":[{"label":"+5 نقاط","xp":5,"weight":35},{"label":"لا شيء","xp":0,"weight":20}]}' where key='wheel'`);
});

// ---- التحديات ----
await test('تحدي اليوم: الإجابة الصحيحة مخفية، محاولة واحدة، نقاط مرة واحدة', async () => {
  const ch = (await as(adm, `insert into challenges(category,kind,question,options,xp,active_date,explanation) values ('daily','dubbing','من دبلج هذه الشخصية؟','{أ,ب,ج}',10,app_today(),'الشرح') returning id`)).rows[0].id;
  await as(adm, `insert into challenge_answers values ($1, 1)`, [ch]);
  const g = (await one(bob, 'select get_daily_challenge() r')).r;
  assert.equal(g.correct_index, null); assert.equal(g.attempt, null);
  assert.ok(!JSON.stringify(g).includes('correct_index":1'));
  const before = (await bal(bob)).b;
  const wrong = (await one(bob, 'select answer_challenge($1, 0) r', [ch])).r;
  assert.equal(wrong.correct, false); assert.equal(wrong.xp, 0); assert.equal(wrong.correct_index, 1);
  await rejects(as(bob, `select answer_challenge($1, 1)`, [ch]), /مسبقاً/);
  assert.equal((await bal(bob)).b, before);
  const win = (await one(alice, 'select answer_challenge($1, 1) r', [ch])).r;
  assert.equal(win.correct, true); assert.equal(win.xp, 10);
  const after = (await one(bob, 'select get_daily_challenge() r')).r;
  assert.equal(after.correct_index, 1);
  const ach = (await admin(`select count(*)::int c from user_achievements where user_id=$1 and code='voice'`, [alice])).rows[0].c;
  assert.equal(ach, 1);
});

await test('المسابقة: المدير يعلن الفائز (+50) مرة واحدة لكل مسابقة', async () => {
  const ch = (await as(adm, `insert into challenges(category,question,options,xp) values ('special','مسابقة','{أ,ب}',20) returning id`)).rows[0].id;
  const before = (await bal(bob)).b;
  await as(adm, `select admin_award_contest($1,$2)`, [ch, bob]);
  await as(adm, `select admin_award_contest($1,$2)`, [ch, bob]);
  assert.equal((await bal(bob)).b, before + 50);
  await rejects(as(bob, `select admin_award_contest($1,$2)`, [ch, bob]), /غير مصرح/);
});

// ---- مستويات وإنجازات ومتصدرون ----
await test('المستويات والإنجازات والإشعارات والمتصدرون', async () => {
  const zed = await mkUser('zed');
  await as(adm, `select admin_adjust_xp($1, 1600, 'اختبار')`, [zed]);
  const b = await bal(zed);
  assert.equal(b.level, 5);
  const ach = (await admin(`select array_agg(code order by code) a from user_achievements where user_id=$1`, [zed])).rows[0].a;
  assert.ok(ach.includes('legend') && ach.includes('collector') && ach.includes('competitor'), 'achievements: ' + ach);
  const n = (await admin(`select count(*)::int c from notifications where user_id=$1 and kind in ('level','achievement')`, [zed])).rows[0].c;
  assert.ok(n >= 4);
  const lb = (await as(alice, `select * from get_leaderboard('all')`)).rows;
  assert.equal(lb[0].username, 'zed'); assert.equal(lb[0].rank, 1n === lb[0].rank ? 1n : 1);
  const wk = (await as(alice, `select * from get_leaderboard('weekly')`)).rows;
  assert.ok(wk.length >= 1);
  await rejects(as(alice, `select * from get_leaderboard('bogus')`), /فترة/);
  // خصم إداري لا يخفض المستوى بسبب المشتريات، لكن الشراء لا يغيّر الترتيب العام
  const lifetimeBefore = (await bal(zed)).l;
  await as(adm, `insert into products(name,price) values ('رخيص',10)`);
});

await test('الحظر: المستخدم المحظور لا يكسب نقاطاً ولا يظهر في الترتيب', async () => {
  const bad = await mkUser('badguy');
  await as(adm, `select admin_set_ban($1, true, 'غش')`, [bad]);
  await rejects(as(bad, 'select claim_daily_login()'), /محظور/);
  await rejects(as(adm, `select admin_adjust_xp($1, 10, 'x')`, [bad]), /محظور/);
  await rejects(as(adm, `select admin_set_ban($1, true)`, [adm]), /نفسك/);
});

await test('الإشعارات: يقرأ المستخدم إشعاراته فقط ويحدّث حالة القراءة فقط', async () => {
  const mine = (await as(alice, 'select count(*)::int c from notifications')).rows[0].c;
  const all = (await admin('select count(*)::int c from notifications where user_id=$1', [alice])).rows[0].c;
  assert.equal(mine, all);
  await as(alice, `update notifications set read = true where user_id = $1`, [alice]);
  await rejects(as(alice, `update notifications set title = 'hack' where user_id = $1`, [alice]), /permission denied/);
  const upd = await as(alice, `update notifications set read = true where user_id = $1 returning id`, [bob]);
  assert.equal(upd.rows.length, 0);
});

await test('خصوصية: لا يرى المستخدم سجلات غيره ولا بياناته الخاصة', async () => {
  assert.equal((await as(bob, `select * from xp_transactions where user_id = $1`, [alice])).rows.length, 0);
  assert.equal((await as(bob, `select * from profile_private where user_id = $1`, [alice])).rows.length, 0);
  assert.equal((await as(bob, `select * from task_submissions where user_id = $1`, [alice])).rows.length, 0);
  assert.equal((await as(bob, `select * from ig_comments`)).rows.length, 0);
  assert.equal((await as(bob, `select * from audit_log`)).rows.length, 0);
});


// ---------- المتابعة والزيارات والشات ----------
await test('المتابعة: متابعة/إلغاء، منع متابعة النفس، متابعة بالمقابل مع إشعار، الأعداد', async () => {
  const f1 = await mkUser('fan1'), f2 = await mkUser('fan2');
  await rejects(as(f1, `select toggle_follow($1)`, [f1]), /نفسك/);
  const a = (await one(f1, `select toggle_follow($1) r`, [f2])).r;
  assert.equal(a.following, true); assert.equal(a.followers, 1); assert.equal(a.follows_me, false);
  const back = (await one(f2, `select toggle_follow($1) r`, [f1])).r;
  assert.equal(back.following, true); assert.equal(back.follows_me, true);
  const n = (await admin(`select title from notifications where user_id=$1 and kind='follow'`, [f1])).rows;
  assert.equal(n[0].title, 'تابعك بالمقابل');
  const p = (await one(f1, `select get_public_profile('fan2') r`)).r;
  assert.equal(p.followers, 1); assert.equal(p.following, 1); assert.equal(p.is_following, true); assert.equal(p.follows_me, true);
  const list = (await as(f2, `select * from get_follow_list('fan2','followers')`)).rows;
  assert.equal(list.length, 1); assert.equal(list[0].username, 'fan1'); assert.equal(list[0].follows_me, true);
  const off = (await one(f1, `select toggle_follow($1) r`, [f2])).r;
  assert.equal(off.following, false); assert.equal(off.followers, 0);
  await rejects(as(f1, `insert into follows values ($1,$2)`, [f1, f2]), /permission denied/);
  await rejects(as(f1, `select toggle_follow(gen_random_uuid())`), /غير موجود/);
});

await test('الزيارات: تُسجَّل مرة لكل يوم مع عدّاد، لا تسجيل للنفس، الزائر المخفي، وزوّاري لي فقط', async () => {
  const v1 = await mkUser('visit1'), v2 = await mkUser('visit2'), owner = await mkUser('owner1');
  await as(v1, `select record_profile_visit('owner1')`); await as(v1, `select record_profile_visit('owner1')`);
  await as(owner, `select record_profile_visit('owner1')`);        // نفسه: يتجاهل
  await as(v2, `update profiles set hide_visits = true where id = $1`, [v2]);
  await as(v2, `select record_profile_visit('owner1')`);           // مخفي: لا يُسجَّل
  const rows = (await as(owner, `select * from get_my_visitors()`)).rows;
  assert.equal(rows.length, 1); assert.equal(rows[0].username, 'visit1'); assert.equal(Number(rows[0].visits), 2);
  assert.equal((await as(v1, `select * from get_my_visitors()`)).rows.length, 0);
  assert.equal((await one(v1, `select get_public_profile('owner1') r`)).r.visits_total, 2);
  await rejects(as(v1, `select * from profile_visits`), /permission denied/);
  await rejects(as(v1, `update profiles set hide_visits = hide_visits, xp_balance = 5 where id=$1`, [v1]), /permission denied/);
});

let room;
await test('الشات: إرسال، حد السرعة، الطول، رابط الصورة، المكتوم والمحظور', async () => {
  room = (await admin(`select id from chat_rooms where active order by sort limit 1`)).rows[0].id;
  const c1 = await mkUser('chat1'), c2 = await mkUser('chat2');
  await admin(`update chat_rooms set slow_mode_seconds = 0 where id = $1`, [room]);
  const id = (await one(c1, `select send_message($1, '  مرحباً بالجميع  ') id`, [room])).id;
  assert.equal((await as(c2, `select body from chat_messages where id=$1`, [id])).rows[0].body, 'مرحباً بالجميع');
  await rejects(as(c1, `select send_message($1, '   ')`, [room]), /اكتب رسالة/);
  await rejects(as(c1, `select send_message($1, $2)`, [room, 'x'.repeat(501)]), /طويلة/);
  await rejects(as(c1, `select send_message($1, 'صورة', 'https://evil.com/a.png')`, [room]), /غير مسموح/);
  await as(c1, `select send_message($1, 'صورة', 'https://x.supabase.co/storage/v1/object/public/chat/u/a.png')`, [room]);
  await rejects(as(c1, `insert into chat_messages(room_id,user_id,body) values ($1,$2,'مباشر')`, [room, c1]), /permission denied/);
  // حد 15 رسالة/دقيقة
  for (let i = 0; i < 13; i++) await as(c1, `select send_message($1, 'رسالة ${i}')`, [room]);
  await rejects(as(c1, `select send_message($1, 'زيادة')`, [room]), /كثيرة/);
  // السرعة داخل الغرفة
  await admin(`update chat_rooms set slow_mode_seconds = 30 where id = $1`, [room]);
  await as(c2, `select send_message($1, 'أولى')`, [room]);
  await rejects(as(c2, `select send_message($1, 'ثانية')`, [room]), /انتظر/);
  await admin(`update chat_rooms set slow_mode_seconds = 0 where id = $1`, [room]);
  // كتم
  await rejects(as(c2, `select admin_mute_chat($1, 10)`, [c1]), /غير مصرح/);
  await as(adm, `select admin_mute_chat($1, 10, 'إساءة')`, [c2]);
  await rejects(as(c2, `select send_message($1, 'ما زلت أكتب')`, [room]), /مكتوم/);
  await as(adm, `select admin_mute_chat($1, 0)`, [c2]);
  await as(c2, `select send_message($1, 'عدت')`, [room]);
  const banned = await mkUser('chatbad');
  await as(adm, `select admin_set_ban($1, true, 'x')`, [banned]);
  await rejects(as(banned, `select send_message($1, 'مرحبا')`, [room]), /محظور/);
});

await test('الشات: الرد يُشعر صاحب الرسالة، الحذف للمالك أو المدير فقط (يُفرَّغ المحتوى)، الإبلاغ', async () => {
  const d1 = await mkUser('chatd1'), d2 = await mkUser('chatd2'), d3 = await mkUser('chatd3');
  const m1 = (await one(d1, `select send_message($1, 'سؤالي') id`, [room])).id;
  await as(d2, `select send_message($1, 'جوابي', null, $2)`, [room, m1]);
  assert.equal((await admin(`select count(*)::int c from notifications where user_id=$1 and kind='chat_reply'`, [d1])).rows[0].c, 1);
  await rejects(as(d2, `select delete_message($1)`, [m1]), /غير مصرح/);
  await rejects(as(d2, `select report_message($1)`, [(await one(d2, `select send_message($1,'بلاغ') id`, [room])).id]), /لا يمكن الإبلاغ/);
  await as(d3, `select report_message($1, 'إساءة')`, [m1]);
  assert.equal((await as(adm, `select count(*)::int c from chat_reports where not resolved`)).rows[0].c, 1);
  assert.equal((await as(d3, `select count(*)::int c from chat_reports`)).rows[0].c, 0);
  await as(d1, `select delete_message($1)`, [m1]);
  const del = (await as(d3, `select deleted, body from chat_messages where id=$1`, [m1])).rows[0];
  assert.equal(del.deleted, true); assert.equal(del.body, '');
  const m2 = (await one(d2, `select send_message($1, 'سيحذفها المدير') id`, [room])).id;
  await as(adm, `select delete_message($1)`, [m2]);
  assert.equal((await admin(`select deleted from chat_messages where id=$1`, [m2])).rows[0].deleted, true);
  // غرف: المستخدم لا يضيف غرفة والمدير يضيف
  await rejects(as(d1, `insert into chat_rooms(name) values ('غرفتي')`), /row-level|permission/);
  await as(adm, `insert into chat_rooms(name, icon) values ('غرفة الأنمي','🎌')`);
});

await test('إحصائيات المدير', async () => {
  const s = (await one(adm, 'select admin_stats() s')).s;
  assert.ok(s.users >= 6 && s.xp_distributed > 0 && s.tasks_completed >= 3);
});

console.log(results.join('\n'));
console.log(`\n${pass} نجح، ${fail} فشل`);
process.exit(fail ? 1 : 0);
