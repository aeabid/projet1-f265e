// كلمات السر والرموز — WebCrypto فقط (يعمل في Cloudflare Workers وفي Node 20+)
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));

// عدد التكرارات: في خطة Workers المجانية وقت المعالج محدود (≈10ms لكل طلب)، فنبقى معتدلين.
// يُحفظ العدد مع كل كلمة سر، فيمكن رفعه لاحقًا (PBKDF2_ITERATIONS) دون إبطال الحسابات القديمة.
export const DEFAULT_ITERATIONS = 20000;

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function hashPassword(password, iterations = DEFAULT_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${hex(salt)}$${hex(await derive(String(password), salt, iterations))}`;
}

export async function verifyPassword(password, stored) {
  const [alg, iter, salt, hash] = String(stored || '').split('$');
  if (alg !== 'pbkdf2' || !salt || !hash) return false;
  const got = unhex(hex(await derive(String(password), unhex(salt), Number(iter))));
  const want = unhex(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
