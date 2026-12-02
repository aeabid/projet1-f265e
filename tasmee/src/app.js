// 📖 المسمّع الذكي — الواجهة البرمجية (مستقلة: Cloudflare Workers + Neon)
// handle(request, { pool, env }) — pool: أي كائن له query(sql, params) → { rows } (Neon Pool، pg، أو PGlite في الاختبارات)
import { hashPassword, verifyPassword, randomToken, sha256, DEFAULT_ITERATIONS } from './security.js';
import { registerTasmee } from './routes.js';
import { MIGRATIONS } from './migrations.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function text(value, { required = false, max = 2000, name = 'الحقل' } = {}) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (required && !v) throw new HttpError(400, `${name} إجباري`);
  if (v.length > max) throw new HttpError(400, `${name} طويل جدًا`);
  return v || null;
}
const cleanCredential = (v) => String(v ?? '').replace(/[‎‏‪-‮⁦-⁩﻿ ]/g, '').trim();
const parseCookies = (h = '') =>
  Object.fromEntries(
    h.split(';').map((p) => p.trim()).filter((p) => p.includes('=')).map((p) => [p.slice(0, p.indexOf('=')), decodeURIComponent(p.slice(p.indexOf('=') + 1))])
  );

export const COOKIES = { sup: 'msid', student: 'qsid' };
const SESSION_TTL_S = { sup: 14 * 86400, student: 60 * 86400 };
// حماية من التخمين: 8 محاولات فاشلة في 15 دقيقة لنفس الاسم أو نفس العنوان
const MAX_FAILURES = 8;

// إعدادات البيئة (wrangler.toml / متغيّرات Cloudflare)
export function config(env = {}) {
  const trial = String(env.TRIAL ?? '0') === '1';
  return {
    trial,
    maxStudents: trial ? Number(env.TRIAL_MAX_STUDENTS) || 15 : Infinity,
    iterations: Number(env.PBKDF2_ITERATIONS) || DEFAULT_ITERATIONS,
    timezone: env.TIMEZONE || 'Africa/Tunis',
    centerName: env.CENTER_NAME || 'مركز الصالحين',
  };
}

// auth: null (للجميع؛ الطالب يُتحقَّق منه داخل المسار)، 'sup' (مشرف)، 'admin' (المشرف العام)
function compile(method, path, auth, handler) {
  const keys = [];
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '(\\d{1,9})')) + '$');
  return { method, re, keys, auth, handler };
}
const routes = [];
const route = (...a) => routes.push(compile(...a));

// ---------- الجلسات ----------
export async function newSession(pool, kind, accountId) {
  const token = randomToken();
  await pool.query('DELETE FROM auth_sessions WHERE expires_at <= now()');
  await pool.query(
    `INSERT INTO auth_sessions (token_hash, kind, account_id, expires_at) VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [await sha256(token), kind, accountId, SESSION_TTL_S[kind]]
  );
  return { token, maxAge: SESSION_TTL_S[kind] };
}
export async function sessionAccount(pool, request, kind) {
  const token = parseCookies(request.headers.get('cookie') || '')[COOKIES[kind]];
  if (!token) return null;
  const r = await pool.query(`SELECT account_id FROM auth_sessions WHERE token_hash = $1 AND kind = $2 AND expires_at > now()`, [await sha256(token), kind]);
  return r.rows[0]?.account_id ?? null;
}
export async function dropSession(pool, request, kind) {
  const token = parseCookies(request.headers.get('cookie') || '')[COOKIES[kind]];
  if (token) await pool.query('DELETE FROM auth_sessions WHERE token_hash = $1', [await sha256(token)]);
}
// يرمي 429 إن كثرت المحاولات الفاشلة، وإلا يعيد دالة تسجّل فشلًا جديدًا
export async function guardLogin(pool, request, username) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const keys = [`u:${String(username).toLowerCase()}`, `ip:${ip}`];
  await pool.query(`DELETE FROM login_failures WHERE at < now() - interval '1 day'`);
  const r = await pool.query(`SELECT COUNT(*)::int AS n FROM login_failures WHERE key = ANY($1) AND at > now() - interval '15 minutes'`, [keys]);
  if (r.rows[0].n >= MAX_FAILURES) throw new HttpError(429, 'محاولات كثيرة. أعد المحاولة بعد 15 دقيقة.');
  return async () => {
    for (const k of keys) await pool.query('INSERT INTO login_failures (key) VALUES ($1)', [k]);
  };
}

// فحص سريع بعد النشر: الخادم يعمل، والقاعدة متّصلة وجداولها موجودة
route('GET', '/api/health', null, async ({ pool, cfg }) => {
  const r = await pool.query('SELECT COUNT(*)::int AS n FROM schema_migrations');
  return { ok: true, database: true, migrations: r.rows[0].n, trial: cfg.trial };
});

// ---------- المشرفون ----------
route('POST', '/api/sup/login', null, async ({ pool, body, request, setCookie }) => {
  const username = cleanCredential(body.username);
  const fail = await guardLogin(pool, request, username);
  const s = username ? (await pool.query('SELECT id, password_hash, active FROM supervisors WHERE lower(username) = lower($1)', [username])).rows[0] : null;
  if (!s || !(await verifyPassword(cleanCredential(body.password), s.password_hash))) {
    await fail();
    throw new HttpError(401, 'اسم المستخدم أو كلمة السر غير صحيحة');
  }
  if (!s.active) throw new HttpError(403, 'الحساب موقوف');
  const { token, maxAge } = await newSession(pool, 'sup', s.id);
  setCookie(COOKIES.sup, token, maxAge);
  await pool.query('UPDATE supervisors SET last_seen = now() WHERE id = $1', [s.id]);
  return { ok: true };
});
route('POST', '/api/sup/logout', null, async ({ pool, request, setCookie }) => {
  await dropSession(pool, request, 'sup');
  setCookie(COOKIES.sup, '', 0);
  return { ok: true };
});
route('POST', '/api/sup/password', 'sup', async ({ pool, sup, body, cfg }) => {
  const row = (await pool.query('SELECT password_hash FROM supervisors WHERE id = $1', [sup.id])).rows[0];
  if (!(await verifyPassword(cleanCredential(body.current), row.password_hash))) throw new HttpError(400, 'كلمة السر الحالية غير صحيحة');
  const next = cleanCredential(body.next);
  if (next.length < 8) throw new HttpError(400, 'كلمة سر المشرف 8 أحرف على الأقل');
  await pool.query('UPDATE supervisors SET password_hash = $1 WHERE id = $2', [await hashPassword(next, cfg.iterations), sup.id]);
  return { ok: true };
});
route('GET', '/api/supervisors', 'admin', async ({ pool }) => ({
  supervisors: (await pool.query('SELECT id, username, full_name, role, active, last_seen, created_at FROM supervisors ORDER BY id')).rows,
}));
route('POST', '/api/supervisors', 'admin', async ({ pool, body, cfg }) => {
  const username = cleanCredential(body.username);
  if (!/^[\w.@-]{3,40}$/.test(username)) throw new HttpError(400, 'اسم المستخدم: من 3 إلى 40 حرفًا لاتينيًا');
  const pw = cleanCredential(body.password);
  if (pw.length < 8) throw new HttpError(400, 'كلمة سر المشرف 8 أحرف على الأقل');
  if ((await pool.query('SELECT 1 FROM supervisors WHERE lower(username) = lower($1)', [username])).rows.length) throw new HttpError(409, 'اسم المستخدم مستعمل');
  const r = await pool.query(
    `INSERT INTO supervisors (username, password_hash, full_name, role) VALUES ($1, $2, $3, $4) RETURNING id`,
    [username, await hashPassword(pw, cfg.iterations), text(body.full_name, { required: true, max: 120, name: 'الاسم' }), body.role === 'admin' ? 'admin' : 'supervisor']
  );
  return [201, { id: r.rows[0].id }];
});
route('PUT', '/api/supervisors/:id', 'admin', async ({ pool, params, body, sup, cfg }) => {
  if (params.id === sup.id && (body.active === false || body.role === 'supervisor')) throw new HttpError(400, 'لا يمكنك إيقاف حسابك أو سحب صلاحيتك');
  await pool.query('UPDATE supervisors SET full_name = COALESCE($2, full_name), role = $3, active = $4 WHERE id = $1', [
    params.id, text(body.full_name, { max: 120, name: 'الاسم' }), body.role === 'admin' ? 'admin' : 'supervisor', body.active !== false,
  ]);
  const pw = cleanCredential(body.password);
  if (pw) {
    if (pw.length < 8) throw new HttpError(400, 'كلمة سر المشرف 8 أحرف على الأقل');
    await pool.query('UPDATE supervisors SET password_hash = $2 WHERE id = $1', [params.id, await hashPassword(pw, cfg.iterations)]);
  }
  if (pw || body.active === false) await pool.query(`DELETE FROM auth_sessions WHERE kind = 'sup' AND account_id = $1`, [params.id]);
  return { ok: true };
});


// تطبيق الجداول الناقصة (مرّة لكل نسخة من الخادم؛ كل ملف يُطبَّق مرّة واحدة في عمر القاعدة)
export async function migrate(pool) {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  for (const m of MIGRATIONS) {
    if (done.has(m.name)) continue;
    await pool.query(m.sql);
    await pool.query('INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [m.name]);
  }
}

// أول تشغيل: الجداول، ثم حساب «admin» من المتغيّر السرّي ADMIN_PASSWORD
let bootstrapped = false;
async function bootstrap(pool, env, cfg) {
  if (bootstrapped) return;
  await migrate(pool);
  const has = (await pool.query('SELECT 1 FROM supervisors LIMIT 1')).rows.length;
  if (!has && env.ADMIN_PASSWORD) {
    await pool.query(
      `INSERT INTO supervisors (username, password_hash, full_name, role) VALUES ('admin', $1, 'المشرف العام', 'admin') ON CONFLICT (username) DO NOTHING`,
      [await hashPassword(env.ADMIN_PASSWORD, cfg.iterations)]
    );
  }
  bootstrapped = true;
}

export async function handle(request, { pool, env = {}, audio = null, waitUntil = () => {} }) {
  const url = new URL(request.url);
  const cfg = config(env);
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  const cookies = [];
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  const setCookie = (name, value, maxAge) => cookies.push(`${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
  const respond = (status, data) => {
    const res = new Response(JSON.stringify(data), { status, headers });
    for (const c of cookies) res.headers.append('Set-Cookie', c);
    return res;
  };
  try {
    // الطلبات التي تغيّر شيئًا تأتي من نفس الموقع فقط
    if (!['GET', 'HEAD'].includes(request.method)) {
      const origin = request.headers.get('origin');
      if (origin && origin !== url.origin) throw new HttpError(403, 'طلب من موقع آخر');
    }
    await bootstrap(pool, env, cfg);
    // مسارات الطالب والغرفة والتقارير: مربوطة باتصال هذا الطلب بقاعدة البيانات
    const local = [];
    registerTasmee({
      route: (...a) => local.push(compile(...a)),
      one: async (q, p = []) => (await pool.query(q, p)).rows[0] || null,
      all: async (q, p = []) => (await pool.query(q, p)).rows,
      pool, HttpError, text, cfg, audio, waitUntil, env,
    });
    const match = [...routes, ...local].filter((r) => r.re.test(url.pathname)).find((r) => r.method === request.method);
    if (!match) throw new HttpError(404, 'غير موجود');
    let sup = null;
    const supId = await sessionAccount(pool, request, 'sup');
    if (supId) {
      sup = (await pool.query('SELECT id, username, full_name, role, active, last_seen FROM supervisors WHERE id = $1', [supId])).rows[0] || null;
      if (sup && !sup.active) sup = null;
      if (sup && (!sup.last_seen || Date.now() - new Date(sup.last_seen).getTime() > 300000)) await pool.query('UPDATE supervisors SET last_seen = now() WHERE id = $1', [sup.id]);
    }
    if (match.auth && !sup) throw new HttpError(401, 'يجب تسجيل الدخول');
    if (match.auth === 'admin' && sup.role !== 'admin') throw new HttpError(403, 'للمشرف العام فقط');
    let body = {};
    if (!['GET', 'HEAD'].includes(request.method)) {
      const raw = await request.text();
      if (raw.length > 6_000_000) throw new HttpError(413, 'الطلب كبير جدًا');
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          throw new HttpError(400, 'طلب غير صالح');
        }
        if (!body || typeof body !== 'object') body = {};
      }
    }
    const m = url.pathname.match(match.re);
    const params = Object.fromEntries(match.keys.map((k, i) => [k, Number(m[i + 1])]));
    const result = await match.handler({ pool, env, cfg, audio, waitUntil, sup, user: sup, request, params, query: url.searchParams, body, setCookie });
    if (result instanceof Response) return result;
    return Array.isArray(result) ? respond(result[0], result[1]) : respond(200, result);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    return respond(status, { error: status === 500 ? 'خطأ في الخادم' : err.message });
  }
}
