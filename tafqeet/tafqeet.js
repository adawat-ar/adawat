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

const CUR = {
  sar: { main: { one: 'ريال', two: 'ريالان', few: 'ريالات', many: 'ريالًا' }, sub: { one: 'هللة', two: 'هللتان', few: 'هللات', many: 'هللة' }, fem: false, subFem: true, suffix: ' سعودي', },
};

// التفقيط: النص من رقم مكتوب (يقبل الأرقام العربية والفواصل)
export function tafqeet(input, currency = 'sar') {
  const s = String(input ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [ip, dp = ''] = s.split('.');
  if (ip.length > 15) return null;
  let int = Number(ip), sub = dp ? Math.round(Number('0.' + dp) * 100) : 0;
  if (sub === 100) { int += 1; sub = 0; }
  if (currency === 'none') {
    const w = words(int);
    if (!dp) return w;
    return w + ' فاصلة ' + words(Number(dp.replace(/0+$/, '') || '0'));
  }
  const c = CUR[currency];
  const parts = [];
  if (int) parts.push(counted(int, c.main, c.fem));
  if (sub) parts.push(counted(sub, c.sub, c.subFem));
  if (!parts.length) return 'صفر ريال';
  return 'فقط ' + parts.join(' و') + ' لا غير';
}
