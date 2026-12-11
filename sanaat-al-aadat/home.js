'use strict';
// الصفحة الرئيسية: نظرة هادئة على تحدياتي فقط (دون تفاصيل العبادات)، وكل بطاقة تفتح صفحتها

const hijri = (d = new Date()) => {
  try { return new Intl.DateTimeFormat('ar-TN-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Tunis' }).format(d); } catch { return ''; }
};
const tunisHour = () => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Tunis' }).format(new Date()));
const greeting = () => { const h = tunisHour(); return h < 5 ? 'ليلة طيبة' : h < 12 ? 'صباح الخير' : h < 18 ? 'طاب يومك' : 'مساء الخير'; };

// حلقة تقدّم صغيرة للبطاقات
function miniRing(pct, color = 'var(--purple)', label = null) {
  const r = 17, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return `<span class="mring" style="--rc:${color}"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="${r}" class="mr-bg"/>
    <circle cx="20" cy="20" r="${r}" class="mr-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p / 100)}"/></svg><b>${label ?? `${Math.round(p)}%`}</b></span>`;
}
// بطاقة تحدٍّ موحّدة
function chCard({ icon, title, sub, color = 'var(--purple)', side = '', attrs = '', bar = null, tone = '' }) {
  return `<button type="button" class="ch-card ${tone}" style="--c:${color}" ${attrs}>
    <span class="ch-ico">${icon}</span>
    <span class="ch-body"><b>${title}</b><small>${sub}</small>${bar !== null ? `<span class="ch-bar"><i style="width:${Math.max(0, Math.min(100, bar))}%"></i></span>` : ''}</span>
    <span class="ch-side">${side}</span>
  </button>`;
}
const pill = (txt, tone = '') => `<span class="ch-pill ${tone}">${txt}</span>`;

function renderHome() {
  const now = today();
  const m = member();
  const o = meIn(S.overall);
  const w = meIn(S.week);
  const flame = activityStreak();
  const lv = level(o?.points || 0);

  // المسارات الفردية
  const tracks = (S.tracks || []).filter((t) => t.active && myPlan(t));
  const trackCards = tracks.map((t) => {
    const K = kindOf(t);
    const det = myTrackRow(t)?.detail || { weeks: [], points: 0, lit: 0 };
    const wk = det.weeks.find((x) => x.from <= now && x.to >= now);
    const c = wk?.cells.find((x) => x.d === now);
    const logged = c && !['open', 'future', 'none'].includes(c.k);
    const live = now >= t.start_date && now <= trackEnd(t);
    const ln = lightName(det.lit);
    return chCard({
      icon: esc(t.icon || K.icon), color: K.color, title: esc(t.title),
      sub: live ? `الأسبوع ${weekNo(t)} من ${t.weeks} · ${ln ? `${ln[1]} ${ln[0]}` : 'نحو أول نور'} · ${det.points || 0} نقطة` : now < t.start_date ? `يبدأ ${fmt(t.start_date)}` : 'انتهى الموسم',
      bar: wk ? (wk.goal / t.goal_days) * 100 : null,
      side: !live ? '' : logged ? pill('✓ سُجّل', 'ok') : pill('سجّل اليوم', 'cta'),
      attrs: `data-tk-open="${t.id}"`,
    });
  });

  // العادات اليومية (بطاقة واحدة، والتفاصيل في صفحتها)
  const list = dailies(now);
  const total = list.reduce((t, c) => t + nItems(c), 0);
  const done = list.reduce((t, c) => t + Math.min(doneCount(c, now), nItems(c)), 0);
  const habitsCard = list.length ? chCard({
    icon: '🌙', color: '#61038d', title: 'العادات اليومية',
    sub: done >= total ? 'أحسنت! أكملت مهام اليوم ✨' : `${done} من ${total} اليوم${S.perfectBonus ? ` · +${S.perfectBonus} لليوم المثالي` : ''}`,
    side: miniRing(total ? (done / total) * 100 : 0, done >= total ? 'var(--good)' : 'var(--purple)'),
    attrs: 'data-goto="habits"',
  }) : '';

  // التحديات الجماعية
  const live = (S.groups || []).filter((g) => g.active && g.start_date <= now && (!g.end_date || g.end_date >= now || joined(g)));
  const mineG = live.filter(joined);
  const openG = live.filter((g) => !joined(g) && (!g.end_date || g.end_date >= now));
  const groupCards = mineG.map((g) => {
    const rows = S.gb?.[g.id] || [];
    const meRow = rows.find((r) => r.member_id === S.memberId);
    const rank = rows.findIndex((r) => r.member_id === S.memberId) + 1;
    const pct = Math.min(100, Math.round((Number(meRow?.total || 0) / Number(g.target)) * 100));
    return chCard({
      icon: esc(g.icon || '🤝'), color: '#0b7fa6', title: esc(g.title),
      sub: `${fmtNum(meRow?.total || 0)} / ${fmtNum(g.target)} ${esc(g.unit)}${rank ? ` · المرتبة ${rank} من ${rows.length}` : ''}`,
      side: miniRing(pct, pct >= 100 ? 'var(--good)' : '#0b7fa6', pct >= 100 ? '🏆' : null),
      attrs: `data-gr-page="${g.id}"`,
    });
  });
  const openCards = openG.map((g) => chCard({
    icon: esc(g.icon || '🤝'), color: '#0b7fa6', title: esc(g.title), tone: 'soft',
    sub: `🎯 ${fmtNum(g.target)} ${esc(g.unit)} · 👥 ${(S.gb?.[g.id] || []).length}${g.end_date ? ` · حتى ${fmt(g.end_date)}` : ''}`,
    side: pill('انضمّ', 'cta'), attrs: `data-gr-page="${g.id}"`,
  }));
  const soon = (S.groups || []).filter((g) => g.active && g.start_date > now).map((g) => chCard({
    icon: esc(g.icon || '🤝'), color: '#9aa4b5', title: esc(g.title), tone: 'locked', sub: opensIn(g.start_date), side: '🔒', attrs: 'disabled',
  }));

  // التحديات الخاصة (إن فعّلها المشرف)
  const q = S.showQuests ? quests().filter((c) => !onceDone(c) && (!c.end_date || c.end_date >= now)) : [];
  const questCard = q.length ? chCard({ icon: '🎯', color: '#e5197d', title: 'تحديات خاصة', sub: `${q.length} ${q.length === 1 ? 'تحدٍّ ينتظرك' : 'تحديات تنتظرك'}: قراءة، فيديو، أسئلة…`, side: pill(String(q.length), 'cta'), attrs: 'data-goto="quests"' }) : '';

  const mine = [...trackCards, habitsCard, ...groupCards, questCard].filter(Boolean);
  const quote = QUOTES[diff('2026-01-01', now) % QUOTES.length];
  return `<section class="hello">
      <button class="av-btn" type="button" data-goto="me" aria-label="ملفي">${avatar(m?.id, m?.name, m?.avatar_url, 'md')}</button>
      <div class="hello-t"><small>${greeting()}</small><h1>${esc((m?.name || '').split(' ')[0])}</h1><span class="hello-d">${hijri()} · ${dayName(now) === 'جم' ? 'الجمعة' : ''} ${Number(now.slice(8))} ${MONTH_NAMES[Number(now.slice(5, 7)) - 1]}</span></div>
    </section>
    <div class="stat-row">
      <button type="button" class="stat" data-goto="board"><b class="num">${o?.points || 0}</b><small>⭐ نقطة</small></button>
      <button type="button" class="stat"${S.showMe ? ' data-goto="me"' : ''}><b class="num">${lv.level}</b><small>🪜 ${lv.title}</small></button>
      <button type="button" class="stat" data-goto="board"><b class="num">${w?.points ? `#${w.rank}` : '—'}</b><small>🏆 الأسبوع</small></button>
      <div class="stat"><b class="num">${flame}</b><small>🔥 متتالية</small></div>
    </div>
    <h2 class="sec-title">تحدياتي</h2>
    <div class="ch-list">${mine.join('') || `<div class="card empty"><div class="empty-ico">🧭</div><h3>لا تحديات بعد</h3><p class="muted">${
      S.me.is_admin ? 'أنشئ مسارًا أو تحدّيًا من «الإدارة».' : 'سيُدرجك المشرف في مسارك قريبًا، ويمكنك الانضمام إلى التحديات الجماعية أسفله.'}</p></div>`}</div>
    ${openCards.length || soon.length ? `<h2 class="sec-title">تحديات جماعية مفتوحة</h2><div class="ch-list">${openCards.join('')}${soon.join('')}</div>` : ''}
    <figure class="quote soft"><blockquote>${esc(quote[0])}</blockquote><figcaption>${esc(quote[1])}</figcaption></figure>`;
}

// رأس الصفحات الفرعية: رجوع + عنوان
const subHead = (title, sub = '') => `<header class="sub-head"><button type="button" class="back" data-goto="today" aria-label="رجوع">${ICON.right}</button>
  <div><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ''}</div></header>`;

// صفحة تحدٍّ جماعي
function groupPage() {
  const g = (S.groups || []).find((x) => x.id === S.groupId);
  if (!g) return renderHome();
  S.grOpen = g.id;
  return `${subHead(`${esc(g.icon || '🤝')} ${esc(g.title)}`, 'تحدٍّ جماعي')}${groupCard(g, true)}`;
}

function bindHome(v) {
  v.querySelectorAll('[data-gr-page]').forEach((b) => b.addEventListener('click', () => { S.groupId = Number(b.dataset.grPage); go('group'); }));
}
