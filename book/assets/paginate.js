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
  const usedOf = (c) => { const l = c.lastElementChild; return l ? (l.offsetTop + l.offsetHeight) / c.clientHeight : 0; };
  // صفحةٌ أخيرةٌ شبهُ فارغة : ننقلُ إليها كتلًا من الصّفحة السّابقة حتّى تتوازن الصّفحتان
  function balance(list) {
    if (list.length < 2) return;
    const tail = list[list.length - 1], prev = list[list.length - 2];
    for (let guard = 0; guard < 40 && usedOf(tail) < 0.5 && usedOf(prev) > usedOf(tail); guard++) {
      const pl = prev.lastElementChild;
      if (!pl || (prev.children.length < 2 && !(pl.classList.contains('corgrid') && pl.children.length > 1))) break;
      let undo;
      if (pl.classList.contains('corgrid')) {
        const item = pl.lastElementChild;
        let tg = tail.firstElementChild;
        if (!tg || !tg.classList.contains('corgrid')) { tg = document.createElement('div'); tg.className = 'corgrid'; tail.insertBefore(tg, tail.firstChild); }
        tg.insertBefore(item, tg.firstChild);
        const plGone = !pl.children.length;
        if (plGone) pl.remove();
        undo = () => { if (plGone) prev.appendChild(pl); pl.appendChild(item); if (!tg.children.length) tg.remove(); };
      } else {
        if (isKeep(pl)) break;
        tail.insertBefore(pl, tail.firstChild);
        const extra = [];
        while (isKeep(prev.lastElementChild) && prev.children.length > 1) { extra.push(prev.lastElementChild); tail.insertBefore(prev.lastElementChild, tail.firstChild); }
        undo = () => { extra.reverse().forEach((x) => prev.appendChild(x)); prev.appendChild(pl); };
      }
      if (overflows(tail) || usedOf(tail) > usedOf(prev) + 0.15) { undo(); break; }
    }
    fill(prev);
  }

  // توزيع الفراغ المتبقّي : أوّلًا على مساحات الكتابة، ثمّ بين الكتل
  function fill(c) {
    const last = c.lastElementChild;
    if (!last) return;
    // إصلاحٌ في عمودين لا يملأ الصّفحة : نجعله عمودًا واحدًا
    const grid = c.querySelector('.corgrid:last-child');
    if (grid) {
      grid.style.columns = 'auto'; grid.style.columnCount = 'auto';
      if (overflows(c)) { grid.style.columns = ''; grid.style.columnCount = ''; }
      else {
        const items = Array.from(grid.children);
        const fr = c.clientHeight - (last.offsetTop + last.offsetHeight) - 1;
        if (fr > 2 && items.length > 1) items.slice(0, -1).forEach((k) => (k.style.marginBottom = parseFloat(getComputedStyle(k).marginBottom) + fr * 0.94 / (items.length - 1) + 'px'));
        if (overflows(c)) items.forEach((k) => (k.style.marginBottom = ''));
      }
    }
    let free = c.clientHeight - (last.offsetTop + last.offsetHeight) - 1;
    if (free < 2) return;
    const grow = Array.from(c.querySelectorAll('.wline, table.cls td, table.fillt tr, table.blank td, .ord .wline'));
    if (grow.length) {
      const per = Math.min(free * 0.97 / grow.length, 70 * MM);
      grow.forEach((g) => (g.style.height = g.getBoundingClientRect().height + per + 'px'));
      if (overflows(c)) grow.forEach((g) => (g.style.height = g.getBoundingClientRect().height - per + 'px'));
      free = c.clientHeight - (last.offsetTop + last.offsetHeight) - 1;
    }
    const kids = Array.from(c.children).slice(0, -1).filter((k) => !isKeep(k) && !k.querySelector('.lhead'));
    const targets = kids.length ? kids : Array.from(c.children).slice(0, -1);
    if (free > 2 && targets.length) {
      const gap = free * 0.97 / targets.length;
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
    curGroup = 'w';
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
      const g = 'w';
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
      // الإصلاح في عمودين
      let host = content;
      if (kind(b) === 'cor') {
        let grid = content.lastElementChild;
        if (!grid || !grid.classList.contains('corgrid')) {
          grid = document.createElement('div');
          grid.className = 'corgrid';
          content.appendChild(grid);
        }
        host = grid;
      }
      host.appendChild(b);
      if (!overflows(content)) { q.shift(); continue; }
      if (host !== content && host.children.length === 1 && content.children.length > 1) {
        host.remove();
      }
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
          const tgt = (k === 'cor' && content.lastElementChild && content.lastElementChild.classList.contains('corgrid')) ? content.lastElementChild : content;
          tgt.appendChild(q[i]);
          if (overflows(content)) q[i].remove();
          else { q.splice(i, 1); i--; }
        }
      }
      closePage();
    }
    balance(pagesOfChapter);
    fill(content);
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
