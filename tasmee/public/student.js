// 📖 المسمّع الذكي — واجهة الطالب: لوحته، الغرفة، الاختبارات القبلية، التسميع على المصحف
const S = { me: null, M: null };

async function boot() {
  let who = { role: null };
  try {
    who = await api('GET', '/api/tasmee/whoami');
  } catch {}
  $('#trial-bar').hidden = !who.trial;
  S.version = who.version;
  if (who.role === 'supervisor') return Supervisor.start(who);
  if (who.role === 'student') return studentStart();
  loginView();
}

// الدخول: طالب أو مشرف
function loginView(as = 'student') {
  const sup = as === 'sup';
  $('#app').innerHTML = `
    <div class="login">
      ${logoMark}
      <h1>المسمّع الذكي</h1>
      <p class="sub">غرفة التسميع والمتابعة · رواية قالون عن نافع</p>
      <div class="seg"><button type="button" data-as="student" class="${sup ? '' : 'on'}">طالب</button><button type="button" data-as="sup" class="${sup ? 'on' : ''}">مشرف</button></div>
      <form class="card" id="lf">
        <label>اسم المستخدم</label><input name="username" autocomplete="username" required dir="ltr">
        <label>كلمة السر</label><input name="password" type="password" autocomplete="current-password" required dir="ltr">
        <p class="err" id="lerr" hidden></p>
        <button class="btn accent block" style="margin-top:1rem">دخول</button>
      </form>
      <p class="muted small">${sup ? 'حسابات المشرفين يُنشئها المشرف العام.' : 'الحساب يُنشئه المشرف. غرفة التسميع تُفتح وحدها في موعدك.'}</p>
      ${S.version?.at ? `<p class="muted small" style="margin-top:2rem">آخر تحديث: ${fmtDate(S.version.at)} · <span dir="ltr">${esc(S.version.id)}</span></p>` : ''}
    </div>`;
  $$('[data-as]').forEach((b) => (b.onclick = () => loginView(b.dataset.as)));
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await api('POST', sup ? '/api/sup/login' : '/api/tasmee/login', { username: f.username.value, password: f.password.value });
      location.hash = '';
      boot();
    } catch (err) {
      $('#lerr').textContent = err.message;
      $('#lerr').hidden = false;
    }
  };
}

async function studentStart() {
  window.onhashchange = studentRoute;
  loadMushaf().catch(() => {});
  await studentRoute();
}

function studentShell(active) {
  const s = S.me.student;
  const tab = (key, href, icon, label) => `<a href="${href}" class="${active === key ? 'on' : ''}">${ic(icon, 23)}<span>${label}</span></a>`;
  return `
    <header class="top"><div class="top-in">
      <span class="avatar">${esc(initials(s.full_name))}</span>
      <div class="title">${esc(s.full_name)}<small>${esc(S.me.center)} · المسمّع الذكي</small></div>
      <button class="icon-btn" id="logout" title="خروج" aria-label="خروج">${ic('logout', 20)}</button>
    </div></header>
    <nav class="tabbar" aria-label="التنقّل"><div class="tabbar-in">
      ${tab('home', '#/', 'home', 'الرئيسية')}
      ${tab('mistakes', '#/mistakes', 'target', 'أخطائي')}
      ${tab('history', '#/history', 'activity', 'نشاطي')}
      ${tab('read', '#/read', 'book', 'المصحف')}
    </div></nav>`;
}
function bindShell() {
  $('#logout').onclick = async () => {
    await api('POST', '/api/tasmee/logout').catch(() => {});
    location.hash = '';
    loginView();
  };
}

async function studentRoute() {
  const h = location.hash || '#/';
  try {
    S.me = await api('GET', '/api/tasmee/me');
  } catch (e) {
    if (e.status === 401 || e.status === 403) return loginView();
    $('#app').innerHTML = `<div class="wrap"><div class="card err">${esc(e.message)}</div></div>`;
    return;
  }
  if (h === '#/room') return roomEnter();
  if (h === '#/mistakes') return mistakesView();
  if (h === '#/history') return historyView();
  if (h === '#/read') return readView();
  homeView();
}

// تحية حسب الوقت
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'صباح الخير' : h < 18 ? 'مساء الخير' : 'مساء النور';
};

// ---------- لوحة الطالب ----------
function homeView() {
  const m = S.me;
  const s = m.student;
  const st = m.stats;
  const memPct = pct(m.memorized_ayahs, m.total_ayahs);
  const first = String(s.full_name).trim().split(/\s+/)[0];
  const room = m.room
    ? `<button class="big-cta" id="enter"><span class="mic">${ic('mic', 30)}</span><span><b>الغرفة مفتوحة — ادخل الآن</b><span>موعدك الآن: اختر ما ستسمّعه وابدأ.</span></span></button>`
    : `<div class="card closed-room"><span class="lock">${ic('lock', 24)}</span><div><b>الغرفة مغلقة</b><div class="muted small">${
        m.next ? `موعدك القادم <b style="color:var(--text)">${fmtDate(m.next.starts_at)}</b> · ${m.next.duration_min} دقيقة. تُفتح الغرفة وحدها في موعدك.` : 'لا يوجد موعد مبرمج. تواصل مع المشرف لتحديد موعد.'
      }</div></div></div>`;
  const today = new Date().toISOString().slice(0, 10);
  const hist = new Map(m.wird.history.map((x) => [x.day, x.done]));
  const days = [...Array(14)].map((_, i) => new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10));
  const streak = (() => {
    let n = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (hist.get(days[i])) n++;
      else if (days[i] !== today) break;
    }
    return n;
  })();
  $('#app').innerHTML = `${studentShell('home')}
  <div class="wrap">
    <div class="hello"><h1>${greeting()}، ${esc(first)}</h1><p>«خيركم من تعلّم القرآن وعلّمه»</p></div>
    ${room}
    ${s.homework ? `<div class="notice" style="margin-top:1rem">${ic('file', 20)}<div><b>الواجب للحصة القادمة</b><div>${esc(s.homework)}</div></div></div>` : ''}

    <div class="section-title"><h2>تقدّمي</h2></div>
    <div class="card progress-card">
      ${ring(memPct, 104, 'المحفوظ')}
      <div class="kpis">
        <div><b class="num">${st.score ?? '—'}${st.score != null ? '%' : ''}</b><span>الإتقان</span></div>
        <div><b class="num">${st.ayahs.toLocaleString('ar')}</b><span>آية مسمّعة</span></div>
        <div><b class="num">${fmtDuration(st.seconds)}</b><span>وقت التسميع</span></div>
        <div><b class="num">${st.attended}</b><span>حصة حضرتها</span></div>
      </div>
    </div>
    <div class="grid2">
      <a class="stat" href="#/mistakes"><span class="ic red">${ic('target')}</span><div><div class="v num">${st.weak_active}</div><div class="l">أخطاء أراجعها</div></div></a>
      <div class="stat"><span class="ic">${ic('check')}</span><div><div class="v num">${st.weak_mastered}</div><div class="l">أخطاء تجاوزتها</div></div></div>
    </div>

    <div class="section-title"><h2>ورد اليوم</h2>${streak ? `<span class="pill gold">${ic('flame', 15)} ${streak} ${streak > 2 && streak < 11 ? 'أيام' : 'يوم'} متتالية</span>` : ''}</div>
    <div class="card">
      ${s.daily_wird ? `<div class="check ${m.wird.done ? 'on' : ''}" id="wird"><span class="box">${m.wird.done ? ic('check', 18) : ''}</span><span style="flex:1"><b>${esc(s.daily_wird)}</b><div class="muted small">${m.wird.done ? 'أنجزته اليوم، بارك الله فيك' : 'اضغط حين تُنجزه'}</div></span></div>
        <div class="dots" title="آخر 14 يومًا">${days.map((d) => `<i class="${hist.get(d) ? 'on' : ''}" title="${d}"></i>`).join('')}</div>`
        : '<p class="muted small" style="margin:0">لم يحدّد المشرف وردًا يوميًا بعد.</p>'}
    </div>
    ${s.weekly_goal || s.monthly_goal ? `<div class="grid2">
      ${s.weekly_goal ? `<div class="stat"><span class="ic gold">${ic('target')}</span><div><div class="l">هدف الأسبوع</div><b>${esc(s.weekly_goal)}</b></div></div>` : ''}
      ${s.monthly_goal ? `<div class="stat"><span class="ic gold">${ic('calendar')}</span><div><div class="l">هدف الشهر</div><b>${esc(s.monthly_goal)}</b></div></div>` : ''}</div>` : ''}

    ${m.last ? `<div class="section-title"><h2>آخر نشاط</h2><a href="#/history">عرض الكل</a></div>
      <div class="card"><div class="list"><div class="it"><span class="lead">${ic(m.last.kind === 'main' ? 'mic' : 'target', 20)}</span><div class="grow"><b>${m.last.kind === 'main' ? `تسميع: ${esc(m.last.label)}` : esc(m.last.label)}</b>
      <span class="muted small">${fmtDate(m.last.started_at)} · ${fmtDuration(m.last.duration_s)} · ${m.last.ayahs_read} آية · ${m.last.errors} خطأ</span></div>${m.last.score != null ? `<span class="pill">${m.last.score}%</span>` : ''}</div></div></div>` : ''}

    <div class="section-title"><h2>مواعيدي</h2></div>
    <div class="card"><div class="list">${m.upcoming.length ? m.upcoming.map((a) => `<div class="it"><span class="lead">${ic('calendar', 20)}</span><div class="grow"><b>${fmtDate(a.starts_at)}</b><span class="muted small">${a.duration_min} دقيقة</span></div>
      <button class="btn ghost small" data-cancel="${a.id}" data-at="${a.starts_at}">إلغاء</button></div>`).join('') : `<div class="empty">${ic('calendar', 34)}لا مواعيد قادمة</div>`}</div></div>

    <div class="section-title"><h2>أوسمتي</h2></div>
    <div class="badges">${m.badges.length ? m.badges.map((b) => `<div class="badge"><div class="em">${BADGE_AR[b.kind]?.[0] || '🏅'}</div><b class="small">${esc(BADGE_AR[b.kind]?.[1] || b.note || 'وسام')}</b><small>${esc(b.period)}</small></div>`).join('')
      : `<div class="badge" style="width:100%;display:flex;align-items:center;gap:.8rem;text-align:start;padding:.9rem 1rem"><div class="em" style="margin:0">${ic('star', 26)}</div><small style="flex:1">أتقِن وواظب لتنال وسام <b>نجم الأسبوع</b></small></div>`}</div>
    <p class="muted small" style="margin-top:2rem;text-align:center">رواية قالون عن نافع · نص مجمع الملك فهد لطباعة المصحف الشريف</p>
  </div>`;
  bindShell();
  $('#enter')?.addEventListener('click', () => (location.hash = '#/room'));
  $('#wird')?.addEventListener('click', async () => {
    await api('PUT', '/api/tasmee/me/wird', { done: !m.wird.done });
    toast(m.wird.done ? 'أُلغي التسجيل' : 'بارك الله فيك! سُجّل وردك اليوم');
    studentRoute();
  });
  $$('[data-cancel]').forEach((b) =>
    b.addEventListener('click', () => {
      const late = new Date(b.dataset.at) - Date.now() < 24 * 3600 * 1000;
      dialog({
        title: 'إلغاء الموعد',
        body: `${late ? '<div class="notice" style="background:var(--warn-soft)">بقي أقل من 24 ساعة على الموعد: سيُسجَّل «إلغاء متأخر».</div>' : '<p class="muted small">الإلغاء قبل 24 ساعة على الأقل من الموعد.</p>'}
          <label>سبب الإلغاء (إجباري)</label><textarea name="reason" rows="3" required></textarea>`,
        ok: 'إلغاء الموعد',
        cancel: 'رجوع',
        danger: true,
        onOk: async (f) => {
          await api('POST', `/api/tasmee/me/appointments/${b.dataset.cancel}/cancel`, { reason: f.reason.value });
          toast('أُلغي الموعد وأُعلم المشرف');
          studentRoute();
        },
      });
    })
  );
}

// ---------- أخطائي (الذاكرة الذكية) ----------
async function mistakesView() {
  const [{ weak }, M] = await Promise.all([api('GET', '/api/tasmee/me/mistakes'), loadMushaf()]);
  const active = weak.filter((w) => w.status === 'active');
  const done = weak.filter((w) => w.status === 'mastered');
  const item = (w) => {
    const a = M.ayahs[w.ayah - 1];
    const ctx = a.words.map((x, i) => (i === w.word ? `<b style="color:${w.status === 'active' ? 'var(--danger)' : 'var(--primary-ink)'}">${esc(x)}</b>` : esc(x))).join(' ');
    return `<div class="it" style="display:block"><div class="row between"><b>${esc(M.ref(w.ayah))}</b>
      <span class="pill ${w.status === 'active' ? 'red' : ''}">${w.status === 'active' ? `${esc(KIND_AR[w.kind])} · ${w.count}×` : '✓ أتقنته'}</span></div>
      ${w.rule ? `<div class="notice" style="margin-top:.4rem;padding:.55rem .8rem">${ic('book', 18)}<div style="flex:1"><b>${esc(tajweedRule(w.rule)?.name || '')}</b><div class="small">راجع الحكم ثم أعد قراءة الآية بتمهّل</div></div><a class="btn ghost small" href="${lessonUrl(w.rule)}" target="_blank" rel="noopener">شاهد الدرس</a></div>` : ''}
      <div class="q" style="margin-top:.3rem">${ctx}</div>
      <div class="muted small">نجح في إعادة الاختبار ${w.retest_pass} · لم ينجح ${w.retest_fail}</div></div>`;
  };
  $('#app').innerHTML = `${studentShell('mistakes')}
  <div class="wrap">
    <div class="card" style="background:var(--primary-soft);border:0;box-shadow:none"><b style="display:flex;align-items:center;gap:.4rem">${ic('shield', 20)} الذاكرة الذكية</b><p class="small" style="margin:.3rem 0 0">كل خطأ تقع فيه يُحفظ هنا، وقبل كل حصة يختبرك المسمّع فيه. إذا قرأته صحيحًا مرّتين متتاليتين يُعتبر متقنًا، وإن عدت إليه يرجع إلى المراجعة.</p></div>
    <div class="section-title"><h2>ما زلت أراجعها <span class="pill red">${active.length}</span></h2></div>
    <div class="card"><div class="list">${active.map(item).join('') || `<div class="empty">${ic('check', 34)}لا أخطاء تنتظر المراجعة. ما شاء الله!</div>`}</div></div>
    <div class="section-title"><h2>تجاوزتها <span class="pill">${done.length}</span></h2></div>
    <div class="card"><div class="list">${done.map(item).join('') || '<p class="muted">—</p>'}</div></div>
  </div>`;
  bindShell();
}

async function historyView() {
  const { recitations } = await api('GET', '/api/tasmee/me/history');
  $('#app').innerHTML = `${studentShell('history')}
  <div class="wrap"><div class="card"><div class="list">${recitations
    .map((r) => `<div class="it"><span class="lead">${ic(r.kind === 'main' ? 'mic' : 'target', 20)}</span><div class="grow"><b>${esc(REC_KIND_AR[r.kind])}: ${esc(r.label)}</b>
      <span class="muted small">${fmtDate(r.started_at)} · ${fmtDuration(r.duration_s)} · ${r.ayahs_read} آية · ${r.errors} خطأ${r.repeats ? ` · ${r.repeats} إعادة` : ''}</span></div>
      <span class="pill ${r.score != null && r.score < 80 ? 'warn' : ''}">${r.score ?? '—'}%</span></div>`)
    .join('') || `<div class="empty">${ic('activity', 34)}لا نشاط بعد — ابدأ أول حصة تسميع</div>`}</div></div></div>`;
  bindShell();
}

// المصحف للمراجعة الحرّة (دون تسميع)
async function readView() {
  const M = await loadMushaf();
  // المصحف كاملًا صفحةً صفحة (604 صفحة): الانتقال بالسورة أو برقم الصفحة، وبالسحب أو الأزرار
  let page = 1;
  try {
    page = Number(localStorage.getItem('tasmee-page')) || 1;
  } catch {}
  $('#app').innerHTML = `${studentShell('read')}
    <div class="wrap">
      <div class="card" style="padding:.8rem 1rem"><div class="grid2">
        <div><label style="margin-top:0">السورة</label><select id="rs">${M.suras.map((s) => `<option value="${s.n}">${s.n}. ${esc(s.name)}</option>`).join('')}</select></div>
        <div><label style="margin-top:0">الصفحة</label><input id="rp" type="number" min="1" max="604" inputmode="numeric"></div>
      </div></div>
      <div class="row between" style="margin:.2rem 0">
        <button class="btn ghost small" id="pprev">${ic('chevR', 18)} السابقة</button>
        <b id="pnum" class="num"></b>
        <button class="btn ghost small" id="pnext">التالية ${ic('chevL', 18)}</button>
      </div>
      <div id="rt" class="reader"></div>
    </div>`;
  bindShell();
  const show = (p) => {
    page = Math.min(604, Math.max(1, p));
    const ids = M.pages[page];
    $('#rt').innerHTML = mushafPagesHtml(M, ids[0], ids[ids.length - 1]);
    $('#rt .mpage').hidden = false;
    $('#rt .mpage').classList.add('flip-fwd');
    // الصفحة تملأ ما بقي من الشاشة فوق شريط التنقّل
    const rt = $('#rt');
    const bar = $('.tabbar')?.getBoundingClientRect().height || 70;
    rt.style.height = `${Math.max(380, innerHeight - rt.getBoundingClientRect().top - bar - 14 + scrollY)}px`;
    fitPage($('#rt .mpage'));
    $('#rp').value = page;
    $('#rs').value = M.ayahs[ids[0] - 1].sura;
    $('#pnum').textContent = `صفحة ${Quran.arNum(page)} من ${Quran.arNum(604)}`;
    $('#pprev').disabled = page === 1;
    $('#pnext').disabled = page === 604;
    try {
      localStorage.setItem('tasmee-page', page);
    } catch {}
  };
  $('#rs').onchange = () => show(M.ayahs[M.suras[Number($('#rs').value) - 1].start - 1].page);
  $('#rp').onchange = () => show(Number($('#rp').value) || 1);
  $('#pprev').onclick = () => show(page - 1);
  $('#pnext').onclick = () => show(page + 1);
  let x0 = null;
  $('#rt').addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  $('#rt').addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 60) show(page + (dx > 0 ? 1 : -1));
  });
  show(page);
}

// ---------- الغرفة ----------
async function roomEnter() {
  let plan;
  try {
    plan = await api('POST', '/api/tasmee/me/enter');
  } catch (e) {
    $('#app').innerHTML = `${studentShell('home')}<div class="wrap"><div class="card closed-room"><span class="lock">${ic('lock', 24)}</span><div><b>لا يمكن الدخول</b><p class="muted" style="margin:0">${esc(e.message)}</p></div></div><a class="btn ghost" href="#/">رجوع</a></div>`;
    bindShell();
    return;
  }
  const M = (S.M = await loadMushaf());
  S.plan = plan;
  // مراقبة الغرفة: إن أغلقها المشرف تتوقّف الحصة
  clearInterval(S.roomTimer);
  S.roomTimer = setInterval(async () => {
    try {
      const { open } = await api('GET', '/api/tasmee/me/room');
      if (!open) {
        clearInterval(S.roomTimer);
        S.closed = true;
        S.onClosed?.();
      }
    } catch {}
  }, 30000);
  S.closed = false;
  // الاختبارات القبلية: الأخطاء السابقة ← المتشابهات ← عشوائي
  const memIds = [];
  for (const n of plan.memorized || []) {
    const [a, b] = M.range.sura(n);
    for (let id = a; id <= b; id++) memIds.push(id);
  }
  const tests = [];
  for (const w of plan.weak) tests.push({ kind: 'weak', ayah: w.ayah, word: w.word, expected: w.expected, count: w.count });
  const groups = M.similarGroups(memIds).sort(() => Math.random() - 0.5);
  for (const g of groups.slice(0, plan.tests.similar || 0)) tests.push({ kind: 'similar', ayah: g[Math.floor(Math.random() * g.length)], group: g });
  const pool = memIds.filter((id) => M.ayahs[id - 1].aya > 1 || id > 1);
  for (let k = 0; k < (plan.tests.random || 0) && pool.length; k++) tests.push({ kind: 'random', ayah: pool[Math.floor(Math.random() * pool.length)] });
  S.tests = tests;
  S.testsDone = false;
  chooseSegment();
}

function testsIntro(tests) {
  const n = (k) => tests.filter((t) => t.kind === k).length;
  $('#app').innerHTML = `${studentShell('home')}<div class="wrap">
    <div class="card test-card">
      <div class="hero-ic">${ic('target')}</div>
      <h2>قبل أن نبدأ</h2>
      <p class="muted">لا نبدأ من الصفر: نختبرك أولًا فيما أخطأت فيه سابقًا وفي محفوظك.</p>
      <div class="steps">${n('weak') ? `<span>الأخطاء السابقة (${n('weak')})</span>` : ''}${n('similar') ? `<span>المتشابهات (${n('similar')})</span>` : ''}${n('random') ? `<span>اختبار عشوائي (${n('random')})</span>` : ''}<span>التسميع</span></div>
      ${S.plan.homework ? `<div class="notice" style="text-align:start;margin-bottom:1rem">${ic('file', 20)}<div><b>الواجب لهذه الحصة</b><div>${esc(S.plan.homework)}</div></div></div>` : ''}
      <button class="btn accent block" id="go">ابدأ الاختبار</button>
      <button class="btn ghost block" id="skip-tests" style="margin-top:.6rem">تخطَّ الاختبار وابدأ التسميع</button>
    </div></div>`;
  bindShell();
  $('#skip-tests').onclick = () => chooseSegment();
  $('#go').onclick = (e) => {
    // نقرة واحدة فقط (الزرّ يبقى تحت شاشة التسميع)
    e.currentTarget.disabled = true;
    runTests(tests);
  };
}

async function runTests(tests) {
  const M = S.M;
  const results = { weak: [], similar: [], random: [] };
  const mistakes = { weak: [], similar: [], random: [] };
  const time = { weak: 0, similar: 0, random: 0 };
  const logs = { weak: [], similar: [], random: [] };
  S.skipTests = false;
  S.testsDone = true;
  for (let k = 0; k < tests.length; k++) {
    if (S.closed || S.skipTests) break;
    const t = tests[k];
    const a = M.ayahs[t.ayah - 1];
    let cue;
    let prompt;
    let startWord = 0;
    if (t.kind === 'weak') {
      // نُظهر ما قبل الكلمة التي أخطأ فيها، ويكمل الطالب الآية
      startWord = Math.max(0, t.word - 3);
      prompt = `أخطأت هنا ${t.count} ${t.count > 1 ? 'مرات' : 'مرة'}: أكمل الآية من الموضع المظلّل`;
      cue = startWord ? `… ${a.words.slice(0, startWord).join(' ')}` : '';
    } else {
      const prev = t.ayah > 1 && a.aya > 1 ? M.ayahs[t.ayah - 2] : null;
      prompt = t.kind === 'similar' ? 'انتبه للمتشابه: اقرأ الآية التي تلي هذا الموضع' : 'اقرأ الآية التي تلي هذا الموضع';
      cue = prev ? `… ${prev.words.slice(-5).join(' ')} ${Quran.arNum(prev.aya)}` : `بداية سورة ${M.suras[a.sura - 1].name}`;
    }
    const r = await recite({
      from: t.ayah,
      to: t.ayah,
      startWord,
      title: `${REC_KIND_AR[t.kind]} · ${k + 1}/${tests.length}`,
      subtitle: `${M.ref(t.ayah)}`,
      prompt,
      cue,
      test: true,
      // ينتهي اختبار الخطأ السابق بمجرّد تجاوز الموضع
      stopWhen: t.kind === 'weak' ? (snap) => snap.pos > t.word + 1 || snap.done : null,
    });
    if (!r || S.skipTests) continue;
    let passed;
    if (t.kind === 'weak') passed = !r.raw.some((m) => m.ayah === t.ayah && m.word === t.word && m.kind !== 'uncertain') && r.reached > t.word && !r.gaveUp;
    else passed = r.result.errors === 0 && !r.gaveUp && r.done;
    results[t.kind].push({ kind: t.kind, ayah: t.ayah, word: t.kind === 'weak' ? t.word : 0, passed });
    mistakes[t.kind].push(...r.result.mistakes);
    logs[t.kind].push({ s: 0, t: `— ${M.ref(t.ayah)} —`, a: [] }, ...(r.transcript || []));
    time[t.kind] += r.seconds;
    await testFeedback(t, passed, r);
  }
  for (const kind of ['weak', 'similar', 'random']) {
    if (!results[kind].length) continue;
    const ids = results[kind].map((x) => x.ayah);
    await api('POST', '/api/tasmee/me/recitations', {
      kind,
      from_ayah: Math.min(...ids),
      to_ayah: Math.min(Math.max(...ids), Math.min(...ids) + 700),
      label: `${REC_KIND_AR[kind]} (${results[kind].filter((x) => x.passed).length}/${results[kind].length})`,
      duration_s: Math.round(time[kind]),
      ayahs_read: Math.min(results[kind].length, Math.max(...ids) - Math.min(...ids) + 1),
      words_total: 0,
      mistakes: mistakes[kind].filter((m) => m.ayah >= Math.min(...ids) && m.ayah <= Math.min(...ids) + 700),
      tests: results[kind],
      transcript: logs[kind].slice(0, 400),
    }).catch((e) => toast(e.message));
  }
  if (S.closed) return roomClosed();
  const all = Object.values(results).flat();
  if (S.skipTests || !all.length) return chooseSegment();
  $('#app').innerHTML = `${studentShell('home')}<div class="wrap"><div class="card test-card">
    <div class="hero-ic">${ic(all.every((x) => x.passed) ? 'star' : 'flame')}</div>
    <h2>نتيجة الاختبار: ${all.filter((x) => x.passed).length} من ${all.length}</h2>
    <p class="muted">${all.every((x) => x.passed) ? 'ممتاز! أتقنت المواضع السابقة.' : 'المواضع التي لم تنجح فيها تبقى في برنامج المراجعة، وسنعيدها في الحصة القادمة.'}</p>
    <button class="btn accent block" id="go">ننتقل إلى التسميع</button></div></div>`;
  bindShell();
  $('#go').onclick = chooseSegment;
}

function testFeedback(t, passed, r) {
  return new Promise((resolve) => {
    const M = S.M;
    const a = M.ayahs[t.ayah - 1];
    const similar = t.group?.filter((id) => id !== t.ayah) || [];
    const d = dialog({
      title: passed ? '✓ أحسنت' : '✗ تحتاج مراجعة',
      body: `<p class="muted small">${esc(M.ref(t.ayah))}</p>
        <div class="q" style="line-height:2.1">${a.words.map((w, i) => (t.kind === 'weak' && i === t.word ? `<b style="color:${passed ? 'var(--primary-ink)' : 'var(--danger)'}">${esc(w)}</b>` : esc(w))).join(' ')}</div>
        ${similar.length ? `<p class="small" style="margin-top:.8rem"><b>المواضع المتشابهة:</b></p>${similar
          .slice(0, 4)
          .map((id) => `<div class="small"><span class="muted">${esc(M.ref(id))}:</span> <span class="q">${esc(M.ayahs[id - 1].words.slice(0, 7).join(' '))} …</span></div>`)
          .join('')}` : ''}`,
      ok: 'التالي',
      cancel: '',
      onOk: () => {},
    });
    $('#dlg-cancel').hidden = true;
    d.addEventListener('close', () => {
      $('#dlg-cancel').hidden = false;
      resolve();
    }, { once: true });
  });
}

// اختيار المقطع: سورة، حزب، ربع، جزء، صفحة
function chooseSegment() {
  if (S.closed) return roomClosed();
  const M = S.M;
  const last = S.me.last_main || null;
  const cont = last && last.to_ayah < M.ayahs.length ? last.to_ayah + 1 : null;
  const opt = (n, label) => `<option value="${n}">${label}</option>`;
  $('#app').innerHTML = `${studentShell('home')}<div class="wrap">
    ${S.tests?.length && !S.testsDone ? `<div class="card" style="display:flex;align-items:center;gap:.9rem">
      <span class="lead" style="width:46px;height:46px;border-radius:14px;background:var(--gold-soft);color:var(--gold);display:grid;place-items:center;flex:none">${ic('target', 22)}</span>
      <div style="flex:1"><b>اختبار قبلي (اختياري)</b><div class="muted small">${S.tests.filter((t) => t.kind === 'weak').length ? `${S.tests.filter((t) => t.kind === 'weak').length} من أخطائك السابقة، ` : ''}والمتشابهات وأسئلة من محفوظك</div></div>
      <button class="btn ghost small" id="do-tests">ابدأ</button></div>` : ''}
    <div class="card">
      <h2>ماذا ستسمّع؟</h2>
      ${cont ? `<button class="btn ghost block" id="cont" style="margin-bottom:.8rem">${ic('back', 18)} أكمل من حيث توقفت: ${esc(M.ref(cont))}</button>` : ''}
      <div class="seg" id="seg">${[['sura', 'سورة'], ['hizb', 'حزب'], ['quarter', 'ربع'], ['juz', 'جزء'], ['page', 'صفحة']].map(([k, l], i) => `<button type="button" data-k="${k}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div>
      <div id="pick"></div>
      <label class="check" style="margin-top:1rem" id="hidebox"><span class="box">${ic('check', 18)}</span><span>إخفاء الآيات (تظهر الكلمات عند قراءتها)</span></label>
      <button class="btn accent block" id="start" style="margin-top:1rem">${ic('mic', 22)} ابدأ التسميع</button>
      <button class="btn ghost block" id="leave" style="margin-top:.6rem">إنهاء الحصة والخروج من الغرفة</button>
    </div></div>`;
  bindShell();
  let kind = 'sura';
  let hide = true;
  const render = () => {
    const p = $('#pick');
    if (kind === 'sura') {
      p.innerHTML = `<label>السورة</label><select id="v">${M.suras.map((s) => opt(s.n, `${s.n}. ${esc(s.name)} (${s.count})`)).join('')}</select>
        <div class="grid2"><div><label>من الآية</label><input id="f" type="number" min="1" value="1" inputmode="numeric"></div><div><label>إلى الآية</label><input id="t" type="number" min="1" inputmode="numeric"></div></div>`;
      const sync = () => {
        const s = M.suras[Number($('#v').value) - 1];
        $('#t').max = $('#f').max = s.count;
        $('#t').value = s.count;
      };
      $('#v').onchange = sync;
      sync();
    } else if (kind === 'hizb') p.innerHTML = `<label>الحزب</label><select id="v">${[...Array(60)].map((_, i) => opt(i + 1, `الحزب ${i + 1} — ${esc(M.ref(M.range.hizb(i + 1)[0]))}`)).join('')}</select>`;
    else if (kind === 'quarter') p.innerHTML = `<label>الربع</label><select id="v">${M.quarters.map((id, q) => opt(q, `${M.hizbLabel(q)} — ${esc(M.ref(id))}`)).join('')}</select>`;
    else if (kind === 'juz') p.innerHTML = `<label>الجزء</label><select id="v">${[...Array(30)].map((_, i) => opt(i + 1, `الجزء ${i + 1} — ${esc(M.ref(M.range.juz(i + 1)[0]))}`)).join('')}</select>`;
    else p.innerHTML = `<label>الصفحة (1–604)</label><div class="grid2"><input id="v" type="number" min="1" max="604" value="1" inputmode="numeric"><input id="t" type="number" min="1" max="604" placeholder="إلى صفحة (اختياري)" inputmode="numeric"></div>`;
  };
  $$('#seg button').forEach((b) => (b.onclick = () => {
    $$('#seg button').forEach((x) => x.classList.toggle('on', x === b));
    kind = b.dataset.k;
    render();
  }));
  render();
  $('#hidebox').classList.add('on');
  $('#hidebox').onclick = () => {
    hide = !hide;
    $('#hidebox').classList.toggle('on', hide);
    $('#hidebox .box').innerHTML = hide ? ic('check', 18) : '';
  };
  const go = (from, to, label) => mainRecitation(from, to, label, hide);
  $('#cont')?.addEventListener('click', () => {
    const a = M.ayahs[cont - 1];
    go(cont, Math.min(M.suras[a.sura - 1].end, cont + 19), null);
  });
  $('#start').onclick = () => {
    const v = Number($('#v').value);
    let from;
    let to;
    let label = null;
    if (kind === 'sura') {
      const s = M.suras[v - 1];
      const f = Math.min(Math.max(Number($('#f').value) || 1, 1), s.count);
      const t = Math.min(Math.max(Number($('#t').value) || s.count, f), s.count);
      [from, to] = [s.start + f - 1, s.start + t - 1];
      label = `سورة ${s.name}${f > 1 || t < s.count ? ` (${f}–${t})` : ''}`;
    } else if (kind === 'page') {
      const p1 = Math.min(Math.max(v || 1, 1), 604);
      const p2 = Math.min(Math.max(Number($('#t').value) || p1, p1), 604);
      [from, to] = [M.range.page(p1)[0], M.range.page(p2)[1]];
      label = `الصفحة ${p1}${p2 > p1 ? `–${p2}` : ''}`;
    } else {
      [from, to] = M.range[kind](v);
      label = kind === 'quarter' ? M.hizbLabel(v) : kind === 'hizb' ? `الحزب ${v}` : `الجزء ${v}`;
    }
    go(from, to, label);
  };
  $('#leave').onclick = leaveRoom;
  $('#do-tests')?.addEventListener('click', () => testsIntro(S.tests));
}

async function leaveRoom() {
  clearInterval(S.roomTimer);
  await api('POST', '/api/tasmee/me/leave').catch(() => {});
  toast('بارك الله فيك. انتهت حصتك.');
  location.hash = '#/';
}
function roomClosed() {
  clearInterval(S.roomTimer);
  $('#app').innerHTML = `${studentShell('home')}<div class="wrap"><div class="card closed-room"><span class="lock">${ic('lock', 24)}</span><div><b>أغلق المشرف الغرفة</b><p class="muted" style="margin:0">انتهى وقت حصتك. حُفظ كل ما سمّعته.</p></div></div><a class="btn ghost" href="#/">لوحتي</a></div>`;
  bindShell();
}

// المقاطع الطويلة تُقسَّم: الحزب أو الجزء كاملًا في نفس الشاشة، والحفظ في النهاية
async function mainRecitation(from, to, label, hide) {
  const r = await recite({ from, to, title: label || S.M.ref(from), subtitle: label ? S.M.ref(from) : `إلى ${S.M.ref(to)}`, hide, record: S.me.save_audio });
  if (!r) return chooseSegment();
  const M = S.M;
  const res = r.result;
  // آخر آية قرأها فعلًا
  const lastRead = Math.max(from, ...r.words.filter((w, i) => r.state[i]).map((w) => w.ayah));
  let saved = null;
  if (res.words_total > 0) {
    try {
      saved = await api('POST', '/api/tasmee/me/recitations', {
        kind: 'main', from_ayah: from, to_ayah: lastRead, label: label && lastRead === to ? label : null,
        duration_s: Math.round(r.seconds), ayahs_read: res.ayahs_read, words_total: res.words_total,
        repeats: res.repeats, repeat_map: res.repeat_map, mistakes: res.mistakes, audio: r.audio || undefined, transcript: r.transcript,
      });
      S.me.last_main = { to_ayah: lastRead };
    } catch (e) {
      toast(e.message, 5000);
    }
  }
  if (S.closed) return roomClosed();
  const real = res.mistakes.filter((m) => m.kind !== 'uncertain');
  const unsure = res.mistakes.filter((m) => m.kind === 'uncertain');
  $('#app').innerHTML = `${studentShell('home')}<div class="wrap">
    <div class="card test-card"><div class="hero-ic">${ic(!real.length ? 'star' : real.length <= 2 ? 'check' : 'flame')}</div>
      <h2>${esc(label || M.ref(from))}</h2>
      <div class="grid4" style="margin:1rem 0">
        <div class="stat plain"><div class="v num">${res.ayahs_read}</div><div class="l">آية</div></div>
        <div class="stat plain"><div class="v num" style="color:${real.length ? 'var(--danger)' : 'var(--primary-ink)'}">${real.length}</div><div class="l">خطأ</div></div>
        <div class="stat plain"><div class="v num">${saved?.score ?? (res.words_total ? Math.max(0, Math.round(100 * (1 - real.length / res.words_total))) : '—')}%</div><div class="l">الإتقان</div></div>
        <div class="stat plain"><div class="v num">${res.repeats}</div><div class="l">إعادة</div></div>
      </div>
      <p class="muted small">المدة ${fmtDuration(r.seconds)}</p>
    </div>
    ${real.length ? `<div class="card"><h3>الأخطاء والتصحيح</h3><div class="list">${real.map((m) => `<div class="it"><span class="pill red">${esc(KIND_AR[m.kind])}</span><div class="grow"><span class="muted small">${esc(M.ref(m.ayah))}</span>
      <div><span class="q" style="color:var(--primary-ink)">${esc(m.expected || '')}</span>${m.heard && m.kind === 'wrong' ? ` <span class="muted small">— سُمع: ${esc(m.heard)}</span>` : ''}</div></div></div>`).join('')}</div>
      <p class="muted small">هذه المواضع حُفظت في ذاكرتك، وسيختبرك المسمّع فيها في الحصة القادمة.</p></div>` : ''}
    ${unsure.length ? `<div class="card" style="border-color:var(--warn)"><h3>مواضع للتأكّد (لم تُحسب عليك)</h3>
      <p class="muted small">لم يجزم المسمّع فيها: راجع الكلمة الصحيحة، والمشرف يحكم فيها.</p>
      <div class="list">${unsure.map((m) => `<div class="it"><span class="pill warn">للتأكّد</span><div class="grow"><span class="muted small">${esc(M.ref(m.ayah))}</span>
      <div><span class="q" style="color:var(--primary-ink)">${esc(m.expected || '')}</span>${m.heard ? ` <span class="muted small">— ${esc(m.heard)}</span>` : ''}</div></div></div>`).join('')}</div></div>` : ''}
    ${real.length ? `<button class="btn accent block" id="fix-now" style="margin-bottom:.6rem">${ic('target', 20)} أعد الآيات التي أخطأت فيها الآن</button>` : ''}
    <button class="btn ${real.length ? 'ghost' : 'accent'} block" id="again">مقطع جديد</button>
    <button class="btn ghost block" id="leave" style="margin-top:.6rem">إنهاء الحصة</button></div>`;
  bindShell();
  $('#again').onclick = chooseSegment;
  // 🔁 تصحيح فوري: يعيد مواضع خطئه الآن (تُحتسب إعادة اختبار في ذاكرته)، ثم يرجع إلى اختيار المقطع
  $('#fix-now')?.addEventListener('click', () => {
    const seen = new Set();
    const tests = [];
    for (const m of real) {
      const k = `${m.ayah}:${m.word}`;
      if (seen.has(k)) continue;
      seen.add(k);
      tests.push({ kind: 'weak', ayah: m.ayah, word: m.word, expected: m.expected, count: 1 });
    }
    runTests(tests.slice(0, 10));
  });
  $('#leave').onclick = leaveRoom;
}

// ---------- شاشة التسميع على المصحف ----------
// ترجع { result, raw, state, words, seconds, reached, done, gaveUp, audio } أو null إن خرج دون قراءة
function recite({ from, to, startWord = 0, title, subtitle, prompt, cue, hide = true, test = false, stopWhen = null, record = false }) {
  return new Promise((resolve) => {
    const M = S.M;
    const sess = Quran.createSession(M, from, to, { startWord });
    // محرّك الاستماع: Whisper (إن اختاره المشرف، أو إن لم يدعم المتصفح خدمة الصوت) أو خدمة المتصفح
    const cloud = S.me.ai && CloudListener.supported() && (S.me.asr === 'cloud' || !Listener.supported());
    const manual = !cloud && !Listener.supported();
    let hidden = hide;
    let started = null;
    let elapsed = 0;
    let tick = null;
    let finished = false;
    let gaveUp = false;
    let listener = null;
    let recorder = null;
    const log = [];
    const room = document.createElement('div');
    room.className = 'room';
    room.innerHTML = `
      <div class="room-head">
        <button class="icon-btn" id="r-back" title="رجوع" aria-label="رجوع">${ic('back', 20)}</button>
        <div class="info"><b id="r-sura">${esc(title || '')}</b><small id="r-where">${esc(subtitle || '')}</small></div>
        <span class="rec-time" id="r-time" hidden><i></i><span>00:00</span></span>
        <button class="icon-btn" id="r-eye" title="إظهار/إخفاء الآيات" aria-label="إظهار/إخفاء الآيات">${ic(hidden ? 'eyeOff' : 'eye', 20)}</button>
      </div>
      <div class="mushaf"><div id="r-text" class="${hidden ? 'hide-text' : ''}">${mushafPagesHtml(M, from, to)}</div></div>
      <div class="dock">
        <div class="alert-bar" id="r-alert" hidden></div>
        ${prompt ? `<div class="cue-strip"><b>${esc(prompt)}</b>${cue ? `<span class="q">${esc(cue)}</span>` : ''}</div>` : ''}
        <div class="interim" id="r-interim">${manual ? 'متصفحك لا يدعم الاستماع الآلي: وضع التسميع الذاتي (اضغط ✓ لكل كلمة قرأتها، ✗ إن أخطأت)' : 'اضغط على الميكروفون وابدأ القراءة'}</div>
        <div class="dock-in">
          <div class="tools">
            <button class="chip-btn" id="r-err">${ic('alert', 19)} الأخطاء <span class="cnt" id="r-cnt" hidden>0</span></button>
            <button class="chip-btn round" id="r-hint" title="لم أتذكّر: أظهر الكلمة" aria-label="أظهر الكلمة">${ic('bulb', 21)}</button>
            ${manual ? `<button class="chip-btn round" id="r-ok" title="قرأتها صحيحة">${ic('check', 21)}</button><button class="chip-btn round" id="r-bad" title="أخطأت">${ic('x', 21)}</button>` : ''}
            ${test ? '<button class="chip-btn" id="r-giveup">لا أعرف</button><button class="chip-btn" id="r-skipall">تخطَّ الاختبار</button>' : ''}
            <button class="chip-btn" id="r-finish" hidden>${ic('check', 19)} إنهاء</button>
          </div>
          <button class="fab" id="r-mic" aria-label="ابدأ">${ic('mic', 36)}</button>
        </div>
      </div>`;
    document.body.appendChild(room);
    document.body.style.overflow = 'hidden';
    const spans = $$('.w[data-i]', room);
    // الصفحات: تتبع موضع القراءة وحدها، ويمكن للطالب أن يقلّبها (فتتوقّف المتابعة حتى يواصل القراءة)
    let follow = true;
    const pg = pager($('#r-text', room), {
      onChange: (p, manual) => {
        const el = $(`.mpage[data-page="${p}"]`, room);
        $('#r-sura', room).textContent = `سورة ${el.dataset.sura}`;
        $('#r-where', room).textContent = `صفحة ${Quran.arNum(p)} · الجزء ${Quran.arNum(el.dataset.juz)} · ${M.hizbLabel(Number(el.dataset.q))}`;
        if (manual) follow = false;
      },
    });
    // صفحة الكلمة (الآية التي تبدأ في صفحة وتنتهي في الموالية: حرف السطر كبير)
    const pageOfWord = (i) => {
      const w = sess.words[Math.min(i, sess.words.length - 1)];
      const a = M.ayahs[w.ayah - 1];
      const ch = a.lines?.[w.index];
      return ch && ch >= 'A' && ch <= 'Z' ? a.page + 1 : a.page;
    };
    pg.showPage(pageOfWord(startWord));
    // كلمات كل آية (لتظليل الآية الحالية)
    const ayEls = new Map();
    for (const el of $$('.w[data-i], .mk', room)) {
      const id = Number(el.dataset.ayah);
      if (!ayEls.has(id)) ayEls.set(id, []);
      ayEls.get(id).push(el);
    }
    // الكلمات قبل موضع البداية (اختبار خطأ سابق) تظهر خافتة
    for (let i = 0; i < startWord; i++) spans[i]?.classList.add('prev');

    let snap = sess.snapshot();
    let lastErrCount = 0;
    const paint = (previewPos = null) => {
      snap = sess.snapshot();
      snap.state.forEach((st, i) => {
        const el = spans[i];
        if (!el || i < startWord) return;
        el.classList.toggle('ok', st === 'ok' || (previewPos !== null && i < previewPos && !st));
        el.classList.toggle('bad', st === 'wrong' || st === 'skip' || st === 'order');
        el.classList.toggle('corr', st === 'corrected');
        el.classList.toggle('rev', st === 'revealed');
        el.classList.toggle('next', i === snap.pos);
      });
      const unsure = new Set(sess.mistakes.filter((m) => m.kind === 'uncertain').map((m) => m.i));
      spans.forEach((el, i) => el.classList.toggle('unsure', unsure.has(i)));
      const cur = sess.words[Math.min(snap.pos, sess.words.length - 1)]?.ayah;
      ayEls.forEach((els, id) => els.forEach((el) => el.classList.toggle('cur', id === cur && started !== null)));
      // خطأ جديد: اهتزاز خفيف (الهاتف) — التصحيح يظهر في موضعه من الصفحة
      const nReal = sess.mistakes.filter((m) => m.kind !== 'uncertain').length;
      if (nReal > lastErrCount) navigator.vibrate?.(120);
      lastErrCount = nReal;
      const n = sess.mistakes.filter((m) => m.kind !== 'uncertain').length;
      $('#r-cnt', room).textContent = n;
      $('#r-cnt', room).hidden = !n;
      // تنبيه الخطأ: الكلمة الصحيحة وفرصة لإعادة القراءة
      const al = $('#r-alert', room);
      if (snap.awaiting) {
        const w = sess.words[snap.awaiting.at];
        al.hidden = false;
        al.className = 'alert-bar';
        al.innerHTML = `<div class="row between"><b style="display:flex;align-items:center;gap:.35rem;color:var(--danger)">${ic('alert', 19)} ${snap.awaiting.kind === 'skip' ? 'أسقطت كلمة' : snap.awaiting.kind === 'order' ? 'تقديم وتأخير' : 'خطأ'}</b><span class="muted small">${esc(M.ref(w.ayah))}</span></div>
          <div>الصواب: <span class="right">${esc(snap.awaiting.kind === 'skip' ? sess.words.slice(snap.awaiting.at, (snap.awaiting.end ?? snap.awaiting.at) + 1).map((x) => x.text).join(' ') : w.text)}</span></div>
          <div class="row" style="margin-top:.4rem"><span class="muted small" style="flex:1">${snap.awaiting.kind === 'skip' ? 'تابع القراءة، أو أعد الآية.' : 'أعد القراءة من هذه الكلمة.'}</span>
          <button class="btn ghost small" id="r-cont">متابعة</button><button class="btn ghost small" id="r-disp">قرأتها صحيحة</button></div>`;
        $('#r-cont', room).onclick = () => (sess.skipAhead(), paint());
        $('#r-disp', room).onclick = () => (sess.dispute(), toast('أُحيل الموضع إلى المشرف للمراجعة'), paint());
      } else al.hidden = true;
      // انتهت الصفحة: تنقلب إلى التالية وحدها
      if (follow && snap.pos < sess.words.length) {
        const p = pageOfWord(snap.pos);
        if (p !== pg.pageOf(pg.index)) pg.showPage(p);
      }
      $('#r-finish', room).hidden = !snap.state.some(Boolean);
      if (started !== null && (snap.done || (stopWhen && stopWhen(snap)))) setTimeout(() => finish(), snap.done ? 900 : 600);
    };

    const startTimer = () => {
      started = Date.now();
      $('#r-time', room).hidden = false;
      tick = setInterval(() => ($('#r-time span', room).textContent = clock(elapsed + (Date.now() - started) / 1000)), 500);
    };
    const begin = async () => {
      if (started !== null) return pause();
      if (!manual) {
        if (!log.length) log.push({ s: 0, t: `[المحرّك: ${cloud ? 'Whisper (Cloudflare)' : 'خدمة المتصفح'}]`, a: [] });
        listener = new (cloud ? CloudListener : Listener)({
          onFinal: (t, alts, raw) => {
            // «ما سمعه النظام»: يُحفظ مع المقطع ليراجعه المشرف (ولتحسين المسمّع)
            if (log.length < 400) log.push({ s: Math.round((Date.now() - (started || Date.now())) / 100) / 10 + elapsed, t: raw || t, a: alts.slice(0, 4) });
            sess.feed(t, alts);
            follow = true; // واصل القراءة: الصفحة تعود إلى موضعه
            paint();
          },
          onInterim: (t) => {
            if (cloud) return ($('#r-interim', room).textContent = t ? 'أحلّل قراءتك…' : 'أستمع إليك… اقرأ بصوت واضح');
            paint(t ? sess.preview(t) : null);
          },
          onError: (m) => {
            toast(m, 5000);
            pause();
          },
        });
        try {
          listener.start();
        } catch (e) {
          toast(e.message);
          return;
        }
      }
      if (record && !recorder) {
        recorder = new Recorder();
        recorder.start();
      }
      startTimer();
      $('#r-mic', room).classList.add('live');
      $('#r-mic', room).innerHTML = '<span class="sq"></span>';
      $('#r-interim', room).textContent = manual ? 'اقرأ ثم اضغط ✓ أو ✗' : 'أستمع إليك… اقرأ بصوت واضح';
      paint();
    };
    const pause = () => {
      listener?.stop();
      if (started !== null) elapsed += (Date.now() - started) / 1000;
      started = null;
      clearInterval(tick);
      $('#r-mic', room).classList.remove('live');
      $('#r-mic', room).innerHTML = ic('mic', 36);
      $('#r-interim', room).textContent = 'متوقّف — اضغط للمتابعة، أو «إنهاء»';
      $('#r-finish', room).hidden = false;
    };
    const finish = async () => {
      if (finished) return;
      finished = true;
      // Whisper: ننتظر نصّ آخر قطعة قبل حساب النتيجة
      if (listener?.flush) {
        $('#r-interim', room).textContent = 'أحلّل آخر ما قرأت…';
        await listener.flush();
      } else listener?.stop();
      if (started !== null) elapsed += (Date.now() - started) / 1000;
      clearInterval(tick);
      const audio = recorder ? await recorder.stop() : null;
      room.remove();
      document.body.style.overflow = '';
      S.onClosed = null;
      sess.finish();
      const s = sess.snapshot();
      if (!s.state.some(Boolean) && !gaveUp) return resolve(null);
      resolve({ transcript: log, result: sess.result(), raw: sess.mistakes, state: s.state, words: sess.words, seconds: elapsed, reached: s.pos, done: s.done, gaveUp, audio });
    };
    S.onClosed = () => {
      toast('أغلق المشرف الغرفة', 4000);
      finish();
    };

    $('#r-mic', room).onclick = begin;
    $('#r-finish', room).onclick = finish;
    $('#r-back', room).onclick = async () => {
      if (sess.snapshot().state.some(Boolean)) {
        if (await confirmBox('إنهاء المقطع؟', 'سيُحفظ ما قرأته إلى الآن.', 'إنهاء')) finish();
      } else finish();
    };
    $('#r-eye', room).onclick = () => {
      hidden = !hidden;
      $('#r-text', room).classList.toggle('hide-text', hidden);
      $('#r-eye', room).innerHTML = ic(hidden ? 'eyeOff' : 'eye', 20);
      toast(hidden ? 'الآيات مخفية' : 'الآيات ظاهرة');
    };
    $('#r-hint', room).onclick = () => {
      if (started === null) return toast('ابدأ القراءة أولًا');
      sess.reveal();
      toast('أُظهرت الكلمة وسُجّلت خطأً');
      paint();
    };
    $('#r-err', room).onclick = () => {
      const list = sess.mistakes;
      dialog({
        title: `الأخطاء (${list.filter((m) => m.kind !== 'uncertain').length})`,
        body: list.length ? `<div class="list">${list.map((m) => `<div class="it"><span class="pill ${m.kind === 'uncertain' ? 'warn' : 'red'}">${esc(KIND_AR[m.kind])}</span><div class="grow"><span class="muted small">${esc(M.ref(m.ayah))}</span> <span class="q">${esc(m.expected || '')}</span></div></div>`).join('')}</div>` : '<p class="muted">لا أخطاء إلى الآن. واصل!</p>',
        ok: 'حسنًا',
        cancel: 'إغلاق',
      });
    };
    // تخطّي ما بقي من الاختبار: يُحفظ ما أُجيب عنه، والطالب ينتقل إلى التسميع
    $('#r-skipall', room)?.addEventListener('click', () => {
      S.skipTests = true;
      finish();
    });
    $('#r-giveup', room)?.addEventListener('click', () => {
      gaveUp = true;
      finish();
    });
    if (manual) {
      $('#r-ok', room).onclick = () => {
        if (started === null) begin();
        sess.confirm();
        paint();
      };
      $('#r-bad', room).onclick = () => {
        if (started === null) begin();
        sess.reveal();
        paint();
      };
    }
    paint();
  });
}

window.addEventListener('DOMContentLoaded', boot);
