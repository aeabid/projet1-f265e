// تشغيل محلي: http://localhost:8788 — المشرف: admin / admin12345 (أو ADMIN_PASSWORD)
// القاعدة المحلية في .data/ (PGlite)؛ أو DATABASE_URL لاستعمال قاعدة Neon مباشرة
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { handle } from '../src/app.js';
import { localPool } from './local-db.mjs';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const PUBLIC = path.join(root, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };

let pool;
if (process.env.DATABASE_URL) {
  const pg = (await import('pg')).default;
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
} else pool = await localPool(process.env.DATA_DIR || path.join(root, '.data'));
const env = { ADMIN_PASSWORD: 'admin12345', ...process.env };

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const r = await handle(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), { pool, env });
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json', 'Set-Cookie': r.headers.getSetCookie() });
      res.end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    const file = path.join(PUBLIC, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
    try {
      if (!file.startsWith(PUBLIC)) throw new Error();
      const body = await fs.readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  })
  .listen(Number(process.env.PORT) || 8788, () => console.log(`المسمّع الذكي: http://localhost:${Number(process.env.PORT) || 8788}`));
