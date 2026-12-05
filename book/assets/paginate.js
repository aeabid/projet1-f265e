// ترقيم الكتاب : توزيع الكتل على صفحات A4 ثابتة دون فراغات، ثمّ الأرقام والفهرس.
(async function () {
  await document.fonts.ready;
  const src = document.getElementById('src');
  const book = document.getElementById('book');
  const info = { pages: 0, readingCover: 0, overflow: [] };
  const MM = 96 / 25.4;

  let curGroup = 'w';
  function newPage(ch) {
    const p = document.createElement('div');
    p.className = 'page flowpage' + (curGroup === 'p' ? ' pp' : '');
    p.dataset.sec = ch.dataset.sec;
    const num = ch.dataset.num ? `<b>${ch.dataset.num}</b>` : '';
    p.innerHTML = `<div class="deco d1"></div><div class="deco d2"></div>
      <div class="tab"><small>${ch.dataset.tab}</small>${num}</div>
      <div class="content"></div>
      <div class="foot"><span class="pn"></span></div>`;
    book.appendChild(p);
    return p.querySelector('.content');
  }
  const overflows = (c) => c.scrollHeight > c.clientHeight + 1;
  const kind = (b) => {
    const f = b.firstElementChild;
    if (!f) return '';
    if (f.classList.contains('ex') && !f.classList.contains('chal')) return 'ex';
    if (f.classList.contains('cor')) return 'cor';
    return '';
  };
  const isBreak = (b) => b.innerHTML.includes('<!--pagebreak-->');

  const isKeep = (b) => b && (b.innerHTML.includes('<!--keep-->') || (b.firstElementChild && b.firstElementChild.matches('h3.bar')));
  // توزيع الفراغ المتبقّي : أوّلًا على مساحات الكتابة، ثمّ بين الكتل
  function fill(c) {
    const last = c.lastElementChild;
    if (!last) return;
    let free = c.clientHeight - (last.offsetTop + last.offsetHeight) - 1;
    if (free < 2) return;
    const grow = Array.from(c.querySelectorAll('.wline, table.cls td, table.fillt tr, table.blank td, .ord .wline'));
    if (grow.length) {
      const per = Math.min(free / grow.length, 25 * MM);
      grow.forEach((g) => (g.style.height = g.getBoundingClientRect().height + per + 'px'));
      if (overflows(c)) grow.forEach((g) => (g.style.height = g.getBoundingClientRect().height - per + 'px'));
      free = c.clientHeight - (last.offsetTop + last.offsetHeight) - 1;
    }
    const kids = Array.from(c.children).slice(0, -1).filter((k) => !isKeep(k) && !k.querySelector('.lhead'));
    const targets = kids.length ? kids : Array.from(c.children).slice(0, -1);
    if (free > 2 && targets.length) {
      const gap = free / targets.length;
      targets.forEach((k) => (k.style.marginBottom = parseFloat(getComputedStyle(k).marginBottom) + gap + 'px'));
    }
  }

  for (const el of Array.from(src.children)) {
    if (el.classList.contains('cover-page')) {
      el.classList.add('page');
      book.appendChild(el);
      continue;
    }
    const q = Array.from(el.children);
    curGroup = q.length && q[0].classList.contains('p') ? 'p' : 'w';
    const pagesOfChapter = [];
    let content = newPage(el);
    pagesOfChapter.push(content);
    const closePage = () => { fill(content); content = newPage(el); pagesOfChapter.push(content); };
    let renumbered = false;

    while (q.length) {
      const b = q[0];
      if (isBreak(b) && !renumbered) {
        // إعادة ترقيم التّمارين حسب ترتيبها الجديد، وترتيب الإصلاح وفقه
        renumbered = true;
        const order = {};
        let n = 0;
        pagesOfChapter.forEach((c) => c.querySelectorAll('.ex').forEach((ex) => {
          n += 1; order[ex.dataset.n] = n; ex.querySelector('.exn').textContent = n;
        }));
        const cors = q.filter((x) => kind(x) === 'cor');
        cors.sort((a, z) => order[a.firstElementChild.dataset.n] - order[z.firstElementChild.dataset.n]);
        const start = q.findIndex((x) => kind(x) === 'cor');
        if (start >= 0) {
          let k = 0;
          for (let i = start; i < q.length; i++) if (kind(q[i]) === 'cor') q[i] = cors[k++];
          cors.forEach((x) => (x.querySelector('.exn').textContent = order[x.firstElementChild.dataset.n]));
        }
      }
      const g = b.classList.contains('p') ? 'p' : 'w';
      if (g !== curGroup) {
        curGroup = g;
        const last = content.lastElementChild;
        const used = last ? last.offsetTop + last.offsetHeight : 0;
        if (content.children.length && pagesOfChapter.length > 1 && used < content.clientHeight * 0.5) {
          // صفحةٌ بنفسجيّةٌ شبهُ فارغة : تصيرُ بيضاء وتستقبلُ التّمارين بعد بقايا القاعدة
          content.closest('.page').classList.remove('pp');
          Array.from(content.children).forEach((x) => { x.classList.remove('p'); x.classList.add('w'); });
        } else if (content.children.length) closePage();
        else content.closest('.page').classList.toggle('pp', g === 'p');
      }
      content.appendChild(b);
      if (!overflows(content)) { q.shift(); continue; }
      if (content.children.length === 1) {
        info.overflow.push(el.dataset.run + ' :: ' + b.textContent.slice(0, 60));
        q.shift();
        continue;
      }
      b.remove();
      // عنوانٌ في أسفل الصّفحة يرحلُ مع ما بعده
      while (isKeep(content.lastElementChild) && content.children.length > 1) q.unshift(content.lastElementChild), content.lastElementChild.remove();
      // ملءُ الفراغ بتمرينٍ لاحقٍ يتّسعُ له المكان
      const k = kind(q[0]);
      if (k) {
        for (let i = 1; i < Math.min(q.length, 8); i++) {
          if (kind(q[i]) !== k) continue;
          content.appendChild(q[i]);
          if (overflows(content)) q[i].remove();
          else { q.splice(i, 1); i--; }
        }
      }
      closePage();
    }
  }
  src.remove();

  const pages = Array.from(book.children);
  pages.forEach((p, i) => {
    const pn = p.querySelector('.pn');
    if (pn) pn.textContent = i + 1;
  });
  const pageOf = (id) => {
    const t = document.getElementById(id);
    return t ? pages.indexOf(t.closest('.page')) + 1 : 0;
  };
  info.readingCover = pageOf('S-mutalaa');
  document.querySelectorAll('.pg[data-ref]').forEach((s) => (s.textContent = pageOf(s.dataset.ref) || ''));
  document.querySelectorAll('.pg[data-marja]').forEach((s) => {
    s.textContent = info.readingCover + 1 + (parseInt(s.dataset.marja, 10) - window.READING_START);
  });
  info.pages = pages.length;
  window.__info = info;
  window.__done = true;
})();
