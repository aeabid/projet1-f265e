// تطبيق الجداول على قاعدة Neon يدويًا (اختياري: الـ Worker يطبّقها وحده عند أوّل طلب)
// الاستعمال: DATABASE_URL="postgresql://…neon.tech/…?sslmode=require" npm run db:migrate
import pg from 'pg';
import { migrate } from '../src/app.js';

if (!process.env.DATABASE_URL) {
  console.error('ضع DATABASE_URL (رابط Neon) قبل التشغيل');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await migrate(pool);
await pool.end();
console.log('قاعدة البيانات محدّثة');
