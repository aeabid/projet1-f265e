// نقطة الدخول في Cloudflare Workers: الملفات الثابتة (المصحف، الواجهة) تُقدَّم مباشرة من Cloudflare،
// وطلبات /api/* تصل إلى هنا مع اتصال Neon خاص بكل طلب (يُغلق بعد الردّ).
import { Pool } from '@neondatabase/serverless';
import { handle } from './app.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!env.DATABASE_URL) {
      // يساعد على ضبط الأسرار في Cloudflare (Settings ← Variables and Secrets، النوع Secret)
      const missing = ['DATABASE_URL', 'ADMIN_PASSWORD'].filter((k) => !env[k]);
      return Response.json({ error: 'DATABASE_URL غير مضبوط', missing_secrets: missing }, { status: 500 });
    }
    const pool = new Pool({ connectionString: env.DATABASE_URL });
    try {
      return await handle(request, { pool, env, audio: env.AUDIO || null, waitUntil: (p) => ctx.waitUntil(p) });
    } finally {
      ctx.waitUntil(pool.end());
    }
  },
};
