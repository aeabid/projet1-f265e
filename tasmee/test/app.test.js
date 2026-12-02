import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { handle } from '../src/app.js';
import { TOTAL_AYAHS, ayahRef } from '../src/routes.js';
import { QUARTERS } from '../src/quran-meta.js';
import { localPool } from '../scripts/local-db.mjs';

let pool;
const env = { ADMIN_PASSWORD: 'admin-pass-123', TRIAL: '1', TRIAL_MAX_STUDENTS: '3' };
test.before(async () => {
  pool = await localPool();
});
test.after(async () => {
  await pool.end();
});

async function call(method, url, body, cookie) {
  const res = await handle(
    new Request('http://localhost' + url, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
    { pool, env }
  );
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
}
const as = (cookie) => (method, url, body) => call(method, url, body, cookie);
async function adminLogin(username, password) {
  const res = await call('POST', '/api/sup/login', { username, password });
  assert.strictEqual(res.status, 200);
  return as(res.headers.get('set-cookie').split(';')[0]);
}
async function studentLogin(username, password) {
  const res = await call('POST', '/api/tasmee/login', { username, password });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  return as(res.headers.get('set-cookie').split(';')[0]);
}

test('Qalun text: 6214 ayahs, 240 quarters, metadata consistent with the mushaf file', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../public/qalun.json', import.meta.url)));
  assert.strictEqual(data.ayahs.length, 6214);
  assert.strictEqual(TOTAL_AYAHS, 6214);
  assert.strictEqual(data.quarters.length, 240);
  assert.deepStrictEqual(data.quarters, QUARTERS);
  assert.strictEqual(data.suras.length, 114);
  assert.deepStrictEqual(ayahRef(8), { sura: 2, aya: 1, name: data.suras[1][0] });
  assert.deepStrictEqual(ayahRef(6214).sura, 114);
  // الحزب 2 يبدأ عند «أفتطمعون» (البقرة 75)
  assert.deepStrictEqual(ayahRef(QUARTERS[4]), { sura: 2, aya: 75, name: data.suras[1][0] });
});

test('matching engine: correct reading, substitution, skipped words, order, repeats, Uthmani spelling', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../public/quran.js', import.meta.url), 'utf8'), ctx);
  const Q = ctx.Quran;
  // المصفوفات تأتي من سياق vm آخر
  const plain = (x) => JSON.parse(JSON.stringify(x));
  const M = Q.build(JSON.parse(fs.readFileSync(new URL('../public/qalun.json', import.meta.url))));
  // الفاتحة كاملة مع الاستعاذة والبسملة: لا أخطاء (الرسم العثماني: العلمين، ملك…)
  let s = Q.createSession(M, ...M.range.sura(1));
  s.feed('أعوذ بالله من الشيطان الرجيم بسم الله الرحمن الرحيم الحمد لله رب العالمين الرحمن الرحيم ملك يوم الدين');
  s.feed('إياك نعبد وإياك نستعين اهدنا الصراط المستقيم صراط الذين أنعمت عليهم غير المغضوب عليهم ولا الضالين');
  assert.strictEqual(s.snapshot().done, true);
  assert.strictEqual(s.result().errors, 0);
  assert.strictEqual(s.result().ayahs_read, 7);
  // إبدال كلمة: «واحد» مكان «أحد»، ثم «يولد» ليست «يلد»
  s = Q.createSession(M, ...M.range.sura(112));
  s.feed('قل هو الله واحد الله الصمد');
  assert.deepStrictEqual(plain(s.result().mistakes.map((m) => [m.kind, m.heard])), [['wrong', 'واحد']]);
  // الطالب يعيد الآية من أولها: تُحتسب إعادة
  s.feed('الله الصمد لم يلد ولم يولد ولم يكن له كفوا أحد');
  assert.strictEqual(s.snapshot().done, true);
  assert.strictEqual(s.result().errors, 1);
  // إسقاط كلمتين
  s = Q.createSession(M, ...M.range.sura(108));
  s.feed('إنا أعطيناك الكوثر فصل وانحر إن شانئك هو الأبتر');
  assert.deepStrictEqual(plain(s.result().mistakes.map((m) => m.kind)), ['skip']);
  // تقديم وتأخير
  s = Q.createSession(M, ...M.range.sura(108));
  s.feed('إنا الكوثر أعطيناك');
  s.finish(); // آخر الكلمات تُحسم عند نهاية المقطع
  assert.deepStrictEqual(plain(s.result().mistakes.map((m) => m.kind)), ['order']);
  // الصلوة/الصلاة، يأيها/يا أيها
  const salat = M.ayahs.find((a) => a.sura === 2 && a.words.map(Q.normalize).join(' ').startsWith('الذين يومنون بالغيب')).id;
  assert.ok(M.ayahs[salat - 1].words.map(Q.normalize).includes('الصلوه'));
  s = Q.createSession(M, salat, salat);
  s.feed('الذين يؤمنون بالغيب ويقيمون الصلاة ومما رزقناهم ينفقون');
  assert.strictEqual(s.result().errors, 0);
  assert.strictEqual(s.snapshot().done, true);
  // طلب المساعدة: الكلمة تُكشف وتُسجّل خطأ، و«قرأتها صحيحة» تحيلها إلى المشرف
  s = Q.createSession(M, ...M.range.sura(112));
  s.reveal();
  assert.strictEqual(s.result().errors, 1);
  s.dispute();
  assert.strictEqual(s.result().errors, 0);
  assert.strictEqual(s.result().mistakes[0].kind, 'uncertain');
  // المتشابهات
  const all = Array.from({ length: 6214 }, (_, i) => i + 1);
  assert.ok(M.similarGroups(all).length > 100);
});

test('tasmee: supervisor registers students, opens the room; students only enter when allowed; error memory and reports', async () => {
  const admin = await adminLogin('admin', 'admin-pass-123');
  assert.strictEqual((await call('GET', '/api/tasmee/students')).status, 401);
  // مشرف عادي: يدير الطلبة، لكن لا يدير المشرفين ولا الإعدادات
  assert.strictEqual((await admin('POST', '/api/supervisors', { username: 'sup1', full_name: 'مشرف', password: 'short' })).status, 400);
  assert.strictEqual((await admin('POST', '/api/supervisors', { username: 'sup1', full_name: 'مشرف', password: 'sup-pass-123' })).status, 201);
  const sup1 = await adminLogin('sup1', 'sup-pass-123');
  assert.strictEqual((await sup1('GET', '/api/tasmee/students')).status, 200);
  assert.strictEqual((await sup1('GET', '/api/supervisors')).status, 403);
  assert.strictEqual((await sup1('PUT', '/api/tasmee/settings', { tests_weak: 3 })).status, 403);
  assert.strictEqual((await admin('PUT', '/api/tasmee/settings', { tests_weak: 5, tests_similar: 2, tests_random: 2 })).status, 200);
  // طلب يغيّر شيئًا من موقع آخر: مرفوض
  const cross = await handle(new Request('http://localhost/api/tasmee/students', { method: 'POST', headers: { origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{}' }), { pool, env });
  assert.strictEqual(cross.status, 403);

  const c = await admin('POST', '/api/tasmee/students', { full_name: 'أحمد', username: 'ahmed1', password: '1234', memorized: [112, 113, 114, 999], daily_wird: 'ربع حزب' });
  assert.strictEqual(c.status, 201, JSON.stringify(c.body));
  assert.deepStrictEqual(c.body.student.memorized, [112, 113, 114]);
  assert.strictEqual((await admin('POST', '/api/tasmee/students', { full_name: 'X', username: 'AHMED1', password: '1234' })).status, 409);
  const sid = c.body.student.id;

  assert.strictEqual((await call('POST', '/api/tasmee/login', { username: 'ahmed1', password: 'bad' })).status, 401);
  const st = await studentLogin('ahmed1', '1234');
  assert.strictEqual((await st('GET', '/api/tasmee/whoami')).body.role, 'student');
  assert.strictEqual((await admin('GET', '/api/tasmee/whoami')).body.role, 'supervisor');
  assert.strictEqual((await admin('GET', '/api/tasmee/whoami')).body.trial, true);
  // الطالب لا يصل إلى واجهة المشرف
  assert.strictEqual((await st('GET', '/api/tasmee/students')).status, 401);

  // دون موعد مفتوح: الغرفة مغلقة
  assert.strictEqual((await st('POST', '/api/tasmee/me/enter')).status, 403);
  const soon = new Date(Date.now() + 3600 * 1000).toISOString();
  const ap = await admin('POST', '/api/tasmee/appointments', { student_id: sid, starts_at: soon, duration_min: 30, weeks: 3 });
  assert.strictEqual(ap.body.ids.length, 3);
  const [a1, a2, a3] = ap.body.ids;
  assert.strictEqual((await st('POST', '/api/tasmee/me/enter')).status, 403);
  assert.strictEqual((await st('POST', '/api/tasmee/me/recitations', { from_ayah: 1, to_ayah: 7 })).status, 403);

  // المشرف يفتح الغرفة
  assert.strictEqual((await admin('PATCH', `/api/tasmee/appointments/${a1}`, { action: 'open' })).status, 200);
  const enter = await st('POST', '/api/tasmee/me/enter');
  assert.strictEqual(enter.status, 200);
  assert.deepStrictEqual(enter.body.weak, []);
  assert.deepStrictEqual(enter.body.memorized, [112, 113, 114]);

  // مقطع تسميع: 4 آيات (6199–6202) مع خطأين
  const rec = await st('POST', '/api/tasmee/me/recitations', {
    kind: 'main', from_ayah: 6199, to_ayah: 6202, duration_s: 60, ayahs_read: 4, words_total: 15, repeats: 1, repeat_map: { 6202: 1 },
    mistakes: [
      { ayah: 6199, word: 3, kind: 'wrong', expected: 'أَحَدٌ', heard: 'واحد' },
      { ayah: 6201, word: 1, kind: 'skip', expected: 'يَلِدْ' },
      { ayah: 6202, word: 0, kind: 'uncertain', expected: 'وَلَمْ' },
    ],
  });
  assert.strictEqual(rec.status, 201, JSON.stringify(rec.body));
  assert.strictEqual(rec.body.errors, 2);
  assert.strictEqual(rec.body.score, Math.round(100 * (1 - 2 / 15)));

  // الذاكرة الذكية: الخطآن محفوظان (والموضع غير المؤكّد ينتظر المشرف)
  let weak = (await st('GET', '/api/tasmee/me/mistakes')).body.weak;
  assert.strictEqual(weak.length, 2);
  let prof = (await admin('GET', `/api/tasmee/students/${sid}`)).body;
  assert.strictEqual(prof.recitations[0].needs_review, true);
  const unsure = prof.mistakes.find((m) => m.kind === 'uncertain');
  // المشرف يؤكّد أنه خطأ: يُضاف إلى الذاكرة
  assert.strictEqual((await admin('PATCH', `/api/tasmee/mistakes/${unsure.id}`, { action: 'confirm', kind: 'wrong' })).status, 200);
  prof = (await admin('GET', `/api/tasmee/students/${sid}`)).body;
  assert.strictEqual(prof.weak.length, 3);
  assert.strictEqual(prof.recitations[0].errors, 3);
  assert.strictEqual(prof.recitations[0].needs_review, false);
  // ويُلغي خطأً سجّله النظام خطأً
  const wrongOne = prof.mistakes.find((m) => m.heard === 'واحد');
  await admin('PATCH', `/api/tasmee/mistakes/${wrongOne.id}`, { action: 'dismiss' });
  prof = (await admin('GET', `/api/tasmee/students/${sid}`)).body;
  assert.strictEqual(prof.weak.length, 2);
  assert.strictEqual(prof.recitations[0].errors, 2);

  // المشرف يغلق الغرفة ويحدّد الواجب
  await admin('PATCH', `/api/tasmee/appointments/${a1}`, { action: 'close', homework: 'مراجعة سورة الإخلاص' });
  assert.strictEqual((await st('GET', '/api/tasmee/me/room')).body.open, false);
  // مقطع كان يُقرأ لحظة الغلق: يُقبل حفظه خلال 15 دقيقة، وبعدها لا
  assert.strictEqual((await st('POST', '/api/tasmee/me/recitations', { from_ayah: 1, to_ayah: 7 })).status, 201);
  await pool.query(`UPDATE quran_appointments SET closed_at = now() - interval '20 minutes' WHERE id = $1`, [a1]);
  assert.strictEqual((await st('POST', '/api/tasmee/me/recitations', { from_ayah: 1, to_ayah: 7 })).status, 403);
  let me = (await st('GET', '/api/tasmee/me')).body;
  assert.strictEqual(me.student.homework, 'مراجعة سورة الإخلاص');
  assert.strictEqual(me.stats.attended, 1);
  assert.strictEqual(me.stats.weak_active, 2);

  // الحصة الثانية: قبلها يُختبر في أخطائه (الأكثر تكرارًا أولًا)
  await admin('PATCH', `/api/tasmee/appointments/${a2}`, { action: 'open' });
  const e2 = await st('POST', '/api/tasmee/me/enter');
  assert.strictEqual(e2.body.weak.length, 2);
  const skipSpot = { ayah: 6201, word: 1 };
  const otherSpot = e2.body.weak.find((w) => w.ayah !== 6201);
  // نجاح مرتين متتاليتين = أتقنه
  for (let k = 0; k < 2; k++) {
    const r = await st('POST', '/api/tasmee/me/recitations', {
      kind: 'weak', from_ayah: 6201, to_ayah: 6202, tests: [{ kind: 'weak', ...skipSpot, passed: true }, { kind: 'weak', ayah: otherSpot.ayah, word: otherSpot.word, passed: false }],
    });
    assert.strictEqual(r.status, 201);
  }
  weak = (await st('GET', '/api/tasmee/me/mistakes')).body.weak;
  assert.strictEqual(weak.find((w) => w.ayah === 6201).status, 'mastered');
  assert.strictEqual(weak.find((w) => w.ayah === otherSpot.ayah).status, 'active');
  assert.strictEqual(weak.find((w) => w.ayah === otherSpot.ayah).retest_fail, 2);
  // يعود إلى الخطأ نفسه: يرجع إلى المراجعة
  await st('POST', '/api/tasmee/me/recitations', { kind: 'main', from_ayah: 6201, to_ayah: 6201, words_total: 4, ayahs_read: 1, mistakes: [{ ayah: 6201, word: 1, kind: 'wrong', expected: 'يَلِدْ' }] });
  weak = (await st('GET', '/api/tasmee/me/mistakes')).body.weak;
  assert.strictEqual(weak.find((w) => w.ayah === 6201).status, 'active');
  assert.strictEqual(weak.find((w) => w.ayah === 6201).count, 2);
  await st('POST', '/api/tasmee/me/leave');
  await admin('PATCH', `/api/tasmee/appointments/${a2}`, { action: 'close' });

  // الورد اليومي
  await st('PUT', '/api/tasmee/me/wird', { done: true });
  me = (await st('GET', '/api/tasmee/me')).body;
  assert.strictEqual(me.wird.done, true);

  // إلغاء موعد: السبب إجباري، وقبل أقل من 24 ساعة = «متأخر»
  assert.strictEqual((await st('POST', `/api/tasmee/me/appointments/${a3}/cancel`, {})).status, 400);
  const late = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
  const ap4 = (await admin('POST', '/api/tasmee/appointments', { student_id: sid, starts_at: late })).body.ids[0];
  const cl = await st('POST', `/api/tasmee/me/appointments/${ap4}/cancel`, { reason: 'مرض' });
  assert.strictEqual(cl.body.late, true);
  const cf = await st('POST', `/api/tasmee/me/appointments/${a3}/cancel`, { reason: 'سفر' });
  assert.strictEqual(cf.body.late, false);

  // التنبيهات: تقارير الحصص والإلغاءات
  const notices = (await admin('GET', '/api/tasmee/notices')).body.notices;
  assert.ok(notices.some((n) => n.kind === 'report'));
  assert.ok(notices.some((n) => n.kind === 'cancel_late'));
  assert.strictEqual((await admin('GET', '/api/tasmee/overview')).body.totals.unseen, notices.length);

  // الترتيب والوسام والتقرير
  const rk = (await admin('GET', '/api/tasmee/ranking?period=month')).body;
  const row = rk.ranking.find((r) => r.id === sid);
  assert.strictEqual(row.rank, 1);
  assert.strictEqual(row.cancelled_late, 1);
  assert.strictEqual((await admin('POST', '/api/tasmee/badges', { student_id: sid, kind: 'week_star', period: '2026-W49' })).status, 201);
  me = (await st('GET', '/api/tasmee/me')).body;
  assert.strictEqual(me.badges[0].kind, 'week_star');
  const rep = (await admin('GET', `/api/tasmee/report?period=month&student_id=${sid}`)).body;
  assert.strictEqual(rep.students.length, 1);
  assert.ok(rep.students[0].mistakes.length >= 2);
  assert.ok(rep.students[0].still.some((x) => x.ayah === 6201));

  // حساب موقوف: لا دخول
  await admin('PUT', `/api/tasmee/students/${sid}`, { full_name: 'أحمد', username: 'ahmed1', active: false });
  assert.strictEqual((await st('GET', '/api/tasmee/me')).status, 401);
  assert.strictEqual((await call('POST', '/api/tasmee/login', { username: 'ahmed1', password: '1234' })).status, 403);

  // النسخة التجريبية: 3 طلبة على الأقصى في هذا الاختبار
  assert.strictEqual((await admin('POST', '/api/tasmee/students', { full_name: 'ب', username: 'bbb2', password: '1234' })).status, 201);
  assert.strictEqual((await admin('POST', '/api/tasmee/students', { full_name: 'ج', username: 'ccc3', password: '1234' })).status, 201);
  const cap = await admin('POST', '/api/tasmee/students', { full_name: 'د', username: 'ddd4', password: '1234' });
  assert.strictEqual(cap.status, 403);
  assert.match(cap.body.error, /التجريبية/);
  // حماية من التخمين: بعد 8 محاولات فاشلة يُغلق الدخول مؤقتًا
  for (let k = 0; k < 8; k++) await call('POST', '/api/tasmee/login', { username: 'bbb2', password: 'xxxx' });
  assert.strictEqual((await call('POST', '/api/tasmee/login', { username: 'bbb2', password: '1234' })).status, 429);
});

test('rooms open by themselves at the scheduled time and close after it; past unattended slots become absences', async () => {
  const admin = await adminLogin('admin', 'admin-pass-123');
  const c = await admin('POST', '/api/tasmee/students', { full_name: 'آلي', username: 'auto1', password: '1234' });
  // الطالبة السابقة حُذفت؟ لا: النسخة التجريبية محدودة في هذا الملف (3 طلبة) — نحذف واحدًا إن لزم
  let sid = c.body.student?.id;
  if (!sid) {
    const list = (await admin('GET', '/api/tasmee/students')).body.students;
    await admin('DELETE', `/api/tasmee/students/${list.find((s) => s.username === 'ccc3').id}`);
    sid = (await admin('POST', '/api/tasmee/students', { full_name: 'آلي', username: 'auto1', password: '1234' })).body.student.id;
  }
  const st = await studentLogin('auto1', '1234');
  // موعد بعد ساعة: الغرفة مغلقة
  await admin('POST', '/api/tasmee/appointments', { student_id: sid, starts_at: new Date(Date.now() + 3600e3).toISOString() });
  assert.strictEqual((await st('POST', '/api/tasmee/me/enter')).status, 403);
  // موعد بعد 3 دقائق: تُفتح قبله بخمس دقائق، دون أن يفعل المشرف شيئًا
  const soon = (await admin('POST', '/api/tasmee/appointments', { student_id: sid, starts_at: new Date(Date.now() + 3 * 60e3).toISOString(), duration_min: 30 })).body.ids[0];
  assert.strictEqual((await st('GET', '/api/tasmee/me')).body.room?.id, soon);
  assert.strictEqual((await st('POST', '/api/tasmee/me/enter')).status, 200);
  assert.strictEqual((await st('POST', '/api/tasmee/me/recitations', { kind: 'main', from_ayah: 1, to_ayah: 1, words_total: 4, ayahs_read: 1 })).status, 201);
  // انتهى الوقت (نحاكيه بإرجاع الموعد ساعة إلى الوراء): تُغلق وحدها ويُحسب حضورًا
  await pool.query(`UPDATE quran_appointments SET starts_at = now() - interval '2 hours' WHERE id = $1`, [soon]);
  assert.strictEqual((await st('GET', '/api/tasmee/me/room')).body.open, false);
  const done = (await admin('GET', `/api/tasmee/students/${sid}`)).body.appointments.find((a) => a.id === soon);
  assert.strictEqual(done.status, 'done');
  // موعد مضى دون دخول: غياب آليًا
  const missed = (await admin('POST', '/api/tasmee/appointments', { student_id: sid, starts_at: new Date(Date.now() - 3 * 3600e3).toISOString(), duration_min: 30 })).body.ids[0];
  const prof = (await admin('GET', `/api/tasmee/students/${sid}`)).body;
  assert.strictEqual(prof.appointments.find((a) => a.id === missed).status, 'absent');
});

test('tajweed: the supervisor labels a tajweed mistake (with its chapter); it is kept in memory but not auto-retested by the speech engine', async () => {
  const admin = await adminLogin('admin', 'admin-pass-123');
  const sid = (await admin('GET', '/api/tasmee/students')).body.students.find((s) => s.username === 'auto1').id;
  const st = await studentLogin('auto1', '1234');
  await admin('POST', '/api/tasmee/appointments', { student_id: sid, starts_at: new Date().toISOString(), duration_min: 30 });
  assert.strictEqual((await st('POST', '/api/tasmee/me/enter')).status, 200);
  const rec = (await st('POST', '/api/tasmee/me/recitations', { kind: 'main', from_ayah: 1, to_ayah: 7, words_total: 25, ayahs_read: 7 })).body.id;
  assert.strictEqual((await admin('POST', `/api/tasmee/recitations/${rec}/mistakes`, { ayah: 99, word: 0, kind: 'tajweed', rule: 'madd' })).status, 400);
  assert.strictEqual((await admin('POST', `/api/tasmee/recitations/${rec}/mistakes`, { ayah: 2, word: 0, kind: 'tajweed' })).status, 400);
  assert.strictEqual((await admin('POST', `/api/tasmee/recitations/${rec}/mistakes`, { ayah: 2, word: 0, kind: 'tajweed', rule: 'madd', expected: 'اَ۬لرَّحْمَٰنِ', note: 'لم يمدّ' })).status, 201);
  const weak = (await st('GET', '/api/tasmee/me/mistakes')).body.weak;
  const spot = weak.find((w) => w.ayah === 2 && w.word === 0);
  assert.strictEqual(spot.kind, 'tajweed');
  assert.strictEqual(spot.rule, 'madd');
  // الاختبار القبلي الآلي لا يتضمّن أخطاء التجويد (المحرّك لا يسمع التجويد)
  assert.ok(!(await st('POST', '/api/tasmee/me/enter')).body.weak.some((w) => w.kind === 'tajweed'));
  const prof = (await admin('GET', `/api/tasmee/students/${sid}`)).body;
  assert.strictEqual(prof.recitations.find((r) => r.id === rec).errors, 1);
  assert.strictEqual(prof.mistakes.find((m) => m.rule === 'madd').heard, '(المشرف) لم يمدّ');
});
