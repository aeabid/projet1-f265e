'use strict';
// رسوخ: الأدوات المشتركة، الدخول، القائمة والتوجيه. صفحات المتابعة في quran.js

const state = { user: null };
const $ = (sel, root = document) => root.querySelector(sel);

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function fmtDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
}
function today() {
  // اليوم حسب ساعة الهاتف
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function avatar(u, cls = '') {
  if (u.has_photo && u.id) return `<img class="avatar ${cls}" src="/api/users/${u.id}/photo?v=${u.photo_v || 0}" alt="" loading="lazy">`;
  return `<span class="avatar ${cls}">${esc((u.full_name || '?').trim().charAt(0))}</span>`;
}
// تصغير الصورة في الهاتف قبل الإرسال (مربّع 320 بكسل، JPEG)
function resizePhoto(file, size = 320) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const side = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('تعذّرت قراءة الصورة (استعمل JPG أو PNG)'));
    img.src = URL.createObjectURL(file);
  });
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/login') {
    state.user = null;
    location.hash = '#/login';
  }
  if (!res.ok) throw new Error(data.error || 'حدث خطأ');
  return data;
}

function toast(message, isError = false) {
  const el = $('#toast');
  const dlg = $('#modal');
  const host = dlg?.open ? dlg : document.body;
  if (el.parentNode !== host) host.append(el);
  el.textContent = message;
  el.className = 'toast' + (isError ? ' error' : '');
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.hidden = true), 3000);
}

function formData(form) {
  const data = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') data[el.name] = el.checked;
    else if (el.type === 'radio') {
      if (el.checked) data[el.name] = el.value;
    } else data[el.name] = el.value;
  }
  return data;
}

// نافذة منبثقة: onSubmit يرجع وعدًا، والخطأ يظهر داخل النافذة
function openModal(title, bodyHtml, onSubmit) {
  const dialog = $('#modal');
  const form = $('#modal-form');
  const error = $('#modal-error');
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHtml;
  form.querySelectorAll('.actions .extra').forEach((b) => b.remove());
  error.hidden = true;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await onSubmit(formData(form));
      dialog.close();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };
  $('#modal-cancel').onclick = () => dialog.close();
  dialog.showModal();
  enhanceSelects(dialog);
}
const confirmAction = (message) => window.confirm(message);

// ---------- قائمة الاختيار: لوحة من أسفل الشاشة بدل القائمة الأصلية للهاتف ----------
// الـ <select> الأصلي يبقى (القيم والأحداث كما هي)، ونضيف فوقه زرًّا ولوحة اختيار
function enhanceSelects(root = document) {
  root.querySelectorAll('select:not([data-picked]):not([multiple])').forEach((sel) => {
    sel.dataset.picked = '1';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pick-btn ${sel.className}`;
    sel.classList.add('pick-native');
    sel.after(btn);
    const sync = () => {
      const o = sel.selectedOptions[0];
      const [main, sub] = (o?.textContent || '').split(' · ');
      btn.innerHTML = `<span class="pick-txt">${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="pick-caret" aria-hidden="true">▾</span>`;
      btn.classList.toggle('empty', !o || o.value === '');
      btn.disabled = sel.disabled;
    };
    sync();
    sel.addEventListener('change', sync);
    sel._pickSync = sync;
    btn.addEventListener('click', () => openPicker(sel));
  });
}
function pickerTitle(sel) {
  if (sel.getAttribute('aria-label')) return sel.getAttribute('aria-label');
  const label = sel.closest('label');
  if (label) return [...label.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim();
  return 'اختر';
}
function openPicker(sel) {
  const host = sel.closest('dialog') || document.body;
  const opts = [...sel.options];
  const search = opts.length > 60;
  const wrap = document.createElement('div');
  wrap.className = 'pick-wrap';
  wrap.innerHTML = `<div class="pick-back"></div>
    <div class="pick-sheet" role="dialog" aria-modal="true">
      <div class="pick-head"><b>${esc(pickerTitle(sel))}</b><button type="button" class="pick-close" aria-label="إغلاق">✕</button></div>
      ${search ? '<input type="search" class="pick-search" placeholder="🔍 بحث…" autocomplete="off">' : ''}
      <ul class="pick-list" role="listbox">${opts
        .map((o, i) => {
          const [main, sub] = o.textContent.split(' · ');
          const num = /^(\d+)\.\s(.+)$/.exec(main);
          return `<li role="option" data-i="${i}" class="${o.selected ? 'on' : ''} ${o.value === '' ? 'ph' : ''}" aria-selected="${o.selected}">
            ${num ? `<span class="pick-num">${num[1]}</span>` : ''}<span class="pick-main">${esc(num ? num[2] : main)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>
            <span class="pick-tick">✓</span></li>`;
        })
        .join('')}</ul></div>`;
  host.append(wrap);
  document.body.classList.add('no-scroll');
  const close = () => {
    wrap.classList.add('out');
    document.body.classList.remove('no-scroll');
    setTimeout(() => wrap.remove(), 160);
  };
  wrap.querySelector('.pick-back').addEventListener('click', close);
  wrap.querySelector('.pick-close').addEventListener('click', close);
  wrap.querySelector('.pick-list').addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    sel.selectedIndex = Number(li.dataset.i);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    close();
  });
  const input = wrap.querySelector('.pick-search');
  input?.addEventListener('input', () => {
    const q = input.value.trim();
    wrap.querySelectorAll('.pick-list li').forEach((li) => (li.hidden = !!q && !li.textContent.includes(q)));
  });
  wrap.querySelector('.pick-list li.on')?.scrollIntoView({ block: 'center' });
}

function heroBanner({ sub = '', art = '📖', actions = '' } = {}) {
  const hello = 'السلام عليكم';
  const first = esc(String(state.user?.full_name || '').split(' ')[0]);
  const day = new Date().toLocaleDateString('ar-TN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return `<section class="hero"><div>
      <small>${esc(day)}</small>
      <h2>${hello}${first ? `، ${first}` : ''}</h2>
      ${sub ? `<p>${sub}</p>` : ''}
      ${actions ? `<div class="hero-actions">${actions}</div>` : ''}
    </div><div class="hero-art" aria-hidden="true">${art}</div></section>`;
}

// ---------- الأيقونات ----------
const ICON_PATHS = {
  home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10M15 10v10"/>',
  bulb: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
};
const icon = (name) =>
  `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.grid}</svg>`;

const NAV = {
  admin: [['#/home', 'الرئيسية', 'home'], ['#/quran/students', 'الطلبة', 'users'], ['#/benefits', 'الفوائد', 'bulb'], ['#/account', 'حسابي', 'user']],
  // الطالب: الرئيسية (المقرر، الورد، الجدول، ملاحظات الشيخ) · الورد (تسجيل ورد اليوم) · سجلّي (بالأسبوع/بالشهر/بالسنة) · حسابي (البيانات والمحفوظ)
  talib: [['#/home', 'الرئيسية', 'home'], ['#/my-review', 'الورد', 'star'], ['#/my-progress', 'سجلّي', 'calendar'], ['#/benefits', 'الفوائد', 'bulb'], ['#/account', 'حسابي', 'user']],
};

function renderTopbar() {
  const bar = $('#topbar');
  if (!state.user) {
    bar.hidden = true;
    $('#tabbar').hidden = true;
    document.body.classList.remove('shell');
    return;
  }
  bar.hidden = false;
  document.body.classList.add('shell');
  const current = location.hash.split('?')[0];
  const items = NAV[state.user.role] || [];
  const on = (h) => current === h;
  $('#nav').innerHTML = items.map(([h, l]) => `<a href="${h}" class="${on(h) ? 'active' : ''}">${l}</a>`).join('');
  $('#tabbar').hidden = false;
  $('#tabbar').innerHTML = items.map(([h, l, ic]) => `<a href="${h}" class="${on(h) ? 'on' : ''}">${icon(ic)}<span>${l}</span></a>`).join('');
  $('#who-name').textContent = `${state.user.full_name} · ${state.user.role_label}`;
  $('#who-photo').innerHTML = `<a href="#/account" title="حسابي">${avatar(state.user, 'sm')}</a>`;
  // عدد الإشعارات: مرة واحدة عند فتح التطبيق (أو بعد الدخول)، لا عند كل تنقّل بين الصفحات
  showBell();
  if (bellFor !== state.user.id) refreshBell();
}

// ---------- الإشعارات ----------
// لا تحديث دوري (polling) حتى لا تبقى قاعدة البيانات مستيقظة: نجلب العدد فقط
// (1) عند فتح التطبيق أو الدخول، و(2) عند عودة المستخدم إلى التبويب. ولا نسأل أبدًا والتبويب مخفي.
let bellFor = null; // المستخدم الذي جُلب له العدد في هذه الصفحة
const showBell = () => {
  const el = $('#bell');
  if (el) el.hidden = !state.user;
  if ($('#cup')) $('#cup').hidden = !state.user;
};
const setBell = (unread) => {
  const el = $('#bell');
  if (!el) return;
  const b = el.querySelector('b');
  b.textContent = unread > 9 ? '9+' : unread;
  b.hidden = !unread;
  el.classList.toggle('ring', unread > 0);
};
async function refreshBell() {
  showBell();
  if (!state.user || document.hidden) return;
  bellFor = state.user.id;
  try {
    const { unread } = await api('GET', '/api/notifications/count');
    setBell(unread);
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.user) refreshBell();
});

const fmtAgo = (t) => {
  const m = Math.round((Date.now() - new Date(t)) / 60000);
  if (m < 1) return 'الآن';
  if (m < 60) return `منذ ${m} د`;
  const h = Math.round(m / 60);
  if (h < 24) return `منذ ${h} س`;
  const d = Math.round(h / 24);
  return d === 1 ? 'أمس' : d < 30 ? `منذ ${d} أيام` : new Date(t).toLocaleDateString('ar-TN');
};
async function viewNotifications(el) {
  const { notifications: list } = await api('GET', '/api/notifications');
  const ico = { benefit: '💡', note: '📝', signup: '🙋', absence: '⚠️' };
  el.innerHTML = `<div class="page-head"><h2>🔔 الإشعارات</h2>
      ${list.length ? '<button type="button" class="btn small ghost" id="nt-clear">مسح الكل</button>' : ''}</div>
    ${list.length
      ? `<ul class="notifs">${list.map((n) => `<li class="${n.read ? '' : 'unread'}"><a href="${esc(n.link || '#/home')}">
          <span class="nt-ico">${ico[n.kind] || '🔔'}</span>
          <span class="nt-txt"><b>${esc(n.title.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ''))}</b>${n.body ? `<small>${esc(n.body)}</small>` : ''}
          <small class="muted">${fmtAgo(n.created_at)}</small></span></a></li>`).join('')}</ul>`
      : '<div class="card empty-state"><span>🔔</span><p>لا توجد إشعارات. ستصلك هنا الفوائد والملاحظات الجديدة.</p></div>'}`;
  $('#nt-clear')?.addEventListener('click', async () => {
    if (!confirmAction('مسح كل الإشعارات؟')) return;
    await api('DELETE', '/api/notifications');
    viewNotifications(el);
  });
  if (list.some((n) => !n.read)) await api('POST', '/api/notifications/read').catch(() => {});
  setBell(0); // قُرئت كلها: نصفّر العدّاد محليًا دون طلب جديد
}

$('#logout').addEventListener('click', async () => {
  await api('POST', '/api/logout').catch(() => {});
  bellFor = null;
  state.user = null;
  location.hash = '#/login';
});

// ---------- الدخول ----------
function viewLogin(el) {
  el.innerHTML = `<div class="login">
    <img src="logo.svg" alt="" class="login-logo">
    <h1>رسوخ</h1>
    <p class="muted">متابعة حفظ القرآن الكريم ومراجعته</p>
    <p class="ayah">﴿وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا﴾</p>
    <form id="login-form" class="card">
      <label>اسم المستخدم<input name="username" required autocomplete="username" dir="auto"></label>
      <label>كلمة السر<span class="pw"><input name="password" type="password" required autocomplete="current-password">
        <button type="button" class="pw-eye" id="pw-eye" aria-label="إظهار كلمة السر">👁</button></span></label>
      <p class="error" id="login-error" hidden></p>
      <button class="btn block" type="submit">دخول</button>
    </form>
    <div id="google-box" class="card google-box" hidden>
      <p><b>طالب جديد؟</b> سجّل بحساب Google، والشيخ يؤكّد تسجيلك. (ومن له حساب مربوط بـ Google يدخل به مباشرة.)</p>
      <div id="google-btn"></div></div>
    <p class="muted small">ليس لديك حساب؟ سجّل بـ Google أو اطلبه من شيخك.</p>
  </div>`;
  setupGoogleLogin();
  $('#pw-eye').addEventListener('click', () => {
    const i = $('#login-form input[name=password]');
    i.type = i.type === 'password' ? 'text' : 'password';
  });
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const { user } = await api('POST', '/api/login', formData(e.target));
      state.user = user;
      location.hash = '#/home';
    } catch (err) {
      $('#login-error').textContent = err.message;
      $('#login-error').hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
}

async function viewAccount(el) {
  const u = state.user;
  const talib = u.role === 'talib';
  const p = talib ? (await api('GET', '/api/me/profile')).profile || {} : {};
  const hz = talib ? (await api('GET', `/api/quran/students/${u.id}`)).student : null;
  const memH = hz ? hz.solid_hizb + hz.weak_hizb : 0;
  el.innerHTML = `<div class="card narrow"><h2>حسابي</h2>
      <div class="me-photo">${avatar(u, 'xl')}
        <div><b>${esc(u.full_name)}</b><small class="muted">${esc(u.role_label)} · <span dir="ltr">${esc(u.username)}</span></small>
          <span class="q-actions"><label class="btn small ghost file-btn">📷 تغيير الصورة<input type="file" id="me-photo" accept="image/*" hidden></label>
          ${u.has_photo ? '<button type="button" class="btn small ghost danger" id="me-photo-del">حذف الصورة</button>' : ''}</span></div></div>
      <form id="me-form">
        ${talib ? `<div class="row"><label>الاسم<input name="first_name" required maxlength="60" value="${esc(p.first_name || '')}"></label>
            <label>اللقب<input name="last_name" maxlength="60" value="${esc(p.last_name || '')}"></label></div>
          <div class="row"><label>العمر<input name="age" type="number" min="3" max="99" value="${p.age ?? ''}"></label>
            <label>الهاتف (أو هاتف الولي)<input name="phone" type="tel" value="${esc(u.phone || '')}"></label></div>`
        : `<label>الاسم<input name="full_name" required value="${esc(u.full_name)}"></label>
          <label>الهاتف<input name="phone" type="tel" value="${esc(u.phone || '')}"></label>
          <label>البريد الإلكتروني (يمكن الدخول به)<input name="email" type="email" dir="ltr" value="${esc(u.email || '')}"></label>`}
        <button class="btn" type="submit">حفظ بياناتي</button></form></div>
    ${talib ? `<div class="card narrow"><div class="section-head"><h3>📗 محفوظي</h3><a class="btn small" href="#/my-hifz">تحديد المحفوظ</a></div>
      <div class="mem-big"><div class="mem-ring" style="--p:${Math.round((memH / 60) * 100)}"><b>${Math.round((memH / 60) * 100)}%</b></div>
        <div><b>${num(memH)} حزب من 60</b><small>نسبة محفوظك من القرآن الكريم</small><small>يُراجَع كله مرة في الأسبوع</small></div></div>
      ${bar(memH, 60, 'ok')}</div>` : ''}
    <div class="card narrow"><h3>تغيير كلمة السر</h3>
      <form id="pw-form"><label>كلمة السر الحالية<input name="current" type="password" required autocomplete="current-password"></label>
        <label>كلمة السر الجديدة<input name="next" type="password" required minlength="6" autocomplete="new-password"></label>
        <button class="btn" type="submit">تغيير</button></form></div>
    <div class="card narrow" id="g-card"></div>
    ${u.role === 'admin' ? '<div class="card narrow" id="admins"></div>' : ''}`;
  googleAccountCard($('#g-card'));
  if (u.role === 'admin') adminsCard($('#admins'));
  const after = (user) => {
    state.user = user;
    renderTopbar();
    viewAccount(el);
  };
  $('#me-photo').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      after((await api('PUT', '/api/me/photo', { image: await resizePhoto(f) })).user);
      toast('تم تغيير الصورة ✓');
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('#me-photo-del')?.addEventListener('click', async () => {
    if (!confirmAction('حذف صورتك؟')) return;
    after((await api('DELETE', '/api/me/photo')).user);
  });
  $('#me-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      after((await api('PUT', '/api/me', formData(e.target))).user);
      toast('تم الحفظ ✓');
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('POST', '/api/me/password', formData(e.target));
      e.target.reset();
      toast('تم تغيير كلمة السر ✓');
    } catch (err) {
      toast(err.message, true);
    }
  });
}

// المشرفون (الشيخ والإدارة): نفس الصلاحيات
async function adminsCard(box) {
  const { admins } = await api('GET', '/api/admins');
  box.innerHTML = `<div class="section-head"><h3>المشرفون</h3><button type="button" class="btn small" id="adm-add">＋ مشرف</button></div>
    <p class="muted small">كل مشرف (الشيخ أو الإدارة) له نفس الصلاحيات: الطلبة، المجموعات، المحفوظ، المراجعة، التقييم.</p>
    <ul class="levels">${admins
      .map((a) => `<li><span>${avatar(a, 'sm')} <b>${esc(a.full_name)}</b> <span class="muted small" dir="ltr">${esc(a.username)}</span>${a.id === state.user.id ? ' <span class="pill">أنت</span>' : ''}</span>
        <span class="row-actions"><button type="button" class="btn small ghost" data-edit="${a.id}">تعديل</button>
        ${a.id === state.user.id ? '' : `<button type="button" class="btn small ghost danger" data-del="${a.id}">حذف</button>`}</span></li>`)
      .join('')}</ul>`;
  const form = (a) =>
    openModal(
      a ? 'تعديل حساب المشرف' : 'مشرف جديد',
      `<label>الاسم<input name="full_name" required value="${esc(a?.full_name || '')}" placeholder="مثال: الشيخ أيوب"></label>
       ${a ? '' : '<label>اسم المستخدم<input name="username" required dir="ltr" autocomplete="off"></label>'}
       <label>الهاتف<input name="phone" type="tel" value="${esc(a?.phone || '')}"></label>
       <label>${a ? 'كلمة سر جديدة (اختياري)' : 'كلمة السر'}<input name="password" ${a ? '' : 'required'} minlength="6" autocomplete="new-password"></label>`,
      async (data) => {
        await api(a ? 'PUT' : 'POST', a ? `/api/admins/${a.id}` : '/api/admins', data);
        toast('تم الحفظ ✓');
        adminsCard(box);
      }
    );
  $('#adm-add').addEventListener('click', () => form(null));
  box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => form(admins.find((a) => a.id === Number(b.dataset.edit)))));
  box.querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirmAction('حذف حساب هذا المشرف؟')) return;
      await api('DELETE', `/api/admins/${b.dataset.del}`).catch((e) => toast(e.message, true));
      adminsCard(box);
    })
  );
}

// ---------- التوجيه (quran.js يضيف مساراته) ----------
const routes = [
  [/^#\/login$/, viewLogin],
  [/^#\/account$/, viewAccount],
  [/^#\/notifications$/, viewNotifications],
  [/^#\/home$/, (el) => (state.user.role === 'talib' ? viewQuranStudent(el, state.user.id, '', 'home') : viewQuranHome(el))],
];

let navCount = 0;
async function router() {
  const hash = location.hash || '#/';
  if (!state.user && hash !== '#/login') {
    try {
      state.user = (await api('GET', '/api/me')).user;
    } catch {
      location.hash = '#/login';
      return;
    }
  }
  if ($('#modal').open) $('#modal').close();
  if (state.user && (hash === '#/' || hash === '#/login')) {
    location.hash = '#/home';
    return;
  }
  renderTopbar();
  const nav = ++navCount;
  for (const [re, view] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    const el = $('#view');
    el.innerHTML = '<p class="muted loading">جاري التحميل…</p>';
    try {
      await view(el, ...m.slice(1));
      enhanceSelects(el);
    } catch (err) {
      if (nav === navCount) el.innerHTML = `<div class="card"><p class="error">${esc(err.message)}</p><p><button class="btn small ghost" onclick="location.reload()">إعادة تحميل الصفحة</button></p></div>`;
    }
    window.scrollTo(0, 0);
    return;
  }
  location.hash = state.user ? '#/home' : '#/login';
}
window.addEventListener('hashchange', router);
