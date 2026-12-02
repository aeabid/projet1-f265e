// جداول القاعدة (مصدرها الوحيد): تُطبَّق وحدها عند أوّل طلب على Neon، وبـ npm run db:migrate، وفي PGlite محليًا
// لا تعدّل ملفًا طُبّق سابقًا: أضف عنصرًا جديدًا في آخر القائمة
export const MIGRATIONS = [
  {
    name: '001_init.sql',
    sql: `-- 📖 المسمّع الذكي — قاعدة البيانات (Neon / PostgreSQL)
-- تُطبَّق بـ: npm run db:migrate (انظر README)

-- المشرفون: admin (يدير المشرفين والإعدادات) أو supervisor
CREATE TABLE IF NOT EXISTS supervisors (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'supervisor',
  active BOOLEAN NOT NULL DEFAULT true,
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- جلسات الدخول (للمشرفين والطلبة): يُحفظ بصمة الرمز (SHA-256) لا الرمز نفسه
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  account_id INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_account ON auth_sessions (kind, account_id);

-- محاولات الدخول الفاشلة (حماية من التخمين)
CREATE TABLE IF NOT EXISTS login_failures (
  key TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_failures_key ON login_failures (key, at);

-- إعدادات عامة (JSON)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

-- الآيات تُعرَّف برقمها في المصحف كاملًا (من 1 إلى 6214، العدّ المدني الأخير — رواية قالون)

-- الطلبة: يسجّلهم المشرف مسبقًا، ولهم حساب خاص بالغرفة (منفصل عن حسابات فيد)
CREATE TABLE IF NOT EXISTS quran_students (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone TEXT,
  guardian_phone TEXT,
  email TEXT,
  birth_year INTEGER,
  level TEXT,
  riwaya TEXT NOT NULL DEFAULT 'qalun',
  -- المحفوظ: قائمة أرقام السور
  memorized JSONB NOT NULL DEFAULT '[]',
  -- الورد اليومي (نصّ يكتبه المشرف) والأهداف
  daily_wird TEXT,
  weekly_goal TEXT,
  monthly_goal TEXT,
  -- الواجب المطلوب للحصة القادمة
  homework TEXT,
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- المواعيد: لا يدخل الطالب الغرفة إلا إذا فتحها المشرف لموعده
-- status: scheduled (مبرمج)، open (الغرفة مفتوحة)، done (انتهت)، absent (غياب)، cancelled (ألغاه الطالب أو المشرف)
CREATE TABLE IF NOT EXISTS quran_appointments (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES quran_students(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'scheduled',
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT,
  -- أُلغي قبل أقل من 24 ساعة من الموعد
  cancelled_late BOOLEAN NOT NULL DEFAULT false,
  opened_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  opened_by INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
  -- دخول الطالب وخروجه
  entered_at TIMESTAMPTZ,
  left_at TIMESTAMPTZ,
  -- الواجب الذي حُدّد في نهاية هذه الحصة
  homework TEXT,
  supervisor_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quran_appointments_student ON quran_appointments (student_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS quran_appointments_day ON quran_appointments (starts_at);

-- كل حصة تسميع (أو اختبار) داخل الغرفة
-- kind: main (التسميع)، weak (اختبار الأخطاء السابقة)، similar (المتشابهات)، random (اختبار عشوائي)
CREATE TABLE IF NOT EXISTS quran_recitations (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES quran_students(id) ON DELETE CASCADE,
  appointment_id INTEGER REFERENCES quran_appointments(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'main',
  from_ayah INTEGER NOT NULL,
  to_ayah INTEGER NOT NULL,
  label TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  duration_s INTEGER NOT NULL DEFAULT 0,
  ayahs_read INTEGER NOT NULL DEFAULT 0,
  words_total INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  repeats INTEGER NOT NULL DEFAULT 0,
  -- نسبة الإتقان من 100
  score INTEGER,
  -- المقاطع والآيات التي أعادها: { "ayah": عدد }
  repeat_map JSONB NOT NULL DEFAULT '{}',
  -- نتائج الاختبارات القبلية: [{ kind, ayah, word, passed }]
  tests JSONB NOT NULL DEFAULT '[]',
  -- ما لم يجزم به النظام ويحتاج مراجعة المشرف
  needs_review BOOLEAN NOT NULL DEFAULT false,
  reviewed_by INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS quran_recitations_student ON quran_recitations (student_id, started_at DESC);

-- كل خطأ في كل حصة
-- kind: wrong (كلمة خاطئة)، skip (إسقاط)، added (زيادة)، order (تقديم وتأخير)، repeat (تكرار)، tajweed (تجويد)، uncertain (لم يجزم النظام)
CREATE TABLE IF NOT EXISTS quran_mistakes (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES quran_students(id) ON DELETE CASCADE,
  recitation_id INTEGER REFERENCES quran_recitations(id) ON DELETE CASCADE,
  ayah INTEGER NOT NULL,
  word INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,
  expected TEXT,
  heard TEXT,
  -- المشرف ألغى الخطأ (النظام أخطأ) أو أكّده
  dismissed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quran_mistakes_student ON quran_mistakes (student_id, created_at DESC);

-- 🧠 الذاكرة الذكية: موضع كل خطأ عند الطالب، عدد تكراره، وحالته (ما زال / أتقنه)
CREATE TABLE IF NOT EXISTS quran_weak_spots (
  student_id INTEGER NOT NULL REFERENCES quran_students(id) ON DELETE CASCADE,
  ayah INTEGER NOT NULL,
  word INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,
  expected TEXT,
  count INTEGER NOT NULL DEFAULT 1,
  -- نجاحات متتالية في إعادة الاختبار (2 = أتقنه)
  streak INTEGER NOT NULL DEFAULT 0,
  retest_pass INTEGER NOT NULL DEFAULT 0,
  retest_fail INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  first_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  mastered_at TIMESTAMPTZ,
  PRIMARY KEY (student_id, ayah, word)
);

-- متابعة الورد اليومي
CREATE TABLE IF NOT EXISTS quran_wird_log (
  student_id INTEGER NOT NULL REFERENCES quran_students(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  wird TEXT,
  done BOOLEAN NOT NULL DEFAULT false,
  done_at TIMESTAMPTZ,
  PRIMARY KEY (student_id, day)
);

-- 🏅 الأوسمة: نجم الأسبوع، الأول في الشهر…
CREATE TABLE IF NOT EXISTS quran_badges (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES quran_students(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  period TEXT NOT NULL,
  note TEXT,
  created_by INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, period, student_id)
);

-- 🔔 تنبيهات المشرف (تقرير كل حصة، خطأ متكرّر، إلغاء…)
CREATE TABLE IF NOT EXISTS quran_notices (
  id SERIAL PRIMARY KEY,
  student_id INTEGER REFERENCES quran_students(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  seen BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quran_notices_recent ON quran_notices (created_at DESC);

-- 🎙️ تسجيلات الصوت (اختيارية، يفعّلها المشرف): تُحذف آليًا بعد المدة المحدّدة في الإعدادات
-- الملف نفسه في Cloudflare R2 (المفتاح r2_key)، لا في قاعدة البيانات
CREATE TABLE IF NOT EXISTS quran_audio (
  id SERIAL PRIMARY KEY,
  recitation_id INTEGER NOT NULL REFERENCES quran_recitations(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    name: '002_transcript.sql',
    // «ما سمعه النظام»: النص الخام من محرّك الصوت مع كل مقطع (لمراجعة المشرف ولتحسين المسمّع)
    sql: `ALTER TABLE quran_recitations ADD COLUMN IF NOT EXISTS transcript JSONB;`,
  },
  {
    name: '003_tajweed_rule.sql',
    // باب التجويد لكل خطأ تجويد (من أبواب سلسلة الشيخ البارودي: madd، hamz، ghunna…)
    sql: `ALTER TABLE quran_mistakes ADD COLUMN IF NOT EXISTS rule TEXT;
ALTER TABLE quran_weak_spots ADD COLUMN IF NOT EXISTS rule TEXT;`,
  },
];
