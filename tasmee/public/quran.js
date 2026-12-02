// 📖 المسمّع الذكي — المصحف (قالون) ومحرّك المقارنة بين ما يُسمع والنص المعتمد
// يعمل في المتصفح (window.Quran) وفي Node للاختبارات (module.exports)
(function (root) {
  'use strict';

  const BASMALA = 'بِسْمِ اِ۬للَّهِ اِ۬لرَّحْمَٰنِ اِ۬لرَّحِيمِ';
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const arNum = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d]);

  // ---------- توحيد الكتابة ----------
  // النص العثماني (قالون) وما يكتبه محرّك التعرّف على الصوت مختلفان في الرسم: نقارن الهيكل لا الشكل
  function normalize(w) {
    return String(w || '')
      .replace(/[ً-ٰٟۖ-ۭـࣰ-ࣿ]/g, '') // التشكيل والعلامات القرآنية والألف الخنجرية والمدّ
      .replace(/[ٱأإآٲٳ]/g, 'ا')
      .replace(/[ىےۍ]/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/ء/g, '')
      .replace(/[^ء-ي]/g, '');
  }
  // أضعف: دون الألف (العالمين/العلمين، إبراهيم/إبرهيم)، والواو التي تُكتب مكان الألف (الصلوة/الصلاة، الزكوة، الحيوة)
  // لا نحذف الواو والياء عمومًا حتى لا يُقبل «يولد» مكان «يلد»
  const loose = (w) => {
    const v = w.replace(/وه$/, 'اه').replace(/وا$/, 'ا');
    return v.length > 2 ? v[0] + v.slice(1).replace(/ا/g, '') : v;
  };

  function lev(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // تشابه كلمتين (موحّدتين) من 0 إلى 1
  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const la = loose(a);
    const lb = loose(b);
    if (la === lb) return 0.95;
    // «و» و«ف» و«ب» و«ل» الملتصقة: «والله» = «و» + «الله»
    const r1 = 1 - lev(a, b) / Math.max(a.length, b.length);
    const r2 = la.length && lb.length ? 1 - lev(la, lb) / Math.max(la.length, lb.length) : 0;
    return Math.max(r1, r2 - 0.05);
  }
  // عتبة القبول: الكلمات القصيرة تحتاج تطابقًا شبه تام
  const accept = (exp, sim) => (exp.length <= 3 ? sim >= 0.94 : exp.length <= 5 ? sim >= 0.74 : sim >= 0.7);

  // ---------- المصحف ----------
  function build(data) {
    const ayahs = data.ayahs.map((a, i) => ({
      id: i + 1, sura: a[0], aya: a[1], page: a[2], juz: a[3], line: a[4], text: a[6],
      words: a[6].split(/\s+/).filter((w) => w && w !== '۞'),
      // الرسم الإملائي لكل كلمة (كما تكتبه خدمات التعرّف على الصوت)، وكلمة حفص في مواضع الخلاف
      imla: a[7] ? a[7].split('|') : null,
      alt: a[8] || null,
      // سطر كل كلمة في الصفحة ('a' = 1 … 'o' = 15؛ حرف كبير = في الصفحة الموالية)
      lines: a[9] || null,
      quarterStart: false,
    }));
    const suraStart = [];
    ayahs.forEach((a) => {
      if (a.aya === 1) suraStart[a.sura] = a.id;
    });
    data.quarters.forEach((id) => (ayahs[id - 1].quarterStart = true));
    const quarterOf = (id) => {
      let q = 0;
      while (q + 1 < data.quarters.length && data.quarters[q + 1] <= id) q++;
      return q; // 0..239
    };
    const pages = [];
    for (const a of ayahs) (pages[a.page] ||= []).push(a.id);
    const suras = data.suras.map(([name, count], i) => ({ n: i + 1, name, count, start: suraStart[i + 1], end: suraStart[i + 1] + count - 1 }));
    const juzStart = [];
    for (const a of ayahs) if (!juzStart[a.juz]) juzStart[a.juz] = a.id;
    const range = {
      sura: (n) => [suras[n - 1].start, suras[n - 1].end],
      juz: (n) => [juzStart[n], n < 30 ? juzStart[n + 1] - 1 : ayahs.length],
      hizb: (n) => [data.quarters[(n - 1) * 4], n < 60 ? data.quarters[n * 4] - 1 : ayahs.length],
      quarter: (q) => [data.quarters[q], q + 1 < 240 ? data.quarters[q + 1] - 1 : ayahs.length], // q من 0 إلى 239
      page: (p) => [pages[p][0], pages[p][pages[p].length - 1]],
    };
    const ref = (id) => {
      const a = ayahs[id - 1];
      return a ? `${suras[a.sura - 1].name} ${a.aya}` : '';
    };
    const hizbLabel = (q) => {
      const h = Math.floor(q / 4) + 1;
      return ['', 'ربع ', 'نصف ', 'ثلاثة أرباع '][q % 4] + `الحزب ${h}`;
    };

    // المتشابهات: آيات تبدأ بنفس الكلمتين (أو الثلاث) في مواضع مختلفة، ضمن مجموعة آيات
    function similarGroups(ids) {
      const set = new Set(ids);
      const map = new Map();
      for (const id of ids) {
        const w = ayahs[id - 1].words.map(normalize).filter(Boolean);
        if (w.length < 3) continue;
        const key = w.slice(0, 3).join(' ');
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(id);
      }
      return [...map.values()].filter((g) => g.length >= 2 && g.every((id) => set.has(id)));
    }

    // أسطر صفحة: [سطر 1..15] كل سطر: { head: رقم السورة } أو { basmala } أو قائمة [{ id, wi }] و{ id, mark }
    function pageLines(p) {
      const ids = [...(pages[p] || [])];
      const prevIds = pages[p - 1] || [];
      const lastPrev = prevIds.length ? ayahs[prevIds[prevIds.length - 1] - 1] : null;
      if (lastPrev && lastPrev.lines && /[A-Z]/.test(lastPrev.lines)) ids.unshift(lastPrev.id);
      const lines = [];
      const at = (l) => (lines[l] ||= []);
      for (const id of ids) {
        const a = ayahs[id - 1];
        const own = a.page === p; // كلمات هذه الصفحة: حروف صغيرة إن كانت الآية تبدأ هنا، وكبيرة إن بدأت في السابقة
        let last = null;
        a.words.forEach((w, wi) => {
          const ch = a.lines ? a.lines[wi] : 'a';
          const next = ch >= 'A' && ch <= 'Z';
          if (next === own) return;
          const l = ch.toLowerCase().charCodeAt(0) - 96;
          at(l).push({ id, wi });
          last = l;
        });
        const lastCh = a.lines ? a.lines[a.lines.length - 1] : 'a';
        const endsHere = own ? !(lastCh >= 'A' && lastCh <= 'Z') : true;
        if (last && endsHere) at(last).push({ id, mark: true });
        if (own && a.aya === 1 && a.lines) {
          const l = a.lines.charCodeAt(0) - 96;
          if (a.sura === 9) lines[l - 1] = { head: a.sura };
          else {
            lines[l - 2] = { head: a.sura };
            lines[l - 1] = { basmala: true };
          }
        }
      }
      const n = Math.max(p <= 2 ? 0 : 15, lines.length - 1);
      const out = [];
      for (let l = 1; l <= n; l++) out.push(lines[l] || []);
      return out;
    }

    return { ayahs, suras, pages, quarters: data.quarters, range, ref, quarterOf, hizbLabel, similarGroups, pageLines, riwaya: data.riwaya, source: data.source };
  }

  // ---------- محرّك التسميع (الإصدار 2) ----------
  // المبدأ: لا نحكم على الطالب إلا بما نحن متأكّدون منه.
  // 1) المقارنة بالرسم الإملائي لكل كلمة (من نص حفص لمجمع الملك فهد، ولقراءة قالون في مواضع الخلاف) — صارمة:
  //    «يعلمون» ليست «تعلمون»، و«قال» ليست «قل».
  // 2) محاذاة كاملة لكل ما يُسمع مع النص (برمجة ديناميكية) بدل الحكم كلمة بكلمة: كلمة لم يلتقطها المحرّك
  //    لا تُحسب إسقاطًا، وكلمة زائدة من ضجيج لا تُحسب خطأً.
  // 3) ثلاث درجات: صحيح، خطأ مؤكَّد، «للمراجعة» (لا يُحسب على الطالب ويحكم فيه المشرف):
  //    - المحرّك سمع قراءة حفص في موضع خلاف (انحياز المحرّك أو خلط الروايات)؛
  //    - فرق حرف واحد في وسط كلمة طويلة (غالبًا خطأ إملائي من المحرّك)؛
  //    - كلمة قصيرة واحدة لم تُسمع؛ أو كلمة زائدة.
  // 4) البدائل التي يقترحها المحرّك (حتى 5): إن ظهرت الكلمة الصحيحة في أحدها فهي صحيحة.
  const IGNORE = new Set(['اعوذ', 'بالله', 'من', 'الشيطان', 'الرجيم', 'بسم', 'الله', 'الرحمن', 'الرحيم', 'صدق', 'العظيم', 'امين', 'اللهم']);

  // تسامح إملائي آمن (على الطرفين): الألفان المتتاليان، الواوان، صلة ميم الجمع عند قالون (عليهمو = عليهم)
  function eqForm(w) {
    return w.replace(/ا+/g, 'ا').replace(/و+/g, 'و').replace(/مو$/, 'م');
  }
  // أزواج الحروف المتقاربة في المخرج أو في سمع المحرّك
  const CLOSE = new Set(['ذز', 'ذد', 'ثس', 'ثت', 'ظض', 'ظز', 'صس', 'ضد', 'طت', 'قك', 'حه', 'عا', 'غخ', 'زس', 'ضظ', 'تط', 'سص', 'دذ', 'دض', 'زذ', 'زظ', 'سث', 'تث', 'كق', 'هح', 'اع', 'خغ', 'سز']);
  const dropAlef = (w) => (w.length > 2 ? w[0] + w.slice(1).replace(/ا/g, '') : w);

  function createSession(mushaf, fromId, toId, opts = {}) {
    const words = [];
    for (let id = fromId; id <= toId; id++) {
      const a = mushaf.ayahs[id - 1];
      a.words.forEach((t, i) => {
        const imla = a.imla?.[i] || normalize(t);
        words.push({
          ayah: id, index: i, text: t,
          imla, // قد تحوي فراغًا (يا ايها)
          norm: eqForm(imla.replace(/ /g, '')),
          alt: a.alt?.[i] ? eqForm(a.alt[i].replace(/ /g, '')) : null,
          fromHafs: !!a.imla && !a.alt?.[i],
          // قالون: صلة هاء الضمير (بهِۦ، لهُۥ) — «بهي»/«لهو» صحيحة
          silah: /[\u06E5\u06E6][\u064B-\u0652\u06D6-\u06ED]*$/.test(t),
          // آخرها كسرة: قد تُثبت ياء زائدة وصلًا (الداعِ ← الداعي) — للتأكّد
          kasraEnd: /\u0650[\u06D6-\u06ED]*$/.test(t),
          short: imla.replace(/ /g, '').length <= 3,
          suraStart: i === 0 && a.aya === 1,
        });
      });
    }
    const state = words.map(() => null);
    const mistakes = [];
    const repeatMap = {};
    let pos = opts.startWord || 0;
    let repeats = 0;
    let awaiting = null;
    let buffer = []; // كلمات مسموعة لم يُحسم أمرها بعد: [{ t, alts:Set }]
    let started = false; // طابق كلمة واحدة على الأقل

    // ---------- الحكم على كلمة ----------
    // يعيد: 'ok' | 'riwaya' | 'unsure' | 'wrong'
    function judge(tok, w, alts) {
      const t = eqForm(tok);
      if (t === w.norm) return 'ok';
      if (alts && alts.has(w.norm)) return 'ok';
      if (w.alt && t === w.alt) return 'riwaya';
      if (w.silah && (t === `${w.norm}و` || t === `${w.norm}ي`)) return 'ok';
      if (w.kasraEnd && t === `${w.norm}ي`) return 'unsure';
      // الرسم الإملائي مقرّب (لا مقابل في حفص): نتسامح في الألف
      if (!w.fromHafs && dropAlef(t) === dropAlef(w.norm)) return 'ok';
      // فرق حرف واحد بين حرفين متقاربين في المخرج (ذ/ز، ث/س، ظ/ض…): قد يكون سماع المحرّك أو مخرج الطالب — للمراجعة.
      // أما الحروف المتباعدة (ب/م، ي/ت، و/ف…) وتغيير الإعراب (ون/ين) فخطأ مؤكَّد: المحرّك يكتب كلمات حقيقية لا أخطاء إملائية.
      if (t.length === w.norm.length && t.length >= 3) {
        let diff = -1;
        let n = 0;
        for (let i = 0; i < t.length; i++) if (t[i] !== w.norm[i]) (n++, (diff = i));
        if (n === 1 && CLOSE.has(t[diff] + w.norm[diff])) return 'unsure';
      }
      return 'wrong';
    }
    const isMatch = (tok, w, alts) => judge(tok, w, alts) === 'ok';

    // ---------- المحاذاة ----------
    // تكاليف: مطابقة 0، قراءة حفص 0.4، للمراجعة 0.5، خطأ 0.65 (أرجح من «زائدة + ناقصة»)، كلمة لم تُسمع 0.9 (القصيرة 0.5)، كلمة زائدة 0.7 (الاستعاذة/البسملة 0.05)،
    // دمج كلمتين مسموعتين = كلمة، أو كلمة مسموعة = كلمتان: 0، تقديم وتأخير 0.5
    const COST = { ok: 0, riwaya: 0.4, unsure: 0.5, wrong: 0.65 };
    function align(toks, from) {
      const n = toks.length;
      const m = Math.min(words.length - from, n + 10);
      const INF = 1e9;
      const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(INF));
      const B = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
      D[0][0] = 0;
      const wAt = (j) => words[from + j];
      const insCost = (i, j) => {
        const t = toks[i].t;
        if (IGNORE.has(t) && (!started || (wAt(j) && wAt(j).suraStart) || j >= m)) return 0.05;
        // تكرار الكلمة السابقة (أعادها الطالب): لا يُعدّ زيادة
        if (j > 0 && isMatch(t, wAt(j - 1), toks[i].alts)) return 0.15;
        // كلمة قريبة جدًا من الكلمة المنتظرة (يعلمون/تعلمون): إبدال لا ضجيج — لا نجعلها «زائدة»
        const w = wAt(j);
        if (w && lev(eqForm(t), w.norm) <= Math.max(1, Math.floor(w.norm.length / 3))) return 1.2;
        return 0.7;
      };
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= m; j++) {
          const d = D[i][j];
          if (d >= INF) continue;
          const relax = (ii, jj, c, op) => {
            if (ii <= n && jj <= m && d + c < D[ii][jj]) {
              D[ii][jj] = d + c;
              B[ii][jj] = op;
            }
          };
          if (i < n && j < m) {
            const v = judge(toks[i].t, wAt(j), toks[i].alts);
            relax(i + 1, j + 1, COST[v], { k: 'sub', v, i, j });
          }
          if (i + 1 < n && j < m && eqForm(toks[i].t + toks[i + 1].t) === wAt(j).norm) relax(i + 2, j + 1, 0, { k: 'merge', i, j });
          if (i < n && j + 1 < m && eqForm(toks[i].t) === eqForm(wAt(j).norm + wAt(j + 1).norm)) relax(i + 1, j + 2, 0, { k: 'split', i, j });
          if (i + 1 < n && j + 1 < m && isMatch(toks[i].t, wAt(j + 1)) && isMatch(toks[i + 1].t, wAt(j)) && !isMatch(toks[i].t, wAt(j))) {
            relax(i + 2, j + 2, 0.5, { k: 'order', i, j });
          }
          if (j < m) relax(i, j + 1, wAt(j).short ? 0.5 : 0.9, { k: 'del', j });
          if (i < n) relax(i + 1, j, insCost(i, j), { k: 'ins', i, j });
        }
      }
      // كل الكلمات المسموعة مستهلكة؛ ما بعدها من النص لم يُقرأ بعد (دون تكلفة). نفضّل أبعد نقطة بنفس التكلفة تقريبًا
      let best = 0;
      for (let j = 1; j <= m; j++) if (D[n][j] <= D[n][best] + 1e-9) best = j;
      const ops = [];
      for (let i = n, j = best; i > 0 || j > 0; ) {
        const op = B[i][j];
        if (!op) break;
        ops.push(op);
        if (op.k === 'sub') (i--, j--);
        else if (op.k === 'merge') (i -= 2, j--);
        else if (op.k === 'split') (i--, (j -= 2));
        else if (op.k === 'order') ((i -= 2), (j -= 2));
        else if (op.k === 'del') j--;
        else i--;
      }
      ops.reverse();
      // لا نحكم بإسقاط في آخر المحاذاة (الطالب لم يصل إليه بعد): نحذف الإسقاطات الأخيرة
      while (ops.length && ops[ops.length - 1].k === 'del') ops.pop();
      return ops;
    }

    function addMistake(i, kind, heard) {
      const w = words[i];
      if (!w) return;
      if (kind !== 'uncertain' && mistakes.some((x) => x.i === i && x.kind !== 'uncertain' && x.kind !== 'added')) return;
      mistakes.push({ ayah: w.ayah, word: w.index, kind, expected: w.text, heard: heard || null, i, note: null });
    }
    function markOk(i) {
      if (state[i] === 'wrong' || state[i] === 'skip' || state[i] === 'order') {
        state[i] = 'corrected';
        if (awaiting && awaiting.at === i) awaiting = null;
      } else if (!state[i]) state[i] = 'ok';
      started = true;
    }

    // ---------- تطبيق المحاذاة ----------
    function apply(ops, toks, from, hold) {
      // نؤجّل الحكم على آخر كلمة مسموعة إن لم تطابق (قد يتّضح أمرها بما بعدها)
      let cut = ops.length;
      if (hold) {
        let k = ops.length - 1;
        let held = 0;
        while (k >= 0 && held < 2 && ops[k].k !== 'merge' && ops[k].k !== 'split' && !(ops[k].k === 'sub' && ops[k].v === 'ok')) {
          if (ops[k].k === 'del') break;
          k--;
          held++;
        }
        cut = k + 1;
      }
      let used = 0;
      let lastJ = -1;
      let delRun = [];
      const flushDel = () => {
        // كلمة قصيرة واحدة لم تُسمع: للمراجعة؛ كلمتان فأكثر، أو كلمة طويلة: إسقاط
        if (delRun.length === 1 && words[delRun[0]].short) {
          const i = delRun[0];
          state[i] = 'ok';
          addMistake(i, 'uncertain', null);
          mistakes[mistakes.length - 1].note = 'لم تُسمع';
        } else {
          for (const i of delRun) {
            if (state[i] === 'ok' || state[i] === 'corrected') continue;
            state[i] = 'skip';
            addMistake(i, 'skip', null);
          }
          if (delRun.length) awaiting = { at: delRun[0], end: delRun[delRun.length - 1], kind: 'skip' };
        }
        delRun = [];
      };
      for (let k = 0; k < cut; k++) {
        const op = ops[k];
        if (op.k !== 'del' && delRun.length) flushDel();
        if (op.k === 'del') {
          delRun.push(from + op.j);
          lastJ = op.j;
          continue;
        }
        if (op.k === 'ins') {
          used = op.i + 1;
          const t = toks[op.i].t;
          if (IGNORE.has(t) && !started) continue;
          if (lastJ >= 0 && isMatch(t, words[from + lastJ], toks[op.i].alts)) {
            repeats++;
            continue;
          }
          if (IGNORE.has(t)) continue;
          // كلمة زائدة: قد تكون ضجيجًا أو خطأ المحرّك — للمراجعة
          const at = Math.min(from + Math.max(op.j, 0), words.length - 1);
          mistakes.push({ ayah: words[at].ayah, word: words[at].index, kind: 'uncertain', expected: words[at].text, heard: t, i: at, note: 'كلمة زائدة' });
          continue;
        }
        const i = from + op.j;
        if (op.k === 'sub') {
          used = op.i + 1;
          lastJ = op.j;
          const heard = toks[op.i].t;
          if (op.v === 'ok') markOk(i);
          else if (state[i] === 'ok' || state[i] === 'corrected') {
            // قرأها صحيحة من قبل (إعادة): لا نحكم عليها من جديد
          } else if (op.v === 'wrong') {
            state[i] = 'wrong';
            addMistake(i, 'wrong', heard);
            awaiting = { at: i, end: i, kind: 'wrong' };
          } else {
            state[i] = 'ok';
            addMistake(i, 'uncertain', heard);
            mistakes[mistakes.length - 1].note = op.v === 'riwaya' ? 'قراءة حفص؟' : 'غير مؤكَّد';
          }
        } else if (op.k === 'merge' || op.k === 'split') {
          used = op.i + (op.k === 'merge' ? 2 : 1);
          lastJ = op.j + (op.k === 'split' ? 1 : 0);
          markOk(i);
          if (op.k === 'split') markOk(i + 1);
        } else if (op.k === 'order') {
          used = op.i + 2;
          lastJ = op.j + 1;
          if (!state[i]) {
            state[i] = 'order';
            addMistake(i, 'order', `${toks[op.i].t} ${toks[op.i + 1].t}`);
            awaiting = { at: i, end: i + 1, kind: 'order' };
          }
          if (!state[i + 1]) state[i + 1] = 'ok';
        }
      }
      if (delRun.length) flushDel();
      if (lastJ >= 0) pos = Math.max(pos, from + lastJ + 1);
      // التنبيه يختفي حين يعيد الكلمة صحيحة، أو يواصل خمس كلمات بعدها
      if (awaiting && pos > awaiting.end + 5) awaiting = null;
      return toks.slice(used);
    }

    // إعادة: بداية ما سُمع تطابق كلمات سابقة (رجع ليعيد) — نعود إليها دون أن نحكم من جديد على ما قرأه صحيحًا
    function rewind(toks) {
      if (!toks.length || pos === 0) return;
      const here = words[pos] && isMatch(toks[0].t, words[pos], toks[0].alts);
      if (here) return;
      // تصحيح الكلمة التي نبّهنا إليها
      if (awaiting && awaiting.at < pos && isMatch(toks[0].t, words[awaiting.at], toks[0].alts)) {
        repeats++;
        repeatMap[words[awaiting.at].ayah] = (repeatMap[words[awaiting.at].ayah] || 0) + 1;
        pos = awaiting.at;
        return;
      }
      if (toks.length < 2) return;
      for (let j = pos - 1; j >= Math.max(0, pos - 15); j--) {
        if (isMatch(toks[0].t, words[j], toks[0].alts) && words[j + 1] && isMatch(toks[1].t, words[j + 1], toks[1].alts)) {
          repeats++;
          repeatMap[words[j].ayah] = (repeatMap[words[j].ayah] || 0) + 1;
          pos = j;
          return;
        }
      }
    }

    function process(hold) {
      if (!buffer.length || pos >= words.length) return;
      rewind(buffer);
      const ops = align(buffer, pos);
      buffer = apply(ops, buffer, pos, hold);
      if (buffer.length > 6) buffer = buffer.slice(-2); // لا نتراكم بلا حدّ
    }

    const tokenize = (s) => String(s || '').split(/\s+/).map(normalize).filter(Boolean);

    // نصّ نهائي من محرّك الصوت، مع بدائله
    function feed(transcript, alternatives = []) {
      const altSet = new Set();
      for (const a of alternatives || []) for (const t of tokenize(a)) altSet.add(eqForm(t));
      for (const t of tokenize(transcript)) buffer.push({ t, alts: altSet });
      process(true);
      return snapshot();
    }
    // نهاية المقطع: نحسم ما بقي
    function finish() {
      process(false);
      buffer = [];
      return snapshot();
    }
    // معاينة مؤقتة (نتيجة غير نهائية): كم كلمة تتقدّم دون تسجيل أي حكم
    function preview(transcript) {
      let p = pos;
      for (const t of tokenize(transcript)) {
        if (p < words.length && isMatch(t, words[p])) p++;
        else if (p + 1 < words.length && isMatch(t, words[p + 1])) p += 2;
      }
      return p;
    }
    // «قرأتها صحيحة» (الوضع اليدوي)
    function confirm() {
      if (pos < words.length) {
        markOk(pos);
        pos++;
      }
      return snapshot();
    }
    // الطالب يطلب الكلمة (لم يتذكّرها): تُكشف وتُسجَّل خطأً
    function reveal() {
      if (pos >= words.length) return snapshot();
      state[pos] = 'revealed';
      addMistake(pos, 'wrong', '(طلب المساعدة)');
      pos++;
      awaiting = null;
      buffer = [];
      return snapshot();
    }
    // «قرأتها صحيحة»: يُحال آخر خطأ إلى المشرف
    function dispute() {
      const m = [...mistakes].reverse().find((x) => x.kind !== 'uncertain');
      if (!m) return snapshot();
      m.kind = 'uncertain';
      m.note = 'اعترض الطالب';
      for (const i of [m.i, ...(awaiting && awaiting.at === m.i ? [awaiting.end] : [])]) if (['wrong', 'skip', 'corrected', 'order'].includes(state[i])) state[i] = 'ok';
      if (pos <= m.i) pos = m.i + 1;
      awaiting = null;
      return snapshot();
    }
    function skipAhead() {
      if (awaiting) {
        if (pos <= awaiting.end) pos = awaiting.end + 1;
        awaiting = null;
      }
      return snapshot();
    }
    function snapshot() {
      return { pos, state: state.slice(), awaiting, done: pos >= words.length, repeats };
    }
    function result() {
      const read = new Set(words.filter((w, i) => state[i]).map((w) => w.ayah));
      const real = mistakes.filter((m) => m.kind !== 'uncertain');
      return {
        ayahs_read: read.size,
        words_total: words.filter((w, i) => state[i]).length,
        mistakes: mistakes.map(({ i, note, ...m }) => (note && m.kind === 'uncertain' ? { ...m, heard: m.heard ? `${m.heard} (${note})` : `(${note})` } : m)),
        errors: real.length,
        repeats,
        repeat_map: repeatMap,
      };
    }
    return { words, feed, finish, preview, confirm, reveal, dispute, skipAhead, snapshot, result, get pos() { return pos; }, mistakes };
  }

  const api = { normalize, similarity, accept, build, createSession, BASMALA, arNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Quran = api;
})(typeof window !== 'undefined' ? window : globalThis);
