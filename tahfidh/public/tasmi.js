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
  TS_DATA = { verses, tokens, pages };
  return TS_DATA;
}
// تطبيع للمطابقة مع ما يسمعه الهاتف (بلا تشكيل، وأشكال الهمزة والألف والياء موحّدة)
const tsNorm = (t) =>
  qzNorm(t)
    .replace(/[ءأإآؤئٱ]/g, 'ا')
    .replace(/ا+/g, 'ا')
    .replace(/[^ء-ي ]/g, '');

// ---------- بناء الصفحة: 15 سطرًا، وكلمات كل آية موزّعة على أسطرها ----------
function tsPage(p) {
  const list = TS_DATA.pages.get(p) || [];
  const lines = Array.from({ length: 15 }, () => ({ items: [], fill: 0 }));
  const width = (w) => tsNorm(w).length + 1.2;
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
    const w = v.words.slice(from, to).reduce((t, x) => t + width(x), 0) + (to === v.words.length ? 2 : 0);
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
      L.fill += 2;
    }
  }
  return { p, lines, cap, juz: list[0]?.juz, sura: list[0]?.s };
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
  let anchor = pos;
  let heard = [];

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
    <div class="ts-heard" id="ts-heard" hidden><small>ما سمعه التطبيق:</small> <span></span></div>
    <div class="ts-dock">
      <button type="button" class="ts-hint" id="ts-hint" title="الكلمة التالية">💡 تلميح</button>
      <button type="button" class="ts-mic" id="ts-mic" aria-label="ابدأ التلاوة"><span class="ts-mic-ico">🎙</span><span class="ts-wave"></span></button>
      <button type="button" class="ts-hint" id="ts-reset" title="إخفاء الصفحة من جديد">↺ إعادة</button>
    </div>
    ${SR ? '' : '<p class="ts-warn">⚠️ هذا المتصفح لا يدعم التعرّف على الصوت. جرّب Google Chrome على أندرويد.</p>'}
  </div>`;
  const save = () => { try { localStorage.setItem(TS_KEY, JSON.stringify({ pos })); } catch {} };

  const render = () => {
    const P = tsPage(page);
    $('#ts-pinfo').innerHTML = `<b>صفحة ${page}</b> · الجزء ${P.juz ?? ''} · سورة ${QD.suraName(P.sura || 1)}`;
    $('#ts-sura').value = String(D.tokens[Math.min(pos, D.tokens.length - 1)].v.s);
    $('#ts-page').innerHTML = `<div class="ts-head"><span>الجزء ${P.juz ?? ''}</span><span>سورة ${QD.suraName(P.sura || 1)}</span></div>
      <div class="ts-lines">${P.lines.map((L) => {
        if (L.head) return L.head.kind === 'title'
          ? `<div class="ts-line ts-title"><span>سورة ${QD.suraName(L.head.s)}</span></div>`
          : `<div class="ts-line ts-basmala qtxt">بِسْمِ اِ۬للَّهِ اِ۬لرَّحْمَٰنِ اِ۬لرَّحِيمِ</div>`;
        const full = L.fill > P.cap * 0.62;
        return `<div class="ts-line qtxt ${full ? 'full' : ''}">${L.items.map((it) => {
          if (it.end) {
            const done = st.get(it.end.last);
            return `<span class="ts-am ${done ? 'on' : ''}">${it.end.a.toLocaleString('ar-EG')}</span>`;
          }
          const k = it.t.v.first + it.t.i;
          const s = st.get(k);
          return `<span class="ts-w ${s === 1 ? 'on' : s === 2 ? 'miss' : s === 3 ? 'hint' : ''} ${k === pos && listening ? 'cur' : ''}" data-k="${k}">${esc(it.t.w)}</span>`;
        }).join('')}</div>`;
      }).join('')}</div>
      <div class="ts-foot">${page.toLocaleString('ar-EG')}</div>`;
    fit();
    // متابعة موضع التلاوة: يبقى السطر الحالي في وسط الشاشة فوق زر الميكروفون
    const cur = $('#ts-page').querySelector('.ts-w.cur');
    if (cur && listening) {
      const r = cur.getBoundingClientRect();
      if (r.top < 90 || r.bottom > window.innerHeight - 200) window.scrollBy({ top: r.top - window.innerHeight * 0.4, behavior: 'smooth' });
    }
  };
  // تصغير السطر إذا زاد عن عرض الصفحة
  const fit = () => {
    $('#ts-page').querySelectorAll('.ts-line.qtxt').forEach((l) => {
      l.style.fontSize = '';
      let f = parseFloat(getComputedStyle(l).fontSize);
      while (l.scrollWidth > l.clientWidth + 1 && f > 9) l.style.fontSize = `${(f -= 0.5)}px`;
    });
  };
  const goTo = (k) => {
    pos = Math.max(0, Math.min(k, D.tokens.length - 1));
    page = D.tokens[pos].v.p1 === D.tokens[pos].v.p2 ? D.tokens[pos].v.p1 : tsPageOf(pos);
    anchor = pos;
    heard = [];
    save();
    render();
  };
  const tsPageOf = (k) => {
    const t = D.tokens[k];
    const v = t.v;
    if (v.p1 === v.p2) return v.p1;
    const l1 = 15 - v.ls + 1;
    const cut = Math.round((v.words.length * l1) / (l1 + v.le));
    return t.i < cut ? v.p1 : v.p2;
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
    return 1 - lev(a, b) / L >= 0.7;
  };
  // يعيد الموضع الجديد بعد مطابقة الكلمات المسموعة ابتداءً من موضع بداية الجلسة
  const align = (words) => {
    let i = anchor;
    const marks = [];
    for (let h = 0; h < words.length; h++) {
      const w = words[h];
      let found = -1;
      for (let k = 0; k <= 4 && i + k < D.tokens.length; k++) {
        if (same(D.tokens[i + k].n, w)) { found = k; break; }
        // كلمتان في المصحف سُمعتا كلمة واحدة (يا أيها ← ياأيها)
        if (i + k + 1 < D.tokens.length && same(D.tokens[i + k].n + D.tokens[i + k + 1].n, w)) { found = k; marks.push([i + k, 1]); i++; break; }
      }
      if (found < 0) {
        // كلمة واحدة في المصحف سُمعت كلمتين
        if (h + 1 < words.length && same(D.tokens[i]?.n, w + words[h + 1])) { found = 0; h++; } else continue;
      }
      for (let k = 0; k < found; k++) marks.push([i + k, 2]);
      marks.push([i + found, 1]);
      i += found + 1;
    }
    return { to: i, marks };
  };
  const onHeard = (text) => {
    const words = tsNorm(text).split(' ').filter(Boolean);
    heard = words;
    const box = $('#ts-heard');
    box.hidden = false;
    box.querySelector('span').textContent = text.split(' ').slice(-10).join(' ');
    const { to, marks } = align(words);
    if (to <= pos) return;
    for (const [k, s] of marks) if (k >= pos && !st.has(k)) st.set(k, s);
    pos = to;
    save();
    if (pos >= D.tokens.length) toast('ما شاء الله، خُتم المصحف 🌟');
    const np = tsPageOf(Math.min(pos, D.tokens.length - 1));
    if (np !== page) {
      // آخر الصفحة: ننتقل إلى التالية بعد لحظة
      render();
      setTimeout(() => { page = np; render(); }, 700);
    } else render();
  };

  const startRec = () => {
    if (!SR) return toast('المتصفح لا يدعم التعرّف على الصوت', true);
    rec = new SR();
    rec.lang = 'ar-SA';
    rec.continuous = true;
    rec.interimResults = true;
    anchor = pos;
    rec.onresult = (e) => {
      let text = '';
      for (let r = 0; r < e.results.length; r++) text += ` ${e.results[r][0].transcript}`;
      onHeard(text);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        listening = false;
        toast('اسمح للتطبيق باستعمال الميكروفون من إعدادات المتصفح', true);
        ui();
      }
    };
    // المتصفح يوقف الاستماع بعد صمت: نعيد تشغيله ما دام الطالب لم يوقفه
    rec.onend = () => {
      if (listening) {
        anchor = pos;
        try { rec.start(); } catch { setTimeout(() => listening && startRec(), 300); }
      }
    };
    try {
      rec.start();
      listening = true;
    } catch (err) {
      toast(err.message, true);
    }
    ui();
  };
  const stopRec = () => {
    listening = false;
    try { rec?.stop(); } catch {}
    ui();
  };
  const ui = () => {
    $('#ts-mic').classList.toggle('on', listening);
    $('#ts-mic').setAttribute('aria-label', listening ? 'إيقاف' : 'ابدأ التلاوة');
    render();
  };

  $('#ts-mic').addEventListener('click', () => (listening ? stopRec() : startRec()));
  $('#ts-hint').addEventListener('click', () => {
    if (pos >= D.tokens.length) return toast('خُتم المصحف 🌟');
    st.set(pos, 3);
    pos += 1;
    anchor = pos;
    if (listening) { try { rec.stop(); } catch {} }
    save();
    const np = tsPageOf(Math.min(pos, D.tokens.length - 1));
    if (np !== page) page = np;
    render();
  });
  $('#ts-reset').addEventListener('click', () => {
    const P = tsPage(page);
    for (const L of P.lines) for (const it of L.items) if (it.t) st.delete(it.t.v.first + it.t.i);
    const firstOnPage = P.lines.flatMap((L) => L.items).find((it) => it.t);
    if (firstOnPage) goTo(firstOnPage.t.v.first + firstOnPage.t.i);
  });
  $('#ts-sura').addEventListener('change', (e) => {
    const v = D.verses.find((x) => x.s === Number(e.target.value) && x.a === 1);
    if (listening) stopRec();
    goTo(v.first);
  });
  $('#ts-here').addEventListener('click', () => {
    const P = tsPage(page);
    const first = P.lines.flatMap((L) => L.items).find((it) => it.t);
    if (listening) stopRec();
    if (first) goTo(first.t.v.first + first.t.i);
  });
  $('#ts-prev').addEventListener('click', () => { if (page > 1) { page--; render(); } });
  $('#ts-next').addEventListener('click', () => { if (page < 604) { page++; render(); } });
  // الضغط على كلمة: نبدأ التسميع منها
  $('#ts-page').addEventListener('click', (e) => {
    const w = e.target.closest('[data-k]');
    if (!w) return;
    if (listening) stopRec();
    goTo(Number(w.dataset.k));
  });
  // للتجربة الآلية فقط: محاكاة ما يسمعه الهاتف
  window.tsSimulate = (text, fresh) => { listening = true; if (fresh) anchor = pos; onHeard(text); };
  window.tsStats = () => { const c = { on: 0, miss: 0, hint: 0 }; for (const v of st.values()) c[v === 1 ? 'on' : v === 2 ? 'miss' : 'hint']++; return c; };
  window.addEventListener('hashchange', () => { listening = false; try { rec?.stop(); } catch {} }, { once: true });
  window.addEventListener('resize', fit);
  render();
}

routes.unshift([/^#\/tasmi$/, viewTasmi]);
