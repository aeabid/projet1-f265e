'use strict';
// المسارات الفردية (حصن النور للصلاة، بستان القرآن) والتحديات الجماعية (تحدي البقرة، التفسير…)
// الحساب كلّه في قاعدة البيانات (track_calc / track_board / group_board)، وهنا العرض والتسجيل

const TRACK_KINDS = {
  prayer: {
    icon: '🛡️', name: 'حصن النور', color: '#1f6f5c', color2: '#2f9a7e', word: 'الحصن',
    stages: [['أساس', 250, '🧱'], ['جدران', 500, '🧱'], ['أبراج', 750, '🗼'], ['حصن', 1000, '🏰']],
    defMin: '3 صلوات مفروضة يوميًا ولو متأخّرة', defGoal: 'الصلوات الخمس في وقتها', unit: 'صلاة', minV: 3, goalV: 5,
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
// نوافل يمكن أن يضيفها المرافق إلى خطة الصلاة (عدد مرات في الأسبوع)
const NAWAFIL = ['قيام الليل', 'الشفع والوتر', 'سنّة الفجر', 'الضحى', 'الرواتب', 'صيام نافلة'];
const NAFL_ICON = { 'قيام الليل': '🌌', 'الشفع والوتر': '✨', 'سنّة الفجر': '🌅', 'الضحى': '🌞', 'الرواتب': '🕌', 'صيام نافلة': '🌙' };
const planGD = (t, p) => Number(p?.goal_days || t.goal_days || 4);
const planNafl = (p) => (Array.isArray(p?.nawafil) ? p.nawafil : []).filter((x) => x?.n);
const timesW = (n) => (Number(n) === 1 ? 'مرة' : Number(n) === 2 ? 'مرتان' : `${n} مرات`);
const thisWeek = (det) => (det?.weeks || []).find((x) => x.from <= today() && x.to >= today());

const kindOf = (t) => TRACK_KINDS[t.kind] || TRACK_KINDS.prayer;
// عدد ووحدة بالعربية: صلاة واحدة، صلاتان، 3 صلوات، 11 صلاة / صفحة واحدة، صفحتان، 3 صفحات
function countWord(kind, n) {
  n = Number(n);
  const W = kind === 'prayer' ? ['صلاة واحدة', 'صلاتان', 'صلوات', 'صلاة'] : ['صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة'];
  if (n === 1) return W[0];
  if (n === 2) return W[1];
  return `${fmtNum(n)} ${n >= 3 && n <= 10 ? W[2] : W[3]}`;
}
const planLabels = (kind, min, goal) => kind === 'prayer'
  ? { min: `${countWord('prayer', min)} يوميًا`, goal: `${countWord('prayer', goal)} في وقتها` }
  : { min: `${countWord('quran', min)} يوميًا`, goal: `${countWord('quran', goal)} يوميًا` };
const planMin = (t, p) => Number(p?.min_value ?? kindOf(t).minV ?? 1);
const planGoal = (t, p) => Number(p?.goal_value ?? kindOf(t).goalV ?? 5);
// حالة اليوم من العدد حسب خطة التلميذ
const statusFor = (t, p, n) => (n >= planGoal(t, p) ? 'goal' : n >= planMin(t, p) ? 'min' : 'below');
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
  await loadSessions();
  const mine = S.tracks.filter((t) => t.active && myPlan(t));
  const live = S.groups.filter((g) => g.active && g.start_date <= today());
  const [tb, gb] = await Promise.all([
    Promise.all(mine.map((t) => sb.rpc('track_board', { p_track: t.id }))),
    Promise.all(live.map((g) => sb.rpc('group_board', { p_challenge: g.id }))),
  ]);
  S.tb = {};
  mine.forEach((t, i) => (S.tb[t.id] = tb[i].data || []));
  await loadMyDays();
  S.gb = {};
  live.forEach((g, i) => (S.gb[g.id] = gb[i].data || []));
}
async function loadSessions() {
  const [{ data: ss }, { data: att }] = await Promise.all([
    sb.from('group_sessions').select('*').order('day').order('id'),
    S.memberId ? sb.from('group_logs').select('id, challenge_id, session_id, member_id, day').eq('member_id', S.memberId).not('session_id', 'is', null) : { data: [] },
  ]);
  S.gsess = ss || [];
  S.att = Object.fromEntries((att || []).map((l) => [l.session_id, l]));
}
const sessionsOf = (g) => (S.gsess || []).filter((x) => x.challenge_id === g.id);
async function loadMyDays() {
  const { data } = S.memberId ? await sb.from('track_days').select('track_id, day, status, value, items, extras, note, excuse_ok').eq('member_id', S.memberId) : { data: [] };
  S.tdays = Object.fromEntries((data || []).map((d) => [`${d.track_id}|${d.day}`, d]));
}
const myDay = (t, d) => S.tdays?.[`${t.id}|${d}`];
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

// ---------- صفحة «مساري»: نوع المسار، خطتي، نقاطي، مستواي ----------
function renderTracks() {
  const mine = S.tracks.filter((t) => t.active && myPlan(t));
  if (!mine.length) {
    return `<div class="card empty"><div class="empty-ico">🧭</div><h3>لم يُحدَّد مسارك بعد</h3><p class="muted">${
      S.me.is_admin ? 'أنشئ مسارًا وأدرج فيه التلاميذ من «الإدارة ← المسارات».' : 'سيحدّد معك المرافق حدّك الأدنى وهدفك، ثم تبدأ.'}</p></div>`;
  }
  return mine.map(trackView).join('');
}

function trackView(t) {
  const K = kindOf(t);
  const det = myTrackRow(t)?.detail || { weeks: [], points: 0, lit: 0, goal_days: 0 };
  const plan = myPlan(t);
  const now = today();
  const ended = now > trackEnd(t);
  const st = stageOf(t, det.points || 0);
  const ln = lightName(det.lit);
  const season = Math.round((Math.min(Math.max(diff(t.start_date, now) + 1, 0), t.weeks * 7) / (t.weeks * 7)) * 100);
  return `${goalBox(t, plan, det)}<section class="trk-card" style="--tk:${K.color};--tk2:${K.color2}">
      <div class="trk-hero">
        <div class="trk-hero-top">
          <span class="trk-ico">${esc(t.icon || K.icon)}</span>
          <div><small>${t.kind === 'prayer' ? 'مسار الصلاة' : 'مسار القرآن'} · ${now < t.start_date ? `يبدأ ${fmt(t.start_date)}` : ended ? 'انتهى الموسم' : `الأسبوع ${weekNo(t)} من ${t.weeks}`}</small><h2>${esc(t.title)}</h2></div>
          <span class="trk-lvl">المستوى ${plan?.level || 1}</span>
        </div>
        <div class="trk-score"><b class="num">${det.points || 0}</b><span>نقطة</span></div>
        <div class="trk-season"><div class="trk-sbar"><span style="width:${season}%"></span></div><small>${fmt(t.start_date)} ← ${fmt(trackEnd(t))}</small></div>
      </div>
      <div class="trk-body">
        <div class="trk-build">
          <div class="trk-visual">${t.kind === 'prayer' ? fortressSvg(st.k, st.pct) : `<span class="garden">${st.icon}</span>`}</div>
          <div class="trk-build-info">
            <span class="eyebrow">${K.word}: ${st.name}</span>
            ${st.next ? `<div class="xp-bar green"><span style="width:${st.pct}%"></span></div><small class="muted">${st.next[1] - (det.points || 0)} نقطة إلى «${st.next[0]}»</small>` : '<small class="good">🏁 أكملت البناء!</small>'}
            <div class="stage-row">${K.stages.map(([n, need, ic], i) => `<span class="${i <= st.k ? 'on' : ''}" title="${need}">${ic}<i>${n}</i></span>`).join('')}</div>
          </div>
        </div>
        <div class="trk-lightrow">
          <div class="row"><b>💡 مرتبة النور</b><span class="light-now">${ln ? `${ln[1]} ${ln[0]}` : 'لم يُضئ بعد'}</span></div>
          <div class="light-ladder">${LIGHT.map(([n, ic], i) => `<span class="${i < det.lit ? 'on' : ''}" title="${n}">${ic}</span>`).join('')}</div>
        </div>
        ${plan?.note ? `<p class="trk-note">📝 ${esc(plan.note)}</p>` : ''}
      </div>
    </section>`;
}

// تحدّي التلميذ بوضوح: المدّة، الحدّ الأدنى، الهدف اليومي، هدف الأسبوع، النوافل، والغاية آخر الموسم
function goalBox(t, plan, det) {
  const K = kindOf(t);
  const now = today();
  const w = thisWeek(det);
  const left = Math.max(0, diff(now, trackEnd(t)));
  const gd = planGD(t, plan);
  const L = planLabels(t.kind, planMin(t, plan), planGoal(t, plan));
  const nw = Object.fromEntries((w?.nawafil || []).map((x) => [x.n, x.c]));
  const row = (ic, title, sub, prog = '') => `<div class="gb-row"><span class="gb-i">${ic}</span><div><b>${title}</b><small>${sub}</small></div>${prog}</div>`;
  const prog = (a, b) => `<span class="gb-prog ${a >= b ? 'ok' : ''}">${a >= b ? '✓ ' : ''}${fmtNum(a)}/${fmtNum(b)}</span>`;
  const last = K.stages[K.stages.length - 1];
  return `<section class="goal-box" style="--tk:${K.color}">
    <h3>🎯 تحدّيك في ${esc(t.title)}</h3>
    ${row('📅', 'المدّة', `${t.weeks} أسابيع: من ${fmt(t.start_date)} إلى ${fmt(trackEnd(t))}${now < t.start_date ? ` · يبدأ بعد ${diff(now, t.start_date)} يومًا` : now > trackEnd(t) ? ' · انتهى' : ` · الأسبوع ${weekNo(t)} · باقي ${left} يومًا`}`)}
    ${row('⬇️', 'حدّي الأدنى كل يوم', `${L.min}${t.kind === 'prayer' ? ' في وقتها' : ''} ← +5`)}
    ${row('🎯', 'هدفي كل يوم', `${L.goal} ← +10`)}
    ${row('💡', 'هدفي كل أسبوع', `${gd} ${gd <= 2 ? (gd === 1 ? 'يوم هدف' : 'يوما هدف') : 'أيام هدف'} على الأقل، دون رجّة ← يضيء نور الأسبوع`, w ? prog(w.goal, gd) : '')}
    ${planNafl(plan).map((x) => row(NAFL_ICON[x.n] || '🌙', x.n, `${timesW(x.w)} في الأسبوع ← +2 لكل مرة، و+10 عند بلوغها`, w ? prog(nw[x.n] || 0, x.w) : '')).join('')}
    ${row('🏁', 'غايتي آخر الموسم', `أن أبلغ هدفي كل يوم، وأبني «${last[0]}» ${last[2]} (${last[1]} نقطة)، وأصل إلى «نور على نور» 🌟`)}
  </section>`;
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

async function reloadTrack(id) {
  const { data } = await sb.rpc('track_board', { p_track: id });
  S.tb[id] = data || [];
  await loadMyDays();
  checkTrackRewards();
  checkRewards();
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

function groupCard(g, onPage = false) {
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
  const ses = g.mode === 'sessions';
  const sess = ses ? sessionsOf(g) : [];
  const held = sess.filter((x) => x.day <= now);
  const teamRows = teams.map((tm) => {
    const ms = rows.filter((r) => r.team === tm);
    const sum = ms.reduce((a, r) => a + Number(r.total), 0);
    return { tm, n: ms.length, sum, avg: ms.length ? sum / ms.length : 0 };
  }).sort((a, b) => b.avg - a.avg);
  return `<section class="grp ${mine ? 'in' : ''} ${onPage ? 'page' : ''}">
    <div class="grp-head">
      <span class="grp-ico">${esc(g.icon || '🤝')}</span>
      <div class="grp-t"><b>${esc(g.title)}</b><small>${ses ? `📅 ${sess.length} ${sess.length > 2 && sess.length < 11 ? 'حصص' : 'حصة'}` : `🎯 ${fmtNum(g.target)} ${esc(g.unit)}`} · 👥 ${rows.length} ${rows.length === 1 ? 'مشارك' : 'مشاركًا'}${left !== null && !ended ? ` · ⏳ ${left === 0 ? 'آخر يوم' : `باقي ${left} يومًا`}` : ended ? ' · انتهى' : ''}</small></div>
      ${mine ? `<div class="grp-ring" style="--p:${pct}"><b>${pct}%</b></div>` : ''}
    </div>
    ${g.description ? `<p class="small muted" style="margin:0">${esc(g.description)}</p>` : ''}
    ${g.link ? `<a class="btn ghost small grp-link" href="${esc(g.link)}" target="_blank" rel="noopener">🔗 رابط البرنامج${/t\.me|telegram/i.test(g.link) ? ' (تيليغرام)' : /youtu/i.test(g.link) ? ' (يوتيوب)' : ''}</a>` : ''}
    ${mine && ses ? `
      <div class="grp-prog"><div class="xp-bar green"><span style="width:${pct}%"></span></div>
        <small>حضرت ${fmtNum(total)} من ${sess.length} ${sess.length > 2 && sess.length < 11 ? 'حصص' : 'حصة'}${mine.team ? ` · فريق «${esc(mine.team)}»` : ''}</small></div>
      <div class="sess-list">${sess.slice().reverse().map((x) => {
        const a = S.att?.[x.id];
        const fut = x.day > now;
        const canUndo = a && a.day >= addDays(now, -1);
        return `<div class="sess ${a ? 'done' : ''} ${fut ? 'fut' : ''}"><span class="sess-d">${dayName(x.day)}<b>${fmt(x.day)}</b></span>
          <span class="sess-t"><b>${esc(x.title)}</b>${fut ? '<small>🔒 قريبًا</small>' : ''}</span>
          ${x.link && !fut ? `<a class="btn ghost small" href="${esc(x.link)}" target="_blank" rel="noopener" aria-label="افتح الحصة">▶</a>` : ''}
          ${fut ? '' : a ? `<button type="button" class="pill ok" ${canUndo ? `data-att-x="${a.id}" data-g="${g.id}"` : 'disabled'}>✓ حضرت</button>`
            : ended ? '<span class="pill">لم أحضر</span>' : `<button type="button" class="btn small yellow" data-att="${x.id}" data-g="${g.id}">حضرت / شاهدت</button>`}</div>`;
      }).join('') || '<p class="small muted" style="margin:0">ستُضاف الحصص قريبًا.</p>'}</div>`
    : mine ? `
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
    ${rows.length ? `<h4 class="gb-title">🏅 ترتيب المشاركين${ses ? ' (عدد الحصص التي حضروها)' : ''}</h4><div class="grp-board">${rows.slice(0, open ? rows.length : 5).map((r, i) => {
      const p = Math.min(100, Math.round((Number(r.total) / Number(g.target)) * 100));
      const pp = ses ? Math.min(100, Math.round((Number(r.total) / Math.max(1, held.length)) * 100)) : p;
      return `<div class="gb-r ${r.member_id === S.memberId ? 'me' : ''}"><b class="num">${r.finished_at && !ses ? '🏆' : i < 3 && r.total > 0 ? MEDALS[i] : i + 1}</b>${avatar(r.member_id, r.name, r.avatar_url, 'xs')}
        <span class="gb-n">${esc(r.name)}${r.team ? ` <small>· ${esc(r.team)}</small>` : ''}</span>
        <span class="gb-bar"><i style="width:${pp}%"></i></span><small class="num">${ses ? `${fmtNum(r.total)}/${held.length}` : fmtNum(r.total)}</small></div>`;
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
  return `<form class="card" id="tk-form" style="display:grid;gap:.75rem">
    <div class="form-head" style="--tc:${K.color}"><span class="tt-ico">${K.icon}</span><div><small>${t.id ? 'تعديل' : 'مسار جديد'}</small><h2>${t.kind === 'quran' ? 'مسار القرآن' : 'مسار الصلاة'}</h2></div></div>
    ${t.id ? '' : `<div class="seg two"><button type="button" data-tk-kind="prayer" aria-pressed="${t.kind !== 'quran'}">🛡️ الصلاة</button><button type="button" data-tk-kind="quran" aria-pressed="${t.kind === 'quran'}">📗 القرآن</button></div>`}
    <p class="trk-name-fixed" style="--tc:${K.color}">${K.icon} <b>${K.name}</b><small>الاسم المشترك لكل المشاركين، ولكل تلميذ خطته الخاصة.</small></p>
    <div class="grid3">
      <label>البداية<input type="date" id="tk-start" value="${esc(t.start_date || today())}"></label>
      <label>المدّة (أسابيع)<input type="number" id="tk-weeks" min="1" max="52" value="${t.weeks || 10}"></label>
      <label>أيام الهدف في الأسبوع (افتراضيًا)<input type="number" id="tk-gdays" min="1" max="7" value="${t.goal_days || 4}"></label>
    </div>
    <p class="muted small" style="margin:0">${t.kind === 'quran' ? 'التلميذ يُدخل عدد الصفحات كل يوم.' : 'التلميذ يختار كل يوم الصلوات التي صلّاها في وقتها.'} الحدّ الأدنى والهدف وأيام الهدف في الأسبوع${t.kind === 'quran' ? '' : ' والنوافل'} تُحدَّد لكل تلميذ وحده بعد إدراجه.</p>
    <label class="checkline"><input type="checkbox" id="tk-active" ${t.active !== false ? 'checked' : ''}> مفعّل</label>
    <div class="row"><button class="btn" type="submit">حفظ</button><button class="btn ghost" type="button" data-tk-cancel>إلغاء</button></div>
  </form>`;
}
function readTrackForm() {
  const f = S.trackEdit;
  if (!f || !$('#tk-form')) return;
  const K = TRACK_KINDS[f.kind || 'prayer'];
  Object.assign(f, { icon: K.icon, title: K.name, start_date: $('#tk-start').value,
    weeks: Number($('#tk-weeks').value) || 10, goal_days: Number($('#tk-gdays').value) || 4, active: $('#tk-active').checked });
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
  const cur = Math.max(1, Math.min(t.weeks, weekNo(t)));
  const wk = Math.max(1, Math.min(cur, S.tkWeek || cur));
  const days = Array.from({ length: 7 }, (_, i) => addDays(t.start_date, (wk - 1) * 7 + i));
  const cellHtml = (r, c) => {
    if (!c) return '<td class="tc future"></td>';
    const C = CELL[c.k] || CELL.none;
    const can = c.k !== 'future' && c.k !== 'none';
    const sel = S.tkCell?.m === r.member_id && S.tkCell?.d === c.d;
    const label = c.v != null && !['excused', 'excused_wait'].includes(c.k) ? fmtNum(c.v) : C.i;
    return `<td class="tc"><button type="button" class="tcb ${C.c} ${c.d === now ? 'today' : ''} ${sel ? 'sel' : ''}" title="${esc(`${dayName(c.d)} ${fmt(c.d)}: ${C.t}${c.n ? ' — ' + c.n : ''}`)}" ${can ? `data-tk-cell="${r.member_id}" data-d="${c.d}"` : 'disabled'}>${label}${c.x ? '<i>+</i>' : ''}</button></td>`;
  };
  const table = rows.length ? `<div class="tk-wrap"><table class="tk-table">
      <thead><tr><th class="tk-who">التلميذ</th>${days.map((d) => `<th class="${d === now ? 'today' : ''}">${dayName(d)}<small>${Number(d.slice(8))}</small></th>`).join('')}<th title="أيام الهدف / المطلوب">💡</th></tr></thead>
      <tbody>${rows.map((r) => {
        const plan = planFor(t.id, r.member_id);
        const w = r.detail?.weeks?.[wk - 1];
        const gd = w?.gd || planGD(t, plan);
        const open = S.planEdit === r.member_id;
        const lightIc = w ? { lit: '💡', off: '🌑', pending: '⏳', building: '' }[w.light] : '';
        return `<tr class="${open ? 'open' : ''}"><th class="tk-who" scope="row"><button type="button" class="tk-name" data-pe="${r.member_id}" aria-expanded="${open}"><span><b>${esc(r.name)}</b><small>⭐${r.points} · ${fmtNum(planMin(t, plan))}←${fmtNum(planGoal(t, plan))}${planNafl(plan).length ? ' 🌙' : ''}</small></span></button></th>
          ${days.map((d) => cellHtml(r, w?.cells?.find((c) => c.d === d))).join('')}
          <td class="tk-g ${w && w.goal >= gd ? 'ok' : ''}">${w ? `${w.goal}/${gd}` : '–'}${lightIc ? `<small>${lightIc}</small>` : ''}</td>
</tr>
`;
      }).join('')}</tbody></table></div>
      ${(() => {
        const r = rows.find((x) => x.member_id === S.tkCell?.m);
        if (!r || !days.includes(S.tkCell.d)) return '';
        return `<div class="cell-edit"><b>${esc(r.name)} · ${dayName(S.tkCell.d)} ${fmt(S.tkCell.d)}:</b>
          ${[['goal', '✓✓ هدف'], ['min', '✓ حد أدنى'], ['below', '✗ تحت'], ['excused', '🤲 معذور']].map(([s, l]) => `<button type="button" class="pill" data-tk-set="${s}">${l}</button>`).join('')}
          <button type="button" class="pill" data-tk-set="clear">مسح</button><button type="button" class="link small" data-tk-cell-x>إغلاق</button></div>`;
      })()}
      ${(() => {
        const r = rows.find((x) => x.member_id === S.planEdit);
        return r ? `<div class="tk-detail"><h3>${avatar(r.member_id, r.name, r.avatar_url, 'xs')} خطة ${esc(r.name)}</h3>${memberDetail(t, r, planFor(t.id, r.member_id))}</div>` : '';
      })()}
      <p class="legend small">✓ الأرقام = ${t.kind === 'prayer' ? 'عدد الصلوات' : 'عدد الصفحات'} · <span class="lgc goal"></span> هدف <span class="lgc min"></span> حد أدنى <span class="lgc shield"></span> درع <span class="lgc shake"></span> رجّة · <b>+</b> نافلة · اضغط على الاسم للخطة، وعلى اليوم لتصحيحه</p>`
    : '<p class="muted">لا يوجد مشاركون بعد. أدرج التلاميذ من الأسفل.</p>';
  return `<section class="card" style="display:grid;gap:.7rem">
      <div class="row"><button class="btn ghost small" type="button" data-tk-back>${ICON.right} رجوع</button><span class="small muted">${fmt(t.start_date)} ← ${fmt(trackEnd(t))}</span></div>
      <div class="form-head" style="--tc:${K.color}"><span class="tt-ico">${esc(t.icon || K.icon)}</span><div><small>${t.kind === 'prayer' ? 'مسار الصلاة' : 'مسار القرآن'} · 👥 ${rows.length}</small><h2>${esc(t.title)}</h2></div></div>
      ${confirmBox()}
      ${(excuses || []).length ? `<div class="exc-box"><b>🤲 أعذار بانتظار المصادقة (${excuses.length})</b>${excuses.map((x) => `<div class="exc-r">
        <span><b>${esc(name[x.member_id] || '')}</b> · ${dayName(x.day)} ${fmt(x.day)}<small>${esc(x.note || '')}</small></span>
        <button class="btn small" type="button" data-tk-exc="${x.member_id}" data-d="${x.day}" data-ok="1">✓ قبول</button>
        <button class="btn danger small" type="button" data-tk-exc="${x.member_id}" data-d="${x.day}" data-ok="0">رفض</button></div>`).join('')}</div>` : ''}
      <div class="wk-nav"><button type="button" class="icon-btn sm" data-tk-wk="${wk - 1}" ${wk > 1 ? '' : 'disabled'} aria-label="الأسبوع السابق">${ICON.right}</button>
        <b>الأسبوع ${wk} من ${t.weeks}</b><small>${fmt(days[0])} ← ${fmt(days[6])}</small>
        <button type="button" class="icon-btn sm" data-tk-wk="${wk + 1}" ${wk < cur ? '' : 'disabled'} aria-label="الأسبوع التالي">${ICON.left}</button></div>
      ${table}
    </section>
    <section class="card" style="display:grid;gap:.6rem">
      ${candidates.length ? `<b>+ أدرج تلميذًا وحدّد خطته:</b><div class="chips">${candidates.map((a) => `<button type="button" class="pill ${S.enrollFor === a.member_id ? 'on' : ''}" data-tk-enroll="${a.member_id}">${avatar(a.member_id, a.member_name, a.avatar_url, 'xs')} ${esc(a.member_name || a.display_name)}</button>`).join('')}</div>
        ${S.enrollFor && candidates.some((a) => a.member_id === S.enrollFor) ? planFields(t, null, `<button class="btn small" type="button" data-enroll-save>✓ إدراج بهذه الخطة</button><button class="btn ghost small" type="button" data-enroll-x>إلغاء</button>`) : ''}`
        : '<p class="small muted" style="margin:0">✓ كل التلاميذ المقبولين مُدرَجون في هذا المسار.</p>'}
    </section>`;
}

// تفاصيل تلميذ في الجدول: خطته ومستواه ونقاطه، وتعديلها
function memberDetail(t, r, plan) {
  const st = stageOf(t, r.points);
  const ln = lightName(r.lit);
  return `<div style="display:grid;gap:.5rem">
    <div class="ta-plan"><span>المستوى ${plan?.level || 1}</span><span>${st.icon} ${st.name}</span><span>${ln ? `${ln[1]} ${ln[0]}` : '🌑 لا نور بعد'}</span><span>تحت الحد: ${r.below}</span></div>
    ${planFields(t, plan, `<button class="btn small" type="button" data-pe-save="${r.member_id}">حفظ</button>
      <button class="btn small yellow" type="button" data-pe-up="${r.member_id}">⬆️ رفع إلى المستوى ${(plan?.level || 1) + 1}</button>
      <button class="btn danger small" type="button" data-tk-unenroll="${r.member_id}" data-n="${esc(r.name)}">إزالة</button>
      <button class="btn ghost small" type="button" data-pe-x>إغلاق</button>`)}
  </div>`;
}

// خطة تلميذ: الحدّ الأدنى والأقصى، أيام الهدف في الأسبوع، والنوافل
function planFields(t, plan, buttons) {
  const w = t.kind === 'prayer' ? 'صلوات' : 'صفحات';
  const nf = Object.fromEntries(planNafl(plan).map((x) => [x.n, x.w]));
  return `<div class="plan-edit" id="pe">
    <div class="grid3"><label>⬇️ الأدنى يوميًا (${w})<input type="number" id="pe-minv" min="0" max="${t.kind === 'prayer' ? 5 : 604}" step="1" value="${planMin(t, plan)}"></label>
      <label>🎯 الهدف يوميًا<input type="number" id="pe-goalv" min="1" max="${t.kind === 'prayer' ? 5 : 604}" step="1" value="${planGoal(t, plan)}"></label>
      <label>💡 أيام الهدف أسبوعيًا<input type="number" id="pe-gd" min="1" max="7" step="1" value="${planGD(t, plan)}"></label></div>
    ${t.kind === 'prayer' ? `<fieldset class="box"><legend>🌙 نوافل (اختياري): مرات في الأسبوع</legend>
      <div class="nafl-grid">${NAWAFIL.map((n) => `<label class="nafl-r ${nf[n] ? 'on' : ''}"><input type="checkbox" data-nafl="${esc(n)}" ${nf[n] ? 'checked' : ''}><span>${NAFL_ICON[n]} ${n}</span>
        <input type="number" min="1" max="7" data-nafl-w="${esc(n)}" value="${nf[n] || 2}" aria-label="مرات في الأسبوع"></label>`).join('')}</div></fieldset>` : ''}
    <label>ملاحظة المرافق (اختياري، يراها التلميذ)<input id="pe-note" maxlength="300" value="${esc(plan?.note || '')}"></label>
    <div class="row">${buttons}</div></div>`;
}
function readPlan(t) {
  const min = Math.max(0, Number($('#pe-minv').value) || 0);
  const goal = Math.max(1, Number($('#pe-goalv').value) || 1);
  if (min > goal) { toast('الحدّ الأدنى أكبر من الهدف.', true); return null; }
  const gd = Math.max(1, Math.min(7, Number($('#pe-gd').value) || 4));
  const nawafil = [...document.querySelectorAll('[data-nafl]:checked')].map((x) => ({
    n: x.dataset.nafl, w: Math.max(1, Math.min(7, Number(document.querySelector(`[data-nafl-w="${x.dataset.nafl}"]`)?.value) || 1)) }));
  const L = planLabels(t.kind, min, goal);
  return { min_value: min, goal_value: goal, min_label: L.min, goal_label: L.goal, goal_days: gd, nawafil, note: $('#pe-note').value.trim() || null };
}

// ---------- الإدارة: التحديات الجماعية ----------
function adminGroups() {
  if (S.groupEdit) return groupForm(S.groupEdit);
  return `<div class="card" style="display:grid;gap:.6rem">
    <div class="row"><h2>🤝 البرامج الجماعية</h2><button class="btn small yellow" type="button" data-gr-new>+ برنامج جماعي</button></div>
    <p class="muted small" style="margin:0">ينضمّ من يشاء، ويرى الجميع ترتيب المشاركين. نوعان: <b>بالحصص</b> (رابط تيليغرام أو يوتيوب، والتلميذ يضغط «حضرت/شاهدت») أو <b>بالكمية</b> (صفحات، آيات…).</p>
    ${(S.groups || []).map((g) => {
      const ses = g.mode === 'sessions';
      return `<div class="admin-task"><span class="task-ico">${esc(g.icon || '🤝')}</span>
      <div style="min-width:0"><b>${esc(g.title)}</b> ${g.active ? '' : '<span class="tag soft">متوقف</span>'}
        <div class="small muted">${ses ? `📅 ${sessionsOf(g).length} حصص` : `🎯 ${fmtNum(g.target)} ${esc(g.unit)}`} · من ${fmt(g.start_date)}${g.end_date ? ` إلى ${fmt(g.end_date)}` : ''}${g.teams?.length ? ` · فرق: ${g.teams.map(esc).join('، ')}` : ''} · 👥 ${(S.gb?.[g.id] || []).length}${g.link ? ' · 🔗' : ''}</div></div>
      <div class="row nowrap">${ses ? `<button class="btn small" type="button" data-gr-sess="${g.id}" aria-pressed="${S.grSess === g.id}">📅 الحصص</button>` : ''}
        <button class="btn ghost small" type="button" data-gr-edit="${g.id}">تعديل</button><button class="btn danger small" type="button" data-gr-del="${g.id}">حذف</button></div></div>
      ${S.grSess === g.id ? sessionsAdmin(g) : ''}`;
    }).join('') || '<p class="muted">لا توجد برامج جماعية بعد.</p>'}
  </div>`;
}

// حصص برنامج جماعي: عنوان، تاريخ، رابط (تيليغرام، يوتيوب…)
function sessionsAdmin(g) {
  const list = sessionsOf(g);
  return `<div class="sess-admin">
    ${list.map((x) => `<div class="sess-r"><span class="sess-d">${dayName(x.day)}<b>${fmt(x.day)}</b></span>
      <span class="sess-t"><b>${esc(x.title)}</b>${x.link ? `<small dir="ltr">${esc(x.link)}</small>` : ''}</span>
      <button class="btn danger small" type="button" data-sess-del="${x.id}" data-g="${g.id}">حذف</button></div>`).join('') || '<p class="small muted" style="margin:0">لا توجد حصص بعد.</p>'}
    <form class="sess-form" id="sess-form" data-g="${g.id}">
      <input id="ss-title" maxlength="120" placeholder="عنوان الحصة: تفسير سورة الفاتحة" required>
      <div class="grid2"><input type="date" id="ss-day" value="${today()}" aria-label="التاريخ"><input id="ss-link" maxlength="500" dir="ltr" placeholder="https://t.me/… أو يوتيوب" aria-label="الرابط"></div>
      <button class="btn small" type="submit">+ أضف الحصة</button>
    </form></div>`;
}

function groupForm(g) {
  const ses = (g.mode || 'sessions') === 'sessions';
  return `<form class="card" id="gr-form" style="display:grid;gap:.75rem">
    <div class="form-head" style="--tc:#0b7fa6"><span class="tt-ico">🤝</span><div><small>${g.id ? 'تعديل' : 'جديد'}</small><h2>برنامج جماعي</h2></div></div>
    <div class="seg two"><button type="button" data-gr-mode="sessions" aria-pressed="${ses}">📅 بالحصص</button><button type="button" data-gr-mode="amount" aria-pressed="${!ses}">🔢 بالكمية</button></div>
    <div class="grid-icon"><label>الرمز<input id="gr-icon" maxlength="16" value="${esc(g.icon || (ses ? '📚' : '📗'))}"></label>
      <label>العنوان<input id="gr-title" maxlength="80" value="${esc(g.title || '')}" placeholder="${ses ? 'مجلس التفسير' : 'تحدي البقرة'}" required></label></div>
    <label>الوصف<input id="gr-desc" maxlength="500" value="${esc(g.description || '')}" placeholder="${ses ? 'مجلس كل سبت على تيليغرام' : 'نقرأ سورة البقرة كاملة خلال شهر'}"></label>
    <label>🔗 رابط البرنامج (اختياري: قناة تيليغرام، قائمة يوتيوب…)<input id="gr-link" maxlength="500" dir="ltr" value="${esc(g.link || '')}" placeholder="https://t.me/…"></label>
    ${ses ? '<p class="small muted" style="margin:0">بعد الحفظ أضف الحصص من زر «📅 الحصص»: لكل حصة عنوان وتاريخ ورابط، والتلميذ يضغط «حضرت/شاهدت».</p>'
      : `<div class="grid2"><label>الهدف (للمشارك)<input type="number" id="gr-target" min="1" step="0.5" value="${g.target || 48}"></label>
      <label>الوحدة<input id="gr-unit" maxlength="20" value="${esc(g.unit || 'صفحة')}"></label></div>`}
    <div class="grid2"><label>البداية<input type="date" id="gr-start" value="${esc(g.start_date || today())}"></label>
      <label>النهاية (اختياري)<input type="date" id="gr-end" value="${esc(g.end_date || '')}"></label></div>
    <label>الفرق (اختياري، بينها فاصلة)<input id="gr-teams" maxlength="300" value="${esc((g.teams || []).join('، '))}" placeholder="فريق النور، فريق الفجر"></label>
    <label class="checkline"><input type="checkbox" id="gr-active" ${g.active !== false ? 'checked' : ''}> مفتوح</label>
    <div class="row"><button class="btn" type="submit">حفظ</button><button class="btn ghost" type="button" data-gr-cancel>إلغاء</button></div>
  </form>`;
}

// ---------- الأحداث ----------
function bindTracks(v) {
  v.querySelectorAll('[data-tk-open]').forEach((b) => b.addEventListener('click', () => {
    S.trackId = Number(b.dataset.tkOpen);
    S.tkDay = null;
    S.tkVal = null;
    go('track');
  }));
  v.querySelectorAll('[data-tk-sel]').forEach((b) => b.addEventListener('click', () => { S.trackId = Number(b.dataset.tkSel); S.tkDay = null; S.tkVal = null; render(); }));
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
  v.querySelectorAll('[data-att]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const gid = Number(b.dataset.g);
    const { error } = await sb.from('group_logs').insert({ challenge_id: gid, member_id: S.memberId, amount: 1, session_id: Number(b.dataset.att), day: today() });
    if (error && error.code !== '23505') { toast('تعذّر التسجيل.', true); return render(); }
    FX.float(b, '✓');
    FX.chime();
    await Promise.all([loadSessions(), reloadGroup(gid)]);
    render();
  }));
  v.querySelectorAll('[data-att-x]').forEach((b) => b.addEventListener('click', async () => {
    const gid = Number(b.dataset.g);
    const { error } = await sb.from('group_logs').delete().eq('id', Number(b.dataset.attX));
    if (error) return toast('تعذّر الإلغاء.', true);
    await Promise.all([loadSessions(), reloadGroup(gid)]);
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
    const K = TRACK_KINDS[b.dataset.tkKind];
    readTrackForm();
    S.trackEdit = { ...S.trackEdit, kind: b.dataset.tkKind, icon: K.icon, title: K.name };
    render();
  }));
  v.querySelectorAll('[data-tk-cancel]').forEach((b) => b.addEventListener('click', () => { S.trackEdit = null; render(); }));
  $('#tk-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    readTrackForm();
    const f = S.trackEdit;
    const K = TRACK_KINDS[f.kind || 'prayer'];
    const row = {
      kind: f.kind || 'prayer', title: f.title, icon: firstIcon(f.icon), start_date: f.start_date || today(),
      weeks: Math.max(1, Math.min(52, f.weeks)), goal_days: Math.max(1, Math.min(7, f.goal_days)), mode: 'count', unit: K.unit,
      default_min: K.defMin, default_goal: K.defGoal, default_min_value: K.minV, default_goal_value: K.goalV, active: f.active,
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
  v.querySelectorAll('[data-tk-admin]').forEach((b) => b.addEventListener('click', () => { S.trackAdmin = Number(b.dataset.tkAdmin); S.tkWeek = null; S.planEdit = null; S.tkCell = null; render(); window.scrollTo({ top: 0 }); }));
  v.querySelectorAll('[data-tk-back]').forEach((b) => b.addEventListener('click', () => { S.trackAdmin = null; S.planEdit = null; S.tkCell = null; render(); }));
  const t = S.tracks.find((x) => x.id === S.trackAdmin);
  v.querySelectorAll('[data-tk-enroll]').forEach((b) => b.addEventListener('click', () => { S.enrollFor = S.enrollFor === Number(b.dataset.tkEnroll) ? null : Number(b.dataset.tkEnroll); render(); }));
  $('[data-enroll-x]')?.addEventListener('click', () => { S.enrollFor = null; render(); });
  $('[data-enroll-save]')?.addEventListener('click', async (e) => {
    const p = readPlan(t);
    if (!p) return;
    e.currentTarget.disabled = true;
    const { error } = await sb.from('track_plans').insert({ ...p, track_id: t.id, member_id: S.enrollFor, level: 1, from_day: t.start_date > today() ? t.start_date : today() });
    if (error) return toast(error.message, true);
    S.enrollFor = null;
    toast('أُدرج التلميذ بخطته');
    await loadTracks();
    render();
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
  v.querySelectorAll('[data-tk-cell]').forEach((b) => b.addEventListener('click', () => {
    const m = Number(b.dataset.tkCell);
    S.tkCell = S.tkCell?.m === m && S.tkCell?.d === b.dataset.d ? null : { m, d: b.dataset.d };
    render();
  }));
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
  v.querySelectorAll('[data-pe]').forEach((b) => b.addEventListener('click', () => { S.planEdit = S.planEdit === Number(b.dataset.pe) ? null : Number(b.dataset.pe); S.tkCell = null; render(); }));
  v.querySelectorAll('[data-tk-wk]').forEach((b) => b.addEventListener('click', () => { S.tkWeek = Number(b.dataset.tkWk); S.tkCell = null; render(); }));
  $('[data-pe-x]')?.addEventListener('click', () => { S.planEdit = null; render(); });
  const planRow = () => readPlan(t);
  $('[data-pe-save]')?.addEventListener('click', async (e) => {
    const mid = Number(e.currentTarget.dataset.peSave);
    const p = planFor(t.id, mid);
    const row = planRow();
    if (!row) return;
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
    if (!row) return;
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
  v.querySelectorAll('[data-gr-new]').forEach((b) => b.addEventListener('click', () => { S.groupEdit = { start_date: today(), active: true, unit: 'صفحة', target: 48, mode: 'sessions' }; render(); window.scrollTo({ top: 0 }); }));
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
  const readGroup = () => {
    const val = (id) => $(id)?.value.trim() ?? '';
    const teams = val('#gr-teams').split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
    const ses = (S.groupEdit.mode || 'sessions') === 'sessions';
    return {
      title: val('#gr-title'), icon: firstIcon(val('#gr-icon')), description: val('#gr-desc') || null, link: val('#gr-link') || null, mode: ses ? 'sessions' : 'amount',
      target: ses ? Math.max(1, sessionsOf(S.groupEdit).length) : Number($('#gr-target').value), unit: ses ? 'حصة' : val('#gr-unit') || 'صفحة',
      start_date: $('#gr-start').value || today(), end_date: $('#gr-end').value || null, teams: teams.length ? teams : null, active: $('#gr-active').checked,
    };
  };
  v.querySelectorAll('[data-gr-mode]').forEach((b) => b.addEventListener('click', () => {
    const cur = readGroup();
    S.groupEdit = { ...S.groupEdit, ...cur, mode: b.dataset.grMode, target: S.groupEdit.target, unit: S.groupEdit.unit, icon: S.groupEdit.icon || cur.icon };
    render();
  }));
  v.querySelectorAll('[data-gr-sess]').forEach((b) => b.addEventListener('click', () => { S.grSess = S.grSess === Number(b.dataset.grSess) ? null : Number(b.dataset.grSess); render(); }));
  const syncTarget = async (gid) => {
    await loadSessions();
    const n = (S.gsess || []).filter((x) => x.challenge_id === gid).length;
    await sb.from('group_challenges').update({ target: Math.max(1, n) }).eq('id', gid);
    await loadTracks();
  };
  $('#sess-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const gid = Number(e.currentTarget.dataset.g);
    const row = { challenge_id: gid, title: $('#ss-title').value.trim(), day: $('#ss-day').value || today(), link: $('#ss-link').value.trim() || null };
    if (!row.title) return toast('عنوان الحصة إجباري.', true);
    const { error } = await sb.from('group_sessions').insert(row);
    if (error) return toast(error.message, true);
    toast('أُضيفت الحصة');
    await syncTarget(gid);
    render();
  });
  v.querySelectorAll('[data-sess-del]').forEach((b) => b.addEventListener('click', () => {
    S.pending = { label: 'حذف هذه الحصة وحضور المشاركين فيها؟', run: async () => {
      await sb.from('group_sessions').delete().eq('id', Number(b.dataset.sessDel));
      await syncTarget(Number(b.dataset.g));
    } };
    render();
  }));
  $('#gr-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const row = readGroup();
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
