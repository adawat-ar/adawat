// تحويل الأرقام إلى كلمات عربية (التفقيط)
const ONES_M = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة'];
const ONES_F = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع', 'عشر'];
const TEENS_M = ['', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TEENS_F = ['', 'إحدى عشرة', 'اثنتا عشرة', 'ثلاث عشرة', 'أربع عشرة', 'خمس عشرة', 'ست عشرة', 'سبع عشرة', 'ثماني عشرة', 'تسع عشرة'];
const TENS = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

// رقم من 1 إلى 999. fem: المعدود مؤنث. construct: يتبعه تمييز (مائتا ألف)
function below1000(n, fem, construct) {
  const h = Math.floor(n / 100), r = n % 100, out = [];
  if (h) out.push(h === 2 && r === 0 && construct ? 'مائتا' : HUNDREDS[h]);
  if (r) {
    if (r <= 10) out.push((fem ? ONES_F : ONES_M)[r]);
    else if (r < 20) out.push((fem ? TEENS_F : TEENS_M)[r - 10]);
    else { const o = r % 10, t = Math.floor(r / 10); out.push(o ? (fem ? ONES_F : ONES_M)[o] + ' و' + TENS[t] : TENS[t]); }
  }
  return out.join(' و');
}

// ألف / ألفان / آلاف / ألفًا ...
const SCALES = [
  null,
  { one: 'ألف', two: 'ألفان', twoC: 'ألفا', few: 'آلاف', many: 'ألفًا' },
  { one: 'مليون', two: 'مليونان', twoC: 'مليونا', few: 'ملايين', many: 'مليونًا' },
  { one: 'مليار', two: 'ملياران', twoC: 'مليارا', few: 'مليارات', many: 'مليارًا' },
  { one: 'تريليون', two: 'تريليونان', twoC: 'تريليونا', few: 'تريليونات', many: 'تريليونًا' },
];

// c: هذي آخر كلمة وبعدها المعدود (مائتا ريال، ألفا ريال، أحد عشر ألف ريال)
function scaled(g, s, fem, c) {
  if (!s) return below1000(g, fem, c);
  if (g === 1) return s.one;
  if (g === 2) return c ? s.twoC : s.two;
  const r = g % 100;
  if (r >= 3 && r <= 10) return below1000(g, false, false) + ' ' + s.few;
  if (r >= 11 && r <= 99) return below1000(g, false, false) + ' ' + (c ? s.one : s.many);
  return below1000(g, false, true) + ' ' + s.one;
}

// العدد كامل بالكلمات. fem: المعدود مؤنث
export function words(n, fem = false, construct = false) {
  n = Math.floor(n);
  if (n === 0) return 'صفر';
  const groups = [];
  for (let x = n; x > 0; x = Math.floor(x / 1000)) groups.push(x % 1000);
  if (groups.length > SCALES.length) return null;
  const parts = [];
  const last = groups.findIndex(g => g > 0);
  for (let i = groups.length - 1; i >= 0; i--) if (groups[i]) parts.push(scaled(groups[i], SCALES[i], fem, construct && i === last));
  return parts.join(' و');
}

// المعدود مع العدد: ريال واحد، ريالان، ثلاثة ريالات، أحد عشر ريالًا، مائة ريال
function counted(n, w, fem) {
  const r = n % 100;
  if (n === 1) return w.one + ' ' + (fem ? 'واحدة' : 'واحد');
  if (n === 2) return w.two;
  if (r >= 3 && r <= 10) return words(n, fem) + ' ' + w.few;
  if (r >= 11 && r <= 99) return words(n, fem) + ' ' + w.many;
  return words(n, fem, true) + ' ' + w.one;
}

const W = (one, two, few, many) => ({ one, two, few, many });
const FILS = W('فلس', 'فلسان', 'فلوس', 'فلسًا'), CENT = W('سنت', 'سنتان', 'سنتات', 'سنتًا'), DINAR = W('دينار', 'ديناران', 'دنانير', 'دينارًا'), RIYAL = W('ريال', 'ريالان', 'ريالات', 'ريالًا');
// العملات: الوحدة، والجزء، وكم جزء في الوحدة
export const CUR = {
  sar: { label: 'ريال سعودي', main: RIYAL, sub: W('هللة', 'هللتان', 'هللات', 'هللة'), fem: false, subFem: true, per: 100 },
  aed: { label: 'درهم إماراتي', main: W('درهم', 'درهمان', 'دراهم', 'درهمًا'), sub: FILS, fem: false, subFem: false, per: 100 },
  kwd: { label: 'دينار كويتي', main: DINAR, sub: FILS, fem: false, subFem: false, per: 1000 },
  bhd: { label: 'دينار بحريني', main: DINAR, sub: FILS, fem: false, subFem: false, per: 1000 },
  qar: { label: 'ريال قطري', main: RIYAL, sub: W('درهم', 'درهمان', 'دراهم', 'درهمًا'), fem: false, subFem: false, per: 100 },
  omr: { label: 'ريال عماني', main: RIYAL, sub: W('بيسة', 'بيستان', 'بيسات', 'بيسة'), fem: false, subFem: true, per: 1000 },
  jod: { label: 'دينار أردني', main: DINAR, sub: FILS, fem: false, subFem: false, per: 1000 },
  egp: { label: 'جنيه مصري', main: W('جنيه', 'جنيهان', 'جنيهات', 'جنيهًا'), sub: W('قرش', 'قرشان', 'قروش', 'قرشًا'), fem: false, subFem: false, per: 100 },
  usd: { label: 'دولار أمريكي', main: W('دولار', 'دولاران', 'دولارات', 'دولارًا'), sub: CENT, fem: false, subFem: false, per: 100 },
  eur: { label: 'يورو', main: W('يورو', 'يوروان', 'يورو', 'يورو'), sub: CENT, fem: false, subFem: false, per: 100 },
};

// التفقيط: النص من رقم مكتوب (يقبل الأرقام العربية والفواصل)
export function tafqeet(input, currency = 'sar') {
  const s = String(input ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [ip, dp = ''] = s.split('.');
  if (ip.length > 15) return null;
  const c = CUR[currency], per = c ? c.per : 100;
  let int = Number(ip), sub = dp ? Math.round(Number('0.' + dp) * per) : 0;
  if (sub === per) { int += 1; sub = 0; }
  if (currency === 'none') {
    const w = words(int);
    if (!dp) return w;
    return w + ' فاصلة ' + words(Number(dp.replace(/0+$/, '') || '0'));
  }
  const parts = [];
  if (int) parts.push(counted(int, c.main, c.fem));
  if (sub) parts.push(counted(sub, c.sub, c.subFem));
  if (!parts.length) return 'صفر ' + c.main.one;
  return 'فقط ' + parts.join(' و') + ' لا غير';
}

// العكس: الكلمات إلى رقم (ألف وخمسمائة ← 1500)
const nz = w => w.replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const UNITS = { صفر: 0, واحد: 1, واحده: 1, احد: 1, احدي: 1, اثنان: 2, اثنين: 2, اثنتان: 2, اثنتين: 2, اثنا: 2, اثنتا: 2, اثني: 2, اثنتي: 2, ثلاث: 3, ثلاثه: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7, ثمان: 8, ثماني: 8, ثمانيه: 8, تسع: 9, تسعه: 9 };
const TENW = { عشرون: 20, عشرين: 20, ثلاثون: 30, ثلاثين: 30, اربعون: 40, اربعين: 40, خمسون: 50, خمسين: 50, ستون: 60, ستين: 60, سبعون: 70, سبعين: 70, ثمانون: 80, ثمانين: 80, تسعون: 90, تسعين: 90 };
const HUNW = { مائه: 100, مئه: 100, مائتان: 200, مائتين: 200, مائتا: 200, مئتان: 200, مئتين: 200, مئتا: 200 };
[['ثلاث', 3], ['اربع', 4], ['خمس', 5], ['ست', 6], ['سبع', 7], ['ثمان', 8], ['ثماني', 8], ['تسع', 9]].forEach(([w, v]) => { HUNW[w + 'مائه'] = HUNW[w + 'مئه'] = v * 100; });
// العامية: مية، ميتين، خمسمية، خمسطعش
Object.assign(HUNW, { ميه: 100, مية: 100, ميتين: 200, ميتان: 200 });
[['ثلاث', 3], ['ثلث', 3], ['اربع', 4], ['خمس', 5], ['ست', 6], ['سبع', 7], ['ثمان', 8], ['ثمن', 8], ['تسع', 9]].forEach(([w, v]) => { HUNW[w + 'ميه'] = v * 100; });
const TEENW = { احدعش: 11, احدعشر: 11, اطنعش: 12, اثنعش: 12, ثنعش: 12, ثلطعش: 13, ثلاثطعش: 13, اربعطعش: 14, اربطعش: 14, خمسطعش: 15, ستطعش: 16, سطعش: 16, سبعطعش: 17, سبطعش: 17, ثمنطعش: 18, ثمانطعش: 18, تسعطعش: 19 };
Object.assign(TENW, TEENW);
const SCW = {};
[[1e3, 'الف', 'الاف', ['الفان', 'الفين', 'الفا']], [1e6, 'مليون', 'ملايين', ['مليونان', 'مليونين', 'مليونا']], [1e9, 'مليار', 'مليارات', ['ملياران', 'مليارين', 'مليارا']], [1e12, 'تريليون', 'تريليونات', ['تريليونان', 'تريليونين', 'تريليونا']]]
  .forEach(([v, one, few, two]) => { SCW[one] = SCW[few] = { v }; two.forEach(t => SCW[t] = { v, two: true }); });
const known = w => w in UNITS || w in TENW || w in HUNW || w in SCW || w === 'عشر' || w === 'عشره' || w === 'فاصله';

function plainNumber(text) {
  const toks = nz(String(text)).replace(/[،,.\-]/g, ' ').split(/\s+/).filter(Boolean)
    .map(t => known(t) ? t : (t.startsWith('و') && known(t.slice(1)) ? t.slice(1) : t));
  let total = 0, cur = 0, unit = false, any = false, frac = null;
  for (const t of toks) {
    if (frac !== null) { if (t in UNITS || t in TENW || t in HUNW || t in SCW || t === 'عشر' || t === 'عشره') frac.push(t); continue; }
    if (t === 'فاصله') { frac = []; continue; }
    if (t in UNITS) { cur += UNITS[t]; unit = true; any = true; continue; }
    if (t === 'عشر' || t === 'عشره') { cur += 10; unit = false; any = true; continue; }
    unit = false;
    if (t in TENW) { cur += TENW[t]; any = true; }
    else if (t in HUNW) { const v = HUNW[t]; cur = v === 100 && cur > 0 && cur < 10 ? cur * 100 : cur + v; any = true; }
    else if (t in SCW) { const s = SCW[t]; total += (s.two && !cur ? 2 : cur || 1) * s.v; cur = 0; any = true; }
  }
  if (!any) return null;
  let out = String(total + cur);
  if (frac && frac.length) { const f = plainNumber(frac.join(' ')); if (f !== null) out += '.' + f; }
  return out;
}

// نص الشيك فيه ريالات وهللات ("ألف ريال وخمسون هللة") — الهللات تصير بعد الفاصلة، مو تنجمع مع الريالات
// كلمات العملات بعد التطبيع (ة ← ه، أ ← ا، بدون تنوين)
const MAINW = new Set(['ريال', 'ريالا', 'ريالات', 'ريالان', 'درهم', 'درهما', 'دراهم', 'درهمان', 'دينار', 'دينارا', 'دنانير', 'ديناران', 'دولار', 'دولارا', 'دولارات', 'دولاران', 'جنيه', 'جنيها', 'جنيهات', 'جنيهان', 'يورو', 'يوروان']);
const SUBW = new Set(['هلله', 'هللات', 'هللتان', 'فلس', 'فلسا', 'فلوس', 'فلسان', 'سنت', 'سنتا', 'سنتات', 'سنتان', 'قرش', 'قرشا', 'قروش', 'قرشان', 'بيسه', 'بيسات', 'بيستان']);
// الدرهم جزء من الريال القطري، فإذا النص فيه ريال الدرهم يصير جزء مو وحدة
const DIRHAM = new Set(['درهم', 'درهما', 'دراهم', 'درهمان']), RIYALW = new Set(['ريال', 'ريالا', 'ريالات', 'ريالان']);
let withRiyal = false;
const isRiyal = t => MAINW.has(t) && !(withRiyal && DIRHAM.has(t)), isHal = t => SUBW.has(t) || (withRiyal && DIRHAM.has(t)), isDual = t => t.length > 3 && t.endsWith('ان');
const numTok = t => t !== 'فاصله' && (known(t) || (t.startsWith('و') && known(t.slice(1))));
// per: كم جزء في الوحدة (100 للريال، 1000 للدينار الكويتي مثلاً)
export function toNumber(text, per = 100, qar = false) {
  const raw = nz(String(text)).replace(/[،,.\-]/g, ' ').split(/\s+/).filter(Boolean)
    .map(t => t.startsWith('و') && (isRiyal(t.slice(1)) || isHal(t.slice(1))) ? t.slice(1) : t);
  withRiyal = qar || raw.some(t => RIYALW.has(t));
  const h = raw.findIndex(isHal);
  if (h < 0) return plainNumber(raw.join(' ')) ?? (raw.some(t => isRiyal(t) && isDual(t)) ? '2' : null);
  let lastR = -1; for (let k = 0; k < h; k++) if (isRiyal(raw[k])) lastR = k;
  // "ريال واحد": الواحد (مذكر) للريال، والهللة تجي بعده
  if (lastR >= 0 && lastR + 1 < h && raw[lastR + 1] === 'واحد' && !(lastR + 2 < h && (raw[lastR + 2] === 'عشر' || raw[lastR + 2] === 'عشره'))) lastR++;
  let j = h; while (j - 1 > lastR && numTok(raw[j - 1])) j--;
  const used = new Set(); for (let k = j; k <= h; k++) used.add(k);
  let hal;
  if (j === h) {
    if (h + 1 < raw.length && (raw[h + 1] === 'واحده' || raw[h + 1] === 'واحد')) used.add(h + 1);
    hal = isDual(raw[h]) ? 2 : 1;
  } else { const p = plainNumber(raw.slice(j, h).join(' ')); hal = p === null ? null : parseInt(p, 10); }
  const rest = raw.filter((_, k) => !used.has(k));
  const riyal = plainNumber(rest.join(' ')) ?? (rest.some(t => isRiyal(t) && isDual(t)) ? '2' : rest.some(isRiyal) ? '1' : '0');
  if (hal === null || !(hal > 0) || hal >= per) return riyal;
  return riyal + '.' + String(hal).padStart(per === 1000 ? 3 : 2, '0');
}
