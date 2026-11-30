'use strict';
// 🎙 التسميع الذاتي (تجريبي — للمشرفين فقط)
// يتلو الطالب فتظهر كلمات صفحة المصحف (قالون — مجمع الملك فهد) في مواضعها بقدر ما يقرأ، ويبقى ما بعدها مخفيًا.
// ميزة منفصلة: لحذفها تُحذف الملفات tasmi.js وtasmi.css وtasmi-pages.json وسطراها في index.html.

let TS_DATA = null;
async function tsLoad() {
  if (TS_DATA) return TS_DATA;
  const [suras, meta] = await Promise.all([loadQaloon(), fetch('/tasmi-pages.json').then((r) => r.json())]);
  // كلمات المصحف كلها بالترتيب، ولكل كلمة صفحتها وسطرها
  const verses = meta.v.map(([s, a, p1, ls, p2, le, juz]) => ({ s, a, p1, ls, p2, le, juz, words: qzWords(suras[s - 1][a - 1]) }));
  const tokens = [];
  for (const v of verses) {
    v.first = tokens.length;
    v.words.forEach((w, i) => tokens.push({ v, i, w, n: tsNorm(w) }));
    v.last = tokens.length - 1;
  }
  const pages = new Map();
  for (const v of verses) for (let p = v.p1; p <= v.p2; p++) (pages.get(p) || pages.set(p, []).get(p)).push(v);
  // فهرس: كل كلمة ومواضعها في المصحف (لتحديد موضع القارئ من أي مكان)
  // المفتاح بلا ألف: الرسم العثماني يحذف الألف أحيانًا (تَبَٰرَكَ) والإملاء يثبتها (تبارك)
  const index = new Map();
  tokens.forEach((t, k) => { const key = tsSkel(t.n); (index.get(key) || index.set(key, []).get(key)).push(k); });
  // عرض كل كلمة بخط قالون (em): لتوزيع الكلمات على الأسطر توزيعًا قريبًا من المطبوع، وبحجم خط واحد
  const EM = new Map();
  try {
    await document.fonts.load('40px Qaloon');
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = '100px Qaloon';
    for (const t of tokens) if (!EM.has(t.w)) EM.set(t.w, ctx.measureText(t.w).width / 100);
  } catch {}
  TS_DATA = { verses, tokens, pages, index, EM };
  // عرض السطر الممتلئ في المصحف (em): متوسط الصفحات الكاملة (15 سطرًا بلا عناوين سور)
  const ratios = [];
  for (let p = 3; p <= 603; p++) {
    const P = tsPageApprox(p);
    if (P.lines.some((L) => L.head) || P.lines.some((L) => !L.items.length)) continue;
    ratios.push(P.lines.reduce((t, L) => t + L.fill, 0) / 15);
  }
  ratios.sort((a, b) => a - b);
  TS_DATA.W = ratios[Math.floor(ratios.length / 2)] || 20;
  // حجم الخط يُختار ليتّسع للأسطر الطويلة (كما في الطباعة)، والأسطر الأقصر تُمدّ بتوسيع المسافات بين كلماتها
  const fills = [];
  for (let p = 1; p <= 604; p++) for (const L of tsPage(p).lines) if (L.items.length && L.fill > TS_DATA.W * 0.75) fills.push(L.fill);
  fills.sort((a, b) => a - b);
  TS_DATA.emLine = fills[Math.floor(fills.length * 0.985)] || TS_DATA.W;
  return TS_DATA;
}
// تطبيع للمطابقة مع ما يسمعه الهاتف (بلا تشكيل، وأشكال الهمزة والألف والياء موحّدة)
const tsNorm = (t) =>
  qzNorm(t)
    .replace(/[ءأإآؤئٱ]/g, 'ا')
    .replace(/ا+/g, 'ا')
    .replace(/[^ء-ي ]/g, '');

const tsSkel = (n) => n.replace(/ا/g, '') || n;

// ---------- بناء الصفحة: 15 سطرًا، وكلمات كل آية موزّعة على أسطرها ----------
function tsPageApprox(p) {
  const list = TS_DATA.pages.get(p) || [];
  const lines = Array.from({ length: 15 }, () => ({ items: [], fill: 0 }));
  const GAP = 0.25;
  const width = (w) => (TS_DATA.EM?.get(w) ?? tsNorm(w).length * 0.42) + GAP;
  // عناوين السور والبسملة: سطران قبل أول آية (سطر واحد لسورة التوبة)
  const heads = [];
  const markHead = (v) => {
    let line = v.ls;
    if (v.s !== 9) heads.push({ p: v.p1, line: line - 1, kind: 'basmala', s: v.s });
    line -= v.s === 9 ? 1 : 2;
    heads.push({ p: v.p1, line, kind: 'title', s: v.s });
  };
  for (const v of TS_DATA.verses) if (v.a === 1 && (v.p1 === p || v.p1 === p + 1)) markHead(v);
  for (const h of heads) {
    let { p: hp, line } = h;
    if (line < 1) { hp -= 1; line += 15; }
    if (hp === p && line >= 1 && line <= 15) lines[line - 1].head = h;
  }
  // سعة السطر التقديرية
  let total = 0;
  const used = new Set();
  const parts = list.map((v) => {
    const a = v.p1 === p ? v.ls : 1;
    const b = v.p2 === p ? v.le : 15;
    for (let l = a; l <= b; l++) used.add(l);
    // عند آية تمتد على صفحتين نقسم كلماتها بنسبة الأسطر
    let from = 0;
    let to = v.words.length;
    if (v.p1 !== v.p2) {
      const l1 = 15 - v.ls + 1;
      const l2 = v.le;
      const cut = Math.round((v.words.length * l1) / (l1 + l2));
      if (v.p1 === p) to = cut; else from = cut;
    }
    const w = v.words.slice(from, to).reduce((t, x) => t + width(x), 0) + (to === v.words.length ? 1.3 : 0);
    total += w;
    return { v, a, b, from, to };
  });
  const cap = total / Math.max(1, [...used].filter((l) => !lines[l - 1].head).length);
  for (const { v, a, b, from, to } of parts) {
    // سعة كل سطر من أسطر الآية: الأول ما بقي منه، والأوسط كامل، والأخير بقدر الباقي
    const caps = [];
    for (let l = a; l <= b; l++) caps.push(l === a ? Math.max(cap * 0.15, cap - lines[l - 1].fill) : l === b ? cap * 0.5 : cap);
    const sum = caps.reduce((x, y) => x + y, 0);
    const len = v.words.slice(from, to).reduce((t, x) => t + width(x), 0);
    let acc = 0;
    let li = 0;
    let lineEnd = (caps[0] / sum) * len;
    for (let i = from; i < to; i++) {
      const w = width(v.words[i]);
      // ننتقل للسطر التالي إذا تجاوز منتصف الكلمة حدّ السطر (ونبقي كلمة على الأقل لكل سطر)
      while (li < caps.length - 1 && acc + w / 2 > lineEnd && (to - i) > (caps.length - 1 - li)) {
        li++;
        lineEnd += (caps[li] / sum) * len;
      }
      const L = lines[a + li - 1];
      L.items.push({ t: TS_DATA.tokens[v.first + i] });
      L.fill += w;
      acc += w;
    }
    if (to === v.words.length) {
      const L = lines[b - 1];
      L.items.push({ end: v });
      L.fill += 1.3;
    }
  }
  return { p, lines, cap, juz: list[0]?.juz, sura: list[0]?.s };
}

// ---------- التوزيع الأمثل لكلمات الصفحة على أسطرها ----------
// في المصحف المطبوع كل سطر ممتلئ بنفس العرض. نختار لكل صفحة أفضل توزيع يجعل الأسطر أقرب ما تكون إلى هذا العرض،
// مع احترام بيانات المجمع: كل آية تبدأ في سطرها وتنتهي في سطرها.
function tsPage(p) {
  const A = tsPageApprox(p);
  const W = TS_DATA.W;
  if (!W) return A;
  const GAP = 0.25;
  const width = (w) => (TS_DATA.EM?.get(w) ?? tsNorm(w).length * 0.42) + GAP;
  // كلمات الصفحة بترتيبها، ولكل كلمة الأسطر المسموح بها
  const items = [];
  for (const L of A.lines) for (const it of L.items) if (it.t) items.push(it.t);
  if (!items.length) return A;
  const list = items.map((t) => {
    const v = t.v;
    const lo = v.p1 === p ? v.ls : 1;
    const hi = v.p2 === p ? v.le : 15;
    const first = t.i === 0 && v.p1 === p;
    const last = t.i === v.words.length - 1;
    return { t, lo, hi, first, last, w: width(t.w) + (last ? 1.3 : 0), suraEnd: last && !TS_DATA.verses.some((x) => x.s === v.s && x.a === v.a + 1) };
  });
  const heads = new Set(A.lines.map((L, i) => (L.head ? i + 1 : 0)).filter(Boolean));
  const textLines = [];
  for (let l = Math.min(...list.map((x) => x.lo)); l <= Math.max(...list.map((x) => x.hi)); l++) if (!heads.has(l)) textLines.push(l);
  const n = list.length;
  const m = textLines.length;
  const INF = 1e18;
  const f = Array.from({ length: m + 1 }, () => new Float64Array(n + 1).fill(INF));
  const back = Array.from({ length: m + 1 }, () => new Int32Array(n + 1).fill(-1));
  f[0][0] = 0;
  for (let j = 1; j <= m; j++) {
    const L = textLines[j - 1];
    for (let i = 0; i < n; i++) {
      if (f[j - 1][i] >= INF) continue;
      let w = 0;
      for (let k = i; k < n; k++) {
        const x = list[k];
        if (L < x.lo || L > x.hi) break;
        if (x.first && L !== x.lo) break;
        if (x.last && L !== x.hi) break; // آخر الآية في سطرها
        w += x.w;
        if (w > W * 1.6) break;
        // تكلفة السطر: الزيادة على العرض أشد من النقص، والسطر الأخير من السورة قد يكون قصيرًا
        const over = Math.max(0, w - W);
        const under = Math.max(0, W - w);
        const shortOk = x.suraEnd || j === m;
        const cost = over * over * 6 + (shortOk ? 0 : under * under);
        const c = f[j - 1][i] + cost;
        if (c < f[j][k + 1]) { f[j][k + 1] = c; back[j][k + 1] = i; }
      }
    }
  }
  if (f[m][n] >= INF) return A;
  // إعادة بناء الأسطر
  const lines = A.lines.map((L) => ({ head: L.head, items: [], fill: 0 }));
  let k = n;
  for (let j = m; j >= 1; j--) {
    const i = back[j][k];
    const L = lines[textLines[j - 1] - 1];
    for (let q = i; q < k; q++) {
      L.items.push({ t: list[q].t });
      L.fill += list[q].w;
      if (list[q].last) L.items.push({ end: list[q].t.v });
    }
    k = i;
  }
  return { ...A, lines, cap: W };
}

// ---------- الواجهة ----------
const TS_KEY = 'tsState';
async function viewTasmi(el) {
  if (state.user.role !== 'admin') {
    el.innerHTML = '<div class="card empty-state"><span>🎙</span><p>هذه الميزة تجريبية، غير متاحة حاليًا.</p></div>';
    return;
  }
  el.innerHTML = '<p class="muted loading">جاري تحميل المصحف…</p>';
  const D = await tsLoad();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(TS_KEY) || '{}'); } catch {}
  // حالة كل كلمة: 1 ظاهرة، 2 تجاوزها، 3 تلميح
  const st = new Map();
  let pos = Number.isInteger(saved.pos) ? Math.min(saved.pos, D.tokens.length - 1) : 0;
  let page = D.tokens[pos].v.p1;
  let listening = false;
  let rec = null;

  el.innerHTML = `<div class="ts">
    <div class="ts-top">
      <div><h2>🎙 التسميع الذاتي <span class="ts-beta">تجريبي</span></h2><small>تلُ من حفظك، فتظهر الكلمات في مواضعها من المصحف</small></div>
    </div>
    <div class="ts-bar">
      <select id="ts-sura" aria-label="السورة">${QD.NAMES.map((n, i) => `<option value="${i + 1}">${i + 1}. ${n}</option>`).join('')}</select>
      <button type="button" class="btn small ghost" id="ts-here">من أول هذه الصفحة</button>
    </div>
    <div class="ts-nav"><button type="button" class="ses-btn" id="ts-prev" aria-label="الصفحة السابقة">→</button>
      <span id="ts-pinfo"></span><button type="button" class="ses-btn" id="ts-next" aria-label="الصفحة التالية">←</button></div>
    <div class="ts-mushaf" id="ts-page"></div>
    <div class="ts-alert" id="ts-alert" hidden>⚠️ <b>هذا ليس موضع تلاوتك</b><small>للقراءة من موضع آخر: أوقف الميكروفون ثم شغّله من جديد</small></div>
    <div class="ts-heard" id="ts-heard" hidden><small>ما سمعه التطبيق:</small> <span></span></div>
    <div class="ts-dock">
      <button type="button" class="ts-hint" id="ts-hint" title="الكلمة التالية">💡 تلميح</button>
      <button type="button" class="ts-mic" id="ts-mic" aria-label="ابدأ التلاوة"><span class="ts-mic-ico">🎙</span><span class="ts-wave"></span></button>
      <button type="button" class="ts-hint" id="ts-reset" title="إخفاء الصفحة من جديد">↺ إعادة</button>
    </div>
    ${SR ? '' : '<p class="ts-warn">⚠️ هذا المتصفح لا يدعم التعرّف على الصوت. جرّب Google Chrome على أندرويد.</p>'}
  </div>`;
  const save = () => { try { localStorage.setItem(TS_KEY, JSON.stringify({ pos })); } catch {} };
  // جلسة الاستماع: نطابق ما سُمع ابتداءً من كلمة المصحف anchor، متجاهلين أول off كلمة مسموعة
  let sess = { anchor: pos, off: 0, len: 0 };
  // free: بعد تشغيل الطالب للميكروفون وقبل أن يثبت موضعه، يجوز تحديد الموضع من المصحف كله
  let free = true;
  let alertAt = 0;
  const wrongPlace = () => {
    if (Date.now() - alertAt < 4000) return;
    alertAt = Date.now();
    if (navigator.vibrate) navigator.vibrate([200, 80, 200]);
    const a = $('#ts-alert');
    a.hidden = false;
    clearTimeout(a._t);
    a._t = setTimeout(() => (a.hidden = true), 4500);
  };
  // again: كلمات ظاهرة يعيد الطالب قراءتها الآن (تُلوَّن لتتبعه)، last: آخر كلمة أعادها
  const again = new Set();
  let againLast = -1;
  let againClear = null;
  const cls = (k) => { const s = st.get(k); return `ts-w${s === 1 ? ' on' : s === 2 ? ' miss' : s === 3 ? ' hint' : ''}${again.has(k) ? ' again' : ''}${k === againLast ? ' again-cur' : ''}`; };

  // ---------- رسم الصفحة (عند تغيّرها فقط) ----------
  const render = () => {
    const P = tsPage(page);
    $('#ts-pinfo').innerHTML = `<b>صفحة ${page}</b> · الجزء ${P.juz ?? ''} · سورة ${QD.suraName(P.sura || 1)}`;
    const sel = $('#ts-sura');
    sel.value = String(D.tokens[Math.min(pos, D.tokens.length - 1)].v.s);
    sel._pickSync?.();
    $('#ts-page').innerHTML = `<div class="ts-head"><span>الجزء ${P.juz ?? ''}</span><span>سورة ${QD.suraName(P.sura || 1)}</span></div>
      <div class="ts-lines">${P.lines.map((L) => {
        if (L.head) return L.head.kind === 'title'
          ? `<div class="ts-line ts-title"><span>سورة ${QD.suraName(L.head.s)}</span></div>`
          : `<div class="ts-line ts-basmala qtxt">بِسْمِ اِ۬للَّهِ اِ۬لرَّحْمَٰنِ اِ۬لرَّحِيمِ</div>`;
        const full = L.fill > P.cap * 0.62;
        return `<div class="ts-line qtxt ${full ? 'full' : ''}">${L.items.map((it) => {
          if (it.end) return `<span class="ts-am${st.get(it.end.last) ? ' on' : ''}" data-e="${it.end.last}">${it.end.a.toLocaleString('ar-EG')}</span>`;
          const k = it.t.v.first + it.t.i;
          return `<span class="${cls(k)}" data-k="${k}">${esc(it.t.w)}</span>`;
        }).join('')}</div>`;
      }).join('')}</div>
      <div class="ts-foot">${page.toLocaleString('ar-EG')}</div>`;
    fit();
  };
  // تحديث الكلمات التي ظهرت فقط (سريع، بلا إعادة رسم الصفحة)
  const paint = (keys) => {
    const box = $('#ts-page');
    let lastEl = null;
    for (const k of keys) {
      const w = box.querySelector(`[data-k="${k}"]`);
      if (w) { w.className = cls(k); lastEl = w; }
      const e = box.querySelector(`[data-e="${k}"]`);
      if (e && st.get(k)) e.classList.add('on');
    }
    follow(lastEl);
  };
  // متابعة موضع التلاوة: يبقى السطر الحالي ظاهرًا فوق زر الميكروفون
  const follow = (elm) => {
    if (!elm || !listening) return;
    const r = elm.getBoundingClientRect();
    if (r.top < 90 || r.bottom > window.innerHeight - 190) window.scrollBy({ top: r.top - window.innerHeight * 0.38, behavior: 'smooth' });
  };
  // حجم خط واحد لكل الصفحات (من عرض الصفحة)؛ والسطر الطويل تضيق المسافات بين كلماته، ثم يصغر قليلًا جدًا إن لزم
  const fit = () => {
    const box = $('#ts-page .ts-lines');
    if (!box) return;
    const base = Math.max(12, Math.min(30, (box.clientWidth - 2) / D.emLine));
    box.style.fontSize = `${base}px`;
    box.querySelectorAll('.ts-line.qtxt').forEach((l) => {
      l.style.fontSize = '';
      l.style.gap = '';
      if (l.scrollWidth <= l.clientWidth + 1) return;
      l.style.gap = '.08em';
      if (l.scrollWidth <= l.clientWidth + 1) return;
      let f = base;
      while (l.scrollWidth > l.clientWidth + 1 && f > base * 0.8) l.style.fontSize = `${(f -= base * 0.01)}px`;
    });
  };
  const tsPageOf = (k) => {
    const t = D.tokens[Math.min(k, D.tokens.length - 1)];
    const v = t.v;
    if (v.p1 === v.p2) return v.p1;
    const l1 = 15 - v.ls + 1;
    const cut = Math.round((v.words.length * l1) / (l1 + v.le));
    return t.i < cut ? v.p1 : v.p2;
  };
  const goTo = (k, keepSession = false) => {
    pos = Math.max(0, Math.min(k, D.tokens.length - 1));
    page = tsPageOf(pos);
    if (!keepSession) sess = { anchor: pos, off: sess.len, len: sess.len };
    save();
    render();
  };

  // ---------- المطابقة بين ما يُسمع وكلمات المصحف ----------
  const lev = (a, b) => {
    const m = a.length, n = b.length;
    if (!m || !n) return Math.max(m, n);
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  };
  const same = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    const L = Math.max(a.length, b.length);
    if (L <= 3) return lev(a, b) <= (L === 3 ? 1 : 0);
    // تسامح مع كتابة محرّك الصوت (تخشوا ← تخشع) إذا تقارب طول الكلمتين
    return 1 - lev(a, b) / L >= (Math.abs(a.length - b.length) <= 1 ? 0.6 : 0.7);
  };
  // مطابقة صارمة لدمج كلمتين في كلمة أو العكس (يا أيها ← ياأيها)
  const sameStrict = (a, b) => !!a && !!b && Math.abs(a.length - b.length) <= 1 && 1 - lev(a, b) / Math.max(a.length, b.length) >= 0.85;
  // مطابقة متتابعة من الموضع start؛ تعيد الموضع الجديد، والعلامات، وعدد الكلمات المسموعة غير المطابَقة في آخرها
  const align = (words, start) => {
    let i = start;
    const marks = [];
    let lastH = -1;
    const hits = new Array(words.length).fill(false);
    for (let h = 0; h < words.length; h++) {
      const w = words[h];
      let found = -1;
      for (let k = 0; k <= 4 && i + k < D.tokens.length; k++) {
        if (same(D.tokens[i + k].n, w)) { found = k; break; }
        // كلمتان في المصحف سُمعتا كلمة واحدة (يا أيها ← ياأيها)
        if (i + k + 1 < D.tokens.length && sameStrict(D.tokens[i + k].n + D.tokens[i + k + 1].n, w)) { found = k; marks.push([i + k, 1]); i++; break; }
      }
      if (found < 0) {
        // كلمة واحدة في المصحف سُمعت كلمتين
        if (h + 1 < words.length && sameStrict(D.tokens[i]?.n, w + words[h + 1])) { found = 0; h++; } else continue;
      }
      // مطابقة بعد تجاوز كلمات: لا نقبلها إلا إذا أكّدتها الكلمة المسموعة التالية (كلمة متشابهة وحدها لا تكفي)
      if (found > 0) {
        if (h + 1 >= words.length) break; // ننتظر الكلمة التالية
        const nx = D.tokens[i + found + 1];
        if (!nx || !same(nx.n, words[h + 1])) continue;
      }
      for (let k = 0; k < found; k++) marks.push([i + k, 2]);
      marks.push([i + found, 1]);
      i += found + 1;
      lastH = h;
      hits[h] = true;
    }
    return { to: i, marks, tail: words.length - 1 - lastH, hits };
  };
  // الاستعاذة والبسملة لا تحدّد موضعًا
  const NOISE = ['اعوذ بالله من الشيطان الرجيم', 'بسم الله الرحمن الرحيم'].map((x) => x.split(' '));
  const clean = (words) => {
    const out = [...words];
    for (const ph of NOISE) {
      for (let i = 0; i + ph.length <= out.length; i++) {
        if (ph.every((w, j) => same(out[i + j], w))) { out.splice(i, ph.length, ...ph.map(() => '')); }
      }
    }
    return out;
  };
  // البحث عن الموضع في المصحف كله: أطول تطابق متتابع، والأقرب إلى الموضع الحالي عند التساوي
  const locate = (seq) => {
    const real = seq.map((w, h) => [w, h]).filter(([w]) => w);
    if (real.length < 3) return null;
    const cands = new Map();
    for (let a = 0; a < Math.min(4, real.length - 2); a++) {
      for (const k of D.index.get(tsSkel(real[a][0])) || []) if (!cands.has(k - a)) cands.set(k - a, a);
    }
    let best = null;
    for (const [start] of cands) {
      if (start < 0) continue;
      const r = align(real.map(([w]) => w), start);
      const matched = r.marks.filter(([, s]) => s === 1).length;
      const skipped = r.marks.filter(([, s]) => s === 2).length;
      const score = matched - skipped;
      if (matched < Math.max(3, Math.ceil(real.length * 0.7))) continue;
      const dist = Math.abs(start - pos);
      // البداية الحقيقية: أول كلمة طابقت فعلًا، وأول كلمة مسموعة طابقتها
      const firstTok = r.marks.find(([, st_]) => st_ === 1)[0];
      const firstH = r.hits.indexOf(true);
      const hit = { start: firstTok, h: real[firstH][1], score, dist };
      if (!best || score > best.score) best = { ...hit, ties: 0 };
      else if (score === best.score && firstTok !== best.start) {
        best.ties++;
        if (dist < best.dist) Object.assign(best, hit);
      }
    }
    // عبارة تتكرر في المصحف ولم تتميّز بعد: ننتظر كلمات أكثر
    if (!best || (best.ties && real.length < 7)) return null;
    return { start: best.start, h: best.h };
  };

  // الإعادة: هل الكلمات الأخيرة تطابق ما قرأه الطالب قبل قليل (من أول آيته أو ما قبلها بقليل)؟
  const locateBack = (seq) => {
    const real = seq.map((w, h) => [w, h]).filter(([w]) => w);
    if (real.length < 2) return null;
    const from = Math.max(0, Math.min(pos - 80, D.tokens[Math.max(0, pos - 1)].v.first));
    let best = null;
    for (let b = pos - 1; b >= from; b--) {
      if (!same(D.tokens[b].n, real[0][0]) && !(real[1] && same(D.tokens[b].n, real[1][0]))) continue;
      const r = align(real.map(([w]) => w), b);
      const matched = r.marks.filter(([, x]) => x === 1).length;
      const skipped = r.marks.filter(([, x]) => x === 2).length;
      if (matched < 2 || matched < Math.ceil(real.length * 0.6) || skipped > 1) continue;
      const firstTok = r.marks.find(([, x]) => x === 1)[0];
      // نفضّل الأقرب إلى موضع القارئ
      if (!best || matched > best.matched) best = { start: firstTok, h: real[r.hits.indexOf(true)][1], matched };
    }
    return best;
  };
  const onHeard = (text) => {
    const all = tsNorm(text).split(' ').filter(Boolean);
    sess.len = all.length;
    const box = $('#ts-heard');
    box.hidden = false;
    box.querySelector('span').textContent = text.trim().split(/\s+/).slice(-10).join(' ');
    const words = all.slice(sess.off);
    let r = align(words, sess.anchor);
    // الطالب رجع يعيد ما قرأه: نتبعه بالتلوين، ويبقى المقروء ظاهرًا
    if (r.tail >= 2 && pos > 0) {
      const startAt = words.length - r.tail;
      const back = locateBack(clean(words.slice(startAt)));
      if (back) {
        sess = { anchor: back.start, off: sess.off + startAt + back.h, len: sess.len };
        r = align(all.slice(sess.off), sess.anchor);
        for (const k of again) again.delete(k);
        if (tsPageOf(back.start) !== page) { page = tsPageOf(back.start); render(); }
      }
    }
    // الطالب يقرأ من موضع آخر: أغلب الكلمات الأخيرة لا تطابق موضعه، فنحدّده من المصحف كله وننقل الصفحة إليه
    const recent = r.hits.slice(-8);
    if (r.tail >= 3 || (recent.length >= 5 && recent.filter((x) => !x).length >= 4)) {
      // نبحث بأول الكلمات التي لم تطابق (من حيث بدأ الطالب القراءة في الموضع الجديد)
      // بعد تشغيل الميكروفون مباشرة: من أول ما سُمع؛ وأثناء التلاوة: من أول الكلمات غير المطابِقة
      const startAt = free ? 0 : Math.max(0, words.length - 10);
      // الاستعاذة والبسملة تُحذف أولًا، ثم نأخذ عشر كلمات حقيقية
      const tailWords = clean(words.slice(startAt));
      for (let c = 0, q = 0; q < tailWords.length; q++) if (tailWords[q] && ++c === 10) { tailWords.length = q + 1; break; }
      const loc = locate(tailWords);
      // انتقل إلى موضع آخر بعد أن بدأ التلاوة: خطأ، لا ننقل الصفحة
      if (loc && !free && Math.abs(loc.start - pos) > 15) { wrongPlace(); return; }
      if (loc && free && Math.abs(loc.start - pos) > 2) {
        sess = { anchor: loc.start, off: sess.off + startAt + loc.h, len: sess.len };
        r = align(all.slice(sess.off), sess.anchor);
        // الطالب يبدأ من أول الآية: نُظهرها من أولها ولو لم يلتقط الهاتف كلماتها الأولى
        const v = D.tokens[loc.start].v;
        for (let k = v.first; k < loc.start; k++) if (!st.has(k)) st.set(k, 1);
        pos = loc.start;
        page = tsPageOf(v.first);
        render();
      }
    }
    // ثبت موضع التلاوة بعد ثلاث كلمات متطابقة
    if (r.hits.filter(Boolean).length >= 3) free = false;
    const changed = [];
    const missed = [];
    // كلمات ظاهرة أعاد قراءتها: تُلوَّن
    const reread = r.marks.filter(([k, x]) => x === 1 && k < pos && st.has(k)).map(([k]) => k);
    if (reread.length) {
      clearTimeout(againClear);
      const prevLast = againLast;
      for (const k of reread) again.add(k);
      againLast = reread[reread.length - 1];
      changed.push(...reread);
      if (prevLast >= 0) changed.push(prevLast);
    }
    if (r.to < pos) { paint(changed); return; }
    for (const [k, s0] of r.marks) {
      // أول كلمات الآية كثيرًا ما لا يلتقطها الهاتف: تظهر عادية لا خطأً
      const s = s0 === 2 && k - D.tokens[k].v.first <= 2 ? 1 : s0;
      if (k >= pos && !st.has(k)) { st.set(k, s); changed.push(k); if (s === 2) missed.push(k); }
      // الهاتف يرسل تخمينًا أوليًا ثم يصحّحه: كلمة عُدّت متجاوَزة ثم سُمعت تعود عادية
      else if (s === 1 && st.get(k) === 2 && k >= sess.anchor) { st.set(k, 1); changed.push(k); }
    }
    // الآية تظهر دائمًا من أولها: ما قبل الكلمة الظاهرة من نفس الآية لا يبقى مخفيًا
    for (const k of [...changed]) {
      const v = D.tokens[k].v;
      for (let j = v.first; j < k; j++) if (!st.has(j)) { st.set(j, 1); changed.push(j); }
    }
    // اهتزاز عند الخطأ: ننتظر لحظة حتى يستقر ما سمعه الهاتف، ثم نهتز إن بقيت الكلمة متجاوَزة
    if (missed.length && navigator.vibrate) setTimeout(() => { if (missed.some((k) => st.get(k) === 2)) navigator.vibrate([90, 50, 90]); }, 900);
    if (r.to > pos && again.size) {
      clearTimeout(againClear);
      againClear = setTimeout(() => {
        const ks = [...again, againLast];
        again.clear();
        againLast = -1;
        paint(ks);
      }, 1500);
    }
    pos = r.to;
    save();
    if (pos >= D.tokens.length) toast('ما شاء الله، خُتم المصحف 🌟');
    const np = tsPageOf(pos);
    if (np !== page) { page = np; render(); window.scrollTo({ top: $('#ts-page').offsetTop - 70, behavior: 'smooth' }); } else paint(changed);
  };

  // ---------- الميكروفون: يبقى يستمع حتى يوقفه الطالب ----------
  let wake = null;
  const keepAwake = async (on) => {
    try {
      if (on && 'wakeLock' in navigator) wake = await navigator.wakeLock.request('screen');
      else { await wake?.release(); wake = null; }
    } catch {}
  };
  const startRec = () => {
    if (!SR) return toast('المتصفح لا يدعم التعرّف على الصوت', true);
    rec = new SR();
    rec.lang = 'ar-SA';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    sess = { anchor: pos, off: 0, len: 0 };
    rec.onresult = (e) => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += ` ${e.results[i][0].transcript}`;
      onHeard(text);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        listening = false;
        toast('اسمح للتطبيق باستعمال الميكروفون من إعدادات المتصفح', true);
        ui();
      }
    };
    // المتصفح يوقف الاستماع وحده بعد صمت أو مدة: نعيد تشغيله فورًا ما دام الطالب لم يوقفه
    rec.onend = () => { if (listening) setTimeout(() => listening && startRec(), 60); };
    try {
      rec.start();
      if (!listening) { listening = true; keepAwake(true); ui(); }
    } catch {
      setTimeout(() => listening && startRec(), 400);
    }
  };
  const stopRec = () => {
    listening = false;
    keepAwake(false);
    try { rec?.abort(); } catch {}
    ui();
  };
  const ui = () => {
    $('#ts-mic').classList.toggle('on', listening);
    $('#ts-mic').setAttribute('aria-label', listening ? 'إيقاف' : 'ابدأ التلاوة');
  };
  // عند الرجوع إلى التطبيق بعد إطفاء الشاشة: نعيد الاستماع وقفل الشاشة
  document.addEventListener('visibilitychange', () => { if (!document.hidden && listening) { keepAwake(true); try { rec?.abort(); } catch {} } });

  $('#ts-mic').addEventListener('click', () => (listening ? stopRec() : (listening = true, free = true, keepAwake(true), ui(), startRec())));
  $('#ts-hint').addEventListener('click', () => {
    if (pos >= D.tokens.length) return toast('خُتم المصحف 🌟');
    st.set(pos, 3);
    const k = pos;
    pos += 1;
    sess = { anchor: pos, off: sess.len, len: sess.len };
    save();
    if (tsPageOf(pos) !== page) { page = tsPageOf(pos); render(); } else paint([k]);
  });
  $('#ts-reset').addEventListener('click', () => {
    const P = tsPage(page);
    for (const L of P.lines) for (const it of L.items) if (it.t) st.delete(it.t.v.first + it.t.i);
    const firstOnPage = P.lines.flatMap((L) => L.items).find((it) => it.t);
    if (firstOnPage) goTo(firstOnPage.t.v.first + firstOnPage.t.i);
  });
  $('#ts-sura').addEventListener('change', (e) => {
    const v = D.verses.find((x) => x.s === Number(e.target.value) && x.a === 1);
    goTo(v.first);
  });
  $('#ts-here').addEventListener('click', () => {
    const P = tsPage(page);
    const first = P.lines.flatMap((L) => L.items).find((it) => it.t);
    if (first) goTo(first.t.v.first + first.t.i);
  });
  $('#ts-prev').addEventListener('click', () => { if (page > 1) { page--; render(); } });
  $('#ts-next').addEventListener('click', () => { if (page < 604) { page++; render(); } });
  // الضغط على كلمة: نبدأ التسميع منها
  $('#ts-page').addEventListener('click', (e) => {
    const w = e.target.closest('[data-k]');
    if (w) goTo(Number(w.dataset.k));
  });
  // للتجربة الآلية فقط: محاكاة ما يسمعه الهاتف (fresh: جلسة استماع جديدة)
  window.tsSimulate = (text, fresh, restart = true) => { listening = true; if (fresh) { sess = { anchor: pos, off: 0, len: 0 }; if (restart) free = true; } onHeard(text); };
  window.tsDebug = { locate, clean, align, pos: () => pos };
  window.tsStats = () => { const c = { on: 0, miss: 0, hint: 0 }; for (const v of st.values()) c[v === 1 ? 'on' : v === 2 ? 'miss' : 'hint']++; return { ...c, pos, page }; };
  window.addEventListener('hashchange', () => { listening = false; keepAwake(false); try { rec?.abort(); } catch {} }, { once: true });
  window.addEventListener('resize', fit);
  render();
}

routes.unshift([/^#\/tasmi$/, viewTasmi]);
