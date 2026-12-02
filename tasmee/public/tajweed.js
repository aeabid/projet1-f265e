// 📚 أبواب أحكام التجويد لرواية قالون — من سلسلة الشيخ محمد البارودي «أحكام التجويد - رواية قالون» (يوتيوب)
// تُستعمل لتصنيف أخطاء التجويد (يحدّدها المشرف)، وكل خطأ يُرشد الطالب إلى درس بابه.
// ملاحظة: كشف أخطاء التجويد آليًا غير ممكن بمحرّكات تحويل الصوت إلى نصّ؛ هذا التصنيف أساس جمع البيانات لنموذج صوتي لاحق.
const TAJWEED_PLAYLIST = 'PL5DegwXOeDwCo2O5We8K3N0GOfD8srh1-';
const TAJWEED = [
  { key: 'isti3adha', name: 'الاستعاذة والبسملة', videos: ['Y9mAgHb0g6Y'] },
  { key: 'mim_jam', name: 'ميم الجمع (الصلة والإسكان)', videos: ['Zk5Z9ljp4EM'] },
  { key: 'ha_damir', name: 'هاء الضمير (هاء الكناية)', videos: ['-mYDRpBZK_8'] },
  { key: 'madd', name: 'المدّ والقصر', videos: ['UsdTGnTPenU', 'Zc4W5orsfLI', '0U6A8MfKZF0', 'bClUOccWnYo'] },
  { key: 'makharij', name: 'مخارج الحروف', videos: ['-M41a8VFjW0', '8GCalmGzhhI', '8WIBHguW4uQ', 'by5T71ZfOyk'] },
  { key: 'sifat', name: 'صفات الحروف', videos: ['ktHGycJymbA', 'iK-W7wZ2Grg', '0YDtYbDtb5A', 'fFXT4cjE1PQ'] },
  { key: 'lam', name: 'تفخيم اللام وترقيقها', videos: ['Z4wn-51TlIU'] },
  { key: 'ra', name: 'تفخيم الراء وترقيقها', videos: ['ygMiYfcq_Bg', 'H5Xn9E05VIM', 'CSpLJMPOYTE', '6RP9GK4SZUs', 'pIrQc26u2EQ'] },
  { key: 'hamz', name: 'الهمز (التحقيق والتسهيل والإسقاط)', videos: ['SwNL3wrHGRU', 'pXoussjqoQE', 'Ir-SkNwse6I', 'xpslF1W3704', 'QraHabnLgYA', 'DIp02BZYpIM', 'REmB-ucluMk', 'qOCcF9Pox_8', 'PKzw65JEuCU'] },
  { key: 'idgham', name: 'الإظهار والإدغام', videos: ['63aGU035m2I', 'zOdDFgXzdfI', 'P7tpnzTX7BI', 'a9Rmglz4-RM'] },
  { key: 'nun_sakina', name: 'أحكام النون الساكنة والتنوين', videos: ['XFZJGHUAe-Q'] },
  { key: 'mim_sakina', name: 'أحكام الميم الساكنة', videos: ['RPl8LVbLYvM'] },
  { key: 'ghunna', name: 'النون والميم المشدّدتان والغنّة', videos: ['feJuTTA9PhQ'] },
  { key: 'zawaid', name: 'ياءات الزوائد', videos: ['8VdoOU9A6Vc'] },
  { key: 'idafa', name: 'ياءات الإضافة', videos: ['DQo_X7sRwWI'] },
  { key: 'imala', name: 'الفتح والإمالة', videos: ['5ip8FynP_FY'] },
  { key: 'waqf', name: 'الوقف والابتداء', videos: ['POhRvacfMi4'] },
  { key: 'maratib', name: 'مراتب التلاوة', videos: ['fgWf31jfrTM'] },
  { key: 'farsh', name: 'فرش الحروف (كلمات قالون الخاصة)', videos: ['k-PZhaEvAeg'] },
  { key: 'awjuh', name: 'أوجه قالون', videos: ['PLliJKO6Yg4'] },
];
const tajweedRule = (key) => TAJWEED.find((r) => r.key === key) || null;
const lessonUrl = (key) => {
  const r = tajweedRule(key);
  return r ? `https://www.youtube.com/watch?v=${r.videos[0]}&list=${TAJWEED_PLAYLIST}` : `https://www.youtube.com/playlist?list=${TAJWEED_PLAYLIST}`;
};
