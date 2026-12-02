// 📖 المسمّع الذكي — لوحة المشرف (المشرف العام يدير أيضًا حسابات المشرفين والإعدادات)
const Supervisor = (() => {
  const st = { who: null, M: null, timer: null, students: null };
  const STATUS = {
    scheduled: ['يُفتح آليًا في موعده', 'gray'],
    open: ['● الغرفة مفتوحة', ''],
    done: ['انتهت', ''],
    absent: ['غياب', 'red'],
    cancelled: ['ملغى', 'warn'],
  };
  const statusPill = (a) => {
    const [l, c] = STATUS[a.status] || [a.status, 'gray'];
    return `<span class="pill ${c}">${l}${a.status === 'cancelled' && a.cancelled_late ? ' (متأخر)' : ''}</span>`;
  };
  const localInput = (d) => {
    const x = new Date(d);
    x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
    return x.toISOString().slice(0, 16);
  };
  const dayStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  async function start(who) {
    st.who = who;
    $('#app').className = 'sup-layout';
    window.onhashchange = route;
    loadMushaf().then((M) => (st.M = M)).catch(() => {});
    await route();
  }

  function shell(active, unseen = 0) {
    const tabs = [
      ['dash', '#/s', 'اللوحة', 'home'],
      ['students', '#/s/students', 'الطلبة', 'users'],
      ['appointments', '#/s/appointments', 'المواعيد', 'calendar'],
      ['ranking', '#/s/ranking', 'الترتيب والأوسمة', 'trophy'],
      ['reports', '#/s/reports', 'التقارير', 'file'],
      ['notices', '#/s/notices', 'التنبيهات', 'bell'],
      ['settings', '#/s/settings', 'الإعدادات', 'settings'],
    ];
    // على الحاسوب: قائمة جانبية؛ على الهاتف: شريط علوي وتبويبات
    return `<aside class="side">
        <div class="brand">${logoMark}<div>المسمّع الذكي<small>لوحة المشرف</small></div></div>
        ${tabs.map(([k, h, l, i]) => `<a href="${h}" class="${k === active ? 'on' : ''}">${ic(i, 20)}<span>${l}</span>${k === 'notices' && unseen ? `<span class="badge-n">${unseen}</span>` : ''}</a>`).join('')}
        <div class="foot"><a href="#" class="sup-out-link">${ic('logout', 20)}<span>خروج</span></a></div>
      </aside>
      <header class="top"><div class="top-in">
        ${logoMark}
        <div class="title">${esc(TITLES[active] || 'لوحة المشرف')}<small>${esc(st.who.name)} · رواية قالون عن نافع</small></div>
        <a class="icon-btn" href="#/s/notices" title="التنبيهات" aria-label="التنبيهات">${ic('bell', 20)}${unseen ? `<span class="dot">${unseen}</span>` : ''}</a>
        <button class="icon-btn" id="sup-out" title="خروج" aria-label="خروج">${ic('logout', 20)}</button>
      </div>
      <nav class="tabs">${tabs.filter(([k]) => k !== 'notices').map(([k, h, l, i]) => `<a href="${h}" class="${k === active ? 'on' : ''}">${ic(i, 18)}${l}</a>`).join('')}</nav></header>`;
  }
  const TITLES = { dash: 'لوحة اليوم', students: 'الطلبة', appointments: 'المواعيد', ranking: 'الترتيب والأوسمة', reports: 'التقارير', notices: 'التنبيهات', settings: 'الإعدادات' };

  async function route() {
    clearInterval(st.timer);
    const h = location.hash || '#/s';
    const app = $('#app');
    try {
      let m;
      if ((m = h.match(/^#\/s\/student\/(\d+)$/))) return await studentPage(Number(m[1]));
      if (h === '#/s/students') return await studentsPage();
      if (h === '#/s/appointments') return await appointmentsPage();
      if (h === '#/s/ranking') return await rankingPage();
      if (h === '#/s/reports') return await reportsPage();
      if (h === '#/s/notices') return await noticesPage();
      if (h === '#/s/settings') return await settingsPage();
      await dashboard();
    } catch (e) {
      app.innerHTML = `${shell('')}<div class="wrap wide"><div class="card err">${esc(e.message)}</div></div>`;
    }
  }

  async function studentsList(force = false) {
    if (!st.students || force) st.students = (await api('GET', '/api/tasmee/students')).students;
    return st.students;
  }

  // ---------- اللوحة: مواعيد اليوم، فتح الغرف وغلقها، من دخل ومن لم يدخل ----------
  async function dashboard() {
    const d = await api('GET', `/api/tasmee/overview?day_start=${encodeURIComponent(dayStart().toISOString())}`);
    const t = d.totals;
    const now = Date.now();
    const row = (a) => {
      const inRoom = a.status === 'open' && a.entered_at && !a.left_at;
      const late = a.status === 'scheduled' && new Date(a.starts_at).getTime() < now;
      return `<div class="it">
        <div class="grow"><b><a href="#/s/student/${a.student_id}">${esc(a.full_name)}</a></b>
          <span class="muted small">${fmtTime(a.starts_at)} · ${a.duration_min} د ${a.entered_at ? `· دخل ${fmtTime(a.entered_at)}${a.left_at ? ` · خرج ${fmtTime(a.left_at)}` : ''}` : ''}${a.recitations ? ` · ${a.recitations} مقطع` : ''}${a.last_activity ? ` · آخر نشاط ${fmtTime(a.last_activity)}` : ''}</span>
          ${a.cancel_reason ? `<div class="small" style="color:var(--warn)">سبب الإلغاء: ${esc(a.cancel_reason)}</div>` : ''}</div>
        ${inRoom ? `<span class="pill">${ic('mic', 14)} في الغرفة</span>` : a.status === 'open' ? '<span class="pill warn">لم يدخل بعد</span>' : late ? '<span class="pill warn">⏰ حان الموعد</span>' : statusPill(a)}
        ${apptActions(a)}</div>`;
    };
    $('#app').innerHTML = `${shell('dash', t.unseen)}
    <div class="wrap wide">
      <div class="grid4" style="margin-top:1rem">
        <div class="stat"><span class="ic">${ic('users')}</span><div><div class="l">الطلبة</div><div class="v num">${t.students}</div></div></div>
        <div class="stat"><span class="ic">${ic('mic')}</span><div><div class="l">آيات هذا الأسبوع</div><div class="v num">${t.ayahs_week}</div></div></div>
        <div class="stat"><span class="ic gold">${ic('clock')}</span><div><div class="l">وقت التسميع (7 أيام)</div><div class="v num">${fmtDuration(t.seconds_week)}</div></div></div>
        <div class="stat"><span class="ic red">${ic('x')}</span><div><div class="l">غيابات (7 أيام)</div><div class="v num">${t.absent_week}</div></div></div>
      </div>
      <div class="section-title"><h2>مواعيد اليوم</h2><a href="#/s/appointments">+ موعد</a></div>
      <div class="card"><div class="list">${d.today.map(row).join('') || '<p class="muted">لا مواعيد اليوم.</p>'}</div>
        ${d.today.length ? `<p class="muted small">دخلوا: <b>${d.today.filter((a) => a.entered_at).map((a) => esc(a.full_name)).join('، ') || '—'}</b> · لم يدخلوا: <b>${d.today.filter((a) => !a.entered_at && a.status !== 'cancelled').map((a) => esc(a.full_name)).join('، ') || '—'}</b></p>` : ''}</div>
      <div class="grid2 stack-sm">
        <div class="card" style="margin:0"><h3>أكثر المواضع خطأً عند الطلبة</h3><div class="list">${d.top.map((x) => `<div class="it"><div class="grow"><span class="q">${esc(x.expected || '')}</span> <span class="muted small">${esc(x.ref)}</span></div><span class="pill red">${x.count}×</span><span class="pill gray">${x.students} طالب</span></div>`).join('') || '<p class="muted">لا شيء بعد.</p>'}</div></div>
        <div class="card" style="margin:0"><h3>أنواع الأخطاء (30 يومًا)</h3><div class="list">${d.kinds.map((k) => `<div class="it"><div class="grow">${esc(KIND_AR[k.kind] || k.kind)}</div><b class="num">${k.n}</b></div>`).join('') || '<p class="muted">—</p>'}</div>
          ${d.review.length ? `<h3 style="margin-top:1rem">مواضع لم يجزم بها النظام (${t.to_review})</h3><div class="list">${d.review.map((r) => `<div class="it"><div class="grow"><a href="#/s/student/${r.student_id}">${esc(r.full_name)}</a> <span class="muted small">${esc(r.label)} · ${fmtDate(r.started_at)}</span></div></div>`).join('')}</div>` : ''}</div>
      </div>
    </div>`;
    bindAppt(dashboard);
    // تحديث آلي: من دخل الغرفة، آخر نشاط
    st.timer = setInterval(() => !$('#dlg').open && dashboard().catch(() => {}), 20000);
  }

  const apptActions = (a) => {
    const b = [];
    if (a.status === 'scheduled') {
      b.push(`<button class="btn ghost small" data-ap="open" data-id="${a.id}" title="الغرفة تُفتح وحدها في الموعد؛ هذا للفتح قبله">افتح الآن</button>`);
      b.push(`<button class="btn ghost small" data-ap="absent" data-id="${a.id}">غياب</button>`);
      b.push(`<button class="btn ghost small" data-ap="cancel" data-id="${a.id}">إلغاء</button>`);
    } else if (a.status === 'open') b.push(`<button class="btn danger small" data-ap="close" data-id="${a.id}" data-name="${esc(a.full_name)}">غلق الغرفة</button>`);
    else if (a.status === 'done') b.push(`<button class="btn ghost small" data-ap="open" data-id="${a.id}" title="فتح الغرفة من جديد">↺</button>`);
    else b.push(`<button class="btn ghost small" data-ap="reopen" data-id="${a.id}" title="إرجاعه مبرمجًا">↺</button>`);
    return `<span class="row" style="gap:.3rem">${b.join('')}</span>`;
  };
  function bindAppt(refresh) {
    $$('[data-ap]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const action = btn.dataset.ap;
        const send = async (body = {}) => {
          await api('PATCH', `/api/tasmee/appointments/${id}`, { action, ...body });
          refresh();
        };
        if (action === 'close') {
          dialog({
            title: `غلق الغرفة — ${btn.dataset.name}`,
            body: `<label>الواجب المطلوب للحصة القادمة</label><textarea name="homework" rows="2" placeholder="مثال: حفظ الربع الموالي ومراجعة سورة الملك"></textarea>
              <label>ملاحظة المشرف (اختياري)</label><textarea name="note" rows="2"></textarea>`,
            ok: 'غلق الغرفة',
            danger: true,
            onOk: (f) => send({ homework: f.homework.value, note: f.note.value }),
          });
        } else if (action === 'cancel') {
          dialog({
            title: 'إلغاء الموعد',
            body: `<label>السبب</label><textarea name="reason" rows="2" required></textarea>
              <label class="check" style="margin-top:.6rem;color:var(--text)"><input type="checkbox" name="late" style="width:auto"> احتسابه «إلغاء متأخر» (طلب الطالب الإلغاء قبل أقل من 24 ساعة)</label>`,
            ok: 'إلغاء الموعد',
            danger: true,
            onOk: (f) => send({ reason: f.reason.value, count_late: f.late.checked }),
          });
        } else {
          try {
            await send();
            toast(action === 'open' ? 'فُتحت الغرفة الآن (وتبقى مفتوحة حتى تغلقها)' : 'تمّ');
          } catch (e) {
            toast(e.message);
          }
        }
      })
    );
  }

  // ---------- الطلبة ----------
  async function studentsPage() {
    const list = await studentsList(true);
    $('#app').innerHTML = `${shell('students')}
    <div class="wrap wide">
      <div class="section-title"><h2>الطلبة (${list.length})</h2><button class="btn accent" id="add">+ طالب جديد</button></div>
      <p class="muted small">لا يدخل الغرفة إلا طالب مسجّل هنا، بحسابه، وفي موعده: الغرفة تُفتح وحدها قبل الموعد بخمس دقائق وتُغلق بانتهاء مدّته.</p>
      <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>الطالب</th><th>اسم المستخدم</th><th>المحفوظ</th><th>الحصص</th><th>أخطاء للمراجعة</th><th>الموعد القادم</th><th>آخر دخول</th><th></th></tr></thead><tbody>
      ${list.map((s) => `<tr style="${s.active ? '' : 'opacity:.5'}"><td><a href="#/s/student/${s.id}"><b>${esc(s.full_name)}</b></a>${s.badges ? ` <span title="أوسمة">🏅${s.badges}</span>` : ''}${s.active ? '' : ' <span class="pill gray">موقوف</span>'}</td>
        <td dir="ltr" style="text-align:end">${esc(s.username)}</td><td>${pct(s.memorized_ayahs, 6214)}%</td><td>${s.recitations}</td>
        <td>${s.weak_active ? `<span class="pill red">${s.weak_active}</span>` : '—'}</td><td>${s.next_at ? fmtDate(s.next_at) : '<span class="muted">—</span>'}</td>
        <td class="muted small">${s.last_seen ? fmtDate(s.last_seen) : '—'}</td><td><button class="btn ghost small" data-edit="${s.id}">تعديل</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">أضف أول طالب.</td></tr>'}
      </tbody></table></div></div>`;
    $('#add').onclick = () => studentForm(null);
    $$('[data-edit]').forEach((b) => (b.onclick = () => studentForm(list.find((s) => s.id === Number(b.dataset.edit)))));
  }

  async function studentForm(s) {
    const M = st.M || (await loadMushaf());
    st.M = M;
    const mem = new Set(s?.memorized || []);
    const pw = s ? '' : String(Math.floor(100000 + Math.random() * 900000));
    dialog({
      title: s ? `تعديل: ${s.full_name}` : 'طالب جديد',
      body: `
        <label>الاسم واللقب</label><input name="full_name" required value="${esc(s?.full_name || '')}">
        <div class="grid2"><div><label>اسم المستخدم (لاتيني)</label><input name="username" dir="ltr" required value="${esc(s?.username || '')}"></div>
          <div><label>${s ? 'كلمة سر جديدة (اتركها فارغة)' : 'كلمة السر'}</label><input name="password" dir="ltr" value="${pw}"></div></div>
        <div class="grid2"><div><label>هاتف الطالب</label><input name="phone" dir="ltr" value="${esc(s?.phone || '')}"></div><div><label>هاتف الولي (واتساب)</label><input name="guardian_phone" dir="ltr" value="${esc(s?.guardian_phone || '')}"></div></div>
        <div class="grid2"><div><label>سنة الولادة</label><input name="birth_year" type="number" value="${esc(s?.birth_year || '')}"></div><div><label>المستوى / الحلقة</label><input name="level" value="${esc(s?.level || '')}"></div></div>
        <label>البريد الإلكتروني (اختياري)</label><input name="email" dir="ltr" value="${esc(s?.email || '')}">
        <label>المحفوظ (السور التي يحفظها — تُستعمل في الاختبارات العشوائية والمتشابهات)</label>
        <div class="row" style="margin-bottom:.4rem"><button type="button" class="btn ghost small" data-quick="78-114">جزء عمّ</button><button type="button" class="btn ghost small" data-quick="67-77">جزء تبارك</button><button type="button" class="btn ghost small" data-quick="58-66">جزء قد سمع</button><button type="button" class="btn ghost small" data-quick="1-114">الكل</button><button type="button" class="btn ghost small" data-quick="">لا شيء</button></div>
        <div class="chips">${M.suras.map((x) => `<label><input type="checkbox" name="mem" value="${x.n}" ${mem.has(x.n) ? 'checked' : ''}>${x.n}. ${esc(x.name)}</label>`).join('')}</div>
        <label>الورد اليومي</label><input name="daily_wird" placeholder="مثال: ربع حزب مراجعة + 5 آيات حفظ" value="${esc(s?.daily_wird || '')}">
        <div class="grid2"><div><label>هدف الأسبوع</label><input name="weekly_goal" value="${esc(s?.weekly_goal || '')}"></div><div><label>هدف الشهر</label><input name="monthly_goal" value="${esc(s?.monthly_goal || '')}"></div></div>
        <label>الواجب للحصة القادمة</label><input name="homework" value="${esc(s?.homework || '')}">
        <label>ملاحظات</label><textarea name="notes" rows="2">${esc(s?.notes || '')}</textarea>
        <label class="check" style="color:var(--text)"><input type="checkbox" name="active" style="width:auto" ${!s || s.active ? 'checked' : ''}> الحساب مفعّل</label>
        ${s ? `<button type="button" class="btn ghost small" id="del" style="margin-top:1rem;color:var(--danger)">حذف الطالب وكل سجلّه</button>` : ''}`,
      onOk: async (f) => {
        const body = {
          full_name: f.full_name.value, username: f.username.value, password: f.password.value, phone: f.phone.value,
          guardian_phone: f.guardian_phone.value, birth_year: f.birth_year.value, level: f.level.value, email: f.email.value,
          memorized: $$('input[name=mem]:checked', f).map((x) => Number(x.value)), daily_wird: f.daily_wird.value,
          weekly_goal: f.weekly_goal.value, monthly_goal: f.monthly_goal.value, homework: f.homework.value, notes: f.notes.value, active: f.active.checked,
        };
        if (s) await api('PUT', `/api/tasmee/students/${s.id}`, body);
        else await api('POST', '/api/tasmee/students', body);
        st.students = null;
        if (!s || body.password) credentialsBox(body);
        route();
      },
    });
    $$('[data-quick]').forEach((b) =>
      b.addEventListener('click', () => {
        const [a, z] = b.dataset.quick ? b.dataset.quick.split('-').map(Number) : [0, -1];
        $$('input[name=mem]').forEach((x) => (x.checked = Number(x.value) >= a && Number(x.value) <= z));
      })
    );
    const un = $('#dlg [name=username]');
    if (!s) $('#dlg [name=full_name]').addEventListener('input', (e) => {
      if (un.dataset.touched) return;
      un.value = `s${Math.floor(1000 + Math.random() * 9000)}`;
    });
    un.addEventListener('input', () => (un.dataset.touched = '1'));
    $('#del')?.addEventListener('click', async () => {
      $('#dlg').close();
      if (await confirmBox('حذف الطالب', `سيُحذف ${esc(s.full_name)} وكل حصصه وأخطائه نهائيًا.`, 'حذف', true)) {
        await api('DELETE', `/api/tasmee/students/${s.id}`);
        st.students = null;
        location.hash = '#/s/students';
        route();
      }
    });
  }

  function credentialsBox(b) {
    const link = `${location.origin}/`;
    const msg = `السلام عليكم ورحمة الله\nحساب ${b.full_name} في «المسمّع الذكي»:\nالرابط: ${link}\nاسم المستخدم: ${b.username}\nكلمة السر: ${b.password}\nلا يمكن الدخول إلى غرفة التسميع إلا في الموعد المحدّد.`;
    setTimeout(() => {
      dialog({
        title: 'معطيات الدخول',
        body: `<pre style="white-space:pre-wrap;font-family:inherit;background:var(--primary-soft);padding:.8rem;border-radius:12px">${esc(msg)}</pre>
          ${b.guardian_phone || b.phone ? `<a class="btn accent block" target="_blank" rel="noopener" href="${waLink(b.guardian_phone || b.phone, msg)}">إرسال عبر واتساب</a>` : ''}`,
        ok: 'تمّ',
        cancel: 'نسخ',
      });
      $('#dlg-cancel').onclick = () => navigator.clipboard?.writeText(msg).then(() => toast('نُسخ'));
    }, 50);
  }

  // ---------- ملف الطالب ----------
  async function studentPage(id) {
    const [d, M] = await Promise.all([api('GET', `/api/tasmee/students/${id}`), loadMushaf()]);
    st.M = M;
    const s = d.student;
    const x = d.stats;
    const weakActive = d.weak.filter((w) => w.status === 'active');
    const maxA = Math.max(1, ...d.progress.map((p) => p.ayahs || 0));
    const review = d.mistakes.filter((m) => m.kind === 'uncertain' && !m.dismissed);
    const ctx = (ayah, word) => {
      const a = M.ayahs[ayah - 1];
      return a.words.map((w, i) => (i === word ? `<b style="color:var(--danger)">${esc(w)}</b>` : esc(w))).slice(Math.max(0, word - 3), word + 4).join(' ');
    };
    $('#app').innerHTML = `${shell('students')}
    <div class="wrap wide">
      <div class="section-title"><h2>${esc(s.full_name)} ${s.active ? '' : '<span class="pill gray">موقوف</span>'}</h2>
        <div class="row no-print"><button class="btn ghost small" id="edit">تعديل</button><button class="btn ghost small" id="appt">+ موعد</button>
        <a class="btn ghost small" href="#/s/reports" id="rep">تقرير</a><button class="btn ghost small" onclick="print()">طباعة</button></div></div>
      <p class="muted small">اسم المستخدم: <b dir="ltr">${esc(s.username)}</b> · ${s.level ? `${esc(s.level)} · ` : ''}المحفوظ ${s.memorized_ayahs} آية (${pct(s.memorized_ayahs, d.total_ayahs)}%)${s.guardian_phone ? ` · الولي: <span dir="ltr">${esc(s.guardian_phone)}</span>` : ''}</p>
      <div class="grid4">
        <div class="stat plain"><div class="v num">${x.score ?? '—'}%</div><div class="l">الإتقان</div></div>
        <div class="stat plain"><div class="v num">${x.ayahs}</div><div class="l">آيات مسمّعة</div></div>
        <div class="stat plain"><div class="v num">${fmtDuration(x.seconds)}</div><div class="l">مدة التسميع</div></div>
        <div class="stat plain"><div class="v num">${x.attended} / ${x.attended + x.absent}</div><div class="l">الحضور (${x.entries} دخول)</div></div>
        <div class="stat plain"><div class="v num" style="color:var(--danger)">${x.weak_active}</div><div class="l">أخطاء ما زال يكرّرها</div></div>
        <div class="stat plain"><div class="v num" style="color:var(--primary-ink)">${x.weak_mastered}</div><div class="l">أخطاء تجاوزها</div></div>
        <div class="stat plain"><div class="v num">${x.repeats}</div><div class="l">إعادات</div></div>
        <div class="stat plain"><div class="v num">${x.absent} · ${x.cancelled_late}</div><div class="l">غياب · إلغاء متأخر</div></div>
      </div>
      ${s.daily_wird || s.homework || s.weekly_goal ? `<div class="card"><div class="grid3">
        <div><div class="muted small">الورد اليومي</div><b>${esc(s.daily_wird || '—')}</b><div class="dots">${d.wird.slice(0, 14).reverse().map((w) => `<i class="${w.done ? 'on' : ''}" title="${w.day}"></i>`).join('')}</div></div>
        <div><div class="muted small">الواجب للحصة القادمة</div><b>${esc(s.homework || '—')}</b></div>
        <div><div class="muted small">الأهداف</div><b>${esc([s.weekly_goal, s.monthly_goal].filter(Boolean).join(' · ') || '—')}</b></div></div></div>` : ''}
      ${d.progress.length ? `<div class="card"><h3>التطوّر من حصة إلى أخرى (الإتقان %)</h3>
        <div class="mini-bars">${d.progress.map((p) => `<div style="height:${p.score ?? 0}%;background:${(p.score ?? 0) >= 90 ? '#34c38f' : (p.score ?? 0) >= 75 ? '#f0c040' : '#e0473e'}" title="${fmtDate(p.starts_at)}: ${p.score ?? '—'}% · ${p.ayahs || 0} آية · ${p.errors} خطأ"><span>${p.score ?? ''}</span></div>`).join('')}</div>
        <div class="mini-bars" style="height:50px">${d.progress.map((p) => `<div style="height:${pct(p.ayahs || 0, maxA)}%;background:var(--gold);opacity:.6" title="${p.ayahs || 0} آية"></div>`).join('')}</div>
        <p class="muted small">الأعمدة العليا: الإتقان، والسفلى: عدد الآيات في كل حصة.</p></div>` : ''}
      ${review.length ? `<div class="card" style="border-color:var(--warn)"><h3>مواضع لم يجزم بها النظام — احكم فيها</h3><div class="list">${review.map((m) => `<div class="it"><div class="grow"><span class="muted small">${esc(M.ref(m.ayah))} · ${fmtDate(m.created_at)}</span><div class="q">${ctx(m.ayah, m.word)}</div></div>
          <button class="btn danger small" data-mk="confirm" data-id="${m.id}">خطأ</button><button class="btn ghost small" data-mk="dismiss" data-id="${m.id}">صحيح</button></div>`).join('')}</div></div>` : ''}
      <div class="card"><div class="row between"><h3>الذاكرة الذكية: الأخطاء التي ما زال يعاني منها (${weakActive.length})</h3><button class="btn ghost small no-print" id="addweak">+ خطأ لاحظته</button></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>الموضع</th><th>الكلمة</th><th>النوع</th><th>التكرار</th><th>إعادة الاختبار</th><th>آخر مرة</th><th></th></tr></thead><tbody>
        ${d.weak.map((w) => `<tr style="${w.status === 'mastered' ? 'opacity:.55' : ''}"><td>${esc(M.ref(w.ayah))}</td><td class="q">${ctx(w.ayah, w.word)}</td><td>${esc(KIND_AR[w.kind])}${w.rule ? `<div class="small"><a href="${lessonUrl(w.rule)}" target="_blank" rel="noopener">${esc(tajweedRule(w.rule)?.name || w.rule)}</a></div>` : ''}</td><td><b>${w.count}</b></td>
          <td>✓${w.retest_pass} ✗${w.retest_fail}</td><td class="small">${w.status === 'mastered' ? `<span class="pill">أتقنه ${fmtDate(w.mastered_at, false)}</span>` : fmtDate(w.last_at, false)}</td>
          <td class="no-print"><button class="btn ghost small" data-weak="${w.status === 'mastered' ? 'active' : 'mastered'}" data-a="${w.ayah}" data-w="${w.word}">${w.status === 'mastered' ? 'إرجاع' : 'أتقنه'}</button>
          <button class="btn ghost small" data-weak="delete" data-a="${w.ayah}" data-w="${w.word}">حذف</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">لا أخطاء مسجّلة.</td></tr>'}</tbody></table></div></div>
      <div class="card"><h3>الحصص والمقاطع</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>النوع</th><th>المقطع</th><th>المدة</th><th>آيات</th><th>أخطاء</th><th>إعادات</th><th>الإتقان</th><th></th></tr></thead><tbody>
        ${d.recitations.map((r) => `<tr><td class="small">${fmtDate(r.started_at)}</td><td>${esc(REC_KIND_AR[r.kind])}</td><td>${esc(r.label)}${r.tests?.length ? ` <span class="pill gray">${r.tests.filter((t) => t.passed).length}/${r.tests.length}</span>` : ''}</td>
          <td>${fmtDuration(r.duration_s)}</td><td>${r.ayahs_read}</td><td>${r.errors}</td><td>${r.repeats}${Object.keys(r.repeat_map || {}).length ? ` <span class="muted small" title="${Object.entries(r.repeat_map).map(([a, n]) => `${M.ref(Number(a))}: ${n}`).join('، ')}">ⓘ</span>` : ''}</td>
          <td>${r.score ?? '—'}%</td><td><button class="btn ghost small no-print" data-tj="${r.id}" data-from="${r.from_ayah}" data-to="${r.to_ayah}" title="تسجيل خطأ تجويد في هذا المقطع">+ تجويد</button> ${r.has_transcript ? `<button class="btn ghost small" data-tr="${r.id}">${ic('headphones', 16)} ما سمعه</button> ` : ''}${r.audio_id ? `<audio controls preload="none" src="/api/tasmee/audio/${r.audio_id}" style="height:32px;max-width:180px"></audio>` : ''}${r.needs_review ? '<span class="pill warn">للمراجعة</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">لا حصص بعد.</td></tr>'}</tbody></table></div></div>
      <div class="card"><h3>كل الأخطاء المسجّلة</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>الموضع</th><th>الصواب</th><th>سُمع</th><th>النوع</th><th></th></tr></thead><tbody>
        ${d.mistakes.filter((m) => m.kind !== 'uncertain').slice(0, 150).map((m) => `<tr style="${m.dismissed ? 'opacity:.45;text-decoration:line-through' : ''}"><td class="small">${fmtDate(m.created_at)}</td><td>${esc(M.ref(m.ayah))}</td><td class="q">${esc(m.expected || '')}</td><td class="small">${esc(m.heard || '—')}</td><td>${esc(KIND_AR[m.kind])}</td>
          <td class="no-print">${m.dismissed ? '' : `<button class="btn ghost small" data-mk="dismiss" data-id="${m.id}" title="النظام أخطأ: الطالب قرأ صحيحًا">إلغاء</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">—</td></tr>'}</tbody></table></div></div>
      <div class="card"><h3>المواعيد والحضور</h3><div class="list">${d.appointments.map((a) => `<div class="it"><div class="grow"><b>${fmtDate(a.starts_at)}</b> <span class="muted small">${a.duration_min} د${a.entered_at ? ` · دخل ${fmtTime(a.entered_at)}` : ''}${a.left_at ? ` · خرج ${fmtTime(a.left_at)} (${fmtDuration((new Date(a.left_at) - new Date(a.entered_at)) / 1000)})` : ''}</span>
          ${a.cancel_reason ? `<div class="small" style="color:var(--warn)">${a.cancelled_by === 'student' ? 'ألغاه الطالب' : 'ألغاه المشرف'}: ${esc(a.cancel_reason)}</div>` : ''}${a.homework ? `<div class="small">📌 الواجب: ${esc(a.homework)}</div>` : ''}${a.supervisor_note ? `<div class="small muted">${esc(a.supervisor_note)}</div>` : ''}</div>
          ${statusPill(a)}${apptActions({ ...a, full_name: s.full_name })}</div>`).join('') || '<p class="muted">—</p>'}</div></div>
      ${d.badges.length ? `<div class="card"><h3>الأوسمة</h3><div class="badges">${d.badges.map((b) => `<div class="badge"><div class="em">${BADGE_AR[b.kind]?.[0] || '🏅'}</div><b class="small">${esc(BADGE_AR[b.kind]?.[1] || b.note || '')}</b><small>${esc(b.period)}</small></div>`).join('')}</div></div>` : ''}
    </div>`;
    $('#edit').onclick = async () => studentForm((await studentsList(true)).find((y) => y.id === id) || s);
    $('#appt').onclick = () => appointmentForm(id, () => studentPage(id));
    $('#rep').onclick = () => (st.reportStudent = id);
    bindAppt(() => studentPage(id));
    // «ما سمعه النظام»: النص المنتظر، وما التقطه محرّك الصوت سطرًا سطرًا، وحكم المسمّع — مع زرّ نسخ لإرساله للتحسين
    $$('[data-tj]').forEach((b) => (b.onclick = () => {
      const from = Number(b.dataset.from);
      const to = Math.min(Number(b.dataset.to), from + 80);
      const ayahOpts = [];
      for (let a = from; a <= to; a++) ayahOpts.push(`<option value="${a}">${esc(M.ref(a))}</option>`);
      dialog({
        title: 'خطأ تجويد في هذا المقطع',
        body: `<label>الآية</label><select name="ayah">${ayahOpts.join('')}</select>
          <label>اضغط على الكلمة</label><div id="tj-words" class="chips q" style="font-size:1.2rem;line-height:2"></div>
          <label>باب التجويد</label><select name="rule">${TAJWEED.map((r) => `<option value="${r.key}">${esc(r.name)}</option>`).join('')}</select>
          <label>ملاحظة للطالب (اختياري)</label><input name="note" placeholder="مثال: لم يمدّ المنفصل">
          <p class="small muted">يظهر للطالب مع رابط درس الشيخ البارودي في هذا الباب.</p>`,
        onOk: async (f) => {
          const w = $('#tj-words input:checked');
          if (!w) throw new Error('اضغط على الكلمة');
          const ayah = Number(f.ayah.value);
          await api('POST', `/api/tasmee/recitations/${b.dataset.tj}/mistakes`, { ayah, word: Number(w.value), kind: 'tajweed', rule: f.rule.value, note: f.note.value, expected: M.ayahs[ayah - 1].words[Number(w.value)] });
          toast('سُجّل خطأ التجويد');
          studentPage(id);
        },
      });
      const fill = () => {
        const a = M.ayahs[Number($('#dlg [name=ayah]').value) - 1];
        $('#tj-words').innerHTML = a.words.map((x, i) => `<label><input type="radio" name="tjw" value="${i}">${esc(x)}</label>`).join('');
      };
      $('#dlg [name=ayah]').onchange = fill;
      fill();
    }));
    $$('[data-tr]').forEach((b) => (b.onclick = async () => {
      const { recitation: r, mistakes } = await api('GET', `/api/tasmee/recitations/${b.dataset.tr}/transcript`);
      const expected = [];
      for (let a = r.from_ayah; a <= r.to_ayah && a - r.from_ayah < 60; a++) expected.push(`${M.ref(a)}: ${M.ayahs[a - 1].words.join(' ')}`);
      const lines = (r.transcript || []).map((x) => `[${x.s}ث] ${x.t}${x.a?.length ? `  ⟵ بدائل: ${x.a.join(' | ')}` : ''}`);
      const judged = mistakes.map((m) => `${M.ref(m.ayah)} ك${m.word + 1}: ${KIND_AR[m.kind] || m.kind} — «${m.expected || ''}»${m.heard ? ` سُمع «${m.heard}»` : ''}${m.dismissed ? ' (ألغاه المشرف)' : ''}`);
      const textOut = [`المسمّع الذكي — ${r.full_name} — ${REC_KIND_AR[r.kind]}: ${r.label} — ${fmtDate(r.started_at)}`, '', '— النص المنتظر —', ...expected, '', '— ما سمعه النظام —', ...lines, '', '— حكم المسمّع —', ...(judged.length ? judged : ['لا أخطاء'])].join('\n');
      dialog({
        title: 'ما سمعه النظام',
        body: `<p class="muted small">انسخه وأرسله لتحسين دقّة المسمّع إن رأيت خطأً في الحكم.</p>
          <pre style="white-space:pre-wrap;font-family:inherit;font-size:.85rem;background:var(--primary-soft);padding:.8rem;border-radius:12px;max-height:50vh;overflow:auto" dir="rtl">${esc(textOut)}</pre>`,
        ok: 'نسخ',
        cancel: 'إغلاق',
        onOk: async () => {
          await navigator.clipboard?.writeText(textOut);
          toast('نُسخ');
          return false;
        },
      });
    }));
    $$('[data-mk]').forEach((b) => (b.onclick = async () => {
      await api('PATCH', `/api/tasmee/mistakes/${b.dataset.id}`, { action: b.dataset.mk });
      studentPage(id);
    }));
    $$('[data-weak]').forEach((b) => (b.onclick = async () => {
      await api('PUT', `/api/tasmee/students/${id}/weak`, { ayah: Number(b.dataset.a), word: Number(b.dataset.w), status: b.dataset.weak });
      studentPage(id);
    }));
    $('#addweak').onclick = () =>
      dialog({
        title: 'إضافة خطأ لاحظه المشرف',
        body: `<label>السورة</label><select name="sura">${M.suras.map((x) => `<option value="${x.n}">${x.n}. ${esc(x.name)}</option>`).join('')}</select>
          <div class="grid2"><div><label>الآية</label><input name="aya" type="number" min="1" value="1"></div><div><label>رقم الكلمة في الآية (1 = الأولى)</label><input name="word" type="number" min="1" value="1"></div></div>
          <label>النوع</label><select name="kind">${Object.entries(KIND_AR).filter(([k]) => k !== 'uncertain').map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
          <div id="rulebox" hidden><label>باب التجويد</label><select name="rule">${TAJWEED.map((r) => `<option value="${r.key}">${esc(r.name)}</option>`).join('')}</select></div>`,
        onOk: async (f) => {
          const sura = M.suras[Number(f.sura.value) - 1];
          const aya = Math.min(Math.max(Number(f.aya.value) || 1, 1), sura.count);
          const ayah = sura.start + aya - 1;
          const word = Math.min(Math.max((Number(f.word.value) || 1) - 1, 0), M.ayahs[ayah - 1].words.length - 1);
          await api('PUT', `/api/tasmee/students/${id}/weak`, { ayah, word, kind: f.kind.value, rule: f.rule.value, expected: M.ayahs[ayah - 1].words[word] });
          studentPage(id);
        },
      });
    $('#dlg [name=kind]')?.addEventListener('change', (e) => ($('#rulebox').hidden = e.target.value !== 'tajweed'));
  }

  // ---------- المواعيد ----------
  async function appointmentForm(studentId, done) {
    const list = await studentsList();
    const t = new Date();
    t.setHours(t.getHours() + 1, 0, 0, 0);
    dialog({
      title: 'موعد جديد',
      body: `<label>الطالب</label><select name="student_id">${list.filter((s) => s.active).map((s) => `<option value="${s.id}" ${s.id === studentId ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select>
        <div class="grid2"><div><label>التاريخ والساعة</label><input name="at" type="datetime-local" value="${localInput(t)}" required></div><div><label>المدة (دقيقة)</label><input name="duration" type="number" value="30" min="5" max="240"></div></div>
        <label>يتكرّر كل أسبوع لمدة (أسابيع)</label><input name="weeks" type="number" value="1" min="1" max="52">`,
      onOk: async (f) => {
        const r = await api('POST', '/api/tasmee/appointments', { student_id: Number(f.student_id.value), starts_at: new Date(f.at.value).toISOString(), duration_min: Number(f.duration.value), weeks: Number(f.weeks.value) });
        toast(`أُضيف ${r.ids.length} موعد`);
        done();
      },
    });
  }

  async function appointmentsPage() {
    st.weekOffset ??= 0;
    const s0 = dayStart();
    s0.setDate(s0.getDate() - ((s0.getDay() + 6) % 7) + st.weekOffset * 7); // الإثنين
    const s1 = new Date(s0);
    s1.setDate(s1.getDate() + 7);
    const { appointments } = await api('GET', `/api/tasmee/appointments?from=${encodeURIComponent(s0.toISOString())}&to=${encodeURIComponent(s1.toISOString())}`);
    const byDay = new Map();
    for (let i = 0; i < 7; i++) {
      const d = new Date(s0);
      d.setDate(d.getDate() + i);
      byDay.set(d.toDateString(), { d, list: [] });
    }
    appointments.forEach((a) => byDay.get(new Date(a.starts_at).toDateString())?.list.push(a));
    $('#app').innerHTML = `${shell('appointments')}
    <div class="wrap wide">
      <div class="section-title"><h2>المواعيد</h2><button class="btn accent" id="add">+ موعد</button></div>
      <div class="row between"><button class="btn ghost small" id="prev">→ الأسبوع السابق</button><b>${fmtDate(s0, false)} – ${fmtDate(new Date(s1 - 1), false)}</b><button class="btn ghost small" id="next">الأسبوع الموالي ←</button></div>
      ${[...byDay.values()].map(({ d, list }) => `<div class="card"><h3>${fmtDate(d, false)} <span class="muted small">${list.length ? `${list.length} موعد` : ''}</span></h3>
        <div class="list">${list.map((a) => `<div class="it"><b class="num">${fmtTime(a.starts_at)}</b><div class="grow"><a href="#/s/student/${a.student_id}">${esc(a.full_name)}</a> <span class="muted small">${a.duration_min} د${a.entered_at ? ` · دخل ${fmtTime(a.entered_at)}` : ''}</span>
          ${a.cancel_reason ? `<div class="small" style="color:var(--warn)">${esc(a.cancel_reason)}</div>` : ''}</div>${statusPill(a)}${apptActions(a)}
          <button class="btn ghost small" data-del="${a.id}" title="حذف">🗑</button></div>`).join('') || '<p class="muted small" style="margin:0">—</p>'}</div></div>`).join('')}
    </div>`;
    $('#add').onclick = () => appointmentForm(null, appointmentsPage);
    $('#prev').onclick = () => (st.weekOffset--, appointmentsPage());
    $('#next').onclick = () => (st.weekOffset++, appointmentsPage());
    bindAppt(appointmentsPage);
    $$('[data-del]').forEach((b) => (b.onclick = async () => {
      if (await confirmBox('حذف الموعد', 'يُحذف الموعد من السجل (الأفضل «إلغاء» أو «غياب» للحفاظ على السجل).', 'حذف', true)) {
        await api('DELETE', `/api/tasmee/appointments/${b.dataset.del}`);
        appointmentsPage();
      }
    }));
  }

  // ---------- الترتيب والأوسمة ----------
  async function rankingPage() {
    st.rk ??= { period: 'week', week: isoWeek(), month: new Date().toISOString().slice(0, 7) };
    const q = st.rk.period === 'week' ? `period=week&week=${st.rk.week}` : `period=month&month=${st.rk.month}`;
    const d = await api('GET', `/api/tasmee/ranking?${q}`);
    const key = d.key;
    const starKind = d.period === 'week' ? 'week_star' : 'month_top';
    $('#app').innerHTML = `${shell('ranking')}
    <div class="wrap wide">
      <div class="section-title"><h2>الترتيب حسب الإنجاز والإتقان</h2></div>
      <div class="row"><div class="seg" style="flex:none"><button data-p="week" class="${d.period === 'week' ? 'on' : ''}">أسبوعي</button><button data-p="month" class="${d.period === 'month' ? 'on' : ''}">شهري</button></div>
        ${d.period === 'week' ? `<input type="week" id="pk" value="${st.rk.week}" style="width:auto">` : `<input type="month" id="pk" value="${st.rk.month}" style="width:auto">`}</div>
      <p class="muted small">المجموع = الإتقان 50% + الإنجاز (عدد الآيات مقارنة بالأول) 30% + الحضور 20%.</p>
      ${d.badges.length ? `<div class="card"><b>أوسمة هذه الفترة:</b> ${d.badges.map((b) => `<span class="pill">${BADGE_AR[b.kind]?.[0] || '🏅'} ${esc(b.full_name)} — ${esc(BADGE_AR[b.kind]?.[1] || b.note || '')} <a href="#" data-unbadge="${b.id}" title="سحب">✕</a></span>`).join(' ')}</div>` : ''}
      <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>الطالب</th><th>المجموع</th><th>الإتقان</th><th>الآيات</th><th>الحضور</th><th>غياب</th><th>إلغاء متأخر</th><th>أخطاء تجاوزها</th><th>المدة</th><th></th></tr></thead><tbody>
      ${d.ranking.map((r) => `<tr class="rank-${r.rank}"><td>${r.rank ? `<b>${r.rank}.</b> ` : ''}<a href="#/s/student/${r.id}">${esc(r.full_name)}</a></td><td><b>${r.recitations ? r.total : '—'}</b></td><td>${r.mastery ?? '—'}${r.mastery != null ? '%' : ''}</td><td>${r.ayahs}</td>
        <td>${r.attendance ?? '—'}${r.attendance != null ? '%' : ''}</td><td>${r.absent}</td><td>${r.cancelled_late}</td><td>${r.fixed}</td><td>${fmtDuration(r.seconds)}</td>
        <td><button class="btn ghost small" data-badge="${r.id}" ${r.recitations ? '' : 'disabled'}>${d.period === 'week' ? '⭐ نجم الأسبوع' : '🏆 وسام الشهر'}</button></td></tr>`).join('')}</tbody></table></div>
    </div>`;
    $$('[data-p]').forEach((b) => (b.onclick = () => ((st.rk.period = b.dataset.p), rankingPage())));
    $('#pk').onchange = (e) => {
      if (!e.target.value) return;
      st.rk[d.period] = e.target.value;
      rankingPage();
    };
    $$('[data-badge]').forEach((b) => (b.onclick = async () => {
      await api('POST', '/api/tasmee/badges', { student_id: Number(b.dataset.badge), kind: starKind, period: key });
      toast('مُنح الوسام ويظهر أمام اسم الطالب');
      rankingPage();
    }));
    $$('[data-unbadge]').forEach((a) => (a.onclick = async (e) => {
      e.preventDefault();
      await api('DELETE', `/api/tasmee/badges/${a.dataset.unbadge}`);
      rankingPage();
    }));
  }

  // ---------- التقارير: يومي، أسبوعي، شهري (والتقرير الختامي للشهر) ----------
  async function reportsPage() {
    st.rp ??= { period: 'week', day: new Date().toISOString().slice(0, 10), week: isoWeek(), month: new Date().toISOString().slice(0, 7) };
    const p = st.rp;
    const sid = st.reportStudent;
    const q = p.period === 'day' ? `period=day&from=${encodeURIComponent(dayStart(new Date(p.day + 'T12:00')).toISOString())}` : p.period === 'week' ? `period=week&week=${p.week}` : `period=month&month=${p.month}`;
    const d = await api('GET', `/api/tasmee/report?${q}${sid ? `&student_id=${sid}` : ''}`);
    const title = p.period === 'day' ? `التقرير اليومي — ${p.day}` : p.period === 'week' ? `التقرير الأسبوعي — ${p.week}` : `التقرير الختامي لشهر ${p.month}`;
    const active = d.students.filter((s) => s.recitations || s.absent || s.cancelled);
    const text = (s) =>
      [`📖 ${d.center} — المسمّع الذكي`, `${title}`, `الطالب: ${s.full_name}`,
        `الحصص: ${s.attended} · غياب: ${s.absent}${s.cancelled_late ? ` · إلغاء متأخر: ${s.cancelled_late}` : ''}`,
        `الآيات المسمّعة: ${s.ayahs} · الإتقان: ${s.mastery ?? '—'}%${s.previous_mastery != null && s.mastery != null ? ` (قبلها ${s.previous_mastery}%)` : ''}`,
        `الأخطاء: ${s.errors}${s.tests.total ? ` · الاختبارات القبلية: ${s.tests.passed}/${s.tests.total}` : ''}`,
        s.mastered.length ? `✓ تجاوز: ${s.mastered.map((m) => `${m.ref} «${m.expected || ''}»`).join('، ')}` : '',
        s.still.length ? `✗ ما زال يكرّر: ${s.still.slice(0, 5).map((m) => `${m.ref} «${m.expected || ''}» (${m.count}×)`).join('، ')}` : '',
        s.homework ? `📌 الواجب: ${s.homework}` : '', s.rank && p.period !== 'day' ? `الترتيب: ${s.rank}` : '']
        .filter(Boolean).join('\n');
    $('#app').innerHTML = `${shell('reports')}
    <div class="wrap wide">
      <div class="section-title"><h2>${esc(title)}</h2><div class="row no-print"><button class="btn ghost small" onclick="print()">${ic('printer', 17)} طباعة / PDF</button>
        ${d.supervisor_phone ? `<a class="btn ghost small" target="_blank" rel="noopener" href="${waLink(d.supervisor_phone, active.map(text).join('\n\n———\n\n'))}">إرسال الكل للمشرف (واتساب)</a>` : ''}</div></div>
      <div class="row no-print"><div class="seg" style="flex:none">${[['day', 'يومي'], ['week', 'أسبوعي'], ['month', 'شهري']].map(([k, l]) => `<button data-p="${k}" class="${p.period === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${p.period === 'day' ? `<input type="date" id="pk" value="${p.day}" style="width:auto">` : p.period === 'week' ? `<input type="week" id="pk" value="${p.week}" style="width:auto">` : `<input type="month" id="pk" value="${p.month}" style="width:auto">`}
        <select id="who" style="width:auto"><option value="">كل الطلبة</option>${(await studentsList()).map((s) => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select></div>
      ${p.period === 'month' && !sid ? `<div class="card"><h3>ترتيب الشهر</h3><ol>${d.students.filter((s) => s.rank).map((s) => `<li><b>${esc(s.full_name)}</b> — ${s.total} (إتقان ${s.mastery ?? '—'}%، ${s.ayahs} آية، حضور ${s.attendance ?? '—'}%)</li>`).join('') || '<p class="muted">لا نشاط.</p>'}</ol></div>` : ''}
      ${(sid ? d.students : active).map((s) => `<div class="card">
        <div class="row between"><h3>${s.rank && p.period !== 'day' ? `${s.rank}. ` : ''}${esc(s.full_name)}</h3>
          <span class="row no-print">${s.guardian_phone || s.phone ? `<a class="btn accent small" target="_blank" rel="noopener" href="${waLink(s.guardian_phone || s.phone, text(s))}">واتساب للولي</a>` : ''}<button class="btn ghost small" data-copy="${s.id}">نسخ</button></span></div>
        <div class="grid4" style="margin:.6rem 0">
          <div><div class="muted small">الحصص / الغياب</div><b>${s.attended} / ${s.absent}</b>${s.cancelled ? ` <span class="small muted">(ملغاة ${s.cancelled}${s.cancelled_late ? `، متأخرة ${s.cancelled_late}` : ''})</span>` : ''}</div>
          <div><div class="muted small">الآيات · المدة</div><b>${s.ayahs} · ${fmtDuration(s.seconds)}</b></div>
          <div><div class="muted small">الإتقان</div><b>${s.mastery ?? '—'}%</b>${s.previous_mastery != null && s.mastery != null ? ` <span class="small ${s.mastery >= s.previous_mastery ? '' : 'err'}">${s.mastery >= s.previous_mastery ? '▲' : '▼'} من ${s.previous_mastery}%</span>` : ''}</div>
          <div><div class="muted small">الاختبارات القبلية (ناجح/الكل)</div><b>${s.tests.total ? `${s.tests.passed}/${s.tests.total}` : '—'}</b></div></div>
        ${s.mistakes.length ? `<div class="small"><b>الأخطاء (${s.mistakes.length}):</b> ${s.mistakes.slice(0, 30).map((m) => `${esc(m.ref)} <span class="q">${esc(m.expected || '')}</span> (${esc(KIND_AR[m.kind])})`).join(' · ')}</div>` : ''}
        ${s.mastered.length ? `<div class="small" style="color:var(--primary-ink)"><b>✓ أخطاء قديمة تجاوزها:</b> ${s.mastered.map((m) => `${esc(m.ref)} <span class="q">${esc(m.expected || '')}</span>`).join(' · ')}</div>` : ''}
        ${s.still.length ? `<div class="small err"><b>✗ ما زال يكرّرها:</b> ${s.still.map((m) => `${esc(m.ref)} <span class="q">${esc(m.expected || '')}</span> (${m.count}×)`).join(' · ')}</div>` : ''}
        ${s.homework ? `<div class="small">📌 الواجب: ${esc(s.homework)}</div>` : ''}
      </div>`).join('') || '<div class="card muted">لا نشاط في هذه الفترة.</div>'}
    </div>`;
    $$('[data-p]').forEach((b) => (b.onclick = () => ((p.period = b.dataset.p), reportsPage())));
    $('#pk').onchange = (e) => e.target.value && ((p[p.period] = e.target.value), reportsPage());
    $('#who').onchange = (e) => ((st.reportStudent = Number(e.target.value) || null), reportsPage());
    $$('[data-copy]').forEach((b) => (b.onclick = () => navigator.clipboard?.writeText(text(d.students.find((s) => s.id === Number(b.dataset.copy)))).then(() => toast('نُسخ التقرير'))));
  }

  async function noticesPage() {
    const { notices } = await api('GET', '/api/tasmee/notices');
    const icon = { report: '📝', repeat: '🔁', cancel: '📅', cancel_late: '⚠️', badge: '🏅' };
    $('#app').innerHTML = `${shell('notices')}
    <div class="wrap wide">
      <p class="muted small">تقرير فوري بعد كل مقطع، تنبيه عند تكرار الخطأ نفسه ${3} مرات، والإلغاءات.</p>
      <div class="card"><div class="list">${notices.map((n) => `<div class="it" style="${n.seen ? '' : 'background:var(--primary-soft);border-radius:12px;padding-inline:.6rem'}"><span style="font-size:1.3rem">${icon[n.kind] || '•'}</span>
        <div class="grow"><b>${n.student_id ? `<a href="#/s/student/${n.student_id}">${esc(n.title)}</a>` : esc(n.title)}</b><span class="small">${esc(n.body || '')}</span></div><span class="muted small">${fmtDate(n.created_at)}</span></div>`).join('') || '<p class="muted">لا تنبيهات.</p>'}</div></div></div>`;
    api('POST', '/api/tasmee/notices/seen').catch(() => {});
  }

  async function settingsPage() {
    const { settings: s, audio_storage: r2, trial, max_students: max, ai_available: aiOk } = await api('GET', '/api/tasmee/settings');
    const admin = !!st.who.admin;
    const sups = admin ? (await api('GET', '/api/supervisors')).supervisors : [];
    $('#app').innerHTML = `${shell('settings')}
    <div class="wrap">
    ${trial ? `<div class="notice" style="margin:1rem 0">${ic('alert', 20)}<div><b>نسخة تجريبية</b><p class="small" style="margin:.3rem 0 0">حتى ${max} طالبًا. لا تُنشر النسخة النهائية إلا بعد انتهاء التجربة واعتماد النتائج.</p></div></div>` : ''}
    <div class="card"><div class="row between"><h3 style="margin:0">حسابي</h3><button class="btn ghost small" id="my-pw">تغيير كلمة السر</button></div></div>
    ${admin ? `<div class="card"><div class="row between"><h3 style="margin:0">المشرفون</h3><button class="btn ghost small" id="sup-add">+ مشرف</button></div>
      <div class="list">${sups.map((x) => `<div class="it"><div class="grow"><b>${esc(x.full_name)}</b><span class="muted small" dir="ltr">${esc(x.username)}</span></div>
        <span class="pill ${x.role === 'admin' ? '' : 'gray'}">${x.role === 'admin' ? 'مشرف عام' : 'مشرف'}</span>${x.active ? '' : '<span class="pill red">موقوف</span>'}
        <button class="btn ghost small" data-sup="${x.id}">تعديل</button></div>`).join('')}</div></div>` : ''}
    <form class="card" id="sf" ${admin ? '' : 'hidden'}>
      <h3>الإعدادات</h3>
      <label>اسم المركز</label><input name="center_name" value="${esc(s.center_name)}">
      <div class="grid2"><div><label>هاتف المشرف (واتساب للتقارير)</label><input name="supervisor_phone" dir="ltr" value="${esc(s.supervisor_phone)}"></div><div><label>بريد المشرف</label><input name="supervisor_email" dir="ltr" value="${esc(s.supervisor_email)}"></div></div>
      <h3 style="margin-top:1.4rem">الاختبارات قبل كل حصة</h3>
      <div class="grid3"><div><label>الأخطاء السابقة (حتى)</label><input name="tests_weak" type="number" min="0" max="20" value="${s.tests_weak}"></div>
        <div><label>المتشابهات</label><input name="tests_similar" type="number" min="0" max="10" value="${s.tests_similar}"></div>
        <div><label>أسئلة عشوائية</label><input name="tests_random" type="number" min="0" max="10" value="${s.tests_random}"></div></div>
      <h3 style="margin-top:1.4rem">محرّك الاستماع</h3>
      <select name="asr_engine">
        <option value="browser" ${s.asr_engine !== 'cloud' ? 'selected' : ''}>خدمة المتصفح (Google في Chrome، Apple في Safari) — فوري، مجاني</option>
        <option value="cloud" ${s.asr_engine === 'cloud' ? 'selected' : ''} ${aiOk ? '' : 'disabled'}>Whisper على خادمنا (Cloudflare) — تجريبي، بعد كل وقفة</option>
      </select>
      <p class="muted small">جرّبوا المحرّكين على نفس القرّاء، وقارنوا «ما سمعه النظام» في ملفّ الطالب، ثم اعتمدوا الأدقّ.${aiOk ? '' : ' (Whisper غير مفعّل على الخادم.)'}</p>
      <h3 style="margin-top:1.4rem">تسجيلات الصوت والخصوصية</h3>
      <label class="check" style="color:var(--text)"><input type="checkbox" name="save_audio" style="width:auto" ${s.save_audio ? 'checked' : ''} ${r2 ? '' : 'disabled'}> حفظ تسجيل صوت كل مقطع (للمشرف فقط)</label>
      ${r2 ? '' : '<p class="small" style="color:var(--warn)">مخزن التسجيلات (Cloudflare R2) غير مربوط بعد: انظر README.</p>'}
      <label>تُحذف التسجيلات آليًا بعد (يوم)</label><input name="audio_days" type="number" min="1" max="365" value="${s.audio_days}">
      <p class="muted small">الاستماع والمقارنة يتمّان في متصفّح الطالب عبر خدمة التعرّف على الصوت في المتصفح (Google في Chrome، Apple في Safari). لا يُحفظ الصوت في المنصة إلا إذا فعّلت الخيار أعلاه.</p>
      <button class="btn accent block" style="margin-top:1rem">حفظ</button></form>
    ${st.who.version?.at ? `<p class="muted small" style="text-align:center">آخر تحديث للمنصة: ${fmtDate(st.who.version.at)} · <span dir="ltr">${esc(st.who.version.id)}</span></p>` : ''}</div>`;
    $('#sf').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await api('PUT', '/api/tasmee/settings', {
          center_name: f.center_name.value, supervisor_phone: f.supervisor_phone.value, supervisor_email: f.supervisor_email.value,
          tests_weak: Number(f.tests_weak.value), tests_similar: Number(f.tests_similar.value), tests_random: Number(f.tests_random.value),
          save_audio: f.save_audio.checked, audio_days: Number(f.audio_days.value), asr_engine: f.asr_engine.value,
        });
        toast('حُفظت الإعدادات');
      } catch (err) {
        toast(err.message);
      }
    };
    $('#my-pw').onclick = () =>
      dialog({
        title: 'تغيير كلمة السر',
        body: '<label>الحالية</label><input name="current" type="password" dir="ltr"><label>الجديدة (8 أحرف على الأقل)</label><input name="next" type="password" dir="ltr">',
        onOk: async (f) => {
          await api('POST', '/api/sup/password', { current: f.current.value, next: f.next.value });
          toast('تغيّرت كلمة السر');
        },
      });
    const supForm = (x) =>
      dialog({
        title: x ? `تعديل: ${x.full_name}` : 'مشرف جديد',
        body: `<label>الاسم</label><input name="full_name" value="${esc(x?.full_name || '')}" required>
          ${x ? '' : '<label>اسم المستخدم (لاتيني)</label><input name="username" dir="ltr" required>'}
          <label>${x ? 'كلمة سر جديدة (اتركها فارغة)' : 'كلمة السر (8 أحرف على الأقل)'}</label><input name="password" dir="ltr">
          <label>الدور</label><select name="role"><option value="supervisor">مشرف (الطلبة، المواعيد، التقارير)</option><option value="admin" ${x?.role === 'admin' ? 'selected' : ''}>مشرف عام (+ المشرفون والإعدادات)</option></select>
          ${x ? `<label class="check" style="color:var(--text)"><input type="checkbox" name="active" style="width:auto" ${x.active ? 'checked' : ''}> الحساب مفعّل</label>` : ''}`,
        onOk: async (f) => {
          const body = { full_name: f.full_name.value, password: f.password.value, role: f.role.value };
          if (x) await api('PUT', `/api/supervisors/${x.id}`, { ...body, active: f.active.checked });
          else await api('POST', '/api/supervisors', { ...body, username: f.username.value });
          settingsPage();
        },
      });
    $('#sup-add')?.addEventListener('click', () => supForm(null));
    $$('[data-sup]').forEach((b) => (b.onclick = () => supForm(sups.find((x) => x.id === Number(b.dataset.sup)))));
  }

  // الخروج (الزرّ في الشريط العلوي لكل الصفحات)
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('#sup-out, .sup-out-link')) return;
    e.preventDefault();
    await api('POST', '/api/sup/logout').catch(() => {});
    location.hash = '';
    location.reload();
  });

  return { start };
})();
