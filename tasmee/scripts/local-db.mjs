// قاعدة Postgres محلية داخل Node (PGlite) — للتطوير والاختبارات دون تثبيت أي شيء
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'migrations');

export async function localPool(dataDir) {
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  await db.waitReady;
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  for (const f of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await db.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'));
    await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
  }
  // نفس واجهة pg / Neon: query(sql, params) → { rows }
  // PGlite يعالج طلبًا واحدًا في كل مرة: نرتّبها في طابور
  let chain = Promise.resolve();
  const query = (sql, params = []) => {
    const run = chain.then(() => db.query(sql, params));
    chain = run.catch(() => {});
    return run;
  };
  return { query, end: () => db.close() };
}
