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

// ---------- الأيقونات (خطّية موحّدة) ----------
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16.2v.3"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  book: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5"/><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.8c2 .6 3.2 2.3 3.5 5.2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3.5M8.5 20.5h7M9.5 17.5h5"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  back: '<path d="M9 6l6 6-6 6"/>',
  // الاتجاه صريح (لا قلب بالـ CSS): «›» السابقة يمينًا، «‹» التالية يسارًا
  chevR: '<path d="M9 6l6 6-6 6"/>',
  chevL: '<path d="M15 6l-6 6 6 6"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.5"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  printer: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
  send: '<path d="M21 3 3 10.5l7 2.5 2.5 7z"/><path d="M10 13l5-5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 3 0-3 0-6 1-8.5z"/>',
};
const ic = (name, size = 22) =>
  `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
// حلقة تقدّم (نسبة مئوية)
const ring = (p, size = 96, label = '') => {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, p || 0));
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" class="ring-bg"/><circle cx="50" cy="50" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}"/></svg><div class="ring-in"><b class="num">${Math.round(v)}%</b>${label ? `<small>${label}</small>` : ''}</div></div>`;
};
const initials = (name) => String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(' ');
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
// ---------- المصحف صفحاتٍ (كالمصحف الورقي) ----------
// صفحة كاملة كالمصحف المطبوع: 15 سطرًا (رأس السورة والبسملة في أسطرهما)، والكلمات داخل المقطع وحدها تحمل data-i
function mushafPagesHtml(M, from, to) {
  const first = M.ayahs[from - 1].page;
  const lastA = M.ayahs[to - 1];
  const last = lastA.lines && /[A-Z]/.test(lastA.lines) ? lastA.page + 1 : lastA.page;
  // ترتيب كلمات المقطع في الجلسة
  const order = new Map();
  let i = 0;
  for (let id = from; id <= to; id++) M.ayahs[id - 1].words.forEach((w, wi) => order.set(`${id}:${wi}`, i++));
  let html = '';
  for (let p = first; p <= last; p++) {
    const rows = M.pageLines(p);
    const body = rows
      .map((row) => {
        if (row.head) return `<div class="ln head"><span class="sura-frame">سُورَةُ ${esc(M.suras[row.head - 1].name)}</span></div>`;
        if (row.basmala) return `<div class="ln basm"><span>${Quran.BASMALA}</span></div>`;
        if (!row.length) return '<div class="ln"></div>';
        // آيات السطر: كل كلمة في <span class="w">، وعلامة الآية بعد آخر كلمة
        return `<div class="ln txt">${row
          .map((t) => {
            const a = M.ayahs[t.id - 1];
            const out = t.id < from || t.id > to ? ' out' : '';
            if (t.mark) return `<span class="mk${out}" data-ayah="${t.id}">${Quran.arNum(a.aya)}</span>`;
            const k = order.get(`${t.id}:${t.wi}`);
            const rub = t.wi === 0 && a.quarterStart ? '<span class="rub">۞</span>' : '';
            return `${rub}<span class="w${out}" data-ayah="${t.id}"${k !== undefined ? ` data-i="${k}"` : ''}>${esc(a.words[t.wi])}</span>`;
          })
          .join('')}</div>`;
      })
      .join('');
    const a0 = M.ayahs[(M.pages[p] || [from])[0] - 1];
    html += `<section class="mpage${p <= 2 ? ' opening' : ''}" data-page="${p}" data-sura="${esc(M.suras[a0.sura - 1].name)}" data-juz="${a0.juz}" data-q="${M.quarterOf(a0.id)}" hidden>
      <div class="mpage-body">${body}</div></section>`;
  }
  return html;
}

// حجم الخطّ: 15 سطرًا تملأ ارتفاع الصفحة، وأطول سطر يملأ عرضها (ثم تُوزَّع الكلمات على العرض كاملًا)
function fitPage(pageEl) {
  const body = pageEl.querySelector('.mpage-body');
  const lines = [...body.querySelectorAll('.ln')];
  if (!lines.length || !body.clientHeight) return;
  const n = Math.max(lines.length, pageEl.classList.contains('opening') ? 8 : 15);
  const lh = body.clientHeight / n;
  body.style.setProperty('--lh', `${lh}px`);
  // خطّ كبير بقدر ما يسمح ارتفاع السطر، ثم يُصغَّر كل سطر طويل وحده ليدخل في العرض (كضبط أسطر المصحف)
  const fs = Math.min(lh * 0.58, body.clientWidth / 9.5);
  body.style.fontSize = `${fs}px`;
  body.classList.add('measure');
  const W = body.clientWidth * 0.985;
  const widths = lines.map((l) => {
    l.style.fontSize = '';
    return l.classList.contains('txt') ? l.scrollWidth : 0;
  });
  body.classList.remove('measure');
  // حجم موحّد يناسب أغلب الأسطر (80%)، ولا يُصغَّر وحده إلا السطر الأطول من العرض
  const sorted = widths.filter(Boolean).sort((x, y) => x - y);
  const p80 = sorted[Math.floor(sorted.length * 0.8)] || W;
  const base = fs * Math.min(1, W / p80);
  body.style.fontSize = `${base}px`;
  lines.forEach((l, k) => {
    const w = (widths[k] * base) / fs;
    if (w > W) l.style.fontSize = `${(base * W) / w}px`;
  });
}

// التنقّل بين الصفحات: أزرار وسحب. RTL: السحب نحو اليمين = الصفحة التالية (كقلب ورقة المصحف)
function pager(root, { onChange } = {}) {
  const pages = $$('.mpage', root);
  let cur = 0;
  const show = (k, manual = false) => {
    k = Math.max(0, Math.min(pages.length - 1, k));
    if (k === cur && !pages[k].hidden) return;
    pages.forEach((el, j) => (el.hidden = j !== k));
    const dir = k > cur ? 'fwd' : 'back';
    cur = k;
    pages[k].classList.remove('flip-fwd', 'flip-back');
    void pages[k].offsetWidth;
    pages[k].classList.add(`flip-${dir}`);
    fitPage(pages[k]);
    onChange?.(Number(pages[k].dataset.page), manual, k, pages.length);
  };
  const showPage = (p, manual = false) => {
    const k = pages.findIndex((el) => Number(el.dataset.page) === p);
    if (k >= 0) show(k, manual);
  };
  let x0 = null;
  let y0 = null;
  root.addEventListener('touchstart', (e) => ((x0 = e.touches[0].clientX), (y0 = e.touches[0].clientY)), { passive: true });
  root.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) show(cur + (dx > 0 ? 1 : -1), true);
  });
  // لمس طرف الصفحة: الطرف الأيسر = التالية، الأيمن = السابقة (كقلب ورقة المصحف)
  root.addEventListener('click', (e) => {
    if (e.target.closest('button, a')) return;
    const r = root.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (x < r.width * 0.12) show(cur + 1, true);
    else if (x > r.width * 0.88) show(cur - 1, true);
  });
  addEventListener('resize', () => pages[cur] && fitPage(pages[cur]));
  pages.length && show(0);
  return { show, showPage, next: () => show(cur + 1, true), prev: () => show(cur - 1, true), get index() { return cur; }, get count() { return pages.length; }, pageOf: (k) => Number(pages[k]?.dataset.page) };
}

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

// ---------- الاستماع عبر Whisper (Cloudflare) ----------
// يسجّل الصوت ويقطعه عند وقفات القارئ (أو كل 14 ثانية)، ويرسل كل قطعة إلى الخادم، والنصوص تصل بترتيبها
class CloudListener {
  constructor({ onFinal, onInterim, onError }) {
    Object.assign(this, { onFinal, onInterim, onError });
    this.chain = Promise.resolve();
    this.active = false;
  }
  static supported() {
    return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  }
  async start() {
    this.active = true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch {
      this.active = false;
      this.onError?.('لم يُسمح باستعمال الميكروفون. اسمح به من إعدادات المتصفح ثم أعد المحاولة.');
      return;
    }
    this.type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const an = this.ctx.createAnalyser();
    an.fftSize = 1024;
    this.ctx.createMediaStreamSource(this.stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    let floor = 0.01;
    this._newRec();
    this.timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      floor = Math.min(Math.max(floor * 0.995 + rms * 0.005, 0.003), 0.05); // ضجيج المكان
      const now = Date.now();
      if (rms > Math.max(0.015, floor * 2.5)) {
        this.spoke = true;
        this.silent = null;
      } else if (this.spoke && !this.silent) this.silent = now;
      const len = now - this.t0;
      // وقفة (≥ 0.7 ث) بعد كلام، أو 14 ثانية: نقطع ونرسل
      if ((this.spoke && this.silent && now - this.silent > 700 && len > 1500) || len > 14000) this._cut();
    }, 100);
  }
  _newRec() {
    const mr = new MediaRecorder(this.stream, this.type ? { mimeType: this.type, audioBitsPerSecond: 32000 } : undefined);
    const chunks = [];
    const spoke = () => this.spoke;
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      if (mr._hadSpeech) this._send(new Blob(chunks, { type: mr.mimeType }));
    };
    mr.start();
    this.mr = mr;
    this.t0 = Date.now();
    this.spoke = false;
    this.silent = null;
    mr._spoke = spoke;
  }
  _cut() {
    const old = this.mr;
    old._hadSpeech = this.spoke;
    if (this.active) this._newRec();
    if (old.state !== 'inactive') old.stop();
  }
  _send(blob) {
    if (blob.size < 1500) return;
    const req = new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.readAsDataURL(blob);
    })
      .then((audio) => api('POST', '/api/tasmee/me/asr', { audio }))
      .then((r) => r.text)
      .catch((e) => (this.onError?.(e.message), ''));
    this.onInterim?.('…');
    this.chain = this.chain.then(() => req).then((t) => {
      if (t) this.onFinal(t, [], t);
      this.onInterim?.('');
    });
  }
  stop() {
    this.active = false;
    clearInterval(this.timer);
    if (this.mr) this._cut();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
  }
  // ينتظر وصول آخر النصوص (قبل حساب نتيجة المقطع)
  async flush() {
    this.stop();
    await new Promise((r) => setTimeout(r, 300));
    await this.chain;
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
