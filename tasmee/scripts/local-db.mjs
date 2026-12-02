// قاعدة Postgres محلية داخل Node (PGlite) — للتطوير والاختبارات دون تثبيت أي شيء
// الجداول تُطبَّق عند أوّل طلب (migrate في src/app.js)، كما في Neon
import { PGlite } from '@electric-sql/pglite';

export async function localPool(dataDir) {
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  await db.waitReady;
  // نفس واجهة pg / Neon: query(sql, params) → { rows }
  // PGlite يعالج طلبًا واحدًا في كل مرة: نرتّبها في طابور. دون معاملات: عدّة أوامر دفعة واحدة (الجداول)
  let chain = Promise.resolve();
  const query = (sql, params = []) => {
    const run = chain.then(async () => (params.length ? db.query(sql, params) : { rows: (await db.exec(sql)).at(-1)?.rows || [] }));
    chain = run.catch(() => {});
    return run;
  };
  return { query, end: () => db.close() };
}
