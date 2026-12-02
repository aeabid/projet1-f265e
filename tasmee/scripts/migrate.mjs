// تطبيق ملفات migrations/*.sql على قاعدة Neon (مرّة واحدة لكل ملف)
// الاستعمال: DATABASE_URL="postgresql://…neon.tech/…?sslmode=require" npm run db:migrate
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('ضع DATABASE_URL (رابط Neon) قبل التشغيل');
  process.exit(1);
}
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'migrations');
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(f)) continue;
  await client.query('BEGIN');
  try {
    await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
    await client.query('COMMIT');
    console.log('✓', f);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('✗', f, e.message);
    process.exit(1);
  }
}
await client.end();
console.log('قاعدة البيانات محدّثة');
