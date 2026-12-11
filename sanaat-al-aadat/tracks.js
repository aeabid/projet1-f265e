'use strict';
// المسارات الفردية (حصن النور للصلاة، بستان القرآن) والتحديات الجماعية (تحدي البقرة، التفسير…)
// الحساب كلّه في قاعدة البيانات (track_calc / track_board / group_board)، وهنا العرض والتسجيل

const TRACK_KINDS = {
  prayer: {
    icon: '🛡️', name: 'حصن النور', color: '#1f6f5c', color2: '#2f9a7e', word: 'الحصن',
    stages: [['أساس', 250, '🧱'], ['جدران', 500, '🧱'], ['أبراج', 750, '🗼'], ['حصن', 1000, '🏰']],
    defMin: '3 صلوات مفروضة يوميًا ولو متأخّرة', defGoal: 'الصلوات الخمس في وقتها',
    hadith: '«أيُّ العمل أحبُّ إلى الله؟ قال: الصلاة على وقتها» (متفق عليه)',
  },
  quran: {
    icon: '📗', name: 'بستان القرآن', color: '#1e7a46', color2: '#3fae6a', word: 'البستان',
    stages: [['بذرة', 250, '🌱'], ['نبتة', 500, '🌿'], ['شجرة', 750, '🌳'], ['بستان', 1000, '🏞️']],
    defMin: 'صفحة واحدة يوميًا', defGoal: '4 صفحات يوميًا', unit: 'صفحة', minV: 1, goalV: 4,
    hadith: '«اقرؤوا القرآن فإنه يأتي يوم القيامة شفيعًا لأصحابه» (رواه مسلم)',
  },
};
const LIGHT = [['شرارة', '✨'], ['شمعة', '🕯️'], ['سراج', '🪔'], ['قنديل', '🏮'], ['فانوس', '🏮'], ['مشكاة', '🪔'], ['كوكب دُرّي', '⭐'], ['قمر', '🌙'], ['شمس', '☀️'], ['نور على نور', '🌟']];
const CELL = {
  goal: { i: '✓✓', c: 'goal', t: 'يوم هدف (+10)' },
  excused: { i: '🤲', c: 'goal', t: 'معذور، صادق عليه المشرف (+10)' },
  excused_wait: { i: '⏳', c: 'wait', t: 'معذور: بانتظار مصادقة المشرف' },
  min: { i: '✓', c: 'min', t: 'حد أدنى (+5)' },
  repaired: { i: '🔧', c: 'min', t: 'مُصلَح (+5)' },
  shield: { i: '🛡️', c: 'shield', t: 'تحت الحد الأدنى، غطّاه الدرع (0)' },
  missing_shield: { i: '🛡️', c: 'shield', t: 'لم يُسجَّل، غطّاه الدرع (0)' },
  shake: { i: '✗', c: 'shake', t: 'رجّة (−10)' },
  missing_shake: { i: '✗', c: 'shake', t: 'لم يُسجَّل: رجّة (−10)' },
  open: { i: '＋', c: 'open', t: 'لم يُسجَّل بعد' },
  future: { i: '', c: 'future', t: '' },
  none: { i: '', c: 'none', t: 'قبل بداية مسارك' },
};
const MILESTONES = [[25, '🥉'], [50, '🥈'], [75, '🥇'], [100, '🏆']];

const kindOf = (t) => TRACK_KINDS[t.kind] || TRACK_KINDS.prayer;
const trackEnd = (t) => addDays(t.start_date, t.weeks * 7 - 1);
const weekNo = (t, d = today()) => Math.floor(diff(t.start_date, d) / 7) + 1;
function planFor(trackId, memberId, d = today()) {
  const list = (S.plans || []).filter((p) => p.track_id === trackId && p.member_id === memberId).sort((a, b) => (a.from_day < b.from_day ? -1 : 1));
  return list.filter((p) => p.from_day <= d).pop() || list[0] || null;
}
const myPlan = (t) => planFor(t.id, S.memberId);
function stageOf(t, pts) {
  const st = kindOf(t).stages;
  let k = -1;
  st.forEach(([, need], i) => { if (pts >= need) k = i; });
  const next = st[k + 1];
  const from = k >= 0 ? st[k][1] : 0;
  return { k, name: k >= 0 ? st[k][0] : 'الأرض', icon: k >= 0 ? st[k][2] : '⛰️', next, pct: next ? Math.round(((pts - from) / (next[1] - from)) * 100) : 100 };
}
const lightName = (lit) => (lit > 0 ? LIGHT[Math.min(lit, 10) - 1] : null);
const fmtNum = (n) => (Number.isInteger(Number(n)) ? Number(n) : Number(n).toFixed(1));

// ---------- التحميل ----------
async function loadTracks() {
  const [{ data: tr }, { data: plans }, { data: gs }, { data: gm }] = await Promise.all([
    sb.from('tracks').select('*').order('id'),
    sb.from('track_plans').select('*').order('from_day'),
    sb.from('group_challenges').select('*').order('sort').order('id'),
    sb.from('group_members').select('*'),
  ]);
  S.tracks = (tr || []).map((t) => ({ ...t, icon: firstIcon(t.icon) }));
  S.plans = plans || [];
  S.groups = (gs || []).map((g) => ({ ...g, icon: firstIcon(g.icon) }));
  S.gmembers = gm || [];
  const mine = S.tracks.filter((t) => t.active && myPlan(t));
  const live = S.groups.filter((g) => g.active && g.start_date <= today());
  const [tb, gb] = await Promise.all([
    Promise.all(mine.map((t) => sb.rpc('track_board', { p_track: t.id }))),
    Promise.all(live.map((g) => sb.rpc('group_board', { p_challenge: g.id }))),
  ]);
  S.tb = {};
  mine.forEach((t, i) => (S.tb[t.id] = tb[i].data || []));
  S.gb = {};
  live.forEach((g, i) => (S.gb[g.id] = gb[i].data || []));
}
const myTrackRow = (t) => (S.tb?.[t.id] || []).find((r) => r.member_id === S.memberId);
const joined = (g) => (S.gmembers || []).find((m) => m.challenge_id === g.id && m.member_id === S.memberId);

// احتفال عند مرتبة نور أو مستوى جديد
function checkTrackRewards() {
  for (const t of S.tracks || []) {
    const r = myTrackRow(t);
    if (!r) continue;
    const k = `trk:${S.memberId}:${t.id}`;
    const prev = (() => { try { return JSON.parse(recall(k) || 'null'); } catch { return null; } })();
    const st = stageOf(t, r.points);
    if (prev) {
      if (r.lit > prev.lit) {
        const [nm, ic] = lightName(r.lit);
        celebrate({ icon: ic, title: `أضاء نورك! مرتبة «${nm}»`, text: `${r.lit === 1 ? 'أول أسبوع مضيء' : `${r.lit} أسابيع مضيئة`} في ${t.title}. «الصلاة نور» (رواه مسلم)`, pts: 10 * r.lit });
      }
      if (st.k > prev.k) celebrate({ icon: st.icon, title: `${kindOf(t).word}: ${st.name}!`, text: `بلغت ${kindOf(t).stages[st.k][1]} نقطة في الموسم. واصل البناء!` });
    }
    store(k, JSON.stringify({ lit: r.lit, k: st.k }));
  }
}

// ---------- صفحة «مساري» ----------
function renderTracks() {
  const mine = S.tracks.filter((t) => t.active && myPlan(t));
  if (!mine.length) {
    return `<section class="trk-hero" style="--tk:#1f6f5c;--tk2:#2f9a7e">
        <div class="trk-hero-top"><span class="trk-ico">🛡️</span><div><small>المسار الفردي</small><h2>مسارك الخاص</h2></div></div>
        <p>هنا تبني حصنك يومًا بيوم: في الصلاة وفي قراءة القرآن، حسب مستواك أنت. يحدّد المشرف معك الحدّ الأدنى والهدف ثم تبدأ.</p>
      </section>
      <div class="card empty"><div class="empty-ico">🧭</div><h3>لم يُحدَّد مسارك بعد</h3><p class="muted">${
        S.me.is_admin ? 'أنشئ مسارًا وسجّل فيه المشاركين من «الإدارة ← المسارات الفردية».' : 'سيجلس معك المشرف ليحدّد مستواك ويُدرجك في المسار.'}</p></div>`;
  }
  const t = mine.find((x) => x.id === S.trackId) || mine[0];
  S.trackId = t.id;
  return `${mine.length > 1 ? `<div class="seg" style="grid-template-columns:repeat(${mine.length},minmax(0,1fr))">${mine
    .map((x) => `<button type="button" data-tk-sel="${x.id}" aria-pressed="${x.id === t.id}">${esc(x.icon || kindOf(x).icon)} ${esc(x.title)}</button>`).join('')}</div>` : ''}
    ${trackView(t)}`;
}

function trackView(t) {
  const K = kindOf(t);
  const rows = S.tb?.[t.id] || [];
  const me = rows.find((r) => r.member_id === S.memberId);
  const det = me?.detail || { weeks: [], points: 0, lit: 0 };
  const plan = myPlan(t);
  const now = today();
  const started = now >= t.start_date;
  const ended = now > trackEnd(t);
  const wn = Math.min(weekNo(t), t.weeks);
  const st = stageOf(t, det.points || 0);
  const ln = lightName(det.lit);
  const cur = det.weeks.find((w) => w.from <= now && w.to >= now) || det.weeks[det.weeks.length - 1];
  const unit = t.unit || K.unit || '';
  return `<section class="trk-hero" style="--tk:${K.color};--tk2:${K.color2}">
      <div class="trk-hero-top">
        <span class="trk-ico">${esc(t.icon || K.icon)}</span>
        <div><small>${!started ? `يبدأ في ${fmt(t.start_date)}` : ended ? 'انتهى الموسم' : `الأسبوع ${wn} من ${t.weeks}`}</small><h2>${esc(t.title)}</h2></div>
        <span class="trk-lvl">المستوى ${plan?.level || 1}</span>
      </div>
      <div class="trk-plan">
        <div><small>الحدّ الأدنى</small><b>${esc(plan?.min_label || '')}</b></div>
        <div><small>الهدف</small><b>${esc(plan?.goal_label || '')}</b></div>
      </div>
      <div class="trk-season"><div class="trk-sbar"><span style="width:${Math.round((Math.min(Math.max(diff(t.start_date, now) + 1, 0), t.weeks * 7) / (t.weeks * 7)) * 100)}%"></span></div>
        <small>${fmt(t.start_date)} ← ${fmt(trackEnd(t))}</small></div>
    </section>

    <section class="card trk-build">
      <div class="trk-visual">${t.kind === 'prayer' ? fortressSvg(st.k, st.pct) : `<span class="garden">${st.icon}</span>`}</div>
      <div class="trk-build-info">
        <span class="eyebrow">${K.word}: ${st.name}</span>
        <b class="num big">${det.points || 0} <small>نقطة</small></b>
        ${st.next ? `<div class="xp-bar green"><span style="width:${st.pct}%"></span></div><small class="muted">${st.next[1] - (det.points || 0)} نقطة إلى «${st.next[0]}»</small>` : '<small class="good">🏁 أكملت البناء!</small>'}
        <div class="stage-row">${K.stages.map(([n, need, ic], i) => `<span class="${i <= st.k ? 'on' : ''}" title="${need}">${ic}<i>${n}</i></span>`).join('')}</div>
      </div>
    </section>

    <section class="card trk-light">
      <div class="row"><h3>💡 مرتبة النور</h3><span class="light-now">${ln ? `${ln[1]} ${ln[0]}` : 'لم يُضئ بعد'}</span></div>
      <div class="light-ladder">${LIGHT.map(([n, ic], i) => `<span class="${i < det.lit ? 'on' : ''}" title="${n}">${ic}</span>`).join('')}</div>
      <small class="muted">كل أسبوع مضيء يرفع نورك مرتبة: ${t.goal_days} أيام هدف فأكثر، ودون رجّة.</small>
    </section>

    ${started && !ended ? logPanel(t, plan, det, unit) : ''}
    ${cur ? weekCard(t, cur) : ''}
    ${repairPanel(t, det)}
    ${det.weeks.length > 1 ? `<section class="card"><h3>📅 أسابيع الموسم</h3><div class="wk-list">${det.weeks.slice().reverse().map((w) => weekRow(t, w)).join('')}</div></section>` : ''}
    ${calmBoard(t, rows)}
    ${rulesBox(t)}`;
}

// حصن من أربع طبقات يمتلئ مع النقاط
function fortressSvg(k, pct) {
  const fill = (i) => (i <= k ? 'var(--tk)' : i === k + 1 ? `url(#fp)` : 'var(--off)');
  return `<svg viewBox="0 0 120 110" class="fortress" aria-hidden="true">
    <defs><linearGradient id="fp" x1="0" y1="1" x2="0" y2="0"><stop offset="${pct}%" stop-color="var(--tk2)"/><stop offset="${pct}%" stop-color="var(--off)"/></linearGradient></defs>
    <rect x="10" y="88" width="100" height="16" rx="3" fill="${fill(0)}"/>
    <path d="M22 88V56h14v-6h8v6h12v-6h8v6h12v-6h8v6h14v32z" fill="${fill(1)}"/>
    <path d="M14 56V30h6v-5h5v5h4v-5h5v5h6v26zM80 56V30h6v-5h5v5h4v-5h5v5h6v26z" fill="${fill(2)}"/>
    <path d="M50 50V22h20v28zM58 22V8M58 8l12 4-12 4" fill="${fill(3)}" stroke="${k >= 3 ? 'var(--yellow)' : 'var(--off)'}" stroke-width="2.5"/>
    <path d="M54 104V92a6 6 0 0 1 12 0v12z" fill="#fff" opacity=".85"/>
  </svg>`;
}

function weekCard(t, w) {
  const now = today();
  const shieldUsed = w.covered > 0;
  const light = { lit: '💡 أضاء النور هذا الأسبوع!', off: '🌑 لم يُضئ النور هذا الأسبوع', pending: '⏳ النور ينتظر: إصلاح ممكن أو عذر بانتظار المصادقة', building: '' }[w.light];
  const need = Math.max(0, t.goal_days - w.goal);
  return `<section class="card trk-week">
    <div class="row"><h3>🧱 الأسبوع ${w.w}</h3><small class="muted">${fmt(w.from)} ← ${fmt(w.to)}</small></div>
    <div class="tw-cells">${w.cells.map((c) => {
      const C = CELL[c.k] || CELL.none;
      return `<div class="tw ${C.c} ${c.d === now ? 'today' : ''}" title="${esc(C.t + (c.n ? ' — ' + c.n : ''))}"><small>${c.d === now ? 'اليوم' : dayName(c.d)}</small><span>${C.i}${c.v != null && c.v !== '' ? `<i>${fmtNum(c.v)}</i>` : ''}</span></div>`;
    }).join('')}</div>
    <div class="tw-stats">
      <span class="${w.goal >= t.goal_days ? 'ok' : ''}">🎯 أيام الهدف <b>${w.goal}/${t.goal_days}</b></span>
      <span class="${shieldUsed ? 'used' : 'ok'}">🛡️ الدرع ${shieldUsed ? 'استُعمل' : 'متاح'}</span>
      <span class="${w.rep_used ? 'used' : 'ok'}">🔧 الإصلاح ${w.rep_used ? 'استُعمل' : 'متاح'}</span>
      ${w.shakes ? `<span class="bad">🌍 رجّة ×${w.shakes}</span>` : ''}
    </div>
    <div class="tw-pts">🧱 الأحجار <b>${w.stones}</b>${w.bonus ? ` · 💡 النور <b>+${w.bonus}</b>` : ''}${w.shakes ? ` · الرجّة <b>−${w.shakes * 10}</b>` : ''} = <b class="num">${w.total}</b> نقطة</div>
    ${w.light === 'building' ? `<p class="tw-msg">${need ? `💡 ${need === 1 ? 'يوم هدف واحد' : `${need} أيام هدف`} ويُضاء نورك هذا الأسبوع (إن لم تقع رجّة).` : w.shakes ? '🌑 وقعت رجّة هذا الأسبوع: أصلح اليوم إن استطعت.' : '💡 بلغت أيام الهدف! حافظ حتى آخر الأسبوع ليُضاء نورك.'}</p>` : `<p class="tw-msg">${light}</p>`}
  </section>`;
}
const weekRow = (t, w) => `<div class="wk-r"><b>الأسبوع ${w.w}</b><span>${{ lit: '💡', off: '🌑', pending: '⏳', building: '🔨' }[w.light]}</span>
  <small>🎯 ${w.goal} · 🧱 ${w.stones}${w.bonus ? ` · 💡 +${w.bonus}` : ''}${w.shakes ? ` · −${w.shakes * 10}` : ''}</small><b class="num">${w.total}</b></div>`;

// التسجيل المسائي: نقرة واحدة (أو عدد الصفحات)
function logPanel(t, plan, det, unit) {
  const now = today();
  const y = addDays(now, -1);
  const cells = det.weeks.flatMap((w) => w.cells);
  const cellOf = (d) => cells.find((c) => c.d === d);
  const days = [now];
  const yc = cellOf(y);
  if (y >= t.start_date && yc && yc.k === 'open') days.push(y);
  const sel = days.includes(S.tkDay) ? S.tkDay : now;
  const c = cellOf(sel);
  const count = t.mode === 'count';
  const v = S.tkVal ?? (c?.v != null ? Number(c.v) : 0);
  const auto = count ? (v >= Number(plan?.goal_value ?? Infinity) ? 'goal' : v >= Number(plan?.min_value ?? Infinity) ? 'min' : 'below') : null;
  const done = c && !['open', 'missing_shield', 'missing_shake', 'future', 'none'].includes(c.k);
  return `<section class="card trk-log">
    <div class="row"><h3>🌙 التسجيل المسائي</h3>${days.length > 1 ? `<div class="seg two mini">${days.map((d) => `<button type="button" data-tk-day="${d}" aria-pressed="${d === sel}">${d === now ? 'اليوم' : 'أمس'}</button>`).join('')}</div>` : ''}</div>
    ${done ? `<p class="tl-done">سجّلت ${sel === now ? 'اليوم' : 'أمس'}: <b>${(CELL[c.k] || {}).i || ''} ${(CELL[c.k] || {}).t || ''}</b><br><small class="muted">يمكنك التغيير حتى نهاية الغد.</small></p>` : ''}
    ${count ? `<div class="stepper"><button type="button" class="st-b" data-tk-st="-1">−</button>
        <output class="st-v"><b>${fmtNum(v)}</b><small>${esc(unit || 'صفحة')}</small></output>
        <button type="button" class="st-b" data-tk-st="1">+</button></div>
      <div class="chips st-quick">${[1, 2, 4, 5, 10, 20].map((x) => `<button type="button" class="pill" data-tk-sv="${x}">${x}</button>`).join('')}</div>
      <p class="tl-auto">${auto === 'goal' ? '✓✓ يوم هدف (+10)' : auto === 'min' ? '✓ حد أدنى (+5)' : '✗ تحت الحد الأدنى'} <small class="muted">· الهدف ${fmtNum(plan?.goal_value ?? 0)}، الحد الأدنى ${fmtNum(plan?.min_value ?? 0)}</small></p>
      <div class="row nowrap"><button class="btn big" type="button" data-tk-log="count" style="flex:1">حفظ</button><button class="btn ghost" type="button" data-tk-excuse>🤲 معذور</button></div>`
    : `<div class="tl-btns">
        <button type="button" class="tl-b goal ${c?.k === 'goal' ? 'on' : ''}" data-tk-log="goal"><b>✓✓</b><span>بلغت هدفي</span><i>+10</i></button>
        <button type="button" class="tl-b min ${c?.k === 'min' ? 'on' : ''}" data-tk-log="min"><b>✓</b><span>الحدّ الأدنى</span><i>+5</i></button>
        <button type="button" class="tl-b below ${['shield', 'shake', 'repaired'].includes(c?.k) ? 'on' : ''}" data-tk-log="below"><b>✗</b><span>تحت الحدّ الأدنى</span><i>0/−10</i></button>
        <button type="button" class="tl-b exc ${['excused', 'excused_wait'].includes(c?.k) ? 'on' : ''}" data-tk-excuse><b>🤲</b><span>معذور</span><i>عذر شرعي</i></button>
      </div>`}
    ${S.tkExcuse ? `<div class="tl-excuse"><label>سبب العذر (يراه المشرف ويصادق عليه)<input id="tk-reason" maxlength="200" placeholder="مثال: مرض، سفر…"></label>
      <div class="row nowrap"><button class="btn small" type="button" data-tk-log="excused">إرسال</button><button class="btn ghost small" type="button" data-tk-excuse-x>إلغاء</button></div></div>` : ''}
  </section>`;
}

// الإصلاح: يوم تحت الحد الأدنى (رجّة) خلال آخر يومين، مرة في الأسبوع، بعد يوم هدف
function repairPanel(t, det) {
  const now = today();
  const out = [];
  for (const w of det.weeks) {
    if (w.rep_used) continue;
    for (const c of w.cells) {
      if (c.k !== 'shake' || c.d < addDays(now, -2)) continue;
      const cells = det.weeks.flatMap((x) => x.cells);
      const goalDay = [addDays(c.d, 2), addDays(c.d, 1)].find((d) => d <= now && cells.find((x) => x.d === d && x.k === 'goal'));
      out.push(`<div class="rp">
        <span>🔧</span><div><b>إصلاح يوم ${dayName(c.d)} ${fmt(c.d)}</b>
        <small>إن قضيت الصلوات الفائتة وبلغت هدفك في أحد اليومين التاليين، يصبح هذا اليوم «حدًّا أدنى» (+5) وتزول الرجّة. مرة واحدة في الأسبوع.</small></div>
        ${goalDay ? `<button class="btn small yellow" type="button" data-tk-repair="${c.d}" data-tk-rd="${goalDay}">قضيت وأصلحت</button>` : '<small class="muted">سجّل يوم هدف أولًا</small>'}
      </div>`);
    }
  }
  return out.length ? `<section class="card trk-repair"><h3>🔧 الإصلاح متاح</h3>${out.join('')}</section>` : '';
}

// ترتيب هادئ: حسب مراتب النور (تجنّبًا للتحاسد)، والتفصيل للمشرف
function calmBoard(t, rows) {
  if (!rows.length) return '';
  if (S.me.is_admin && S.tkDetailed) return detailedBoard(t, rows);
  const groups = [];
  for (let L = 10; L >= 0; L--) {
    const list = rows.filter((r) => Math.min(r.lit, 10) === L);
    if (!list.length) continue;
    const ln = lightName(L);
    groups.push(`<div class="cg"><div class="cg-h">${ln ? `${ln[1]} <b>${ln[0]}</b> <small>${L === 1 ? 'أسبوع مضيء' : L === 2 ? 'أسبوعان مضيئان' : `${L} أسابيع مضيئة`}</small>` : '🌱 <b>في الطريق إلى أول نور</b>'}</div>
      <div class="cg-m">${list.map((r) => `<span class="cg-p ${r.member_id === S.memberId ? 'me' : ''}">${avatar(r.member_id, r.name, r.avatar_url, 'xs')}${esc(r.name)}</span>`).join('')}</div></div>`);
  }
  return `<section class="card trk-board">
    <div class="row"><h3>🌟 رفاق المسار</h3>${S.me.is_admin ? '<button class="link small" type="button" data-tk-detailed>الترتيب المفصّل</button>' : ''}</div>
    <small class="muted">نعرض المشاركين حسب مراتب النور: «لا تحاسدوا» (رواه مسلم). «فاستبقوا الخيرات» (البقرة: 148).</small>
    ${groups.join('')}
  </section>`;
}
function detailedBoard(t, rows) {
  return `<section class="card trk-board"><div class="row"><h3>📊 الترتيب المفصّل</h3><button class="link small" type="button" data-tk-detailed>العرض الهادئ</button></div>
    <small class="muted">النقاط، ثم أقل أيام تحت الحد الأدنى، ثم أعلى مرتبة نور.</small>
    <div class="db">${rows.map((r, i) => {
      const st = stageOf(t, r.points);
      const ln = lightName(r.lit);
      return `<div class="db-r"><b class="num">${i + 1}</b>${avatar(r.member_id, r.name, r.avatar_url, 'sm')}<span class="db-n"><b>${esc(r.name)}</b><small>${st.icon} ${st.name} · ${ln ? `${ln[1]} ${ln[0]}` : 'لا نور'} · تحت الحد ${r.below}</small></span><b class="num">${r.points}</b></div>`;
    }).join('')}</div></section>`;
}

function rulesBox(t) {
  const K = kindOf(t);
  return `<details class="card rules-box"><summary>📖 قواعد ${esc(t.title)}</summary>
    <p class="quote-s">«أحبُّ الأعمال إلى الله أدومُها وإن قلّ» (متفق عليه)</p>
    <p>${t.kind === 'prayer' ? 'تبني حصنك خلال الموسم' : 'تزرع بستانك خلال الموسم'}: الثبات أولًا ولو على الحدّ الأدنى، ثم بلوغ الهدف ${t.goal_days} أيام على الأقل في الأسبوع.</p>
    <table class="rules-t"><tbody>
      <tr><th>🧱 يوم الهدف</th><td>✓✓ أو يوم معذور (يصادق عليه المشرف)</td><td>+10</td></tr>
      <tr><th>🧱 يوم الحدّ الأدنى</th><td>✓ أو يوم مُصلَح</td><td>+5</td></tr>
      <tr><th>💡 نور الأسبوع</th><td>${t.goal_days} أيام هدف فأكثر، ولا يوم تحت الحدّ الأدنى غير مغطّى</td><td>+10 × رقم المرتبة</td></tr>
      <tr><th>🛡️ الدرع</th><td>يغطّي تلقائيًا أول يوم تحت الحدّ الأدنى في كل أسبوع</td><td>0 بدل العقوبة</td></tr>
      <tr><th>🔧 الإصلاح</th><td>مرة في الأسبوع: إن قضيت الفائتة وبلغت هدفك خلال اليومين التاليين</td><td>+5</td></tr>
      <tr><th>🌍 الرجّة</th><td>كل يوم آخر تحت الحدّ الأدنى، ولا يُضاء النور</td><td class="neg">−10</td></tr>
      <tr><th>⏳ النور المنتظر</th><td>إن وقع اليوم الناقص آخر الأسبوع، ينتظر النور يومين للإصلاح</td><td>—</td></tr>
      <tr><th>🧯 لا خسارة للماضي</th><td>لا تنزل نقاط الأسبوع عن 0، ولا تُمسّ الأسابيع السابقة</td><td>—</td></tr>
    </tbody></table>
    <p class="small muted">مستويات ${K.word}: ${K.stages.map(([n, need]) => `${n} ${need}`).join(' · ')}. مراتب النور: ${LIGHT.map(([n]) => n).join('، ')}.</p>
    <p class="small muted">النوافل لا تُحتسب في هذا النظام ولا تعوّض فريضة فائتة. اليوم غير المسجَّل بعد أمس يُعدّ تحت الحدّ الأدنى.</p>
    <p class="quote-s">${K.hadith}</p>
  </details>`;
}

async function logTrackDay(t, status, btn) {
  const plan = myPlan(t);
  const d = S.tkDay && S.tkDay <= today() ? S.tkDay : today();
  const row = { track_id: t.id, member_id: S.memberId, day: d, status, note: null, value: null };
  if (t.mode === 'count' && status !== 'excused') {
    const v = Number(S.tkVal ?? 0);
    row.value = v;
    row.status = v >= Number(plan?.goal_value ?? Infinity) ? 'goal' : v >= Number(plan?.min_value ?? Infinity) ? 'min' : 'below';
  }
  if (status === 'excused') {
    row.note = $('#tk-reason')?.value.trim() || null;
    if (!row.note) return toast('اكتب سبب العذر.', true);
  }
  if (btn) btn.disabled = true;
  const { error } = await sb.from('track_days').upsert(row, { onConflict: 'track_id,member_id,day' });
  if (error) { toast(error.message?.includes('وقت') ? error.message : 'تعذّر التسجيل.', true); return render(); }
  S.tkExcuse = false;
  S.tkVal = null;
  if (row.status === 'goal') { FX.float(btn, '+10'); FX.chime(); FX.buzz(); const r = btn?.getBoundingClientRect(); if (r) FX.confetti(40, { x: r.left + r.width / 2, y: r.top }); }
  else if (row.status === 'min') { FX.float(btn, '+5'); FX.chime(); }
  else if (row.status === 'excused') toast('أُرسل العذر للمشرف 🤲');
  else toast('لا بأس، غدًا يوم جديد. والدرع والإصلاح معك 🛡️');
  await reloadTrack(t.id);
  render();
}
async function reloadTrack(id) {
  const { data } = await sb.rpc('track_board', { p_track: id });
  S.tb[id] = data || [];
  checkTrackRewards();
  checkRewards();
}

// ---------- الصفحة الرئيسية: مساري الفردي والجماعي ----------
function homeTracks() {
  const mine = (S.tracks || []).filter((t) => t.active && myPlan(t));
  return `${mine.length ? `<h3 class="sec">🛡️ مساري الفردي</h3>${mine.map(trackMini).join('')}` : ''}${groupSection()}`;
}
function trackMini(t) {
  const K = kindOf(t);
  const now = today();
  const det = myTrackRow(t)?.detail || { weeks: [], points: 0, lit: 0 };
  const w = det.weeks.find((x) => x.from <= now && x.to >= now);
  const c = w?.cells.find((x) => x.d === now);
  const ln = lightName(det.lit);
  const started = now >= t.start_date && now <= trackEnd(t);
  const logged = c && !['open', 'future', 'none'].includes(c.k);
  return `<section class="trk-mini" style="--tk:${K.color};--tk2:${K.color2}">
    <button type="button" class="tm-head" data-tk-open="${t.id}">
      <span class="trk-ico">${esc(t.icon || K.icon)}</span>
      <span class="tm-t"><b>${esc(t.title)}</b><small>${started ? `الأسبوع ${weekNo(t)} من ${t.weeks}` : now < t.start_date ? `يبدأ ${fmt(t.start_date)}` : 'انتهى الموسم'}${w ? ` · 🎯 ${w.goal}/${t.goal_days}` : ''} · ${ln ? `${ln[1]} ${ln[0]}` : '🌱 أول نور ينتظرك'}</small></span>
      <span class="tm-pts"><b>${det.points || 0}</b><small>نقطة</small></span>
    </button>
    ${w ? `<div class="tw-cells sm">${w.cells.map((x) => { const C = CELL[x.k] || CELL.none; return `<div class="tw ${C.c} ${x.d === now ? 'today' : ''}" title="${esc(C.t)}"><small>${x.d === now ? 'اليوم' : dayName(x.d)}</small><span>${C.i}</span></div>`; }).join('')}</div>` : ''}
    ${!started ? '' : logged ? `<p class="tm-done">🌙 سجّلت اليوم: <b>${CELL[c.k].i} ${CELL[c.k].t}</b></p>`
      : t.mode === 'count' ? `<button class="btn yellow" type="button" data-tk-open="${t.id}">🌙 سجّل صفحات اليوم</button>`
      : `<div class="tm-btns"><button type="button" class="tl-b goal" data-tkh="${t.id}" data-s="goal"><b>✓✓</b><span>هدفي</span></button>
          <button type="button" class="tl-b min" data-tkh="${t.id}" data-s="min"><b>✓</b><span>الحدّ الأدنى</span></button>
          <button type="button" class="tl-b below" data-tkh="${t.id}" data-s="below"><b>✗</b><span>تحته</span></button>
          <button type="button" class="tl-b exc" data-tk-open="${t.id}" data-exc="1"><b>🤲</b><span>معذور</span></button></div>`}
  </section>`;
}

// ---------- التحديات الجماعية: ما انضمّ إليه أولًا، ثم ما يمكنه الانضمام إليه ----------
function groupSection() {
  const now = today();
  const live = (S.groups || []).filter((g) => g.active && g.start_date <= now && (!g.end_date || g.end_date >= now || joined(g)));
  const soon = (S.groups || []).filter((g) => g.active && g.start_date > now);
  if (!live.length && !soon.length) return '';
  const mineG = live.filter(joined);
  const other = live.filter((g) => !joined(g));
  return `<h3 class="sec">🤝 مساري الجماعي</h3>
    ${mineG.map(groupCard).join('')}
    ${other.length ? `<p class="small muted" style="margin:0">${mineG.length ? 'تحديات أخرى يمكنك الانضمام إليها:' : 'اختر التحديات التي تريد المشاركة فيها:'}</p>${other.map(groupCard).join('')}` : ''}
    ${soon.map((g) => `<section class="task locked"><div class="task-head"><span class="task-ico">${esc(g.icon || '🤝')}</span>
      <div class="task-title"><b>${esc(g.title)}</b><small>${opensIn(g.start_date)}</small></div><span class="lock-badge">🔒</span></div></section>`).join('')}`;
}

function groupCard(g) {
  const now = today();
  const rows = S.gb?.[g.id] || [];
  const mine = joined(g);
  const me = rows.find((r) => r.member_id === S.memberId);
  const total = Number(me?.total || 0);
  const pct = Math.min(100, Math.round((total / Number(g.target)) * 100));
  const ended = g.end_date && g.end_date < now;
  const open = S.grOpen === g.id;
  const left = g.end_date ? diff(now, g.end_date) : null;
  const teams = g.teams || [];
  const teamRows = teams.map((tm) => {
    const ms = rows.filter((r) => r.team === tm);
    const sum = ms.reduce((a, r) => a + Number(r.total), 0);
    return { tm, n: ms.length, sum, avg: ms.length ? sum / ms.length : 0 };
  }).sort((a, b) => b.avg - a.avg);
  return `<section class="grp ${mine ? 'in' : ''}">
    <div class="grp-head">
      <span class="grp-ico">${esc(g.icon || '🤝')}</span>
      <div class="grp-t"><b>${esc(g.title)}</b><small>🎯 ${fmtNum(g.target)} ${esc(g.unit)} · 👥 ${rows.length} ${rows.length === 1 ? 'مشارك' : 'مشاركًا'}${left !== null && !ended ? ` · ⏳ ${left === 0 ? 'آخر يوم' : `باقي ${left} يومًا`}` : ended ? ' · انتهى' : ''}</small></div>
      ${mine ? `<div class="grp-ring" style="--p:${pct}"><b>${pct}%</b></div>` : ''}
    </div>
    ${g.description ? `<p class="small muted" style="margin:0">${esc(g.description)}</p>` : ''}
    ${mine ? `
      <div class="grp-prog"><div class="xp-bar green"><span style="width:${pct}%"></span></div>
        <small>${fmtNum(total)} / ${fmtNum(g.target)} ${esc(g.unit)}${mine.team ? ` · فريق «${esc(mine.team)}»` : ''}</small></div>
      <div class="ms-row">${MILESTONES.map(([p, ic]) => `<span class="${pct >= p ? 'on' : ''}">${ic}<i>${p}%</i></span>`).join('')}</div>
      ${!ended && pct < 100 ? `<div class="grp-log">
        <div class="stepper sm"><button type="button" class="st-b" data-gr-st="-1" data-gr="${g.id}">−</button>
          <output class="st-v"><b>${fmtNum(S.grVal?.[g.id] ?? 1)}</b><small>${esc(g.unit)}</small></output>
          <button type="button" class="st-b" data-gr-st="1" data-gr="${g.id}">+</button></div>
        <button class="btn yellow" type="button" data-gr-log="${g.id}">＋ سجّل تقدّمي</button>
      </div>` : pct >= 100 ? '<p class="good center" style="margin:0">🏆 أتممت التحدّي، بارك الله فيك!</p>' : ''}`
    : !ended ? `<div class="grp-join">${teams.length ? `<span class="small muted">اختر فريقك:</span><div class="chips">${teams.map((tm) => `<button type="button" class="pill" data-gr-join="${g.id}" data-team="${esc(tm)}">${esc(tm)}</button>`).join('')}</div>`
      : `<button class="btn big" type="button" data-gr-join="${g.id}">🤝 انضمّ إلى التحدّي</button>`}</div>` : ''}
    ${teams.length && rows.length ? `<div class="teams">${teamRows.map((x, i) => `<div class="team ${mine?.team === x.tm ? 'me' : ''}"><b>${i < 3 ? MEDALS[i] : i + 1}</b><span>${esc(x.tm)}</span><small>👥 ${x.n} · متوسط ${fmtNum(Math.round(x.avg * 10) / 10)}</small></div>`).join('')}</div>` : ''}
    ${rows.length ? `<div class="grp-board">${rows.slice(0, open ? rows.length : 5).map((r, i) => {
      const p = Math.min(100, Math.round((Number(r.total) / Number(g.target)) * 100));
      return `<div class="gb-r ${r.member_id === S.memberId ? 'me' : ''}"><b class="num">${r.finished_at ? '🏆' : i < 3 && r.total > 0 ? MEDALS[i] : i + 1}</b>${avatar(r.member_id, r.name, r.avatar_url, 'xs')}
        <span class="gb-n">${esc(r.name)}${r.team ? ` <small>· ${esc(r.team)}</small>` : ''}</span>
        <span class="gb-bar"><i style="width:${p}%"></i></span><small class="num">${fmtNum(r.total)}</small></div>`;
    }).join('')}</div>${rows.length > 5 ? `<button class="link small" type="button" data-gr-open="${g.id}">${open ? 'إخفاء' : `عرض الكل (${rows.length})`}</button>` : ''}` : ''}
    ${mine && !ended ? `<button class="link small muted" type="button" data-gr-leave="${g.id}">مغادرة التحدّي</button>` : ''}
  </section>`;
}

async function reloadGroup(id) {
  const [{ data: rows }, { data: gm }] = await Promise.all([sb.rpc('group_board', { p_challenge: id }), sb.from('group_members').select('*')]);
  S.gb[id] = rows || [];
  S.gmembers = gm || [];
  checkRewards();
}

// ---------- الإدارة: المسارات الفردية ----------
async function adminTracks() {
  if (S.trackEdit) return trackForm(S.trackEdit);
  if (S.trackAdmin) return await trackAdminView(S.tracks.find((t) => t.id === S.trackAdmin));
  return `<div class="card" style="display:grid;gap:.6rem">
    <div class="row"><h2>🛡️ المسارات الفردية</h2><button class="btn small yellow" type="button" data-tk-new>+ مسار جديد</button></div>
    <p class="muted small" style="margin:0">موسم لكل مسار (صلاة أو قرآن)، وخطة لكل مشارك حسب مستواه: الحدّ الأدنى والهدف.</p>
    ${S.tracks.map((t) => {
      const n = new Set(S.plans.filter((p) => p.track_id === t.id).map((p) => p.member_id)).size;
      return `<div class="admin-task"><span class="task-ico">${esc(t.icon || kindOf(t).icon)}</span>
        <div style="min-width:0"><b>${esc(t.title)}</b> ${t.active ? '' : '<span class="tag soft">متوقف</span>'}
          <div class="small muted">${t.kind === 'prayer' ? 'صلاة' : 'قرآن'} · ${t.weeks} أسابيع (${fmt(t.start_date)} ← ${fmt(trackEnd(t))}) · 👥 ${n}</div></div>
        <div class="row nowrap"><button class="btn small" type="button" data-tk-admin="${t.id}">المشاركون</button>
          <button class="btn ghost small" type="button" data-tk-edit="${t.id}">تعديل</button>
          <button class="btn danger small" type="button" data-tk-del="${t.id}">حذف</button></div></div>`;
    }).join('') || '<p class="muted">لا توجد مسارات بعد.</p>'}
  </div>`;
}

function trackForm(t) {
  const K = TRACK_KINDS[t.kind || 'prayer'];
  const count = (t.mode || (t.kind === 'quran' ? 'count' : 'tap')) === 'count';
  return `<form class="card" id="tk-form" style="display:grid;gap:.75rem">
    <div class="form-head" style="--tc:${K.color}"><span class="tt-ico">${K.icon}</span><div><small>${t.id ? 'تعديل' : 'مسار فردي جديد'}</small><h2>${t.kind === 'quran' ? 'مسار القرآن' : 'مسار الصلاة'}</h2></div></div>
    ${t.id ? '' : `<div class="seg two"><button type="button" data-tk-kind="prayer" aria-pressed="${t.kind !== 'quran'}">🛡️ الصلاة (حصن النور)</button><button type="button" data-tk-kind="quran" aria-pressed="${t.kind === 'quran'}">📗 القرآن (البستان)</button></div>`}
    <div class="grid-icon"><label>الرمز<input id="tk-icon" maxlength="16" value="${esc(t.icon || K.icon)}"></label>
      <label>اسم المسار<input id="tk-title" maxlength="80" value="${esc(t.title || K.name)}" required></label></div>
    <div class="grid3">
      <label>البداية<input type="date" id="tk-start" value="${esc(t.start_date || today())}"></label>
      <label>المدّة (أسابيع)<input type="number" id="tk-weeks" min="1" max="52" value="${t.weeks || 10}"></label>
      <label>أيام الهدف للنور<input type="number" id="tk-gdays" min="1" max="7" value="${t.goal_days || 4}"></label>
    </div>
    <div class="seg two"><button type="button" data-tk-mode="tap" aria-pressed="${!count}">👆 نقرة: ✓✓ / ✓ / ✗</button><button type="button" data-tk-mode="count" aria-pressed="${count}">🔢 عدد (صفحات…)</button></div>
    ${count ? `<label>الوحدة<input id="tk-unit" maxlength="20" value="${esc(t.unit || K.unit || 'صفحة')}"></label>` : ''}
    <fieldset class="box"><legend>الخطة الافتراضية للمشاركين الجدد (تُعدَّل لكل واحد)</legend>
      <div class="grid2"><label>الحدّ الأدنى<input id="tk-dmin" maxlength="120" value="${esc(t.default_min || K.defMin)}"></label>
        <label>الهدف<input id="tk-dgoal" maxlength="120" value="${esc(t.default_goal || K.defGoal)}"></label></div>
      ${count ? `<div class="grid2"><label>قيمة الحدّ الأدنى<input type="number" id="tk-dminv" min="0" step="0.5" value="${t.default_min_value ?? K.minV ?? 1}"></label>
        <label>قيمة الهدف<input type="number" id="tk-dgoalv" min="0" step="0.5" value="${t.default_goal_value ?? K.goalV ?? 4}"></label></div>` : ''}
    </fieldset>
    <label>وصف (اختياري)<input id="tk-desc" maxlength="500" value="${esc(t.description || '')}"></label>
    <label class="checkline"><input type="checkbox" id="tk-active" ${t.active !== false ? 'checked' : ''}> مفعّل</label>
    <div class="row"><button class="btn" type="submit">حفظ</button><button class="btn ghost" type="button" data-tk-cancel>إلغاء</button></div>
  </form>`;
}
function readTrackForm() {
  const f = S.trackEdit;
  if (!f || !$('#tk-form')) return;
  const val = (id) => $(id)?.value.trim() ?? '';
  Object.assign(f, {
    icon: val('#tk-icon'), title: val('#tk-title'), start_date: $('#tk-start').value, weeks: Number($('#tk-weeks').value) || 10,
    goal_days: Number($('#tk-gdays').value) || 4, default_min: val('#tk-dmin'), default_goal: val('#tk-dgoal'), description: val('#tk-desc'),
    active: $('#tk-active').checked,
  });
  if ($('#tk-unit')) f.unit = val('#tk-unit');
  if ($('#tk-dminv')) { f.default_min_value = Number($('#tk-dminv').value); f.default_goal_value = Number($('#tk-dgoalv').value); }
}

async function trackAdminView(t) {
  if (!t) { S.trackAdmin = null; return adminTracks(); }
  const K = kindOf(t);
  const now = today();
  const [{ data: board }, { data: accounts }, { data: excuses }] = await Promise.all([
    sb.rpc('track_board', { p_track: t.id }),
    sb.rpc('admin_accounts'),
    sb.from('track_days').select('member_id, day, note').eq('track_id', t.id).eq('status', 'excused').is('excuse_ok', null),
  ]);
  const rows = board || [];
  const enrolled = new Set(rows.map((r) => r.member_id));
  const candidates = (accounts || []).filter((a) => a.status === 'approved' && a.member_id && !enrolled.has(a.member_id));
  const name = Object.fromEntries((accounts || []).map((a) => [a.member_id, a.member_name || a.display_name]));
  const wkIdx = Math.max(0, Math.min(t.weeks - 1, weekNo(t) - 1));
  const count = t.mode === 'count';
  return `<section class="card" style="display:grid;gap:.7rem">
      <div class="row"><button class="btn ghost small" type="button" data-tk-back>${ICON.right} رجوع</button><span class="small muted">${fmt(t.start_date)} ← ${fmt(trackEnd(t))}</span></div>
      <div class="form-head" style="--tc:${K.color}"><span class="tt-ico">${esc(t.icon || K.icon)}</span><div><small>الأسبوع ${Math.min(Math.max(weekNo(t), 0), t.weeks)} من ${t.weeks}</small><h2>${esc(t.title)}</h2></div></div>
      ${confirmBox()}
      ${(excuses || []).length ? `<div class="exc-box"><b>🤲 أعذار بانتظار المصادقة (${excuses.length})</b>${excuses.map((x) => `<div class="exc-r">
        <span><b>${esc(name[x.member_id] || '')}</b> · ${dayName(x.day)} ${fmt(x.day)}<small>${esc(x.note || '')}</small></span>
        <button class="btn small" type="button" data-tk-exc="${x.member_id}" data-d="${x.day}" data-ok="1">✓ قبول</button>
        <button class="btn danger small" type="button" data-tk-exc="${x.member_id}" data-d="${x.day}" data-ok="0">رفض</button></div>`).join('')}</div>` : ''}
      ${candidates.length ? `<div><b class="small">+ إدراج مشاركين (بالخطة الافتراضية):</b><div class="chips">${candidates.map((a) => `<button type="button" class="pill" data-tk-enroll="${a.member_id}">${avatar(a.member_id, a.member_name, a.avatar_url, 'xs')} ${esc(a.member_name || a.display_name)}</button>`).join('')}
        <button type="button" class="pill" data-tk-enroll-all>الكل (${candidates.length})</button></div></div>` : '<p class="small muted" style="margin:0">كل المشاركين المقبولين مُدرَجون.</p>'}
    </section>
    ${rows.map((r) => {
      const plan = planFor(t.id, r.member_id);
      const st = stageOf(t, r.points);
      const ln = lightName(r.lit);
      const w = r.detail?.weeks?.[wkIdx] || r.detail?.weeks?.[r.detail.weeks.length - 1];
      const editing = S.planEdit === r.member_id;
      return `<section class="card ta-r">
        <div class="ta-head">${avatar(r.member_id, r.name, r.avatar_url, 'sm')}<div class="ta-n"><b>${esc(r.name)}</b>
          <small>المستوى ${plan?.level || 1} · ${st.icon} ${st.name} · ${ln ? `${ln[1]} ${ln[0]}` : 'لا نور بعد'} · تحت الحد ${r.below}</small></div><b class="num big">${r.points}</b></div>
        <div class="ta-plan"><span>⬇️ ${esc(plan?.min_label || '')}${count && plan?.min_value != null ? ` (${fmtNum(plan.min_value)})` : ''}</span><span>🎯 ${esc(plan?.goal_label || '')}${count && plan?.goal_value != null ? ` (${fmtNum(plan.goal_value)})` : ''}</span></div>
        ${w ? `<div class="tw-cells sm">${w.cells.map((c) => {
          const C = CELL[c.k] || CELL.none;
          const can = c.k !== 'future' && c.k !== 'none';
          return `<button type="button" class="tw ${C.c} ${c.d === now ? 'today' : ''}" title="${esc(C.t + (c.n ? ' — ' + c.n : ''))}" ${can ? `data-tk-cell="${r.member_id}" data-d="${c.d}"` : 'disabled'}><small>${dayName(c.d)}</small><span>${C.i}${c.v != null ? `<i>${fmtNum(c.v)}</i>` : ''}</span></button>`;
        }).join('')}</div><small class="muted">الأسبوع ${w.w}: 🎯 ${w.goal}/${t.goal_days} · ${{ lit: '💡 مضيء', off: '🌑 مطفأ', pending: '⏳ ينتظر', building: '🔨 قيد البناء' }[w.light]} · ${w.total} نقطة</small>` : ''}
        ${S.tkCell?.m === r.member_id ? `<div class="cell-edit"><b>${dayName(S.tkCell.d)} ${fmt(S.tkCell.d)}:</b>
          ${[['goal', '✓✓ هدف'], ['min', '✓ حد أدنى'], ['below', '✗ تحت'], ['excused', '🤲 معذور (مصادَق)']].map(([s, l]) => `<button type="button" class="pill" data-tk-set="${s}">${l}</button>`).join('')}
          <button type="button" class="pill" data-tk-set="clear">مسح</button><button type="button" class="link small" data-tk-cell-x>إغلاق</button></div>` : ''}
        ${editing ? `<div class="plan-edit" id="pe">
          <div class="grid2"><label>الحدّ الأدنى<input id="pe-min" maxlength="120" value="${esc(plan?.min_label || '')}"></label><label>الهدف<input id="pe-goal" maxlength="120" value="${esc(plan?.goal_label || '')}"></label></div>
          ${count ? `<div class="grid2"><label>قيمة الحدّ الأدنى<input type="number" id="pe-minv" min="0" step="0.5" value="${plan?.min_value ?? ''}"></label><label>قيمة الهدف<input type="number" id="pe-goalv" min="0" step="0.5" value="${plan?.goal_value ?? ''}"></label></div>` : ''}
          <label>ملاحظة المربّي (اختياري)<input id="pe-note" maxlength="300" value="${esc(plan?.note || '')}"></label>
          <div class="row"><button class="btn small" type="button" data-pe-save="${r.member_id}">حفظ (نفس المستوى)</button>
            <button class="btn small yellow" type="button" data-pe-up="${r.member_id}">⬆️ رفع إلى المستوى ${(plan?.level || 1) + 1}</button>
            <button class="btn ghost small" type="button" data-pe-x>إلغاء</button></div></div>`
          : `<div class="row" style="justify-content:flex-start"><button class="btn ghost small" type="button" data-pe="${r.member_id}">✏️ الخطة والمستوى</button>
            <button class="btn danger small" type="button" data-tk-unenroll="${r.member_id}" data-n="${esc(r.name)}">إزالة من المسار</button></div>`}
      </section>`;
    }).join('') || '<div class="card empty"><p class="muted">لا يوجد مشاركون في هذا المسار بعد.</p></div>'}`;
}

// ---------- الإدارة: التحديات الجماعية ----------
function adminGroups() {
  if (S.groupEdit) return groupForm(S.groupEdit);
  return `<div class="card" style="display:grid;gap:.6rem">
    <div class="row"><h2>🤝 التحديات الجماعية</h2><button class="btn small yellow" type="button" data-gr-new>+ تحدٍّ جماعي</button></div>
    <p class="muted small" style="margin:0">تحدي البقرة، تحدي التفسير… هدف مشترك، ينضمّ من يشاء، بترتيب وأوسمة وفرق اختيارية.</p>
    ${(S.groups || []).map((g) => `<div class="admin-task"><span class="task-ico">${esc(g.icon || '🤝')}</span>
      <div style="min-width:0"><b>${esc(g.title)}</b> ${g.active ? '' : '<span class="tag soft">متوقف</span>'}
        <div class="small muted">🎯 ${fmtNum(g.target)} ${esc(g.unit)} · من ${fmt(g.start_date)}${g.end_date ? ` إلى ${fmt(g.end_date)}` : ''}${g.teams?.length ? ` · فرق: ${g.teams.map(esc).join('، ')}` : ''} · 👥 ${(S.gb?.[g.id] || []).length}</div></div>
      <div class="row nowrap"><button class="btn ghost small" type="button" data-gr-edit="${g.id}">تعديل</button><button class="btn danger small" type="button" data-gr-del="${g.id}">حذف</button></div></div>`).join('') || '<p class="muted">لا توجد تحديات جماعية بعد.</p>'}
    <div class="chips"><span class="small muted">أمثلة سريعة:</span>${[['تحدي البقرة', '📗', 48, 'صفحة'], ['تحدي التفسير', '📚', 20, 'درس'], ['تحدي الحفظ', '🧠', 100, 'آية'], ['تحدي الأذكار', '📿', 1000, 'ذكر']]
      .map(([n, ic, tg, u]) => `<button type="button" class="pill" data-gr-tpl="${esc(JSON.stringify([n, ic, tg, u]))}">${ic} ${n}</button>`).join('')}</div>
  </div>`;
}
function groupForm(g) {
  return `<form class="card" id="gr-form" style="display:grid;gap:.75rem">
    <div class="form-head" style="--tc:#0b7fa6"><span class="tt-ico">🤝</span><div><small>${g.id ? 'تعديل' : 'جديد'}</small><h2>تحدٍّ جماعي</h2></div></div>
    <div class="grid-icon"><label>الرمز<input id="gr-icon" maxlength="16" value="${esc(g.icon || '📗')}"></label>
      <label>العنوان<input id="gr-title" maxlength="80" value="${esc(g.title || '')}" placeholder="تحدي البقرة" required></label></div>
    <label>الوصف<input id="gr-desc" maxlength="500" value="${esc(g.description || '')}" placeholder="نقرأ سورة البقرة كاملة خلال شهر"></label>
    <div class="grid2"><label>الهدف (للمشارك)<input type="number" id="gr-target" min="1" step="0.5" value="${g.target || 48}"></label>
      <label>الوحدة<input id="gr-unit" maxlength="20" value="${esc(g.unit || 'صفحة')}"></label></div>
    <div class="grid2"><label>البداية<input type="date" id="gr-start" value="${esc(g.start_date || today())}"></label>
      <label>النهاية (اختياري)<input type="date" id="gr-end" value="${esc(g.end_date || '')}"></label></div>
    <label>الفرق (اختياري، بينها فاصلة)<input id="gr-teams" maxlength="300" value="${esc((g.teams || []).join('، '))}" placeholder="فريق النور، فريق الفجر"></label>
    <label class="checkline"><input type="checkbox" id="gr-active" ${g.active !== false ? 'checked' : ''}> مفتوح</label>
    <div class="row"><button class="btn" type="submit">حفظ</button><button class="btn ghost" type="button" data-gr-cancel>إلغاء</button></div>
  </form>`;
}

// ---------- الأحداث ----------
function bindTracks(v) {
  v.querySelectorAll('[data-tkh]').forEach((b) => b.addEventListener('click', () => {
    const t = S.tracks.find((x) => x.id === Number(b.dataset.tkh));
    S.trackId = t.id;
    S.tkDay = null;
    S.tkVal = null;
    logTrackDay(t, b.dataset.s, b);
  }));
  v.querySelectorAll('[data-tk-open]').forEach((b) => b.addEventListener('click', () => {
    S.trackId = Number(b.dataset.tkOpen);
    S.tkDay = null;
    S.tkVal = null;
    go('track');
    if (b.dataset.exc) { S.tkExcuse = true; render(); }
  }));
  v.querySelectorAll('[data-tk-sel]').forEach((b) => b.addEventListener('click', () => { S.trackId = Number(b.dataset.tkSel); S.tkDay = null; S.tkVal = null; render(); }));
  v.querySelectorAll('[data-tk-day]').forEach((b) => b.addEventListener('click', () => { S.tkDay = b.dataset.tkDay; S.tkVal = null; render(); }));
  const cur = () => S.tracks.find((t) => t.id === S.trackId);
  v.querySelectorAll('[data-tk-st]').forEach((b) => b.addEventListener('click', () => {
    const t = cur();
    const c = (myTrackRow(t)?.detail?.weeks || []).flatMap((w) => w.cells).find((x) => x.d === (S.tkDay || today()));
    S.tkVal = Math.max(0, Math.min(200, Number(S.tkVal ?? c?.v ?? 0) + Number(b.dataset.tkSt)));
    render();
  }));
  v.querySelectorAll('[data-tk-sv]').forEach((b) => b.addEventListener('click', () => { S.tkVal = Number(b.dataset.tkSv); render(); }));
  v.querySelectorAll('[data-tk-log]').forEach((b) => b.addEventListener('click', () => logTrackDay(cur(), b.dataset.tkLog === 'count' ? 'count' : b.dataset.tkLog, b)));
  v.querySelectorAll('[data-tk-excuse]').forEach((b) => b.addEventListener('click', () => { S.tkExcuse = true; render(); }));
  $('[data-tk-excuse-x]')?.addEventListener('click', () => { S.tkExcuse = false; render(); });
  v.querySelectorAll('[data-tk-repair]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const { error } = await sb.from('track_days').update({ repaired_on: b.dataset.tkRd }).match({ track_id: S.trackId, member_id: S.memberId, day: b.dataset.tkRepair });
    if (error) { toast(error.message || 'تعذّر الإصلاح.', true); return render(); }
    FX.chime(true);
    toast('🔧 أُصلح اليوم: «وأتبع السيئةَ الحسنةَ تمحُها» (الترمذي)');
    await reloadTrack(S.trackId);
    render();
  }));
  v.querySelectorAll('[data-tk-detailed]').forEach((b) => b.addEventListener('click', () => { S.tkDetailed = !S.tkDetailed; render(); }));

  // التحديات الجماعية
  v.querySelectorAll('[data-gr-st]').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.dataset.gr);
    S.grVal = { ...(S.grVal || {}), [id]: Math.max(0.5, Math.min(200, Number(S.grVal?.[id] ?? 1) + Number(b.dataset.grSt))) };
    render();
  }));
  v.querySelectorAll('[data-gr-join]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const { error } = await sb.from('group_members').insert({ challenge_id: Number(b.dataset.grJoin), member_id: S.memberId, team: b.dataset.team || null });
    if (error && error.code !== '23505') { toast('تعذّر الانضمام.', true); return render(); }
    FX.chime(true);
    toast('مرحبًا بك في التحدّي 🤝');
    await reloadGroup(Number(b.dataset.grJoin));
    render();
  }));
  v.querySelectorAll('[data-gr-log]').forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.dataset.grLog);
    const g = S.groups.find((x) => x.id === id);
    const before = Number((S.gb[id] || []).find((r) => r.member_id === S.memberId)?.total || 0);
    const amount = Number(S.grVal?.[id] ?? 1);
    b.disabled = true;
    const { error } = await sb.from('group_logs').insert({ challenge_id: id, member_id: S.memberId, amount });
    if (error) { toast('تعذّر التسجيل.', true); return render(); }
    FX.float(b, `+${fmtNum(amount)}`);
    FX.chime();
    await reloadGroup(id);
    const after = Number((S.gb[id] || []).find((r) => r.member_id === S.memberId)?.total || 0);
    for (const [p, ic] of MILESTONES) {
      const need = (Number(g.target) * p) / 100;
      if (before < need && after >= need) celebrate({ icon: ic, title: p === 100 ? `أتممت «${g.title}»!` : `${p}% من «${g.title}»`, text: p === 100 ? 'ما شاء الله، تبارك الرحمن! أتممت التحدّي.' : 'واصل، فالفريق ينتظرك!' });
    }
    render();
  }));
  v.querySelectorAll('[data-gr-open]').forEach((b) => b.addEventListener('click', () => { S.grOpen = S.grOpen === Number(b.dataset.grOpen) ? null : Number(b.dataset.grOpen); render(); }));
  v.querySelectorAll('[data-gr-leave]').forEach((b) => b.addEventListener('click', () => {
    const g = S.groups.find((x) => x.id === Number(b.dataset.grLeave));
    S.pending = { label: `مغادرة «${g.title}»؟ يُحذف تقدّمك فيه.`, run: async () => {
      await sb.from('group_members').delete().match({ challenge_id: g.id, member_id: S.memberId });
      await reloadGroup(g.id);
    } };
    render();
  }));

  if (!S.me.is_admin) return;
  // إدارة المسارات
  v.querySelectorAll('[data-tk-new]').forEach((b) => b.addEventListener('click', () => { S.trackEdit = { kind: 'prayer', mode: 'tap', start_date: today(), weeks: 10, goal_days: 4, active: true }; render(); window.scrollTo({ top: 0 }); }));
  v.querySelectorAll('[data-tk-edit]').forEach((b) => b.addEventListener('click', () => { S.trackEdit = { ...S.tracks.find((t) => t.id === Number(b.dataset.tkEdit)) }; render(); window.scrollTo({ top: 0 }); }));
  v.querySelectorAll('[data-tk-kind]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.tkKind;
    const K = TRACK_KINDS[k];
    S.trackEdit = { ...S.trackEdit, kind: k, mode: k === 'quran' ? 'count' : 'tap', icon: K.icon, title: K.name, unit: K.unit || null, default_min: K.defMin, default_goal: K.defGoal, default_min_value: K.minV ?? null, default_goal_value: K.goalV ?? null };
    render();
  }));
  v.querySelectorAll('[data-tk-mode]').forEach((b) => b.addEventListener('click', () => { readTrackForm(); S.trackEdit.mode = b.dataset.tkMode; render(); }));
  v.querySelectorAll('[data-tk-cancel]').forEach((b) => b.addEventListener('click', () => { S.trackEdit = null; render(); }));
  $('#tk-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    readTrackForm();
    const f = S.trackEdit;
    const row = {
      kind: f.kind || 'prayer', title: f.title, icon: firstIcon(f.icon), description: f.description || null, start_date: f.start_date || today(),
      weeks: Math.max(1, Math.min(52, f.weeks)), goal_days: Math.max(1, Math.min(7, f.goal_days)), mode: f.mode || 'tap',
      unit: f.mode === 'count' ? f.unit || 'صفحة' : null, default_min: f.default_min || null, default_goal: f.default_goal || null,
      default_min_value: f.mode === 'count' ? f.default_min_value ?? null : null, default_goal_value: f.mode === 'count' ? f.default_goal_value ?? null : null,
      active: f.active,
    };
    if (!row.title) return toast('اسم المسار إجباري.', true);
    const { error } = f.id ? await sb.from('tracks').update(row).eq('id', f.id) : await sb.from('tracks').insert(row);
    if (error) return toast(error.message, true);
    S.trackEdit = null;
    toast('تم الحفظ');
    await loadTracks();
    render();
  });
  v.querySelectorAll('[data-tk-del]').forEach((b) => b.addEventListener('click', () => {
    const t = S.tracks.find((x) => x.id === Number(b.dataset.tkDel));
    S.pending = { top: true, label: `حذف «${t.title}» وكل خطط المشاركين وتسجيلاتهم فيه؟`, run: async () => {
      const { error } = await sb.from('tracks').delete().eq('id', t.id);
      if (error) toast('تعذّر الحذف.', true);
      await loadTracks();
    } };
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  v.querySelectorAll('[data-tk-admin]').forEach((b) => b.addEventListener('click', () => { S.trackAdmin = Number(b.dataset.tkAdmin); S.planEdit = null; S.tkCell = null; render(); window.scrollTo({ top: 0 }); }));
  v.querySelectorAll('[data-tk-back]').forEach((b) => b.addEventListener('click', () => { S.trackAdmin = null; S.planEdit = null; S.tkCell = null; render(); }));
  const t = S.tracks.find((x) => x.id === S.trackAdmin);
  const enroll = async (ids) => {
    const rows = ids.map((mid) => ({ track_id: t.id, member_id: mid, level: 1, min_label: t.default_min || kindOf(t).defMin, goal_label: t.default_goal || kindOf(t).defGoal,
      min_value: t.mode === 'count' ? t.default_min_value : null, goal_value: t.mode === 'count' ? t.default_goal_value : null, from_day: t.start_date > today() ? t.start_date : today() }));
    const { error } = await sb.from('track_plans').insert(rows);
    if (error) return toast(error.message, true);
    toast(`أُدرج ${ids.length} في المسار`);
    await loadTracks();
    render();
  };
  v.querySelectorAll('[data-tk-enroll]').forEach((b) => b.addEventListener('click', () => { b.disabled = true; enroll([Number(b.dataset.tkEnroll)]); }));
  $('[data-tk-enroll-all]')?.addEventListener('click', (e) => {
    e.currentTarget.disabled = true;
    enroll([...v.querySelectorAll('[data-tk-enroll]')].map((x) => Number(x.dataset.tkEnroll)));
  });
  v.querySelectorAll('[data-tk-unenroll]').forEach((b) => b.addEventListener('click', () => {
    S.pending = { label: `إزالة ${b.dataset.n} من «${t.title}»؟ تُحذف خطته وتسجيلاته فيه.`, run: async () => {
      const mid = Number(b.dataset.tkUnenroll);
      await sb.from('track_days').delete().match({ track_id: t.id, member_id: mid });
      await sb.from('track_plans').delete().match({ track_id: t.id, member_id: mid });
      await loadTracks();
    } };
    render();
  }));
  v.querySelectorAll('[data-tk-exc]').forEach((b) => b.addEventListener('click', async () => {
    const { error } = await sb.from('track_days').update({ excuse_ok: b.dataset.ok === '1' }).match({ track_id: t.id, member_id: Number(b.dataset.tkExc), day: b.dataset.d });
    if (error) return toast('تعذّر الحفظ.', true);
    toast(b.dataset.ok === '1' ? 'قُبل العذر' : 'رُفض العذر');
    render();
  }));
  v.querySelectorAll('[data-tk-cell]').forEach((b) => b.addEventListener('click', () => { S.tkCell = { m: Number(b.dataset.tkCell), d: b.dataset.d }; render(); }));
  $('[data-tk-cell-x]')?.addEventListener('click', () => { S.tkCell = null; render(); });
  v.querySelectorAll('[data-tk-set]').forEach((b) => b.addEventListener('click', async () => {
    const { m, d } = S.tkCell;
    const s = b.dataset.tkSet;
    const { error } = s === 'clear'
      ? await sb.from('track_days').delete().match({ track_id: t.id, member_id: m, day: d })
      : await sb.from('track_days').upsert({ track_id: t.id, member_id: m, day: d, status: s, excuse_ok: s === 'excused' ? true : null }, { onConflict: 'track_id,member_id,day' });
    if (error) return toast(error.message, true);
    S.tkCell = null;
    render();
  }));
  v.querySelectorAll('[data-pe]').forEach((b) => b.addEventListener('click', () => { S.planEdit = Number(b.dataset.pe); render(); }));
  $('[data-pe-x]')?.addEventListener('click', () => { S.planEdit = null; render(); });
  const planRow = () => ({
    min_label: $('#pe-min').value.trim(), goal_label: $('#pe-goal').value.trim(), note: $('#pe-note').value.trim() || null,
    min_value: $('#pe-minv') ? Number($('#pe-minv').value) : null, goal_value: $('#pe-goalv') ? Number($('#pe-goalv').value) : null,
  });
  $('[data-pe-save]')?.addEventListener('click', async (e) => {
    const mid = Number(e.currentTarget.dataset.peSave);
    const p = planFor(t.id, mid);
    const row = planRow();
    if (!row.min_label || !row.goal_label) return toast('الحدّ الأدنى والهدف إجباريان.', true);
    const { error } = await sb.from('track_plans').update(row).eq('id', p.id);
    if (error) return toast(error.message, true);
    S.planEdit = null;
    toast('حُفظت الخطة');
    await loadTracks();
    render();
  });
  $('[data-pe-up]')?.addEventListener('click', async (e) => {
    const mid = Number(e.currentTarget.dataset.peUp);
    const p = planFor(t.id, mid);
    const row = planRow();
    if (!row.min_label || !row.goal_label) return toast('الحدّ الأدنى والهدف إجباريان.', true);
    const day = today() > t.start_date ? today() : t.start_date;
    const same = S.plans.find((x) => x.track_id === t.id && x.member_id === mid && x.from_day === day);
    const { error } = same
      ? await sb.from('track_plans').update({ ...row, level: (p?.level || 1) + 1 }).eq('id', same.id)
      : await sb.from('track_plans').insert({ ...row, track_id: t.id, member_id: mid, level: (p?.level || 1) + 1, from_day: day });
    if (error) return toast(error.message, true);
    S.planEdit = null;
    toast(`⬆️ رُفع إلى المستوى ${(p?.level || 1) + 1}`);
    await loadTracks();
    render();
  });

  // إدارة التحديات الجماعية
  v.querySelectorAll('[data-gr-new]').forEach((b) => b.addEventListener('click', () => { S.groupEdit = { start_date: today(), active: true, unit: 'صفحة', target: 48 }; render(); window.scrollTo({ top: 0 }); }));
  v.querySelectorAll('[data-gr-tpl]').forEach((b) => b.addEventListener('click', () => {
    const [title, icon, target, unit] = JSON.parse(b.dataset.grTpl);
    S.groupEdit = { title, icon, target, unit, start_date: today(), active: true };
    render();
    window.scrollTo({ top: 0 });
  }));
  v.querySelectorAll('[data-gr-edit]').forEach((b) => b.addEventListener('click', () => { S.groupEdit = { ...S.groups.find((g) => g.id === Number(b.dataset.grEdit)) }; render(); window.scrollTo({ top: 0 }); }));
  v.querySelectorAll('[data-gr-cancel]').forEach((b) => b.addEventListener('click', () => { S.groupEdit = null; render(); }));
  v.querySelectorAll('[data-gr-del]').forEach((b) => b.addEventListener('click', () => {
    const g = S.groups.find((x) => x.id === Number(b.dataset.grDel));
    S.pending = { top: true, label: `حذف «${g.title}» وكل تقدّم المشاركين فيه؟`, run: async () => {
      await sb.from('group_challenges').delete().eq('id', g.id);
      await loadTracks();
    } };
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  $('#gr-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = (id) => $(id).value.trim();
    const teams = val('#gr-teams').split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
    const row = {
      title: val('#gr-title'), icon: firstIcon(val('#gr-icon')), description: val('#gr-desc') || null, target: Number($('#gr-target').value),
      unit: val('#gr-unit') || 'صفحة', start_date: $('#gr-start').value || today(), end_date: $('#gr-end').value || null,
      teams: teams.length ? teams : null, active: $('#gr-active').checked,
    };
    if (!row.title) return toast('العنوان إجباري.', true);
    if (!(row.target > 0)) return toast('الهدف يجب أن يكون أكبر من 0.', true);
    if (row.end_date && row.end_date < row.start_date) return toast('النهاية قبل البداية.', true);
    const { error } = S.groupEdit.id ? await sb.from('group_challenges').update(row).eq('id', S.groupEdit.id) : await sb.from('group_challenges').insert(row);
    if (error) return toast(error.message, true);
    S.groupEdit = null;
    toast('تم الحفظ');
    await loadTracks();
    render();
  });
}
