'use strict';
// «المرافق»: محادثة بين التلميذ ومرافقه (المشرف). التلميذ يرى محادثته، والمشرف يرى كل التلاميذ

const fmtTime = (iso) => {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(d);
  const hm = new Intl.DateTimeFormat('fr-TN', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Tunis' }).format(d);
  return day === today() ? hm : day === addDays(today(), -1) ? `أمس ${hm}` : `${fmt(day)} ${hm}`;
};

// عدد الرسائل غير المقروءة (للنقطة على زرّ «المرافق»)
async function refreshChatDot() {
  let n = 0;
  if (S.me?.is_admin) {
    const { data } = await sb.rpc('chat_inbox');
    n = (data || []).reduce((a, r) => a + (r.unread || 0), 0);
  } else if (S.memberId) {
    const { count } = await sb.from('messages').select('id', { count: 'exact', head: true }).eq('member_id', S.memberId).eq('from_admin', true).is('read_at', null);
    n = count || 0;
  }
  const dot = $('#chat-dot');
  if (dot) { dot.hidden = !n; dot.textContent = n || ''; }
}

async function renderChat() {
  if (S.me.is_admin && !S.chatWith) return chatInbox();
  const mid = S.me.is_admin ? S.chatWith : S.memberId;
  const [{ data: msgs }] = await Promise.all([
    sb.from('messages').select('id, from_admin, body, created_at, read_at').eq('member_id', mid).order('created_at'),
    sb.rpc('mark_read', { p_member: mid }),
  ]);
  S.chatCount = (msgs || []).length;
  const other = S.me.is_admin ? (S.inbox || []).find((r) => r.member_id === mid) : null;
  const title = S.me.is_admin ? esc(other?.name || 'التلميذ') : 'المرافق';
  let lastDay = '';
  const items = (msgs || []).map((m) => {
    const mine = m.from_admin === !!S.me.is_admin;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date(m.created_at));
    const sep = day !== lastDay ? `<div class="cm-day">${day === today() ? 'اليوم' : day === addDays(today(), -1) ? 'أمس' : `${dayName(day)} ${fmt(day)}`}</div>` : '';
    lastDay = day;
    return `${sep}<div class="cm ${mine ? 'me' : 'them'}"><p>${esc(m.body).replace(/\n/g, '<br>')}</p><small>${fmtTime(m.created_at)}${mine && m.read_at ? ' · ✓✓' : ''}</small></div>`;
  }).join('');
  return `<header class="sub-head">${S.me.is_admin ? `<button type="button" class="back" data-chat-back aria-label="رجوع">${ICON.right}</button>` : ''}
      ${S.me.is_admin && other ? avatar(other.member_id, other.name, other.avatar_url, 'sm') : '<span class="chat-av">🧑‍🏫</span>'}
      <div><h1>${title}</h1><small>${S.me.is_admin ? 'ملاحظات ومحادثة مع التلميذ' : 'ملاحظات مرافقك، واسأله ما شئت'}</small></div></header>
    <section class="chat" id="chat-box">
      ${items || `<div class="chat-empty"><span>💬</span><b>${S.me.is_admin ? 'لا رسائل بعد' : 'مرافقك هنا ليساعدك'}</b><small>${S.me.is_admin ? 'اكتب ملاحظة أو تشجيعًا للتلميذ.' : 'اكتب سؤالك أو أخبره بتقدّمك.'}</small></div>`}
    </section>
    <form class="chat-in" id="chat-form">
      <textarea id="chat-text" rows="1" maxlength="2000" placeholder="${S.me.is_admin ? 'ملاحظة أو رسالة للتلميذ…' : 'اكتب رسالتك…'}"></textarea>
      <button class="btn" type="submit" aria-label="إرسال"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4 3 11l7 2 2 7z"/><path d="m10 13 4-4"/></svg></button>
    </form>`;
}

async function chatInbox() {
  const { data } = await sb.rpc('chat_inbox');
  S.inbox = data || [];
  return `<header class="sub-head"><span class="chat-av">💬</span><div><h1>المرافقة</h1><small>محادثة مع كل تلميذ وملاحظات له</small></div></header>
    <div class="ch-list">${S.inbox.map((r) => `<button type="button" class="ch-card inbox ${r.unread ? 'unread' : ''}" data-chat-with="${r.member_id}" style="--c:#61038d">
      ${avatar(r.member_id, r.name, r.avatar_url, 'sm')}
      <span class="ch-body"><b>${esc(r.name)}</b><small>${r.last_body ? `${r.last_from_admin ? 'أنت: ' : ''}${esc(r.last_body)}` : 'لا رسائل بعد'}</small></span>
      <span class="ch-side">${r.unread ? `<span class="ch-pill cta">${r.unread}</span>` : r.last_at ? `<small class="muted">${fmtTime(r.last_at)}</small>` : ''}</span>
    </button>`).join('') || '<div class="card empty"><p class="muted">لا يوجد تلاميذ مقبولون بعد.</p></div>'}</div>`;
}

function bindChat(v) {
  v.querySelectorAll('[data-chat-with]').forEach((b) => b.addEventListener('click', () => { S.chatWith = Number(b.dataset.chatWith); render(); }));
  v.querySelector('[data-chat-back]')?.addEventListener('click', () => { S.chatWith = null; render(); });
  const box = $('#chat-box');
  if (box) box.lastElementChild?.scrollIntoView({ block: 'end' });
  const ta = $('#chat-text');
  ta?.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; });
  ta?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && innerWidth > 700) { e.preventDefault(); $('#chat-form').requestSubmit(); } });
  $('#chat-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = ta.value.trim();
    if (!body) return;
    const btn = e.submitter;
    if (btn) btn.disabled = true;
    const mid = S.me.is_admin ? S.chatWith : S.memberId;
    const { error } = await sb.from('messages').insert({ member_id: mid, body });
    if (error) { if (btn) btn.disabled = false; return toast('تعذّر الإرسال.', true); }
    FX.chime();
    render();
  });
  // تحديث المحادثة كل 15 ثانية ما دامت مفتوحة
  clearInterval(S.chatTimer);
  if (S.tab === 'chat' && (!S.me.is_admin || S.chatWith)) {
    S.chatTimer = setInterval(async () => {
      if (S.tab !== 'chat' || document.activeElement === $('#chat-text') && $('#chat-text').value) return;
      const mid = S.me.is_admin ? S.chatWith : S.memberId;
      const { count } = await sb.from('messages').select('id', { count: 'exact', head: true }).eq('member_id', mid);
      if (count !== S.chatCount) render();
    }, 15000);
  }
}
