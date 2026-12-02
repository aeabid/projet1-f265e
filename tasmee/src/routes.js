// ---------- 📖 المسمّع الذكي — مركز الصالحين ----------
// غرفة تسميع بالذكاء الاصطناعي (رواية قالون عن نافع):
// - المشرف يسجّل الطلبة مسبقًا، يحدّد لكل طالب موعدًا، ويفتح الغرفة له ويغلقها بعد حصته.
// - الطالب لا يدخل إلا بحسابه وفي موعد فتحه المشرف؛ يُسجَّل دخوله وخروجه ومدة بقائه.
// - الاستماع والمقارنة بالنص المعتمد يجريان في متصفّح الطالب، والخادم يحفظ النتائج ويبني عليها:
//   الذاكرة الذكية للأخطاء (تُعاد قبل كل حصة حتى يتقنها)، التقارير، الترتيب والأوسمة.
import { SURA_AYAHS, SURA_NAMES } from './quran-meta.js';
import { hashPassword, verifyPassword } from './security.js';
import { newSession, sessionAccount, dropSession, guardLogin, COOKIES } from './app.js';

export const TOTAL_AYAHS = SURA_AYAHS.reduce((a, b) => a + b, 0);
// رقم أول آية في كل سورة (1 = الفاتحة 1)
const SURA_START = SURA_AYAHS.reduce((acc, n, i) => (acc.push(i ? acc[i - 1] + SURA_AYAHS[i - 1] : 1), acc), []);
export const ayahRef = (id) => {
  let s = SURA_START.length - 1;
  while (s > 0 && SURA_START[s] > id) s--;
  return { sura: s + 1, aya: id - SURA_START[s] + 1, name: SURA_NAMES[s] };
};
export const refLabel = (id) => {
  const r = ayahRef(id);
  return `${r.name} ${r.aya}`;
};
const rangeLabel = (a, b) => {
  const x = ayahRef(a);
  const y = ayahRef(b);
  return x.sura === y.sura ? `${x.name} ${x.aya}–${y.aya}` : `${x.name} ${x.aya} ← ${y.name} ${y.aya}`;
};

export const MISTAKE_KINDS = {
  wrong: 'كلمة خاطئة',
  skip: 'إسقاط',
  added: 'زيادة',
  order: 'تقديم وتأخير',
  repeat: 'تكرار',
  tajweed: 'تجويد / أداء',
  uncertain: 'لم يجزم به النظام',
};
const RECITATION_KINDS = ['main', 'weak', 'similar', 'random'];
const KIND_LABEL = { main: 'تسميع', weak: 'اختبار الأخطاء السابقة', similar: 'اختبار المتشابهات', random: 'اختبار عشوائي' };
// بعد كم مرّة يُنبَّه المشرف إلى خطأ متكرّر
const REPEAT_ALERT = 3;
// نجاحان متتاليان في إعادة الاختبار = أتقن الموضع
const MASTER_STREAK = 2;

// الأسبوع ISO (مثال 2026-W49) ليوم ما
export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
// بداية الأسبوع ISO ونهايته
function weekRange(week) {
  const m = /^(\d{4})-W(\d{2})$/.exec(week || '');
  if (!m) return null;
  const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4));
  const start = new Date(jan4);
  start.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (Number(m[2]) - 1) * 7);
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 7);
  return [start.toISOString(), end.toISOString()];
}
function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) return null;
  const [y, m] = month.split('-').map(Number);
  return [new Date(Date.UTC(y, m - 1, 1)).toISOString(), new Date(Date.UTC(y, m, 1)).toISOString()];
}

export function registerTasmee({ route, one, all, pool, HttpError, text, cfg, audio, waitUntil, env = {} }) {
  // اليوم حسب توقيت المركز (تونس)
  const localDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone }).format(d);
  const bad = (m) => new HttpError(400, m);
  const int = (v, name, min, max) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} غير صالح`);
    return n;
  };
  const ayahId = (v, name = 'رقم الآية') => int(v, name, 1, TOTAL_AYAHS);
  const getSetting = async () => ({
    save_audio: false,
    audio_days: 30,
    supervisor_phone: '',
    supervisor_email: '',
    center_name: cfg.centerName,
    tests_weak: 5,
    tests_similar: 2,
    tests_random: 2,
    asr_engine: 'browser',
    ...((await one(`SELECT value FROM settings WHERE key = 'tasmee'`))?.value || {}),
  });

  // الطالب صاحب الجلسة (كوكي منفصل عن حسابات فيد)
  async function studentOf(request) {
    const id = await sessionAccount(pool, request, 'student');
    if (!id) throw new HttpError(401, 'يجب تسجيل الدخول');
    const s = await one('SELECT * FROM quran_students WHERE id = $1', [id]);
    if (!s) throw new HttpError(401, 'يجب تسجيل الدخول');
    if (!s.active) throw new HttpError(403, 'حسابك موقوف. اتّصل بإدارة المركز.');
    if (!s.last_seen || Date.now() - new Date(s.last_seen).getTime() > 300000) {
      await pool.query('UPDATE quran_students SET last_seen = now() WHERE id = $1', [s.id]);
    }
    return s;
  }
  const publicStudent = (s) => {
    const { password_hash, ...rest } = s;
    return rest;
  };
  // الموعد المفتوح الآن لهذا الطالب (الغرفة مفتوحة)
  const openAppointment = (studentId) =>
    one(`SELECT * FROM quran_appointments WHERE student_id = $1 AND status = 'open' ORDER BY opened_at DESC LIMIT 1`, [studentId]);
  // ⏰ الغرفة تُفتح وحدها في الموعد الذي حدّده الأستاذ (قبله بـ 5 دقائق) وتُغلق وحدها بانتهاء مدّته (بعدها بـ 10 دقائق).
  // ما فتحه المشرف يدويًا (opened_by) يبقى مفتوحًا حتى يغلقه. موعد مضى دون دخول = غياب.
  const OPEN_EARLY = "interval '5 minutes'";
  const CLOSE_GRACE = "interval '10 minutes'";
  async function settle() {
    await pool.query(
      `UPDATE quran_appointments SET status = 'open', opened_at = COALESCE(opened_at, now()), opened_by = NULL, closed_at = NULL
       WHERE status = 'scheduled' AND now() >= starts_at - ${OPEN_EARLY} AND now() < starts_at + make_interval(mins => duration_min)`
    );
    await pool.query(
      `UPDATE quran_appointments SET status = CASE WHEN entered_at IS NULL THEN 'absent' ELSE 'done' END, closed_at = now(),
         left_at = CASE WHEN entered_at IS NOT NULL THEN COALESCE(left_at, now()) END
       WHERE status = 'open' AND opened_by IS NULL AND now() >= starts_at + make_interval(mins => duration_min) + ${CLOSE_GRACE}`
    );
    await pool.query(
      `UPDATE quran_appointments SET status = 'absent', closed_at = now()
       WHERE status = 'scheduled' AND now() >= starts_at + make_interval(mins => duration_min)`
    );
  }
  // حفظ مقطع انتهى وقته أثناء القراءة: نقبله إن أُغلقت الغرفة منذ أقل من 15 دقيقة
  const roomForSaving = async (studentId) =>
    (await openAppointment(studentId)) ||
    one(
      `SELECT * FROM quran_appointments WHERE student_id = $1 AND status = 'done' AND entered_at IS NOT NULL AND closed_at > now() - interval '15 minutes'
       ORDER BY closed_at DESC LIMIT 1`,
      [studentId]
    );
  const notice = (studentId, kind, title, body = null) =>
    pool.query('INSERT INTO quran_notices (student_id, kind, title, body) VALUES ($1, $2, $3, $4)', [studentId, kind, title, body]);

  const memorizedAyahs = (list) => (Array.isArray(list) ? list : []).reduce((t, s) => t + (SURA_AYAHS[s - 1] || 0), 0);
  const readMemorized = (v) => {
    const list = (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 114);
    return [...new Set(list)].sort((a, b) => a - b);
  };

  // إحصائيات طالب (كل الوقت أو فترة)
  async function stats(studentId, from = null, to = null) {
    const where = `student_id = $1 ${from ? 'AND started_at >= $2 AND started_at < $3' : ''}`;
    const args = from ? [studentId, from, to] : [studentId];
    const r = await one(
      `SELECT COUNT(*)::int AS recitations, COALESCE(SUM(duration_s), 0)::int AS seconds,
         COALESCE(SUM(ayahs_read) FILTER (WHERE kind = 'main'), 0)::int AS ayahs,
         COALESCE(SUM(words_total) FILTER (WHERE kind = 'main'), 0)::int AS words,
         COALESCE(SUM(errors), 0)::int AS errors, COALESCE(SUM(repeats), 0)::int AS repeats,
         ROUND(SUM(score * GREATEST(words_total, 1))::numeric / NULLIF(SUM(GREATEST(words_total, 1)) FILTER (WHERE score IS NOT NULL), 0))::int AS score
       FROM quran_recitations WHERE ${where}`,
      args
    );
    const ap = await one(
      `SELECT COUNT(*) FILTER (WHERE status = 'done' AND entered_at IS NOT NULL)::int AS attended,
         COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
         COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
         COUNT(*) FILTER (WHERE status = 'cancelled' AND cancelled_late)::int AS cancelled_late,
         COUNT(DISTINCT id) FILTER (WHERE entered_at IS NOT NULL)::int AS entries
       FROM quran_appointments WHERE student_id = $1 ${from ? 'AND starts_at >= $2 AND starts_at < $3' : ''}`,
      args
    );
    const w = await one(
      `SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active, COUNT(*) FILTER (WHERE status = 'mastered')::int AS mastered
       FROM quran_weak_spots WHERE student_id = $1`,
      [studentId]
    );
    return { ...r, ...ap, weak_active: w.active, weak_mastered: w.mastered };
  }

  // ---------- الطالب: الدخول ----------
  route('POST', '/api/tasmee/login', null, async ({ body, request, setCookie }) => {
    const username = String(body.username ?? '').replace(/[\u200e\u200f\u202a-\u202e\ufeff\u00a0]/g, '').trim();
    const fail = await guardLogin(pool, request, username);
    const s = username ? await one('SELECT id, password_hash, active FROM quran_students WHERE lower(username) = lower($1)', [username]) : null;
    if (!s || !(await verifyPassword(String(body.password ?? '').trim(), s.password_hash))) {
      await fail();
      throw new HttpError(401, 'اسم المستخدم أو كلمة السر غير صحيحة');
    }
    if (!s.active) throw new HttpError(403, 'حسابك موقوف. اتّصل بإدارة المركز.');
    const { token, maxAge } = await newSession(pool, 'student', s.id);
    setCookie(COOKIES.student, token, maxAge);
    await pool.query('UPDATE quran_students SET last_seen = now() WHERE id = $1', [s.id]);
    return { ok: true };
  });
  route('POST', '/api/tasmee/logout', null, async ({ request, setCookie }) => {
    await dropSession(pool, request, 'student');
    setCookie(COOKIES.student, '', 0);
    return { ok: true };
  });

  // من أنا؟ مشرف، أو طالب، أو لا أحد — ومعها: هل هذه نسخة تجريبية
  route('GET', '/api/tasmee/whoami', null, async ({ sup, request }) => {
    // النسخة المنشورة (Cloudflare): للتأكّد أن التحديث الأخير وصل
    const v = env.CF_VERSION_METADATA;
    const base = { trial: cfg.trial, center: cfg.centerName, version: v ? { id: String(v.id || '').slice(0, 8), at: v.timestamp || null } : null };
    if (sup) return { ...base, role: 'supervisor', admin: sup.role === 'admin', name: sup.full_name };
    try {
      const s = await studentOf(request);
      return { ...base, role: 'student', name: s.full_name };
    } catch {
      return { ...base, role: null };
    }
  });

  // ---------- الطالب: لوحته ----------
  route('GET', '/api/tasmee/me', null, async ({ request }) => {
    await settle();
    const s = await studentOf(request);
    const settings = await getSetting();
    const room = await openAppointment(s.id);
    const next = await one(
      `SELECT id, starts_at, duration_min, status FROM quran_appointments
       WHERE student_id = $1 AND status = 'scheduled' AND starts_at > now() - interval '2 hours' ORDER BY starts_at LIMIT 1`,
      [s.id]
    );
    const upcoming = await all(
      `SELECT id, starts_at, duration_min, status FROM quran_appointments
       WHERE student_id = $1 AND status = 'scheduled' AND starts_at > now() ORDER BY starts_at LIMIT 5`,
      [s.id]
    );
    const today = localDay();
    const wird = await one('SELECT done, done_at FROM quran_wird_log WHERE student_id = $1 AND day = $2', [s.id, today]);
    const streak = await all(`SELECT day::text, done FROM quran_wird_log WHERE student_id = $1 AND day > $2::date - 14 ORDER BY day`, [s.id, today]);
    const last = await one(
      `SELECT id, kind, label, from_ayah, to_ayah, started_at, ended_at, ayahs_read, errors, score, duration_s FROM quran_recitations
       WHERE student_id = $1 ORDER BY started_at DESC LIMIT 1`,
      [s.id]
    );
    const badges = await all('SELECT kind, period, note, created_at FROM quran_badges WHERE student_id = $1 ORDER BY created_at DESC', [s.id]);
    // «أكمل من حيث توقفت»: آخر مقطع تسميع (لا اختبار)
    const lastMain = await one(`SELECT to_ayah FROM quran_recitations WHERE student_id = $1 AND kind = 'main' ORDER BY started_at DESC LIMIT 1`, [s.id]);
    return {
      last_main: lastMain,
      student: publicStudent(s),
      center: settings.center_name,
      memorized_ayahs: memorizedAyahs(s.memorized),
      total_ayahs: TOTAL_AYAHS,
      stats: await stats(s.id),
      room: room ? { id: room.id, opened_at: room.opened_at, duration_min: room.duration_min, entered_at: room.entered_at } : null,
      next,
      upcoming,
      wird: { text: s.daily_wird, done: !!wird?.done, history: streak },
      last,
      badges,
      tests: { weak: settings.tests_weak, similar: settings.tests_similar, random: settings.tests_random },
      save_audio: !!settings.save_audio && !!audio,
      asr: settings.asr_engine === 'cloud' && env.AI ? 'cloud' : 'browser',
      ai: !!env.AI,
    };
  });

  route('POST', '/api/tasmee/me/password', null, async ({ request, body }) => {
    const s = await studentOf(request);
    if (!await verifyPassword(String(body.current ?? '').trim(), s.password_hash)) throw bad('كلمة السر الحالية غير صحيحة');
    const next = String(body.next ?? '').trim();
    if (next.length < 4) throw bad('كلمة السر 4 أحرف على الأقل');
    await pool.query('UPDATE quran_students SET password_hash = $1 WHERE id = $2', [await hashPassword(next, cfg.iterations), s.id]);
    return { ok: true };
  });

  // الورد اليومي: أنجزته اليوم / لم أنجزه
  route('PUT', '/api/tasmee/me/wird', null, async ({ request, body }) => {
    const s = await studentOf(request);
    const day = localDay();
    await pool.query(
      `INSERT INTO quran_wird_log (student_id, day, wird, done, done_at) VALUES ($1, $2, $3, $4, CASE WHEN $4 THEN now() END)
       ON CONFLICT (student_id, day) DO UPDATE SET done = $4, done_at = CASE WHEN $4 THEN now() END, wird = $3`,
      [s.id, day, s.daily_wird, !!body.done]
    );
    return { ok: true };
  });

  // إلغاء الموعد مع ذكر السبب (قبل 24 ساعة على الأقل، وإلا يُسجَّل «إلغاء متأخر»)
  route('POST', '/api/tasmee/me/appointments/:id/cancel', null, async ({ request, params, body }) => {
    const s = await studentOf(request);
    const a = await one('SELECT * FROM quran_appointments WHERE id = $1 AND student_id = $2', [params.id, s.id]);
    if (!a) throw new HttpError(404, 'الموعد غير موجود');
    if (a.status !== 'scheduled') throw new HttpError(409, 'لا يمكن إلغاء هذا الموعد');
    const reason = text(body.reason, { required: true, max: 300, name: 'سبب الإلغاء' });
    const late = new Date(a.starts_at).getTime() - Date.now() < 24 * 3600 * 1000;
    await pool.query(
      `UPDATE quran_appointments SET status = 'cancelled', cancel_reason = $2, cancelled_at = now(), cancelled_by = 'student', cancelled_late = $3 WHERE id = $1`,
      [a.id, reason, late]
    );
    await notice(s.id, late ? 'cancel_late' : 'cancel', `${s.full_name} ألغى موعده${late ? ' (أقل من 24 ساعة)' : ''}`, `السبب: ${reason}`);
    return { ok: true, late };
  });

  // ---------- الغرفة ----------
  // الدخول: فقط إذا فتح المشرف الغرفة لموعد هذا الطالب. يعيد برنامج الاختبارات القبلية.
  route('POST', '/api/tasmee/me/enter', null, async ({ request }) => {
    await settle();
    const s = await studentOf(request);
    const room = await openAppointment(s.id);
    if (!room) throw new HttpError(403, 'الغرفة مغلقة: تُفتح وحدها في موعدك (قبله بخمس دقائق)');
    if (!room.entered_at) await pool.query('UPDATE quran_appointments SET entered_at = now() WHERE id = $1', [room.id]);
    else if (room.left_at) await pool.query('UPDATE quran_appointments SET left_at = NULL WHERE id = $1', [room.id]);
    const settings = await getSetting();
    // الأخطاء التي ما زال يعاني منها: الأكثر تكرارًا أوّلًا، ثم الأقدم مراجعة
    const weak = await all(
      `SELECT ayah, word, kind, expected, count, streak FROM quran_weak_spots
       WHERE student_id = $1 AND status = 'active' AND kind <> 'tajweed' ORDER BY count DESC, last_at ASC LIMIT $2`,
      [s.id, Math.max(0, Math.min(Number(settings.tests_weak) || 0, 20))]
    );
    return {
      appointment: { id: room.id, opened_at: room.opened_at, duration_min: room.duration_min },
      weak,
      memorized: s.memorized,
      tests: { similar: settings.tests_similar, random: settings.tests_random },
      homework: s.homework,
    };
  });
  route('POST', '/api/tasmee/me/leave', null, async ({ request }) => {
    const s = await studentOf(request);
    await pool.query(`UPDATE quran_appointments SET left_at = now() WHERE student_id = $1 AND status = 'open' AND entered_at IS NOT NULL`, [s.id]);
    return { ok: true };
  });
  // الغرفة ما زالت مفتوحة؟ (الواجهة تسأل كل دقيقة: إن أغلقها المشرف تتوقّف الحصة)
  route('GET', '/api/tasmee/me/room', null, async ({ request }) => {
    await settle();
    const s = await studentOf(request);
    const room = await openAppointment(s.id);
    return { open: !!room };
  });

  // نهاية مقطع تسميع أو اختبار: النتائج تُحفظ، والذاكرة الذكية تتحدّث
  route('POST', '/api/tasmee/me/recitations', null, async ({ request, body }) => {
    const s = await studentOf(request);
    await settle();
    const room = await roomForSaving(s.id);
    if (!room) throw new HttpError(403, 'الغرفة مغلقة');
    const kind = RECITATION_KINDS.includes(body.kind) ? body.kind : 'main';
    const from = ayahId(body.from_ayah, 'بداية المقطع');
    const to = ayahId(body.to_ayah, 'نهاية المقطع');
    if (to < from || to - from > 700) throw bad('المقطع غير صالح');
    const duration = int(body.duration_s ?? 0, 'المدة', 0, 4 * 3600);
    const ayahsRead = int(body.ayahs_read ?? 0, 'عدد الآيات', 0, to - from + 1);
    const words = int(body.words_total ?? 0, 'عدد الكلمات', 0, 100000);
    const repeats = int(body.repeats ?? 0, 'عدد الإعادات', 0, 10000);
    const repeatMap = {};
    for (const [k, v] of Object.entries(body.repeat_map && typeof body.repeat_map === 'object' ? body.repeat_map : {}).slice(0, 800)) {
      const a = Number(k);
      const n = Number(v);
      if (Number.isInteger(a) && a >= from && a <= to && Number.isInteger(n) && n > 0 && n < 1000) repeatMap[a] = n;
    }
    const mistakes = (Array.isArray(body.mistakes) ? body.mistakes : []).slice(0, 500).map((m) => ({
      ayah: ayahId(m?.ayah),
      word: int(m?.word ?? 0, 'رقم الكلمة', 0, 500),
      kind: MISTAKE_KINDS[m?.kind] ? m.kind : 'wrong',
      expected: String(m?.expected ?? '').slice(0, 120) || null,
      heard: String(m?.heard ?? '').slice(0, 120) || null,
    }));
    const tests = (Array.isArray(body.tests) ? body.tests : []).slice(0, 60).map((t) => ({
      kind: ['weak', 'similar', 'random'].includes(t?.kind) ? t.kind : 'weak',
      ayah: ayahId(t?.ayah),
      word: int(t?.word ?? 0, 'رقم الكلمة', 0, 500),
      passed: !!t?.passed,
    }));
    // «ما سمعه النظام»: [{ s: الثانية، t: النص، a: البدائل }]
    const transcript = (Array.isArray(body.transcript) ? body.transcript : []).slice(0, 400).map((x) => ({
      s: Number.isFinite(Number(x?.s)) ? Math.round(Number(x.s) * 10) / 10 : 0,
      t: String(x?.t ?? '').slice(0, 300),
      a: (Array.isArray(x?.a) ? x.a : []).slice(0, 4).map((y) => String(y ?? '').slice(0, 300)),
    }));
    const real = mistakes.filter((m) => m.kind !== 'uncertain');
    const score = words ? Math.max(0, Math.round(100 * (1 - real.length / words))) : null;
    const label = text(body.label, { max: 120, name: 'العنوان' }) || rangeLabel(from, to);
    const rec = await one(
      `INSERT INTO quran_recitations (student_id, appointment_id, kind, from_ayah, to_ayah, label, started_at, ended_at, duration_s,
         ayahs_read, words_total, errors, repeats, score, repeat_map, tests, needs_review, transcript)
       VALUES ($1, $2, $3, $4, $5, $6, now() - make_interval(secs => $7), now(), $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id`,
      [s.id, room.id, kind, from, to, label, duration, ayahsRead, words, real.length, repeats, score,
        JSON.stringify(repeatMap), JSON.stringify(tests), mistakes.some((m) => m.kind === 'uncertain'), transcript.length ? JSON.stringify(transcript) : null]
    );
    const repeated = [];
    for (const m of mistakes) {
      await pool.query(
        `INSERT INTO quran_mistakes (student_id, recitation_id, ayah, word, kind, expected, heard) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [s.id, rec.id, m.ayah, m.word, m.kind, m.expected, m.heard]
      );
      if (m.kind === 'uncertain') continue; // ينتظر حكم المشرف
      // إن عاد الخطأ في موضع سبق أن أتقنه: يرجع إلى برنامج المراجعة
      const w = await one(
        `INSERT INTO quran_weak_spots (student_id, ayah, word, kind, expected) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (student_id, ayah, word) DO UPDATE SET count = quran_weak_spots.count + 1, kind = $4, expected = COALESCE($5, quran_weak_spots.expected),
           streak = 0, status = 'active', mastered_at = NULL, last_at = now()
         RETURNING count`,
        [s.id, m.ayah, m.word, m.kind, m.expected]
      );
      if (w.count === REPEAT_ALERT) repeated.push(m);
    }
    for (const t of tests) {
      if (t.kind !== 'weak') continue;
      if (t.passed) {
        await pool.query(
          `UPDATE quran_weak_spots SET streak = streak + 1, retest_pass = retest_pass + 1, last_at = now(),
             status = CASE WHEN streak + 1 >= $4 THEN 'mastered' ELSE status END,
             mastered_at = CASE WHEN streak + 1 >= $4 THEN now() ELSE mastered_at END
           WHERE student_id = $1 AND ayah = $2 AND word = $3`,
          [s.id, t.ayah, t.word, MASTER_STREAK]
        );
      } else {
        await pool.query(
          `UPDATE quran_weak_spots SET streak = 0, retest_fail = retest_fail + 1, last_at = now() WHERE student_id = $1 AND ayah = $2 AND word = $3`,
          [s.id, t.ayah, t.word]
        );
      }
    }
    // 🎙️ التسجيل في Cloudflare R2 (إن فعّله المشرف وكان المخزن مربوطًا)
    if (body.audio && audio && (await getSetting()).save_audio) {
      const m = /^data:(audio\/[\w.+-]+(?:;codecs=[\w.]+)?);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.audio));
      if (m && m[2].length < 4_500_000) {
        const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
        const key = `rec/${s.id}/${rec.id}-${Date.now()}`;
        await audio.put(key, bytes, { httpMetadata: { contentType: m[1] } });
        await pool.query('INSERT INTO quran_audio (recitation_id, mime, size, r2_key) VALUES ($1, $2, $3, $4)', [rec.id, m[1], bytes.length, key]);
      }
    }
    // 🔔 تقرير فوري للمشرف
    const passed = tests.filter((t) => t.passed).length;
    await notice(
      s.id,
      'report',
      `${s.full_name} — ${KIND_LABEL[kind]}: ${label}`,
      [`${ayahsRead} آية`, `${real.length} خطأ`, score !== null ? `الإتقان ${score}%` : null, repeats ? `${repeats} إعادة` : null,
        tests.length ? `الاختبارات ${passed}/${tests.length}` : null, mistakes.length > real.length ? `${mistakes.length - real.length} موضع للمراجعة` : null]
        .filter(Boolean).join(' · ')
    );
    for (const m of repeated) {
      await notice(s.id, 'repeat', `خطأ متكرّر عند ${s.full_name}`, `${refLabel(m.ayah)} — «${m.expected || ''}» (${MISTAKE_KINDS[m.kind]}) تكرّر ${REPEAT_ALERT} مرات`);
    }
    return [201, { id: rec.id, score, errors: real.length }];
  });

  // 🎧 Whisper (Cloudflare Workers AI): مقطع صوتي قصير (حتى ~15 ثانية) ← نصّ. يعمل فقط والغرفة مفتوحة
  route('POST', '/api/tasmee/me/asr', null, async ({ request, body }) => {
    const s = await studentOf(request);
    await settle();
    if (!(await roomForSaving(s.id))) throw new HttpError(403, 'الغرفة مغلقة');
    if (!env.AI) throw new HttpError(503, 'محرّك Whisper غير مفعّل على الخادم');
    const b64 = String(body.audio || '').replace(/^data:[^,]*,/, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(b64) || b64.length < 200 || b64.length > 3_000_000) throw bad('مقطع صوتي غير صالح');
    try {
      const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: b64, language: 'ar', task: 'transcribe' });
      return { text: String(r?.text || '').trim() };
    } catch (e) {
      console.error('asr', e?.message);
      throw new HttpError(502, 'تعذّر تحليل الصوت، أعد المحاولة');
    }
  });

  route('GET', '/api/tasmee/me/mistakes', null, async ({ request }) => {
    const s = await studentOf(request);
    return {
      weak: await all(
        `SELECT ayah, word, kind, rule, expected, count, streak, retest_pass, retest_fail, status, first_at, last_at, mastered_at
         FROM quran_weak_spots WHERE student_id = $1 ORDER BY status, count DESC, last_at DESC LIMIT 300`,
        [s.id]
      ),
    };
  });
  route('GET', '/api/tasmee/me/history', null, async ({ request }) => {
    const s = await studentOf(request);
    return {
      recitations: await all(
        `SELECT id, kind, label, from_ayah, to_ayah, started_at, duration_s, ayahs_read, errors, repeats, score FROM quran_recitations
         WHERE student_id = $1 ORDER BY started_at DESC LIMIT 100`,
        [s.id]
      ),
    };
  });

  // ---------- المشرف ----------
  const STUDENT_COLS = `s.id, s.full_name, s.username, s.phone, s.guardian_phone, s.email, s.birth_year, s.level, s.riwaya, s.memorized,
    s.daily_wird, s.weekly_goal, s.monthly_goal, s.homework, s.notes, s.active, s.last_seen, s.created_at`;
  async function readStudent(body, id = 0) {
    const fullName = text(body.full_name, { required: true, max: 120, name: 'اسم الطالب' });
    const username = String(body.username ?? '').trim();
    if (!/^[\w.@-]{3,40}$/.test(username)) throw bad('اسم المستخدم: من 3 إلى 40 حرفًا لاتينيًا أو أرقامًا');
    if (await one('SELECT 1 FROM quran_students WHERE lower(username) = lower($1) AND id <> $2', [username, id])) {
      throw new HttpError(409, 'اسم المستخدم مستعمل');
    }
    const by = body.birth_year === '' || body.birth_year == null ? null : int(body.birth_year, 'سنة الولادة', 1920, 2030);
    return {
      full_name: fullName,
      username,
      phone: text(body.phone, { max: 30, name: 'الهاتف' }),
      guardian_phone: text(body.guardian_phone, { max: 30, name: 'هاتف الولي' }),
      email: text(body.email, { max: 120, name: 'البريد' }),
      birth_year: by,
      level: text(body.level, { max: 80, name: 'المستوى' }),
      memorized: JSON.stringify(readMemorized(body.memorized)),
      daily_wird: text(body.daily_wird, { max: 300, name: 'الورد اليومي' }),
      weekly_goal: text(body.weekly_goal, { max: 300, name: 'الهدف الأسبوعي' }),
      monthly_goal: text(body.monthly_goal, { max: 300, name: 'الهدف الشهري' }),
      homework: text(body.homework, { max: 500, name: 'الواجب' }),
      notes: text(body.notes, { max: 1000, name: 'الملاحظات' }),
      active: body.active === undefined ? true : !!body.active,
    };
  }

  route('GET', '/api/tasmee/students', 'sup', async ({ user }) => {
    await settle();
    const rows = await all(
      `SELECT ${STUDENT_COLS},
         (SELECT COUNT(*)::int FROM quran_recitations r WHERE r.student_id = s.id) AS recitations,
         (SELECT MAX(started_at) FROM quran_recitations r WHERE r.student_id = s.id) AS last_recitation,
         (SELECT COUNT(*)::int FROM quran_weak_spots w WHERE w.student_id = s.id AND w.status = 'active') AS weak_active,
         (SELECT starts_at FROM quran_appointments a WHERE a.student_id = s.id AND a.status IN ('scheduled', 'open') AND a.starts_at > now() - interval '3 hours' ORDER BY starts_at LIMIT 1) AS next_at,
         (SELECT COUNT(*)::int FROM quran_badges b WHERE b.student_id = s.id) AS badges
       FROM quran_students s ORDER BY s.active DESC, s.full_name`
    );
    return { students: rows.map((r) => ({ ...r, memorized_ayahs: memorizedAyahs(r.memorized) })), total_ayahs: TOTAL_AYAHS };
  });

  route('POST', '/api/tasmee/students', 'sup', async ({ user, body }) => {
    const x = await readStudent(body);
    const pw = String(body.password ?? '').trim();
    if (pw.length < 4) throw bad('كلمة السر 4 أحرف على الأقل');
    // النسخة التجريبية: عدد محدود من الطلبة
    const n = (await one('SELECT COUNT(*)::int AS n FROM quran_students')).n;
    if (n >= cfg.maxStudents) throw new HttpError(403, `النسخة التجريبية محدودة بـ ${cfg.maxStudents} طالبًا`);
    const row = await one(
      `INSERT INTO quran_students (full_name, username, password_hash, phone, guardian_phone, email, birth_year, level, memorized,
         daily_wird, weekly_goal, monthly_goal, homework, notes, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
      [x.full_name, x.username, await hashPassword(pw, cfg.iterations), x.phone, x.guardian_phone, x.email, x.birth_year, x.level, x.memorized,
        x.daily_wird, x.weekly_goal, x.monthly_goal, x.homework, x.notes, x.active]
    );
    return [201, { student: await one(`SELECT ${STUDENT_COLS} FROM quran_students s WHERE s.id = $1`, [row.id]) }];
  });

  route('PUT', '/api/tasmee/students/:id', 'sup', async ({ user, params, body }) => {
    if (!(await one('SELECT 1 FROM quran_students WHERE id = $1', [params.id]))) throw new HttpError(404, 'الطالب غير موجود');
    const x = await readStudent(body, params.id);
    await pool.query(
      `UPDATE quran_students SET full_name = $2, username = $3, phone = $4, guardian_phone = $5, email = $6, birth_year = $7, level = $8,
         memorized = $9, daily_wird = $10, weekly_goal = $11, monthly_goal = $12, homework = $13, notes = $14, active = $15 WHERE id = $1`,
      [params.id, x.full_name, x.username, x.phone, x.guardian_phone, x.email, x.birth_year, x.level, x.memorized,
        x.daily_wird, x.weekly_goal, x.monthly_goal, x.homework, x.notes, x.active]
    );
    const pw = String(body.password ?? '').trim();
    if (pw) {
      if (pw.length < 4) throw bad('كلمة السر 4 أحرف على الأقل');
      await pool.query('UPDATE quran_students SET password_hash = $2 WHERE id = $1', [params.id, await hashPassword(pw, cfg.iterations)]);
      await pool.query(`DELETE FROM auth_sessions WHERE kind = 'student' AND account_id = $1`, [params.id]);
    }
    if (!x.active) await pool.query(`DELETE FROM auth_sessions WHERE kind = 'student' AND account_id = $1`, [params.id]);
    return { student: await one(`SELECT ${STUDENT_COLS} FROM quran_students s WHERE s.id = $1`, [params.id]) };
  });

  route('DELETE', '/api/tasmee/students/:id', 'sup', async ({ user, params }) => {
    await pool.query('DELETE FROM quran_students WHERE id = $1', [params.id]);
    return { ok: true };
  });

  // ملف الطالب الكامل: الإحصائيات، الحصص، الأخطاء، الذاكرة، المواعيد، التطوّر
  route('GET', '/api/tasmee/students/:id', 'sup', async ({ user, params }) => {
    await settle();
    const s = await one(`SELECT ${STUDENT_COLS} FROM quran_students s WHERE s.id = $1`, [params.id]);
    if (!s) throw new HttpError(404, 'الطالب غير موجود');
    const recitations = await all(
      `SELECT id, kind, label, from_ayah, to_ayah, started_at, duration_s, ayahs_read, words_total, errors, repeats, score, repeat_map, tests,
         needs_review, reviewed_at, (transcript IS NOT NULL) AS has_transcript, (SELECT id FROM quran_audio q WHERE q.recitation_id = r.id LIMIT 1) AS audio_id
       FROM quran_recitations r WHERE student_id = $1 ORDER BY started_at DESC LIMIT 200`,
      [s.id]
    );
    const mistakes = await all(
      `SELECT id, recitation_id, ayah, word, kind, rule, expected, heard, dismissed, created_at FROM quran_mistakes
       WHERE student_id = $1 ORDER BY created_at DESC LIMIT 500`,
      [s.id]
    );
    const weak = await all(
      `SELECT ayah, word, kind, rule, expected, count, streak, retest_pass, retest_fail, status, first_at, last_at, mastered_at
       FROM quran_weak_spots WHERE student_id = $1 ORDER BY status, count DESC, last_at DESC`,
      [s.id]
    );
    const appointments = await all(
      `SELECT id, starts_at, duration_min, status, cancel_reason, cancelled_at, cancelled_by, cancelled_late, opened_at, closed_at,
         entered_at, left_at, homework, supervisor_note FROM quran_appointments WHERE student_id = $1 ORDER BY starts_at DESC LIMIT 200`,
      [s.id]
    );
    // التطوّر: الإتقان والأخطاء لكل حصة (موعد)
    const progress = await all(
      `SELECT a.id, a.starts_at, SUM(r.ayahs_read) FILTER (WHERE r.kind = 'main')::int AS ayahs, SUM(r.errors)::int AS errors,
         ROUND(SUM(r.score * GREATEST(r.words_total, 1))::numeric / NULLIF(SUM(GREATEST(r.words_total, 1)) FILTER (WHERE r.score IS NOT NULL), 0))::int AS score
       FROM quran_appointments a JOIN quran_recitations r ON r.appointment_id = a.id WHERE a.student_id = $1
       GROUP BY a.id ORDER BY a.starts_at DESC LIMIT 30`,
      [s.id]
    );
    const wird = await all(`SELECT day::text, done FROM quran_wird_log WHERE student_id = $1 ORDER BY day DESC LIMIT 60`, [s.id]);
    const badges = await all('SELECT id, kind, period, note, created_at FROM quran_badges WHERE student_id = $1 ORDER BY created_at DESC', [s.id]);
    return {
      student: { ...s, memorized_ayahs: memorizedAyahs(s.memorized) },
      total_ayahs: TOTAL_AYAHS,
      stats: await stats(s.id),
      recitations,
      mistakes,
      weak,
      appointments,
      progress: progress.reverse(),
      wird,
      badges,
    };
  });

  // «ما سمعه النظام» لمقطع: النص الخام + الأخطاء كما حكم بها المسمّع
  route('GET', '/api/tasmee/recitations/:id/transcript', 'sup', async ({ params }) => {
    const r = await one(
      `SELECT r.id, r.kind, r.label, r.from_ayah, r.to_ayah, r.started_at, r.transcript, s.full_name FROM quran_recitations r
       JOIN quran_students s ON s.id = r.student_id WHERE r.id = $1`,
      [params.id]
    );
    if (!r) throw new HttpError(404, 'غير موجود');
    const mistakes = await all('SELECT ayah, word, kind, expected, heard, dismissed FROM quran_mistakes WHERE recitation_id = $1 ORDER BY id', [r.id]);
    return { recitation: r, mistakes };
  });

  // المشرف يحكم في موضع لم يجزم به النظام، أو يلغي خطأ سجّله النظام خطأً
  route('PATCH', '/api/tasmee/mistakes/:id', 'sup', async ({ user, params, body }) => {
    const m = await one('SELECT * FROM quran_mistakes WHERE id = $1', [params.id]);
    if (!m) throw new HttpError(404, 'غير موجود');
    if (body.action === 'dismiss') {
      await pool.query('UPDATE quran_mistakes SET dismissed = true WHERE id = $1', [m.id]);
      if (m.kind !== 'uncertain') {
        await pool.query('UPDATE quran_recitations SET errors = GREATEST(errors - 1, 0) WHERE id = $1', [m.recitation_id]);
        await pool.query(
          `UPDATE quran_weak_spots SET count = count - 1 WHERE student_id = $1 AND ayah = $2 AND word = $3`,
          [m.student_id, m.ayah, m.word]
        );
        await pool.query(`DELETE FROM quran_weak_spots WHERE student_id = $1 AND ayah = $2 AND word = $3 AND count <= 0`, [m.student_id, m.ayah, m.word]);
      }
    } else if (body.action === 'confirm') {
      const kind = MISTAKE_KINDS[body.kind] && body.kind !== 'uncertain' ? body.kind : 'wrong';
      await pool.query('UPDATE quran_mistakes SET kind = $2, dismissed = false WHERE id = $1', [m.id, kind]);
      if (m.kind === 'uncertain') {
        await pool.query('UPDATE quran_recitations SET errors = errors + 1 WHERE id = $1', [m.recitation_id]);
        await pool.query(
          `INSERT INTO quran_weak_spots (student_id, ayah, word, kind, expected) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (student_id, ayah, word) DO UPDATE SET count = quran_weak_spots.count + 1, kind = $4, streak = 0, status = 'active', mastered_at = NULL, last_at = now()`,
          [m.student_id, m.ayah, m.word, kind, m.expected]
        );
      }
    } else throw bad('إجراء غير صالح');
    const left = await one(`SELECT COUNT(*)::int AS n FROM quran_mistakes WHERE recitation_id = $1 AND kind = 'uncertain' AND NOT dismissed`, [m.recitation_id]);
    if (body.action === 'confirm' || !left.n) {
      await pool.query(
        `UPDATE quran_recitations SET needs_review = $2, reviewed_by = $3, reviewed_at = now() WHERE id = $1`,
        [m.recitation_id, left.n > 0, user.id]
      );
    }
    return { ok: true };
  });

  // 📚 المشرف يسجّل خطأ تجويد في مقطع (سمعه في الحصة أو في التسجيل): الكلمة + باب التجويد + ملاحظة
  const RULE_RE = /^[a-z_0-9]{2,30}$/;
  route('POST', '/api/tasmee/recitations/:id/mistakes', 'sup', async ({ params, body }) => {
    const r = await one('SELECT id, student_id, from_ayah, to_ayah FROM quran_recitations WHERE id = $1', [params.id]);
    if (!r) throw new HttpError(404, 'المقطع غير موجود');
    const ayah = ayahId(body.ayah);
    if (ayah < r.from_ayah || ayah > r.to_ayah) throw bad('الآية خارج المقطع');
    const word = int(body.word ?? 0, 'رقم الكلمة', 0, 500);
    const kind = body.kind === 'tajweed' || !MISTAKE_KINDS[body.kind] || body.kind === 'uncertain' ? 'tajweed' : body.kind;
    const rule = kind === 'tajweed' ? String(body.rule || '') : null;
    if (kind === 'tajweed' && !RULE_RE.test(rule)) throw bad('اختر باب التجويد');
    const expected = text(body.expected, { max: 120, name: 'الكلمة' });
    const note = text(body.note, { max: 200, name: 'الملاحظة' });
    await pool.query(
      `INSERT INTO quran_mistakes (student_id, recitation_id, ayah, word, kind, rule, expected, heard) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [r.student_id, r.id, ayah, word, kind, rule, expected, note ? `(المشرف) ${note}` : '(المشرف)']
    );
    await pool.query('UPDATE quran_recitations SET errors = errors + 1 WHERE id = $1', [r.id]);
    await pool.query(
      `INSERT INTO quran_weak_spots (student_id, ayah, word, kind, rule, expected) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (student_id, ayah, word) DO UPDATE SET count = quran_weak_spots.count + 1, kind = $4, rule = COALESCE($5, quran_weak_spots.rule),
         streak = 0, status = 'active', mastered_at = NULL, last_at = now()`,
      [r.student_id, ayah, word, kind, rule, expected]
    );
    return [201, { ok: true }];
  });

  // المشرف يضيف خطأ لاحظه بنفسه (أو يغيّر حالة موضع في الذاكرة)
  route('PUT', '/api/tasmee/students/:id/weak', 'sup', async ({ user, params, body }) => {
    const ayah = ayahId(body.ayah);
    const word = int(body.word ?? 0, 'رقم الكلمة', 0, 500);
    if (body.status === 'delete') {
      await pool.query('DELETE FROM quran_weak_spots WHERE student_id = $1 AND ayah = $2 AND word = $3', [params.id, ayah, word]);
    } else if (body.status === 'mastered' || body.status === 'active') {
      await pool.query(
        `UPDATE quran_weak_spots SET status = $4, mastered_at = CASE WHEN $4 = 'mastered' THEN now() END, streak = 0 WHERE student_id = $1 AND ayah = $2 AND word = $3`,
        [params.id, ayah, word, body.status]
      );
    } else {
      const kind = MISTAKE_KINDS[body.kind] && body.kind !== 'uncertain' ? body.kind : 'wrong';
      const rule = kind === 'tajweed' && RULE_RE.test(String(body.rule || '')) ? body.rule : null;
      await pool.query(
        `INSERT INTO quran_weak_spots (student_id, ayah, word, kind, rule, expected) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (student_id, ayah, word) DO UPDATE SET count = quran_weak_spots.count + 1, kind = $4, rule = COALESCE($5, quran_weak_spots.rule), streak = 0, status = 'active', last_at = now()`,
        [params.id, ayah, word, kind, rule, text(body.expected, { max: 120, name: 'الكلمة' })]
      );
    }
    return { ok: true };
  });

  // ---------- المواعيد وفتح الغرفة ----------
  const APPT_COLS = `a.id, a.student_id, s.full_name, a.starts_at, a.duration_min, a.status, a.cancel_reason, a.cancelled_at, a.cancelled_by,
    a.cancelled_late, a.opened_at, a.closed_at, a.entered_at, a.left_at, a.homework, a.supervisor_note,
    (SELECT COUNT(*)::int FROM quran_recitations r WHERE r.appointment_id = a.id) AS recitations,
    (SELECT MAX(ended_at) FROM quran_recitations r WHERE r.appointment_id = a.id) AS last_activity`;
  const when = (v, name) => {
    const d = new Date(String(v ?? ''));
    if (Number.isNaN(d.getTime())) throw bad(`${name} غير صالح`);
    return d.toISOString();
  };

  route('GET', '/api/tasmee/appointments', 'sup', async ({ user, query }) => {
    await settle();
    const from = query.get('from') ? when(query.get('from'), 'البداية') : new Date(Date.now() - 7 * 86400000).toISOString();
    const to = query.get('to') ? when(query.get('to'), 'النهاية') : new Date(Date.now() + 30 * 86400000).toISOString();
    return {
      appointments: await all(
        `SELECT ${APPT_COLS} FROM quran_appointments a JOIN quran_students s ON s.id = a.student_id
         WHERE a.starts_at >= $1 AND a.starts_at < $2 ORDER BY a.starts_at`,
        [from, to]
      ),
    };
  });

  // موعد واحد، أو موعد يتكرّر كل أسبوع (weeks)
  route('POST', '/api/tasmee/appointments', 'sup', async ({ user, body }) => {
    const sid = int(body.student_id, 'الطالب', 1, 1e9);
    if (!(await one('SELECT 1 FROM quran_students WHERE id = $1', [sid]))) throw bad('الطالب غير موجود');
    const start = new Date(when(body.starts_at, 'الموعد'));
    const duration = int(body.duration_min ?? 30, 'المدة', 5, 240);
    const weeks = int(body.weeks ?? 1, 'عدد الأسابيع', 1, 52);
    const ids = [];
    for (let k = 0; k < weeks; k++) {
      const d = new Date(start.getTime() + k * 7 * 86400000);
      ids.push((await one('INSERT INTO quran_appointments (student_id, starts_at, duration_min) VALUES ($1, $2, $3) RETURNING id', [sid, d.toISOString(), duration])).id);
    }
    return [201, { ids }];
  });

  route('PUT', '/api/tasmee/appointments/:id', 'sup', async ({ user, params, body }) => {
    const a = await one('SELECT * FROM quran_appointments WHERE id = $1', [params.id]);
    if (!a) throw new HttpError(404, 'الموعد غير موجود');
    await pool.query('UPDATE quran_appointments SET starts_at = $2, duration_min = $3, supervisor_note = $4 WHERE id = $1', [
      a.id,
      body.starts_at ? when(body.starts_at, 'الموعد') : a.starts_at,
      body.duration_min ? int(body.duration_min, 'المدة', 5, 240) : a.duration_min,
      body.supervisor_note === undefined ? a.supervisor_note : text(body.supervisor_note, { max: 500, name: 'الملاحظة' }),
    ]);
    return { ok: true };
  });

  // open: فتح الغرفة · close: غلقها (وتحديد الواجب للحصة القادمة) · absent: غياب · cancel: إلغاء بسبب · reopen: إرجاعه مبرمجًا
  route('PATCH', '/api/tasmee/appointments/:id', 'sup', async ({ user, params, body }) => {
    const a = await one('SELECT * FROM quran_appointments WHERE id = $1', [params.id]);
    if (!a) throw new HttpError(404, 'الموعد غير موجود');
    const action = body.action;
    if (action === 'open') {
      if (!['scheduled', 'done'].includes(a.status)) throw new HttpError(409, 'لا يمكن فتح الغرفة لهذا الموعد');
      // غرفة واحدة مفتوحة لكل طالب
      await pool.query(`UPDATE quran_appointments SET status = 'done', closed_at = now(), left_at = COALESCE(left_at, CASE WHEN entered_at IS NOT NULL THEN now() END) WHERE student_id = $1 AND status = 'open'`, [a.student_id]);
      await pool.query(`UPDATE quran_appointments SET status = 'open', opened_at = COALESCE(opened_at, now()), closed_at = NULL, opened_by = $2 WHERE id = $1`, [a.id, user.id]);
    } else if (action === 'close') {
      if (a.status !== 'open') throw new HttpError(409, 'الغرفة ليست مفتوحة');
      const homework = text(body.homework, { max: 500, name: 'الواجب' });
      await pool.query(
        `UPDATE quran_appointments SET status = CASE WHEN entered_at IS NULL THEN 'absent' ELSE 'done' END, closed_at = now(),
           left_at = CASE WHEN entered_at IS NOT NULL THEN COALESCE(left_at, now()) END, homework = COALESCE($2, homework),
           supervisor_note = COALESCE($3, supervisor_note) WHERE id = $1`,
        [a.id, homework, text(body.note, { max: 500, name: 'الملاحظة' })]
      );
      if (homework) await pool.query('UPDATE quran_students SET homework = $2 WHERE id = $1', [a.student_id, homework]);
    } else if (action === 'absent') {
      await pool.query(`UPDATE quran_appointments SET status = 'absent', closed_at = COALESCE(closed_at, now()) WHERE id = $1`, [a.id]);
    } else if (action === 'cancel') {
      const reason = text(body.reason, { required: true, max: 300, name: 'السبب' });
      const late = new Date(a.starts_at).getTime() - Date.now() < 24 * 3600 * 1000;
      await pool.query(
        `UPDATE quran_appointments SET status = 'cancelled', cancel_reason = $2, cancelled_at = now(), cancelled_by = 'supervisor', cancelled_late = $3 WHERE id = $1`,
        [a.id, reason, late && !!body.count_late]
      );
    } else if (action === 'reopen') {
      await pool.query(
        `UPDATE quran_appointments SET status = 'scheduled', cancel_reason = NULL, cancelled_at = NULL, cancelled_by = NULL, cancelled_late = false, closed_at = NULL WHERE id = $1`,
        [a.id]
      );
    } else throw bad('إجراء غير صالح');
    return { ok: true };
  });

  route('DELETE', '/api/tasmee/appointments/:id', 'sup', async ({ user, params }) => {
    await pool.query('DELETE FROM quran_appointments WHERE id = $1', [params.id]);
    return { ok: true };
  });

  // ---------- لوحة المشرف ----------
  route('GET', '/api/tasmee/overview', 'sup', async ({ user, query }) => {
    await settle();
    const dayStart = query.get('day_start') ? when(query.get('day_start'), 'اليوم') : new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
    const dayEnd = new Date(new Date(dayStart).getTime() + 86400000).toISOString();
    const today = await all(
      `SELECT ${APPT_COLS} FROM quran_appointments a JOIN quran_students s ON s.id = a.student_id
       WHERE (a.starts_at >= $1 AND a.starts_at < $2) OR a.status = 'open' ORDER BY a.starts_at`,
      [dayStart, dayEnd]
    );
    const week = new Date(Date.now() - 7 * 86400000).toISOString();
    const totals = await one(
      `SELECT (SELECT COUNT(*)::int FROM quran_students WHERE active) AS students,
         (SELECT COUNT(*)::int FROM quran_recitations WHERE started_at >= $1) AS recitations_week,
         (SELECT COALESCE(SUM(ayahs_read), 0)::int FROM quran_recitations WHERE started_at >= $1 AND kind = 'main') AS ayahs_week,
         (SELECT COALESCE(SUM(duration_s), 0)::int FROM quran_recitations WHERE started_at >= $1) AS seconds_week,
         (SELECT COUNT(*)::int FROM quran_appointments WHERE starts_at >= $1 AND starts_at < now() AND status = 'absent') AS absent_week,
         (SELECT COUNT(*)::int FROM quran_recitations WHERE needs_review) AS to_review,
         (SELECT COUNT(*)::int FROM quran_notices WHERE NOT seen) AS unseen`,
      [week]
    );
    // أكثر المواضع خطأً عند كل الطلبة
    const top = await all(
      `SELECT ayah, word, MAX(expected) AS expected, SUM(count)::int AS count, COUNT(*)::int AS students
       FROM quran_weak_spots WHERE status = 'active' GROUP BY ayah, word ORDER BY SUM(count) DESC, COUNT(*) DESC LIMIT 10`
    );
    const kinds = await all(
      `SELECT kind, COUNT(*)::int AS n FROM quran_mistakes WHERE NOT dismissed AND created_at >= $1 GROUP BY kind ORDER BY n DESC`,
      [new Date(Date.now() - 30 * 86400000).toISOString()]
    );
    const review = await all(
      `SELECT r.id, r.student_id, s.full_name, r.label, r.started_at FROM quran_recitations r JOIN quran_students s ON s.id = r.student_id
       WHERE r.needs_review ORDER BY r.started_at DESC LIMIT 20`
    );
    return { today, totals, top: top.map((t) => ({ ...t, ref: refLabel(t.ayah) })), kinds, review };
  });

  route('GET', '/api/tasmee/notices', 'sup', async ({ user }) => {
    return {
      notices: await all(
        `SELECT n.id, n.student_id, s.full_name, n.kind, n.title, n.body, n.seen, n.created_at FROM quran_notices n
         LEFT JOIN quran_students s ON s.id = n.student_id ORDER BY n.created_at DESC LIMIT 150`
      ),
    };
  });
  route('POST', '/api/tasmee/notices/seen', 'sup', async ({ user }) => {
    await pool.query('UPDATE quran_notices SET seen = true WHERE NOT seen');
    return { ok: true };
  });

  // ---------- الترتيب والأوسمة والتقارير ----------
  // الترتيب حسب الإنجاز (عدد الآيات) والإتقان (نسبة الصواب) والحضور، في فترة
  async function ranking(from, to) {
    const rows = await all(
      `SELECT s.id, s.full_name,
         COALESCE(SUM(r.ayahs_read) FILTER (WHERE r.kind = 'main'), 0)::int AS ayahs,
         COALESCE(SUM(r.words_total) FILTER (WHERE r.kind = 'main'), 0)::int AS words,
         COALESCE(SUM(r.errors), 0)::int AS errors,
         COALESCE(SUM(r.duration_s), 0)::int AS seconds,
         COUNT(r.id)::int AS recitations,
         ROUND(SUM(r.score * GREATEST(r.words_total, 1))::numeric / NULLIF(SUM(GREATEST(r.words_total, 1)) FILTER (WHERE r.score IS NOT NULL), 0))::int AS mastery,
         COALESCE(SUM(jsonb_array_length(r.tests)), 0)::int AS tests
       FROM quran_students s LEFT JOIN quran_recitations r ON r.student_id = s.id AND r.started_at >= $1 AND r.started_at < $2
       WHERE s.active GROUP BY s.id ORDER BY s.full_name`,
      [from, to]
    );
    const att = await all(
      `SELECT student_id, COUNT(*) FILTER (WHERE status = 'done' AND entered_at IS NOT NULL)::int AS attended,
         COUNT(*) FILTER (WHERE status = 'absent')::int AS absent, COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
         COUNT(*) FILTER (WHERE status = 'cancelled' AND cancelled_late)::int AS cancelled_late
       FROM quran_appointments WHERE starts_at >= $1 AND starts_at < $2 GROUP BY student_id`,
      [from, to]
    );
    const fixed = await all(
      `SELECT student_id, COUNT(*)::int AS n FROM quran_weak_spots WHERE status = 'mastered' AND mastered_at >= $1 AND mastered_at < $2 GROUP BY student_id`,
      [from, to]
    );
    const maxAyahs = Math.max(1, ...rows.map((r) => r.ayahs));
    return rows
      .map((r) => {
        const a = att.find((x) => x.student_id === r.id) || { attended: 0, absent: 0, cancelled: 0, cancelled_late: 0 };
        const planned = a.attended + a.absent + a.cancelled_late;
        const attendance = planned ? Math.round((100 * a.attended) / planned) : null;
        const achievement = Math.round((100 * r.ayahs) / maxAyahs);
        // المجموع: الإتقان 50% · الإنجاز 30% · الحضور 20%
        const total = r.recitations ? Math.round(0.5 * (r.mastery ?? 0) + 0.3 * achievement + 0.2 * (attendance ?? 100)) : 0;
        return { ...r, ...a, student_id: undefined, attendance, achievement, fixed: fixed.find((x) => x.student_id === r.id)?.n || 0, total };
      })
      .sort((x, y) => y.total - x.total || y.ayahs - x.ayahs)
      .map((r, i) => ({ ...r, rank: r.recitations ? i + 1 : null }));
  }

  route('GET', '/api/tasmee/ranking', 'sup', async ({ user, query }) => {
    await settle();
    const period = query.get('period') || 'month';
    let range;
    let key;
    if (period === 'week') {
      key = query.get('week') || isoWeek();
      range = weekRange(key);
    } else {
      key = query.get('month') || new Date().toISOString().slice(0, 7);
      range = monthRange(key);
    }
    if (!range) throw bad('الفترة غير صالحة');
    const rows = await ranking(range[0], range[1]);
    const badges = await all(
      `SELECT b.id, b.student_id, s.full_name, b.kind, b.period, b.note FROM quran_badges b JOIN quran_students s ON s.id = b.student_id WHERE b.period = $1`,
      [key]
    );
    return { period, key, from: range[0], to: range[1], ranking: rows, badges };
  });

  // 🏅 وسام: نجم الأسبوع (kind=week_star, period=2026-W49) أو الأول في الشهر (month_top, 2026-12)…
  route('POST', '/api/tasmee/badges', 'sup', async ({ user, body }) => {
    const sid = int(body.student_id, 'الطالب', 1, 1e9);
    const kind = ['week_star', 'month_top', 'mastery', 'attendance', 'custom'].includes(body.kind) ? body.kind : 'custom';
    const period = String(body.period || '').trim();
    if (!/^\d{4}-(W\d{2}|\d{2})$/.test(period)) throw bad('الفترة غير صالحة');
    await pool.query(
      `INSERT INTO quran_badges (student_id, kind, period, note, created_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (kind, period, student_id) DO UPDATE SET note = $4`,
      [sid, kind, period, text(body.note, { max: 120, name: 'الوصف' }), user.id]
    );
    const s = await one('SELECT full_name FROM quran_students WHERE id = $1', [sid]);
    await notice(sid, 'badge', `🏅 وسام لـ ${s?.full_name || ''}`, `${kind === 'week_star' ? 'نجم الأسبوع' : kind === 'month_top' ? 'الأول في الشهر' : body.note || 'وسام'} — ${period}`);
    return [201, { ok: true }];
  });
  route('DELETE', '/api/tasmee/badges/:id', 'sup', async ({ user, params }) => {
    await pool.query('DELETE FROM quran_badges WHERE id = $1', [params.id]);
    return { ok: true };
  });

  // تقرير فترة (يومي / أسبوعي / شهري): لكل طالب ما أنجزه، أخطاؤه، الأخطاء القديمة التي تجاوزها والتي يكرّرها
  route('GET', '/api/tasmee/report', 'sup', async ({ user, query }) => {
    await settle();
    const period = ['day', 'week', 'month'].includes(query.get('period')) ? query.get('period') : 'week';
    let from;
    let to;
    let key;
    if (period === 'day') {
      from = query.get('from') ? when(query.get('from'), 'اليوم') : new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
      to = new Date(new Date(from).getTime() + 86400000).toISOString();
      key = from.slice(0, 10);
    } else if (period === 'week') {
      key = query.get('week') || isoWeek();
      [from, to] = weekRange(key) || [];
    } else {
      key = query.get('month') || new Date().toISOString().slice(0, 7);
      [from, to] = monthRange(key) || [];
    }
    if (!from) throw bad('الفترة غير صالحة');
    const sid = query.get('student_id') ? Number(query.get('student_id')) : null;
    const rows = (await ranking(from, to)).filter((r) => !sid || r.id === sid);
    const students = [];
    for (const r of rows) {
      const mastered = await all(
        `SELECT ayah, word, expected, kind, count FROM quran_weak_spots WHERE student_id = $1 AND status = 'mastered' AND mastered_at >= $2 AND mastered_at < $3`,
        [r.id, from, to]
      );
      const still = await all(
        `SELECT ayah, word, expected, kind, count, retest_fail FROM quran_weak_spots WHERE student_id = $1 AND status = 'active' ORDER BY count DESC LIMIT 10`,
        [r.id]
      );
      const mistakes = await all(
        `SELECT ayah, word, kind, expected, heard FROM quran_mistakes WHERE student_id = $1 AND NOT dismissed AND kind <> 'uncertain'
         AND created_at >= $2 AND created_at < $3 ORDER BY created_at LIMIT 100`,
        [r.id, from, to]
      );
      const sessions = await all(
        `SELECT kind, label, started_at, ayahs_read, errors, repeats, score, tests FROM quran_recitations
         WHERE student_id = $1 AND started_at >= $2 AND started_at < $3 ORDER BY started_at`,
        [r.id, from, to]
      );
      const tests = sessions.flatMap((x) => x.tests || []);
      const prevFrom = new Date(new Date(from).getTime() - (new Date(to) - new Date(from))).toISOString();
      const prev = (await stats(r.id, prevFrom, from)).score;
      const s = await one('SELECT phone, guardian_phone, homework, daily_wird FROM quran_students WHERE id = $1', [r.id]);
      students.push({
        ...r,
        ...s,
        previous_mastery: prev,
        sessions,
        mistakes: mistakes.map((m) => ({ ...m, ref: refLabel(m.ayah) })),
        mastered: mastered.map((m) => ({ ...m, ref: refLabel(m.ayah) })),
        still: still.map((m) => ({ ...m, ref: refLabel(m.ayah) })),
        tests: { total: tests.length, passed: tests.filter((t) => t.passed).length },
      });
    }
    const settings = await getSetting();
    return { period, key, from, to, center: settings.center_name, supervisor_phone: settings.supervisor_phone, students };
  });

  route('GET', '/api/tasmee/audio/:id', 'sup', async ({ params }) => {
    const a = await one('SELECT mime, r2_key FROM quran_audio WHERE id = $1', [params.id]);
    const obj = a && audio ? await audio.get(a.r2_key) : null;
    if (!obj) throw new HttpError(404, 'التسجيل غير موجود');
    return new Response(obj.body, { headers: { 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=3600' } });
  });

  route('GET', '/api/tasmee/settings', 'sup', async () => {
    // سياسة الحفظ: التسجيلات الأقدم من المدة المحدّدة تُحذف من R2 ومن القاعدة
    const st = await getSetting();
    const old = await all(`DELETE FROM quran_audio WHERE created_at < now() - make_interval(days => $1) RETURNING r2_key`, [Number(st.audio_days) || 30]);
    if (old.length && audio) waitUntil(audio.delete(old.map((o) => o.r2_key)));
    return { settings: st, ai_available: !!env.AI, audio_storage: !!audio, trial: cfg.trial, max_students: Number.isFinite(cfg.maxStudents) ? cfg.maxStudents : null };
  });
  route('PUT', '/api/tasmee/settings', 'admin', async ({ user, body }) => {
    const st = {
      save_audio: !!body.save_audio,
      audio_days: int(body.audio_days ?? 30, 'مدة الحفظ', 1, 365),
      supervisor_phone: text(body.supervisor_phone, { max: 30, name: 'هاتف المشرف' }) || '',
      supervisor_email: text(body.supervisor_email, { max: 120, name: 'بريد المشرف' }) || '',
      center_name: text(body.center_name, { max: 80, name: 'اسم المركز' }) || 'مركز الصالحين',
      tests_weak: int(body.tests_weak ?? 5, 'عدد أسئلة الأخطاء السابقة', 0, 20),
      tests_similar: int(body.tests_similar ?? 2, 'عدد أسئلة المتشابهات', 0, 10),
      tests_random: int(body.tests_random ?? 2, 'عدد الأسئلة العشوائية', 0, 10),
      // محرّك الاستماع: browser (خدمة المتصفح) أو cloud (Whisper على Cloudflare Workers AI)
      asr_engine: body.asr_engine === 'cloud' ? 'cloud' : 'browser',
    };
    await pool.query(`INSERT INTO settings (key, value) VALUES ('tasmee', $1) ON CONFLICT (key) DO UPDATE SET value = $1`, [JSON.stringify(st)]);
    return { settings: st };
  });
}
