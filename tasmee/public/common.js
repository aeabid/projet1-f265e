// 📖 المسمّع الذكي — أدوات مشتركة: الطلبات، النوافذ، المصحف، الاستماع
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || 'تعذّر الاتصال بالخادم');
    e.status = res.status;
    throw e;
  }
  return data;
}

let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// نافذة: onOk(form) ترجع false للإبقاء عليها مفتوحة، أو ترمي خطأ يظهر فيها
function dialog({ title, body, ok = 'حفظ', cancel = 'إلغاء', onOk, danger = false }) {
  const d = $('#dlg');
  $('#dlg-title').textContent = title;
  $('#dlg-body').innerHTML = body;
  $('#dlg-err').hidden = true;
  const okBtn = $('#dlg-ok');
  okBtn.textContent = ok;
  okBtn.hidden = !ok;
  okBtn.className = `btn ${danger ? 'danger' : 'accent'}`;
  $('#dlg-cancel').textContent = cancel;
  $('#dlg-cancel').onclick = () => d.close();
  $('#dlg-form').onsubmit = async (e) => {
    e.preventDefault();
    if (!onOk) return d.close();
    okBtn.disabled = true;
    try {
      const r = await onOk($('#dlg-form'));
      if (r !== false) d.close();
    } catch (err) {
      $('#dlg-err').textContent = err.message;
      $('#dlg-err').hidden = false;
    } finally {
      okBtn.disabled = false;
    }
  };
  d.showModal();
  return d;
}
const confirmBox = (title, text, ok = 'تأكيد', danger = false) =>
  new Promise((resolve) => {
    let done = false;
    const d = dialog({ title, body: `<p>${text}</p>`, ok, danger, onOk: () => ((done = true), resolve(true)) });
    d.addEventListener('close', () => !done && resolve(false), { once: true });
  });

const fmtDuration = (s) => {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} س ${m} د` : m ? `${m} د` : `${s} ث`;
};
const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const fmtDate = (d, withTime = true) => {
  if (!d) return '—';
  const x = new Date(d);
  const date = `${DAYS[x.getDay()]} ${x.getDate()}/${x.getMonth() + 1}`;
  return withTime ? `${date} · ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}` : date;
};
const fmtTime = (d) => (d ? new Date(d).toTimeString().slice(0, 5) : '—');
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const KIND_AR = { wrong: 'كلمة خاطئة', skip: 'إسقاط', added: 'زيادة', order: 'تقديم وتأخير', repeat: 'تكرار', tajweed: 'تجويد / أداء', uncertain: 'للمراجعة' };
const REC_KIND_AR = { main: 'تسميع', weak: 'الأخطاء السابقة', similar: 'المتشابهات', random: 'اختبار عشوائي' };
const BADGE_AR = { week_star: ['⭐', 'نجم الأسبوع'], month_top: ['🏆', 'الأول في الشهر'], mastery: ['💎', 'وسام الإتقان'], attendance: ['📅', 'وسام المواظبة'], custom: ['🏅', 'وسام'] };
const waLink = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '').replace(/^0+/, '').replace(/^(\d{8})$/, '216$1')}?text=${encodeURIComponent(text)}`;
// الأسبوع ISO (مثال 2026-W49)
function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  return `${y}-W${String(Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7)).padStart(2, '0')}`;
}
const logoMark = '<div class="logo-mark" aria-hidden="true"></div>';
const micSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

// ---------- المصحف ----------
let mushafPromise = null;
const loadMushaf = () =>
  (mushafPromise ??= fetch('qalun.json')
    .then((r) => {
      if (!r.ok) throw new Error('تعذّر تحميل المصحف');
      return r.json();
    })
    .then((d) => Quran.build(d))
    .catch((e) => {
      mushafPromise = null;
      throw e;
    }));

// يرسم الآيات من..إلى صفحةً صفحة، كل كلمة في <span class="w" data-i>
function mushafHtml(M, from, to, { wordIndex = true } = {}) {
  let html = '';
  let page = null;
  let i = 0;
  let open = false;
  for (let id = from; id <= to; id++) {
    const a = M.ayahs[id - 1];
    if (a.page !== page) {
      if (open) html += '</div>';
      html += `<div class="page-sep">صفحة ${Quran.arNum(a.page)} · الجزء ${Quran.arNum(a.juz)}</div>`;
      page = a.page;
      open = false;
    }
    if (a.aya === 1) {
      if (open) html += '</div>';
      open = false;
      html += `<div class="sura-head">سُورَةُ ${esc(M.suras[a.sura - 1].name)}</div>`;
      if (a.sura !== 1 && a.sura !== 9) html += `<div class="basmala">${Quran.BASMALA}</div>`;
    }
    if (!open) {
      html += '<div class="qtext">';
      open = true;
    }
    html += `<span class="ay" data-ayah="${id}">${a.quarterStart ? '<span class="rub">۞ </span>' : ''}${a.words
      .map((w) => (wordIndex ? `<span class="w" data-i="${i++}">${esc(w)}</span>` : `<span class="w">${esc(w)}</span>`))
      .join(' ')} <span class="mk">${Quran.arNum(a.aya)}</span></span> `;
  }
  if (open) html += '</div>';
  return html;
}

// ---------- الاستماع (Web Speech API) ----------
// يعيد تشغيل المحرّك وحده عند الصمت، ويتجنّب تكرار النص النهائي (مشكلة Chrome على أندرويد)
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
class Listener {
  constructor({ onFinal, onInterim, onError, lang = 'ar-SA' }) {
    Object.assign(this, { onFinal, onInterim, onError, lang });
    this.active = false;
    this.rec = null;
  }
  static supported() {
    return !!SpeechRec;
  }
  start() {
    if (!SpeechRec) throw new Error('المتصفح لا يدعم التعرّف على الصوت');
    this.active = true;
    this._spawn();
  }
  _spawn() {
    const rec = new SpeechRec();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    // بدائل المحرّك: إن ظهرت الكلمة الصحيحة في أحدها فلا نحكم بخطأ
    rec.maxAlternatives = 5;
    let done = 0;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = Math.max(e.resultIndex, done); i < e.results.length; i++) {
        const r = e.results[i];
        const t = r[0].transcript.trim();
        if (r.isFinal) {
          done = i + 1;
          const alts = [];
          for (let k = 1; k < r.length; k++) alts.push(r[k].transcript.trim());
          const fresh = this._fresh(t);
          if (fresh) this.onFinal(fresh, alts, t);
        } else interim += ' ' + t;
      }
      this.onInterim?.(interim.trim());
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.active = false;
        this.onError?.('لم يُسمح باستعمال الميكروفون. اسمح به من إعدادات المتصفح ثم أعد المحاولة.');
      } else if (e.error === 'network') this.onError?.('التعرّف على الصوت يحتاج اتصالًا بالإنترنت.');
    };
    rec.onend = () => {
      if (this.active) setTimeout(() => this.active && this._spawn(), 150);
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {}
  }
  // أندرويد: النتيجة النهائية قد تعيد كل ما سبق أو جزءًا منه. نحذف من بدايتها أطول جزء يطابق آخر ما سُمع.
  _fresh(t) {
    const toks = t.split(/\s+/).filter(Boolean);
    const hist = (this.history ||= []);
    let k = Math.min(toks.length, hist.length);
    for (; k > 0; k--) {
      let same = true;
      for (let x = 0; x < k && same; x++) same = hist[hist.length - k + x] === toks[x];
      if (same) break;
    }
    const fresh = toks.slice(k);
    hist.push(...fresh);
    if (hist.length > 60) hist.splice(0, hist.length - 60);
    return fresh.join(' ');
  }
  stop() {
    this.active = false;
    try {
      this.rec?.stop();
    } catch {}
  }
}

// تسجيل الصوت (اختياري، إن فعّله المشرف)
class Recorder {
  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.chunks = [];
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => window.MediaRecorder?.isTypeSupported?.(t));
      this.mr = new MediaRecorder(this.stream, type ? { mimeType: type, audioBitsPerSecond: 24000 } : undefined);
      this.mr.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
      this.mr.start(1000);
    } catch {
      this.mr = null;
    }
  }
  async stop() {
    if (!this.mr) return null;
    await new Promise((r) => {
      this.mr.onstop = r;
      this.mr.stop();
    });
    this.stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(this.chunks, { type: this.mr.mimeType });
    if (blob.size > 3_000_000) return null;
    return new Promise((r) => {
      const fr = new FileReader();
      fr.onload = () => r(fr.result);
      fr.readAsDataURL(blob);
    });
  }
}
