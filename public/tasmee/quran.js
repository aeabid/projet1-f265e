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

    return { ayahs, suras, pages, quarters: data.quarters, range, ref, quarterOf, hizbLabel, similarGroups, riwaya: data.riwaya, source: data.source };
  }

  // ---------- محرّك التسميع ----------
  // words: [{ ayah, index, text, norm }] — كل كلمات المقطع بالترتيب
  // الحالة لكل كلمة: null (لم تُقرأ)، 'ok'، 'wrong'، 'skip'، 'order'، 'revealed' (كشفها الطالب)
  const IGNORE_AT_START = new Set(['اعوذ', 'بالله', 'من', 'الشيطان', 'الرجيم', 'بسم', 'الله', 'الرحمن', 'الرحيم', 'صدق', 'العظيم', 'امين']);

  function createSession(mushaf, fromId, toId, opts = {}) {
    const words = [];
    for (let id = fromId; id <= toId; id++) {
      mushaf.ayahs[id - 1].words.forEach((t, i) => words.push({ ayah: id, index: i, text: t, norm: normalize(t) }));
    }
    const state = words.map(() => null);
    const mistakes = [];
    const flagged = new Set();
    const repeatMap = {};
    let pos = opts.startWord || 0;
    let repeats = 0;
    let unmatched = []; // كلمات سُمعت ولم تطابق
    let awaiting = null; // خطأ ينتظر التصحيح: { at }
    const firstOfAyah = (i) => {
      let j = i;
      while (j > 0 && words[j - 1].ayah === words[i].ayah) j--;
      return j;
    };
    const isSuraStart = (i) => words[i] && words[i].index === 0 && mushaf.ayahs[words[i].ayah - 1].aya === 1;

    function addMistake(i, kind, heard) {
      const w = words[i];
      if (!w) return;
      const key = `${i}`;
      if (flagged.has(key) && kind !== 'added') return;
      flagged.add(key);
      mistakes.push({ ayah: w.ayah, word: w.index, kind, expected: w.text, heard: heard || null, i });
    }
    const simAt = (tok, i) => (words[i] ? similarity(tok, words[i].norm) : 0);
    const ok = (tok, i) => words[i] && accept(words[i].norm, simAt(tok, i));

    // كلمة مسموعة واحدة (أو كلمتان مدموجتان)؛ next = الكلمة المسموعة الموالية إن وُجدت
    function step(tok, next) {
      if (pos >= words.length) return 0;
      // الاستعاذة والبسملة في بداية السورة أو المقطع: لا تُحتسب
      if ((pos === (opts.startWord || 0) || isSuraStart(pos)) && IGNORE_AT_START.has(tok) && !ok(tok, pos)) return 1;
      // كلمتان مسموعتان = كلمة واحدة في الرسم العثماني (يا أيها = يأيها)
      if (next && !ok(tok, pos) && ok(tok + next, pos)) return take(pos, 2);
      if (ok(tok, pos)) return take(pos, 1);
      // يعيد الكلمة التي أخطأ فيها (بعد التنبيه): تُصحَّح
      if (awaiting && awaiting.at < pos && ok(tok, awaiting.at)) {
        repeats++;
        repeatMap[words[awaiting.at].ayah] = (repeatMap[words[awaiting.at].ayah] || 0) + 1;
        return take(awaiting.at, 1);
      }
      // تقديم وتأخير: قرأ الكلمة الموالية قبل الحالية
      if (next && ok(tok, pos + 1) && ok(next, pos)) {
        addMistake(pos, 'order', `${tok} ${next}`);
        state[pos] = 'order';
        state[pos + 1] = 'ok';
        pos += 2;
        unmatched = [];
        return 2;
      }
      // إسقاط: الكلمة المسموعة تطابق كلمة لاحقة (حتى 4 كلمات)
      for (let k = 1; k <= 4; k++) {
        if (!ok(tok, pos + k)) continue;
        // كلمة قصيرة واحدة قد لا يلتقطها المحرّك: لا يُجزم بإسقاطها
        const unsure = k === 1 && words[pos].norm.length <= 2;
        for (let j = pos; j < pos + k; j++) {
          if (unsure) {
            state[j] = 'ok';
            mistakes.push({ ayah: words[j].ayah, word: words[j].index, kind: 'uncertain', expected: words[j].text, heard: null, i: j });
          } else {
            state[j] = 'skip';
            addMistake(j, 'skip', null);
          }
        }
        pos += k;
        if (!unsure) awaiting = { at: pos - k, kind: 'skip' };
        return take(pos, 1);
      }
      // إعادة: رجع إلى بداية الآية (أو الآية السابقة) ليعيد القراءة
      const a0 = firstOfAyah(Math.min(pos, words.length - 1));
      const prev0 = a0 > 0 ? firstOfAyah(a0 - 1) : -1;
      for (const j of [a0, prev0]) {
        if (j >= 0 && j < pos && ok(tok, j) && (!next || ok(next, j + 1))) {
          repeats++;
          repeatMap[words[j].ayah] = (repeatMap[words[j].ayah] || 0) + 1;
          pos = j;
          unmatched = [];
          return take(pos, 1);
        }
      }
      // لا تطابق: إن طابقت الكلمة الموالية الكلمة التالية فهذه كلمة خاطئة (إبدال)
      unmatched.push(tok);
      if (next && ok(next, pos + 1)) {
        state[pos] = 'wrong';
        addMistake(pos, 'wrong', tok);
        awaiting = { at: pos, kind: 'wrong' };
        unmatched = [];
        pos += 1;
        return 1;
      }
      // ثلاث كلمات متتالية لا تطابق شيئًا: خطأ في هذا الموضع، يتوقّف ويُظهر الصواب
      if (unmatched.length >= 3) {
        state[pos] = 'wrong';
        addMistake(pos, 'wrong', unmatched.join(' '));
        awaiting = { at: pos, kind: 'wrong' };
        unmatched = [];
      }
      return 1;
    }
    function take(i, used) {
      if (state[i] === 'wrong' || state[i] === 'skip') state[i] = 'corrected';
      else if (!state[i] || state[i] === 'revealed') state[i] = state[i] === 'revealed' ? 'revealed' : 'ok';
      // التنبيه يبقى ظاهرًا حتى يعيد الكلمة صحيحة، أو يواصل القراءة خمس كلمات بعدها
      if (awaiting && (i === awaiting.at || i >= awaiting.at + 5)) awaiting = null;
      unmatched = [];
      pos = i + 1;
      return used;
    }

    // نصّ جديد من محرّك الصوت (نهائي)
    function feed(transcript) {
      const toks = String(transcript || '').split(/\s+/).map(normalize).filter(Boolean);
      for (let k = 0; k < toks.length && pos < words.length; ) k += step(toks[k], toks[k + 1]);
      return snapshot();
    }
    // معاينة مؤقتة (نتيجة غير نهائية): كم كلمة تتقدّم دون تسجيل أخطاء
    function preview(transcript) {
      const toks = String(transcript || '').split(/\s+/).map(normalize).filter(Boolean);
      let p = pos;
      for (const t of toks) {
        if (p < words.length && accept(words[p].norm, similarity(t, words[p].norm))) p++;
        else if (p + 1 < words.length && accept(words[p + 1].norm, similarity(t, words[p + 1].norm))) p += 2;
      }
      return p;
    }
    // الطالب يطلب الكلمة (لم يتذكّرها): تُكشف وتُسجَّل خطأً
    function reveal() {
      if (pos >= words.length) return snapshot();
      state[pos] = 'revealed';
      addMistake(pos, 'wrong', '(طلب المساعدة)');
      pos++;
      awaiting = null;
      unmatched = [];
      return snapshot();
    }
    // «قرأتها صحيحة»: النظام لم يجزم، يُحال الموضع إلى المشرف
    function dispute() {
      const m = [...mistakes].reverse().find((x) => x.kind !== 'uncertain');
      if (!m) return snapshot();
      m.kind = 'uncertain';
      if (['wrong', 'skip', 'corrected', 'order'].includes(state[m.i])) state[m.i] = 'ok';
      if (pos <= m.i) pos = m.i + 1;
      awaiting = null;
      return snapshot();
    }
    // المتابعة دون إعادة (بعد خطأ)
    function skipAhead() {
      if (awaiting) {
        if (pos <= awaiting.at) pos = awaiting.at + 1;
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
        mistakes: mistakes.map(({ i, ...m }) => m),
        errors: real.length,
        repeats,
        repeat_map: repeatMap,
      };
    }
    return { words, feed, preview, reveal, dispute, skipAhead, snapshot, result, get pos() { return pos; }, mistakes };
  }

  const api = { normalize, similarity, accept, build, createSession, BASMALA, arNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Quran = api;
})(typeof window !== 'undefined' ? window : globalThis);
