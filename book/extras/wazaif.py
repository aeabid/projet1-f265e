#!/usr/bin/env python3
"""بطاقة «الوظائف والموقع الإعرابيّ» (صفحتان) بهويّة كتاب المرجع.
    python3 book/extras/wazaif.py  ->  book/dist/wazaif.pdf"""
import base64, os, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets")
uri = lambda f: "data:image/png;base64," + base64.b64encode(open(os.path.join(A, f), "rb").read()).decode()

def page(n, body):
    return f'''<div class="page flowpage" data-sec="nahw"><div class="deco d1"></div><div class="deco d2"></div>
<div class="tab"><small>النّحو</small><b>4</b></div><div class="content">{body}</div>
<div class="foot"><span class="pn">{n}</span></div></div>'''

def word(w, q, f, col):
    return f'<div class="sw" style="--bc:{col}"><b>{w}</b><i class="q">{q}</i><span class="ar2">↓</span><span class="fn">{f}</span></div>'

P, Y, K, B, S = "#6c42a4", "#f7ac22", "#ea0a6c", "#304ea8", "#3d9ad6"

p1 = f'''
<div class="lhead"><div class="lnum">النّحو 4</div><h1>الوظائفُ بطرح الأسئلة</h1><div class="lsub">أطرحُ السّؤالَ المناسبَ على كلّ كلمة لأعرفَ وظيفتَها</div></div>

<h3 class="bar"><span class="n">1</span>أُحلّلُ الجملة كلمةً كلمة</h3>
<div class="sent">
{word("سَمِعَ", "", "فعل", P)}
{word("مُحَمَّدٌ", "", "فاعل", B)}
{word("الدَّرْسَ", "ماذا؟", "مفعول به", K)}
{word("في الصَّباحِ", "متى؟", "مفعول فيه<br>للزّمان", Y)}
{word("بِإِنْصاتٍ", "كيف؟", "حال", S)}
{word("لِيَتَعَلَّمَ", "لماذا؟", "مفعول لأجله", P)}
</div>

<h3 class="bar"><span class="n">2</span>المفعولُ لأجله : لماذا ؟</h3>
<table class="t big">
<tr><th>فعل</th><th>فاعل</th><th>مفعول فيه للمكان<small>( أين؟ )</small></th><th>مفعول لأجله<small>( لماذا؟ )</small></th></tr>
<tr><td class="w">وَقَفَ</td><td class="w">أَحْمَدُ</td><td class="w">أَمامَ القِسْمِ</td><td class="w"><span class="opt"><span class="ring">لِـ</span><span class="ring">حَتّى</span><span class="ring">كَيْ</span></span>يَنْتَظِرَ المُعَلِّمَةَ</td></tr>
</table>
<div class="note"><b class="t">انتبه :</b> يمكنُ أن أقولَ : وَقَفَ أَحْمَدُ أَمامَ القِسْمِ <b class="k">لِـ</b>يَنْتَظِرَ / <b class="k">حَتّى</b> يَنْتَظِرَ / <b class="k">كَيْ</b> يَنْتَظِرَ المُعَلِّمَةَ.</div>

<h3 class="bar"><span class="n">3</span>المفعولُ به قد يأتي قبلَ الفاعل</h3>
<table class="t big">
<tr><th>فعل</th><th>مفعول به</th><th>فاعل</th><th>حال</th></tr>
<tr class="qrow"><td><span class="x">✗</span></td><td>ماذا / <span class="ring">مَنْ</span> ؟</td><td><span class="x">✗</span></td><td>كيف ؟</td></tr>
<tr><td class="w">شَرِبَ</td><td class="w">الماءَ<small class="k">فتحة ← منصوب</small></td><td class="w">الطِّفْلُ<small class="kb">ضمّة ← مرفوع</small></td><td class="w">بِنَهَمٍ</td></tr>
</table>

<div class="duo">
  <div class="circle">
    <div class="cs"><span class="u2">رافَقَ</span> <span class="u2">مُحَمَّدٌ</span></div>
    <div class="cl">فعل + فاعل</div>
  </div>
  <div class="cside"><div class="cs"><span class="u2 k">صَديقَهُ</span></div><div class="cl">مفعول به <span class="ring">مَنْ؟</span></div>
  <p class="small">نسألُ بـ«مَنْ» إذا كان المفعولُ به إنسانًا : مَنْ رافَقَ مُحَمَّدٌ؟ ← صَديقَهُ.</p></div>
</div>
'''

p2 = f'''
<div class="lhead"><div class="lnum">النّحو 4</div><h1>الموقعُ الإعرابيّ / الوظيفة</h1><div class="lsub">من الوظيفة أعرفُ الحالةَ الإعرابيّة</div></div>

<table class="t pos">
<tr><th class="c1"><span class="nb">1</span>مرفوع</th><th class="c2"><span class="nb">2</span>منصوب</th><th class="c3"><span class="nb">3</span>مجرور</th></tr>
<tr>
<td><span>الفاعل</span><span>المبتدأ</span><span>الخبر</span></td>
<td><span>مفعول به</span><span>حال</span><span>مفعول فيه للمكان</span><span>مفعول فيه للزّمان</span><span>مفعول لأجله</span></td>
<td><span>مضاف إليه</span><span>مجرور</span></td>
</tr>
</table>

<h3 class="bar"><span class="n">!</span>نفسُ الكلمة، ثلاثُ وظائف</h3>
<div class="ex3">
  <div class="er" style="--bc:{B}"><div class="es">جاءَ <span class="hw">الوَلَدُ</span></div><div class="mk">ـُ</div><div class="arr">←</div><div class="ef"><b>فاعل</b><span>مرفوع</span></div></div>
  <div class="er" style="--bc:{K}"><div class="es">رَأى مُحَمَّدٌ <span class="hw">الوَلَدَ</span></div><div class="mk">ـَ</div><div class="arr">←</div><div class="ef"><b>مفعول به</b><span>منصوب</span></div></div>
  <div class="er" style="--bc:{Y}"><div class="es">مَرَرْتُ <span class="hw">بِالوَلَدِ</span></div><div class="mk">ـِ</div><div class="arr">←</div><div class="ef"><b>اسم مجرور</b><span>مجرور</span></div></div>
</div>

<div class="remember"><div class="rh">أتذكّرُ</div>
<p>1. أستخرجُ <b>الفعلَ والفاعل</b> (أو المبتدأ والخبر) أوّلًا. &nbsp; 2. أطرحُ السّؤال : <b>ماذا/مَنْ؟ أين؟ متى؟ كيف؟ لماذا؟</b> &nbsp; 3. من الوظيفة أعرفُ الحالة : <span class="kb">مرفوع</span> - <span class="k">منصوب</span> - <span class="ko2">مجرور</span>.</p></div>
'''

CSS = f'''
.deco.d1{{-webkit-mask-image:url({uri("deco1.png")});mask-image:url({uri("deco1.png")})}}
.deco.d2{{-webkit-mask-image:url({uri("deco2.png")});mask-image:url({uri("deco2.png")})}}
.content{{display:flex;flex-direction:column;justify-content:space-between}}
.sent{{display:flex;justify-content:space-between;gap:2mm;background:var(--pll);border:2px dashed var(--line);border-radius:16px;padding:4mm 3mm}}
.sw{{flex:1;display:flex;flex-direction:column;align-items:center;text-align:center}}
.sw b{{background:color-mix(in srgb,var(--bc) 16%,#fff);border:2px solid var(--bc);border-radius:50px;padding:1mm 3mm;font-size:16pt;line-height:1.7;color:var(--pd);white-space:nowrap}}
.sw .q{{font-style:normal;color:var(--bc);font-weight:800;margin-top:2mm;min-height:7mm;font-size:12pt}}
.sw .ar2{{color:var(--bc);font-weight:900}}
.sw .fn{{color:#fff;background:var(--bc);border-radius:8px;padding:.5mm 2.5mm;font-family:Tajawal;font-weight:800;font-size:10.5pt;line-height:1.35}}
table.big th{{font-size:12pt;line-height:1.4}}
table.big th small{{display:block;font-weight:600;font-size:9.5pt}}
table.big td.w{{font-size:16pt;height:16mm;font-weight:700;color:var(--pd)}}
table.big td.w small{{display:block;font-size:8.5pt;font-weight:700}}
.qrow td{{color:var(--rp);font-weight:800;background:#fbf9fe}}
.x{{color:var(--pink);font-weight:900}}
.ring{{display:inline-block;border:2px solid var(--pink);border-radius:50%;padding:0 2mm;color:var(--pink);font-weight:800;line-height:1.5;margin:0 .5mm}}
.opt{{display:flex;justify-content:center;gap:1mm;font-size:10.5pt;margin-bottom:1mm}}
.duo{{display:flex;align-items:center;gap:8mm;justify-content:center}}
.circle{{width:58mm;height:58mm;border:2.5px solid var(--rp);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center}}
.cs{{font-size:19pt;font-weight:700;color:var(--pink)}}
.cl{{font-family:Tajawal;font-weight:800;color:var(--rp);font-size:13pt;margin-top:2mm}}
.u2{{border-bottom:2.5px solid var(--rp);padding-bottom:1mm}}
.cside{{text-align:center;max-width:75mm}}
table.pos th{{font-size:15pt;padding:3mm}}
table.pos th.c1{{color:var(--blue)}} table.pos th.c2{{color:var(--pink)}} table.pos th.c3{{color:#d48a00}}
.nb{{display:inline-flex;width:8mm;height:8mm;border-radius:50%;background:var(--y);color:#fff;align-items:center;justify-content:center;margin-inline-end:2mm;font-size:12pt}}
table.pos td{{vertical-align:top;padding:4mm 2mm}}
table.pos td span{{display:block;font-size:14pt;font-weight:700;line-height:2.1;color:var(--pd)}}
.ex3{{display:flex;flex-direction:column;gap:5mm}}
.er{{display:grid;grid-template-columns:1fr 18mm 12mm 50mm;align-items:center;border:2px dashed var(--bc);border-radius:16px;padding:3mm 5mm;background:color-mix(in srgb,var(--bc) 6%,#fff)}}
.es{{font-size:19pt;font-weight:700}}
.hw{{color:var(--bc);border-bottom:3px solid var(--bc)}}
.mk{{font-size:44pt;line-height:1;color:var(--bc);text-align:center;font-weight:700}}
.arr{{color:var(--bc);font-size:18pt;font-weight:900;text-align:center}}
.ef{{background:var(--bc);color:#fff;border-radius:12px;text-align:center;padding:1.5mm;font-family:Tajawal}}
.ef b{{display:block;font-size:14pt}} .ef span{{font-size:11pt;font-weight:700}}
.remember .rh{{font-size:13pt}}
'''

html = f'''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الوظائف والموقع الإعرابي</title>
<link rel="stylesheet" href="../assets/fonts.css"><link rel="stylesheet" href="../assets/book.css">
<style>[data-sec="nahw"]{{--c:#6c42a4;--cl:#efe8f8}}{CSS}</style></head><body>
{page(1, p1)}{page(2, p2)}</body></html>'''

out_html = os.path.join(ROOT, "extras", "wazaif.html")
open(out_html, "w", encoding="utf-8").write(html)
pdf = os.path.join(ROOT, "dist", "wazaif.pdf")
js = f"""const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();const p=await b.newPage();
await p.goto('file://{out_html}',{{waitUntil:'networkidle'}});await p.evaluate(()=>document.fonts.ready);
await p.pdf({{path:'{pdf}',preferCSSPageSize:true,printBackground:true}});await b.close()}})()"""
subprocess.run(["node", "-e", js], check=True)
print("written", pdf)
