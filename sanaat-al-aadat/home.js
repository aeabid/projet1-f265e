'use strict';
// الصفحة الرئيسية البسيطة: بطاقة الصلاة، بطاقة القرآن، البرامج الجماعية، والمهام الإضافية من المرافق

const hijri = (d = new Date()) => {
  try { return new Intl.DateTimeFormat('ar-TN-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Tunis' }).format(d); } catch { return ''; }
};
const tunisHour = () => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Tunis' }).format(new Date()));
const greeting = () => { const h = tunisHour(); return h < 5 ? 'ليلة طيبة' : h < 12 ? 'صباح الخير' : h < 18 ? 'طاب يومك' : 'مساء الخير'; };

function miniRing(pct, color = 'var(--purple)', label = null) {
  const r = 17, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return `<span class="mring" style="--rc:${color}"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="${r}" class="mr-bg"/>
    <circle cx="20" cy="20" r="${r}" class="mr-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}"/></svg><b>${label ?? `${Math.round(p)}%`}</b></span>`;
}
function chCard({ icon, title, sub, color = 'var(--purple)', side = '', attrs = '', bar = null, tone = '' }) {
  return `<button type="button" class="ch-card ${tone}" style="--c:${color}" ${attrs}>
    <span class="ch-ico">${icon}</span>
    <span class="ch-body"><b>${title}</b><small>${sub}</small>${bar !== null ? `<span class="ch-bar"><i style="width:${Math.max(0, Math.min(100, bar))}%"></i></span>` : ''}</span>
    <span class="ch-side">${side}</span>
  </button>`;
}
const pill = (txt, tone = '') => `<span class="ch-pill ${tone}">${txt}</span>`;

// ---------- بطاقة المسار (الصلاة أو القرآن) على الرئيسية ----------
// المشارك يسجّل اليوم وأمس؛ الأيام الأخرى للعرض فقط
const canLogDay = (t, d) => d <= today() && d >= addDays(today(), -1) && d >= t.start_date && d <= trackEnd(t);

function homeTrackCard(t) {
  const K = kindOf(t);
  const now = today();
  const plan = myPlan(t);
  const det = myTrackRow(t)?.detail || { weeks: [], points: 0, lit: 0 };
  const w = det.weeks.find((x) => x.from <= now && x.to >= now);
  const ln = lightName(det.lit);
  const head = `<div class="task-head">
      <span class="task-ico">${esc(t.icon || K.icon)}</span>
      <div class="task-title"><b>${esc(t.title)}</b>
        <small><span class="type-tag">🎯 ${esc(plan?.goal_label || '')}</span> · حدّك ${countWord(t.kind, planMin(t, plan))}</small></div>
      <span class="hc-pts"><b class="num">${det.points || 0}</b><small>${ln ? `${ln[1]} ${ln[0]}` : 'نقطة'}</small></span>
    </div>`;
  if (now < t.start_date) return `<section class="task hcard" style="--tc:${K.color}">${head}<p class="hc-msg">🔒 يبدأ ${fmt(t.start_date)}</p></section>`;
  if (now > trackEnd(t) || !w) return `<section class="task hcard" style="--tc:${K.color}">${head}<p class="hc-msg">🏁 انتهى الموسم. بارك الله فيك!</p></section>`;
  return `<section class="task hcard" style="--tc:${K.color}">${head}
    <div class="week-row">${w.cells.map((c) => trackDayCircle(t, c, plan)).join('')}</div>
    <div class="wk-goals">
      <span class="wg ${w.goal >= (w.gd || planGD(t, plan)) ? 'ok' : ''}">💡 هدف الأسبوع: <b>${w.goal}/${w.gd || planGD(t, plan)}</b> ${(w.gd || planGD(t, plan)) <= 2 ? 'يوم' : 'أيام'}</span>
      ${(w.nawafil || planNafl(plan).map((x) => ({ ...x, c: 0 }))).map((x) => `<span class="wg ${x.c >= x.w ? 'ok' : ''}">${NAFL_ICON[x.n] || '🌙'} ${esc(x.n)}: <b>${x.c}/${x.w}</b></span>`).join('')}
    </div>
    <p class="hc-hint">${t.kind === 'prayer' ? 'اضغط على اليوم لتسجيل صلواتك' : 'اضغط على اليوم لتسجيل صفحاتك'} · <button type="button" class="link" data-goto="track">تحدّيي بالتفصيل</button></p>
  </section>`;
}

// دائرة اليوم: عدد الصلوات أو الصفحات، ولونها حسب الخطة
function trackDayCircle(t, c, plan) {
  const now = today();
  const off = c.k === 'future' || c.k === 'none';
  const row = myDay(t, c.d);
  const n = row ? (t.kind === 'prayer' ? (row.items || []).length : Number(row.value || 0)) : 0;
  const goal = planGoal(t, plan);
  const exc = c.k === 'excused' || c.k === 'excused_wait';
  const state = exc ? 'exc' : c.k === 'goal' ? 'full' : c.k === 'min' || c.k === 'repaired' ? 'part' : ['shake', 'missing_shake'].includes(c.k) ? 'low' : c.k === 'shield' || c.k === 'missing_shield' ? 'shielded' : 'none';
  const r = 18, len = 2 * Math.PI * r;
  const arc = !exc && n && n < goal ? `<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="${r}" stroke-dasharray="${len}" stroke-dashoffset="${len * (1 - Math.min(n, goal) / goal)}"/></svg>` : '';
  const tick = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const label = exc ? '🤲' : c.k === 'goal' && t.kind === 'prayer' ? tick : n ? (t.kind === 'prayer' ? `${n}/5` : `<span class="cnt">${fmtNum(n)}</span>`) : Number(c.d.slice(8));
  const open = S.tpop && S.tpop.t === t.id && S.tpop.d === c.d;
  return `<button type="button" class="dc ${state} ${c.d === now ? 'is-today' : ''} ${off ? 'off' : ''} ${open ? 'open' : ''}" data-tday="${t.id}" data-d="${c.d}" ${off ? 'disabled' : ''}
      aria-label="${dayName(c.d)} ${fmt(c.d)}">
    <small>${c.d === now ? 'اليوم' : dayName(c.d)}</small>
    <span class="dc-c">${arc}<b>${label}</b></span>
  </button>`;
}

// نافذة اليوم: الصلوات الخمس أو عدد الصفحات، أو «لديّ عذر»
function trackPopHtml(t, d) {
  const row = myDay(t, d);
  const plan = planFor(t.id, S.memberId, d);
  const can = canLogDay(t, d);
  const when = d === today() ? 'اليوم' : d === addDays(today(), -1) ? 'أمس' : `${dayName(d)} ${fmt(d)}`;
  const exc = row?.status === 'excused';
  const head = `<div class="pop-head"><b>${esc(t.icon || kindOf(t).icon)} ${esc(t.title)}</b><small>${when} · الهدف ${countWord(t.kind, planGoal(t, plan))}</small>
    <button type="button" class="pop-x" data-tpx aria-label="إغلاق">✕</button></div>`;
  if (!can) {
    const what = exc ? '🤲 معذور' : row ? (t.kind === 'prayer' ? (row.items || []).map((i) => PRAYERS[i]).join('، ') || '—' : countWord('quran', row.value || 0)) : 'لم يُسجَّل';
    return `${head}<p class="pop-note">${what}</p><p class="small muted" style="margin:0">يمكن التسجيل لليوم وأمس فقط.</p>`;
  }
  if (S.tpop?.excuse) {
    return `${head}<label class="small">سبب العذر (يراه المرافق)<input id="tp-reason" maxlength="200" placeholder="مرض، سفر…" value="${esc(exc ? row.note || '' : '')}"></label>
      <div class="row nowrap"><button class="btn small" type="button" data-tp-exc-save style="flex:1">🤲 إرسال العذر</button><button class="btn ghost small" type="button" data-tp-exc-x>رجوع</button></div>`;
  }
  const excBtn = `<button type="button" class="btn ghost small tp-exc ${exc ? 'on' : ''}" data-tp-exc>${exc ? '🤲 معذور (اضغط للتعديل)' : '🤲 لديّ عذر'}</button>`;
  if (t.kind === 'prayer') {
    const set = new Set(exc ? [] : row?.items || []);
    return `${head}
      <div class="pop-items">${PRAYERS.map((name, i) => `<button type="button" class="pi ${set.has(i) ? 'on' : ''}" data-tp-p="${i}" aria-pressed="${set.has(i)}">
        <span class="pi-ico">${ITEM_ICONS[name] || '🕌'}</span><span>${name}</span><i>${set.has(i) ? '✓' : ''}</i></button>`).join('')}</div>
      ${set.size < 5 ? '<button type="button" class="btn small pop-all" data-tp-all>✓ صلّيت الخمس</button>' : ''}
      ${planNafl(plan).length ? `<div class="pop-nafl"><small>🌙 النوافل</small><div class="chips">${planNafl(plan).map((x) => {
        const on = (row?.extras || []).includes(x.n);
        return `<button type="button" class="pill ${on ? 'on' : ''}" data-tp-n="${esc(x.n)}" aria-pressed="${on}">${NAFL_ICON[x.n] || '🌙'} ${esc(x.n)}${on ? ' ✓' : ''}</button>`;
      }).join('')}</div></div>` : ''}
      ${excBtn}`;
  }
  const v = S.tpop?.v ?? (exc ? 0 : Number(row?.value || 0));
  return `${head}
    <div class="stepper"><button type="button" class="st-b" data-tp-st="-1" aria-label="ناقص">−</button>
      <output class="st-v"><b>${fmtNum(v)}</b><small>${v === 1 ? 'صفحة' : 'صفحات'}</small></output>
      <button type="button" class="st-b" data-tp-st="1" aria-label="زائد">+</button></div>
    <div class="chips st-quick">${[1, 2, 4, 5, 10, 20].map((x) => `<button type="button" class="pill" data-tp-sv="${x}">${x}</button>`).join('')}</div>
    <div class="row nowrap"><button type="button" class="btn small" data-tp-save style="flex:1">حفظ</button>${row && !exc ? '<button type="button" class="btn danger small" data-tp-clear>مسح</button>' : ''}</div>
    ${excBtn}`;
}

function closeTPop() { S.tpop = null; $('#tpop')?.remove(); document.querySelectorAll('.dc.open').forEach((b) => b.classList.remove('open')); }
function showTPop() {
  $('#tpop')?.remove();
  if (!S.tpop) return;
  const t = S.tracks.find((x) => x.id === S.tpop.t);
  const btn = document.querySelector(`[data-tday="${S.tpop.t}"][data-d="${S.tpop.d}"]`);
  if (!t || !btn) { S.tpop = null; return; }
  btn.classList.add('open');
  const pop = document.createElement('div');
  pop.id = 'tpop';
  pop.className = 'popover';
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = trackPopHtml(t, S.tpop.d) + '<span class="pop-arrow"></span>';
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  const w = Math.min(340, innerWidth - 24);
  pop.style.width = w + 'px';
  const left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
  const h = pop.offsetHeight;
  const above = r.top - h - 14 > 70;
  pop.style.left = left + 'px';
  pop.style.top = (above ? r.top + scrollY - h - 12 : r.bottom + scrollY + 12) + 'px';
  pop.classList.toggle('below', !above);
  pop.querySelector('.pop-arrow').style.left = r.left + r.width / 2 - left - 8 + 'px';
  const d = S.tpop.d;
  const row = myDay(t, d);
  pop.querySelector('[data-tpx]').addEventListener('click', closeTPop);
  pop.querySelectorAll('[data-tp-p]').forEach((b) => b.addEventListener('click', () => {
    const set = new Set(row?.status === 'excused' ? [] : row?.items || []);
    const i = Number(b.dataset.tpP);
    set.has(i) ? set.delete(i) : set.add(i);
    saveTrackDay(t, d, { items: [...set].sort() }, b);
  }));
  pop.querySelectorAll('[data-tp-n]').forEach((b) => b.addEventListener('click', () => {
    const ex = new Set(row?.extras || []);
    ex.has(b.dataset.tpN) ? ex.delete(b.dataset.tpN) : ex.add(b.dataset.tpN);
    if (row?.status === 'excused') saveTrackDay(t, d, { excuse: row.note || 'عذر', extras: [...ex], keep: true }, b);
    else saveTrackDay(t, d, { items: row?.items || [], extras: [...ex] }, b);
  }));
  pop.querySelector('[data-tp-all]')?.addEventListener('click', (e) => saveTrackDay(t, d, { items: [0, 1, 2, 3, 4] }, e.currentTarget));
  const setV = (v) => { S.tpop.v = Math.max(0, Math.min(200, v)); showTPop(); };
  pop.querySelectorAll('[data-tp-st]').forEach((b) => b.addEventListener('click', () => setV((S.tpop.v ?? Number(row?.value || 0)) + Number(b.dataset.tpSt))));
  pop.querySelectorAll('[data-tp-sv]').forEach((b) => b.addEventListener('click', () => setV(Number(b.dataset.tpSv))));
  pop.querySelector('[data-tp-save]')?.addEventListener('click', (e) => saveTrackDay(t, d, { value: S.tpop.v ?? Number(row?.value || 0) }, e.currentTarget));
  pop.querySelector('[data-tp-clear]')?.addEventListener('click', (e) => saveTrackDay(t, d, { value: 0 }, e.currentTarget));
  pop.querySelector('[data-tp-exc]')?.addEventListener('click', () => { S.tpop.excuse = true; showTPop(); });
  pop.querySelector('[data-tp-exc-x]')?.addEventListener('click', () => { S.tpop.excuse = false; showTPop(); });
  pop.querySelector('[data-tp-exc-save]')?.addEventListener('click', (e) => {
    const note = $('#tp-reason').value.trim();
    if (!note) return toast('اكتب سبب العذر.', true);
    saveTrackDay(t, d, { excuse: note }, e.currentTarget);
  });
}
document.addEventListener('click', (e) => {
  if (S.tpop && !e.target.closest('#tpop') && !e.target.closest('[data-tday]')) closeTPop();
});
addEventListener('resize', () => S.tpop && showTPop());

// حفظ اليوم: الحالة تُحسب من العدد وخطة التلميذ؛ 0 = مسح اليوم
async function saveTrackDay(t, d, { items, value, excuse, extras, keep }, el) {
  const plan = planFor(t.id, S.memberId, d);
  const before = myDay(t, d);
  const n = excuse ? 0 : items ? items.length : Number(value || 0);
  const ex = extras ?? before?.extras ?? [];
  let error;
  if (!excuse && n === 0 && !ex.length) {
    ({ error } = before ? await sb.from('track_days').delete().match({ track_id: t.id, member_id: S.memberId, day: d }) : { error: null });
  } else {
    const row = excuse
      ? { track_id: t.id, member_id: S.memberId, day: d, status: 'excused', note: excuse, value: null, items: null, extras: ex.length ? ex : null }
      : { track_id: t.id, member_id: S.memberId, day: d, status: statusFor(t, plan, n), value: n, items: items || null, note: null, extras: ex.length ? ex : null };
    ({ error } = await sb.from('track_days').upsert(row, { onConflict: 'track_id,member_id,day' }));
  }
  if (error) { toast(error.message?.length < 80 ? error.message : 'تعذّر الحفظ.', true); return; }
  const was = before && before.status !== 'excused' ? (t.kind === 'prayer' ? (before.items || []).length : Number(before.value || 0)) : 0;
  if (excuse && !keep) toast('أُرسل العذر للمرافق 🤲');
  else if (extras && extras.length > (before?.extras || []).length) { FX.chime(); FX.float(el, '+2'); }
  else if (n > was) {
    FX.chime(n >= planGoal(t, plan));
    FX.buzz();
    if (n >= planGoal(t, plan) && was < planGoal(t, plan)) {
      FX.float(el, '+10');
      const r = el?.getBoundingClientRect();
      if (r) FX.confetti(50, { x: r.left + r.width / 2, y: r.top });
    }
  }
  // الصفحات والعذر: إدخال واحد فتُغلق النافذة؛ الصلوات تبقى مفتوحة لاختيار غيرها
  if ((excuse && !keep) || t.kind !== 'prayer') S.tpop = null;
  else if (S.tpop) S.tpop.v = null;
  await reloadTrack(t.id);
  render();
}

// ---------- الرئيسية ----------
function myExtraTasks() {
  const now = today();
  return (S.challenges || []).filter((c) => c.active && c.start_date <= now && (!c.end_date || c.end_date >= now || onceDone(c))
    && (c.member_ids ? c.member_ids.includes(S.memberId) : c.kind === 'once'));
}

function renderHome() {
  const now = today();
  const m = member();
  const tracks = (S.tracks || []).filter((t) => t.active && myPlan(t)).sort((a, b) => (a.kind === 'prayer' ? -1 : 1) - (b.kind === 'prayer' ? -1 : 1));
  // البرامج الجماعية
  const live = (S.groups || []).filter((g) => g.active && g.start_date <= now && (!g.end_date || g.end_date >= now || joined(g)));
  const mineG = live.filter(joined);
  const openG = live.filter((g) => !joined(g) && (!g.end_date || g.end_date >= now));
  const groupCards = mineG.map((g) => {
    const rows = S.gb?.[g.id] || [];
    const meRow = rows.find((r) => r.member_id === S.memberId);
    const pct = Math.min(100, Math.round((Number(meRow?.total || 0) / Number(g.target)) * 100));
    const ses = g.mode === 'sessions';
    const next = ses ? sessionsOf(g).find((x) => x.day >= now && !S.att?.[x.id]) : null;
    return chCard({ icon: esc(g.icon || '🤝'), color: '#0b7fa6', title: esc(g.title),
      sub: ses ? `حضرت ${fmtNum(meRow?.total || 0)} من ${sessionsOf(g).length}${next ? ` · التالية: ${next.day === now ? 'اليوم' : fmt(next.day)}` : ''}` : `${fmtNum(meRow?.total || 0)} / ${fmtNum(g.target)} ${esc(g.unit)}`,
      side: miniRing(pct, pct >= 100 ? 'var(--good)' : '#0b7fa6', pct >= 100 ? '🏆' : null), attrs: `data-gr-page="${g.id}"` });
  });
  const openCards = openG.map((g) => chCard({ icon: esc(g.icon || '🤝'), color: '#0b7fa6', title: esc(g.title), tone: 'soft',
    sub: `${g.mode === 'sessions' ? `📅 ${sessionsOf(g).length} حصص` : `🎯 ${fmtNum(g.target)} ${esc(g.unit)}`}${g.end_date ? ` · حتى ${fmt(g.end_date)}` : ''}`, side: pill('انضمّ', 'cta'), attrs: `data-gr-page="${g.id}"` }));
  // المهام الإضافية من المرافق
  const tasks = myExtraTasks().map((c) => {
    const t = TYPES[c.type] || TYPES.custom;
    const done = c.kind === 'once' ? onceDone(c) : isFull(c, now);
    return chCard({ icon: esc(c.icon || t.icon), color: t.color, title: esc(c.title),
      sub: c.kind === 'once' ? (done ? '✓ أنجزتها' : c.end_date ? `حتى ${fmt(c.end_date)}` : t.name) : `${t.name} · كل يوم`,
      side: done ? pill('✓', 'ok') : pill('ابدأ', 'cta'), attrs: `data-task-page="${c.id}"` });
  });
  return `<section class="hello">
      <button class="av-btn" type="button" data-goto="me" aria-label="ملفي">${avatar(m?.id, m?.name, m?.avatar_url, 'md')}</button>
      <div class="hello-t"><small>${greeting()}</small><h1>${esc((m?.name || '').split(' ')[0])}</h1><span class="hello-d">${hijri()} · ${Number(now.slice(8))} ${MONTH_NAMES[Number(now.slice(5, 7)) - 1]}</span></div>
    </section>
    ${tracks.length ? tracks.map(homeTrackCard).join('') : `<div class="card empty"><div class="empty-ico">🧭</div><h3>مسارك قيد الإعداد</h3><p class="muted">${
      S.me.is_admin ? 'أنشئ مسار الصلاة ومسار القرآن من «الإدارة ← المسارات»، وأدرج التلاميذ.' : 'سيحدّد معك المرافق خطتك في الصلاة والقرآن قريبًا.'}</p></div>`}
    ${tasks.length ? `<h2 class="sec-title">📌 مهام من المرافق</h2><div class="ch-list">${tasks.join('')}</div>` : ''}
    ${groupCards.length ? `<h2 class="sec-title">🤝 برامجي الجماعية</h2><div class="ch-list">${groupCards.join('')}</div>` : ''}
    ${openCards.length ? `<h2 class="sec-title">برامج جماعية يمكنك الانضمام إليها</h2><div class="ch-list">${openCards.join('')}</div>` : ''}`;
}

// رأس الصفحات الفرعية: رجوع + عنوان
const subHead = (title, sub = '') => `<header class="sub-head"><button type="button" class="back" data-goto="today" aria-label="رجوع">${ICON.right}</button>
  <div><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ''}</div></header>`;

function groupPage() {
  const g = (S.groups || []).find((x) => x.id === S.groupId);
  if (!g) return renderHome();
  S.grOpen = g.id;
  return `${subHead(`${esc(g.icon || '🤝')} ${esc(g.title)}`, 'برنامج جماعي')}${groupCard(g, true)}`;
}

// صفحة مهمة إضافية: يومية (أيام الأسبوع) أو لمرة واحدة (قراءة، فيديو، أسئلة، إرسال)
function taskPage() {
  const c = (S.challenges || []).find((x) => x.id === S.taskId);
  if (!c) return renderHome();
  const t = TYPES[c.type] || TYPES.custom;
  if (c.kind === 'daily') return `${subHead(`${esc(c.icon || t.icon)} ${esc(c.title)}`, 'مهمة من المرافق')}${taskCard(c, weekDays())}`;
  if (!onceDone(c)) S.quest = c.id;
  return `${subHead(`${esc(c.icon || t.icon)} ${esc(c.title)}`, 'مهمة من المرافق')}${renderQuests(c.id)}`;
}

function bindHome(v) {
  v.querySelectorAll('[data-gr-page]').forEach((b) => b.addEventListener('click', () => { S.groupId = Number(b.dataset.grPage); go('group'); }));
  v.querySelectorAll('[data-task-page]').forEach((b) => b.addEventListener('click', () => { S.taskId = Number(b.dataset.taskPage); go('task'); }));
  v.querySelectorAll('[data-tday]').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.dataset.tday);
    if (S.tpop && S.tpop.t === id && S.tpop.d === b.dataset.d) return closeTPop();
    S.tpop = { t: id, d: b.dataset.d };
    showTPop();
  }));
}
