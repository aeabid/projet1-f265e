#!/usr/bin/env python3
"""بناء public/qalun.json من نصوص مجمع الملك فهد (قالون + حفص مع رسمه الإملائي).

لكل كلمة في قالون نستخرج:
  - رسمها الإملائي (كما تكتبه خدمات التعرّف على الصوت) — للمقارنة الصارمة؛
  - وإن خالفت حفصًا في ذلك الموضع: كلمة حفص (إملائيًا) — حتى لا يُحكم بالخطأ على ما قد يكون انحياز المحرّك لرواية حفص.

الاستعمال (المصادر من https://github.com/thetruetruth/quran-data-kfgqpc):
  python3 scripts/build-quran.py QaloonData_v10.json hafsData_v18.json quran-meta-quarters.json public/qalun.json
quarters: بدايات الأرباع (240 رقم آية) — تُؤخذ من الملف الحالي إن لم يُعطَ غيره.
"""
import json, re, sys, difflib

MARKS = re.compile('[ً-ٰٟۖ-ۭـࣰ-ࣿ‏ ]')


def canon(w):
    """الشكل الموحّد للمقارنة (نفسه في quran.js): دون تشكيل، الألفات والهمزات والياء والتاء المربوطة موحّدة."""
    w = MARKS.sub('', w)
    w = re.sub('[ٱأإآٲٳ]', 'ا', w)
    w = re.sub('[ىےۍ]', 'ي', w)
    w = w.replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي').replace('ء', '')
    return re.sub('[^ء-ي]', '', w)


def skel(w):
    """هيكل أضعف لمطابقة كلمات الروايتين: دون ألف ولا واو/ياء مدّ."""
    c = canon(w)
    return c[:1] + re.sub('[اوي]', '', c[1:])


def uthmani_to_imla(w):
    """تقريب الرسم الإملائي من العثماني (حين لا يوجد مقابل في حفص)."""
    # الألف المقصورة مع الخنجرية: في وسط الكلمة تُكتب ألفًا (التورىٰة ← التوراة، أتىٰهم ← أتاهم)، وفي آخرها «ى» (علىٰ، يوحىٰ)
    w = re.sub('\u0649\u0670(?=[\u064B-\u065F\u06D6-\u06ED]*[\u0621-\u064A])', 'ا', w)
    w = w.replace('\u0649\u0670', '\u0649')
    # في رسم قالون: ياء دون حركة تحمل الخنجرية = ألف (التوريٰة ← التوراة، أتيٰهم ← أتاهم)
    w = w.replace('\u064a\u0670', 'ا')
    w = w.replace('ٰ', 'ا')               # الألف الخنجرية تُكتب ألفًا
    w = re.sub('[ۥۦۧ]', '', w)   # واو/ياء الصلة الصغيرة
    w = re.sub('وا?ة', lambda m: 'اة', w) if 'وٰة' in w or 'وٰ' in w else w
    return canon(w)


def words_of(text):
    text = re.sub(r'\s*[٠-٩]+\s*$', '', text.replace('‏', '').replace('\xa0', ' ')).strip()
    return [x for x in text.split() if x and x != '۞']


def align_hafs_ayah(uth, iml):
    """كلمات حفص العثمانية ← رسمها الإملائي (قد تقابل كلمةٌ كلمتين: يا أيها)."""
    out = [None] * len(uth)
    cu = [skel(x) for x in uth]
    ci = [skel(x) for x in iml]
    sm = difflib.SequenceMatcher(a=cu, b=ci, autojunk=False)
    for tag, a1, a2, b1, b2 in sm.get_opcodes():
        if tag == 'equal' or (tag == 'replace' and a2 - a1 == b2 - b1):
            for k in range(a2 - a1):
                out[a1 + k] = canon(iml[b1 + k])
        elif tag == 'replace':
            # دمج أو تقسيم: نجرّب ربط كل كلمة عثمانية بمجموعة كلمات إملائية متتالية
            j = b1
            for i in range(a1, a2):
                best, bj = None, j
                for e in range(j + 1, min(b2, j + 3) + 1):
                    cand = ''.join(ci[j:e])
                    r = difflib.SequenceMatcher(a=cu[i], b=cand).ratio()
                    if best is None or r > best:
                        best, bj = r, e
                if i == a2 - 1:
                    bj = b2
                out[i] = ' '.join(canon(x) for x in iml[j:bj]) if bj > j else uthmani_to_imla(uth[i])
                j = bj
    for i, v in enumerate(out):
        if not v:
            out[i] = uthmani_to_imla(uth[i])
    return out


def layout_lines(qal):
    """توزيع كلمات كل صفحة على أسطرها (15) كالمصحف المطبوع.

    المعروف من نص المجمع: سطر بداية كل آية وسطر نهايتها. المجهول: موضع انقسام الآية بين سطرين.
    نختاره بالبرمجة الديناميكية بحيث تتقارب أطوال الأسطر (المصحف مضبوط الأسطر)، مع احترام كل القيود.
    يعيد لكل آية سلسلة: لكل كلمة حرف سطرها ('a' = السطر 1 … 'o' = 15)، وحرف كبير إن كانت في الصفحة الموالية.
    """
    from collections import defaultdict
    segs = defaultdict(list)  # page -> [(ayah_idx, [word indexes], Ls, Le, marker, next_page)]
    for idx, x in enumerate(qal):
        ws = words_of(x['aya_text'])
        p = str(x['page']).split('-')
        ls, le = x['line_start'], x['line_end']
        if len(p) == 2:  # آية بين صفحتين
            a_lines, b_lines = 15 - ls + 1, le
            s = max(1, min(len(ws) - 1, round(len(ws) * a_lines / (a_lines + b_lines))))
            segs[int(p[0])].append((idx, list(range(0, s)), ls, 15, False, False))
            segs[int(p[1])].append((idx, list(range(s, len(ws))), 1, le, True, True))
        else:
            segs[int(p[0])].append((idx, list(range(len(ws))), ls, le, True, False))
    out = {}
    for page, items in segs.items():
        toks = []  # (ayah_idx, word|None for marker, lo, hi, width, next_page)
        for idx, wl, ls, le, marker, nxt in items:
            ws = words_of(qal[idx]['aya_text'])
            for k, wi in enumerate(wl):
                lo = hi = None
                lo, hi = ls, le
                if k == 0:
                    hi = ls
                if not marker and k == len(wl) - 1:
                    lo = le
                toks.append((idx, wi, lo, hi, len(canon(ws[wi])) + 1.2, nxt))
            if marker:
                toks.append((idx, None, le, le, 2.2, nxt))
        lines = sorted({t for tk in toks for t in range(tk[2], tk[3] + 1)})
        N = len(toks)
        width = sum(t[4] for t in toks)
        target = width / max(1, len(lines))
        INF = float('inf')
        # f[k][i]: أقل تكلفة لوضع الكلمات من i إلى النهاية في الأسطر من k
        f = [[INF] * (N + 1) for _ in range(len(lines) + 1)]
        nxt_j = [[None] * (N + 1) for _ in range(len(lines) + 1)]
        f[len(lines)][N] = 0
        for k in range(len(lines) - 1, -1, -1):
            L = lines[k]
            for i in range(N - 1, -1, -1):
                w = 0
                for j in range(i, N):
                    t = toks[j]
                    if not (t[2] <= L <= t[3]):
                        break
                    w += t[4]
                    c = f[k + 1][j + 1]
                    if c < INF:
                        c += (w - target) ** 2
                        if c < f[k][i]:
                            f[k][i] = c
                            nxt_j[k][i] = j + 1
        if f[0][0] == INF:
            raise SystemExit(f'تعذّر توزيع الصفحة {page}')
        assign = {}
        i = 0
        for k in range(len(lines)):
            j = nxt_j[k][i]
            for t in toks[i:j]:
                if t[1] is not None:
                    assign[(t[0], t[1])] = (lines[k], t[5])
            i = j
        for idx, wl, *_ in items:
            for wi in wl:
                out.setdefault(idx, {})[wi] = assign[(idx, wi)]
    res = {}
    for idx, m in out.items():
        res[idx] = ''.join((chr(ord('A') + l - 1) if nxt else chr(ord('a') + l - 1)) for wi, (l, nxt) in sorted(m.items()))
    return res


def main():
    qal_path, hafs_path, quarters_path, out_path = sys.argv[1:5]
    qal = json.load(open(qal_path, encoding='utf8'))
    hafs = json.load(open(hafs_path, encoding='utf8'))
    try:
        quarters = json.load(open(quarters_path, encoding='utf8'))
        if isinstance(quarters, dict):
            quarters = quarters['quarters']
    except FileNotFoundError:
        quarters = json.load(open(out_path, encoding='utf8'))['quarters']

    # حفص: لكل سورة قائمة كلمات (عثماني، إملائي)
    hafs_words = {}
    for a in hafs:
        uth = words_of(a['aya_text'])
        iml = a['aya_text_emlaey'].split()
        hafs_words.setdefault(a['sora'], []).extend(zip(uth, align_hafs_ayah(uth, iml)))

    ayahs, suras = [], []
    stats = {'words': 0, 'mapped': 0, 'variants': 0}
    by_sura = {}
    for x in qal:
        by_sura.setdefault(x['sura_no'], []).append(x)
    for s in range(1, 115):
        rows = by_sura[s]
        qwords = []  # (index in ayahs list, word index, word)
        for r in rows:
            ws = words_of(r['aya_text'])
            p = str(r['page']).split('-')
            ayahs.append([r['sura_no'], r['aya_no'], int(p[0]), r['jozz'], r['line_start'], r['line_end'],
                          re.sub(r'\s*[٠-٩]+\s*$', '', r['aya_text'].replace('‏', '').replace('\xa0', ' ')).strip(),
                          None, None])
            for i, w in enumerate(ws):
                qwords.append((len(ayahs) - 1, i, w))
        suras.append([rows[0]['sura_name_ar'], len(rows)])
        hw = hafs_words[s]
        # الفاتحة في حفص تبدأ بالبسملة (آية) — لا مقابل لها في قالون، والمحاذاة تتجاهلها
        sm = difflib.SequenceMatcher(a=[skel(w) for _, _, w in qwords], b=[skel(u) for u, _ in hw], autojunk=False)
        imla = [None] * len(qwords)
        alt = [None] * len(qwords)
        for tag, a1, a2, b1, b2 in sm.get_opcodes():
            if tag == 'equal':
                for k in range(a2 - a1):
                    q = qwords[a1 + k][2]
                    hu, hi = hw[b1 + k]
                    # نفس الهيكل لكن قراءة مختلفة (مَلِكِ/مالك، قُتِل/قاتل): موضع خلاف، والرسم لقراءة قالون
                    if uthmani_to_imla(q) == uthmani_to_imla(hu):
                        imla[a1 + k] = hi
                    else:
                        imla[a1 + k] = uthmani_to_imla(q)
                        alt[a1 + k] = hi
            elif tag == 'replace' and a2 - a1 == b2 - b1:
                for k in range(a2 - a1):
                    q = qwords[a1 + k][2]
                    imla[a1 + k] = uthmani_to_imla(q)
                    h = hw[b1 + k][1]
                    if h.replace(' ', '') != imla[a1 + k]:
                        alt[a1 + k] = h
        for k in range(len(qwords)):
            # فرق رسم فقط (نفس الكتابة الإملائية): ليس موضع خلاف
            if alt[k] and imla[k] and alt[k].replace(' ', '') == imla[k].replace(' ', ''):
                alt[k] = None
        for k, (ai, wi, w) in enumerate(qwords):
            stats['words'] += 1
            if imla[k] is None:
                imla[k] = uthmani_to_imla(w)
            else:
                stats['mapped'] += 1
        # التخزين: الرسم الإملائي لكل آية بفاصل «|» بين الكلمات، والخلافات {رقم الكلمة: كلمة حفص}
        per = {}
        for k, (ai, wi, w) in enumerate(qwords):
            per.setdefault(ai, [[], {}])
            per[ai][0].append(imla[k])
            if alt[k]:
                per[ai][1][wi] = alt[k]
                stats['variants'] += 1
        for ai, (im, va) in per.items():
            ayahs[ai][7] = '|'.join(im)
            ayahs[ai][8] = va or None
    # أسطر الصفحات (15 سطرًا كالمصحف): a[9]
    lay = layout_lines(qal)
    assert len(ayahs) == len(qal)
    for idx in range(len(ayahs)):
        ayahs[idx].append(lay[idx])
    out = {
        'riwaya': 'قالون عن نافع',
        'source': 'مجمع الملك فهد لطباعة المصحف الشريف — نص قالون (الإصدار 10)، والرسم الإملائي ومواضع الخلاف من نص حفص (الإصدار 18)',
        'suras': suras,
        'quarters': quarters,
        'ayahs': ayahs,
    }
    json.dump(out, open(out_path, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print(stats)


if __name__ == '__main__':
    main()
