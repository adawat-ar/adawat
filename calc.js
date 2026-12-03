// حسابات الأدوات: النسبة الموزونة، المعدل، نهاية الخدمة، الضريبة
// كلها دوال صافية عشان نختبرها بسهولة

// يقرأ رقم مكتوب بالعربي أو الإنجليزي: ١٢٬٥٠٠٫٥ أو 12,500.5
export function num(s) {
  if (typeof s === 'number') return s;
  // الناس تلصق المبلغ مع العملة: 1150 ريال، SAR 1150، 1150 ر.س
  let t = String(s ?? '').replace(/ر\.?\s?س\.?|ريال(?:ات)?|﷼|\bSAR\b|\bSR\b|\bRS\b|\$/gi, '').trim()
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٫]/g, '.').replace(/[٬،,\s]/g, '').replace(/[%٪]/g, '');
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(t)) return NaN;
  return parseFloat(t);
}

export const round2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
export const fmt = x => round2(x).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const money = x => round2(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// النسبة الموزونة: الدرجات من 100 والأوزان مجموعها 100
export function weighted(scores, weights) {
  const w = weights.map(num), s = scores.map(num);
  const sumW = w.reduce((a, b) => a + b, 0);
  if (w.some(x => isNaN(x) || x < 0)) return { error: 'الأوزان لازم تكون أرقام' };
  if (Math.abs(sumW - 100) > 1e-9) return { error: 'مجموع الأوزان لازم يكون 100، وهو الحين ' + fmt(sumW) };
  let total = 0;
  for (let k = 0; k < w.length; k++) {
    if (w[k] === 0) continue;
    if (isNaN(s[k])) return { error: 'missing', index: k };
    if (s[k] < 0 || s[k] > 100) return { error: 'الدرجة لازم تكون بين 0 و 100', index: k };
    total += s[k] * w[k] / 100;
  }
  return { value: round2(total) };
}

// المعدل الجامعي
export const SCALES = {
  5: { 'A+': 5, 'A': 4.75, 'B+': 4.5, 'B': 4, 'C+': 3.5, 'C': 3, 'D+': 2.5, 'D': 2, 'F': 1 },
  4: { 'A+': 4, 'A': 3.75, 'B+': 3.5, 'B': 3, 'C+': 2.5, 'C': 2, 'D+': 1.5, 'D': 1, 'F': 0 },
};
export function gpaLabel(g, scale) {
  const t = scale == 5 ? [4.5, 3.75, 2.75, 2] : [3.5, 2.75, 1.75, 1];
  if (g >= t[0]) return 'ممتاز';
  if (g >= t[1]) return 'جيد جداً';
  if (g >= t[2]) return 'جيد';
  if (g >= t[3]) return 'مقبول';
  return 'ضعيف';
}
// courses: [{hours, grade}]، prev: {gpa, hours} اختياري
export function gpa(courses, scale = 5, prev = null) {
  const map = SCALES[scale];
  let pts = 0, hrs = 0;
  for (const c of courses) {
    const h = num(c.hours);
    if (!c.grade || isNaN(h) || h <= 0) continue;
    pts += map[c.grade] * h; hrs += h;
  }
  const out = { hours: hrs, points: round2(pts), term: hrs ? round2(pts / hrs) : null };
  const pg = prev ? num(prev.gpa) : NaN, ph = prev ? num(prev.hours) : NaN;
  if (!isNaN(pg) && !isNaN(ph) && ph > 0) {
    if (pg < (scale == 5 ? 1 : 0) || pg > scale) return { ...out, error: 'المعدل السابق لازم يكون بين ' + (scale == 5 ? 1 : 0) + ' و ' + scale };
    const H = hrs + ph;
    out.cumulative = round2((pts + pg * ph) / H); out.totalHours = H;
  } else if (hrs) { out.cumulative = out.term; out.totalHours = hrs; }
  return out;
}

// مدة الخدمة بين تاريخين: سنوات وشهور وأيام
export function between(a, b) {
  const s = toGDay(a), e = toGDay(b);
  if (s == null || e == null || e < s) return null;
  return ymdDays(s, e, fromGDay, gLen, (y, m, d) => toGDay(y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0')));
}
// المدة شاملة آخر يوم (من 1 يناير إلى 31 ديسمبر = سنة كاملة)، مثل حساب نهاية الخدمة
export function betweenIncl(a, b) {
  const s = toGDay(a), e = toGDay(b);
  if (s == null || e == null || e < s) return null;
  return ymdDays(s, e + 1, fromGDay, gLen, (y, m, d) => toGDay(y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0')));
}
export const years = p => p.y + p.m / 12 + p.d / 365;

// مكافأة نهاية الخدمة حسب المادة 84 و 85 من نظام العمل السعودي
// wage: الأجر الشهري الأخير كامل، svc: مدة الخدمة بالسنوات، resign: استقالة
export function eosb(wage, svc, resign) {
  const W = num(wage);
  if (isNaN(W) || W <= 0) return { error: 'اكتب الراتب' };
  if (!(svc >= 0)) return { error: 'المدة غلط' };
  const first = Math.min(svc, 5), rest = Math.max(svc - 5, 0);
  const full = first * W / 2 + rest * W;
  let ratio = 1, note = '';
  if (resign) {
    if (svc < 2) { ratio = 0; note = 'الاستقالة قبل سنتين ما لها مكافأة'; }
    else if (svc <= 5) { ratio = 1 / 3; note = 'ثلث المكافأة (استقالة من سنتين إلى 5 سنوات)'; }
    else if (svc < 10) { ratio = 2 / 3; note = 'ثلثين المكافأة (استقالة بعد 5 سنوات وقبل 10)'; }
    else { ratio = 1; note = 'المكافأة كاملة (استقالة بعد 10 سنوات أو أكثر)'; }
  }
  return { full: round2(full), value: round2(full * ratio), ratio, note, first: round2(first * W / 2), rest: round2(rest * W) };
}

// ضريبة القيمة المضافة
export function vat(amount, mode = 'add', rate = 15) {
  const x = num(amount), r = num(rate) / 100;
  if (isNaN(x) || x < 0) return null;
  if (mode === 'add') { const v = round2(x * r); return { before: round2(x), vat: v, total: round2(x + v) }; }
  const before = round2(x / (1 + r)); return { before, vat: round2(x - before), total: round2(x) };
}

// ---------- التواريخ ----------
import { hToDay, dayToH, monthLen as hLen, Y0 as HY0, Y1 as HY1 } from './hijri/uq.js?v=60';
const DAY = 864e5;
export const HMIN = HY0, HMAX = HY1;
const gLen = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const gDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return null; const t = Date.UTC(+m[1], +m[2] - 1, +m[3]); const d = new Date(t); return d.getUTCDate() === +m[3] && d.getUTCMonth() === +m[2] - 1 ? Math.round(t / DAY) : null; };
export const toGDay = gDay;
export const fromGDay = n => { const d = new Date(n * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
export const hDay = (y, m, d) => hToDay(+y, +m, +d);
export const toH = n => dayToH(n);
// فرق بالسنوات والشهور والأيام: نعد الشهور الكاملة من البداية، والباقي أيام
// (من 31 يناير إلى 1 مارس = شهر ويوم)
function ymdDays(n1, n2, from, len, to) {
  const a = from(n1), b = from(n2);
  let months = (b.y - a.y) * 12 + (b.m - a.m);
  if (b.d < a.d) months--;
  const yy = a.y + Math.floor((a.m - 1 + months) / 12), mm = (a.m - 1 + months) % 12 + 1;
  const anchor = to(yy, mm, Math.min(a.d, len(yy, mm)));
  return { y: Math.floor(months / 12), m: months % 12, d: n2 - anchor };
}
// الفرق بين رقمي يومين: ميلادي وهجري ومجموع الأيام
export function diffDays(n1, n2) {
  if (n1 == null || n2 == null) return null;
  const [a, b] = n1 <= n2 ? [n1, n2] : [n2, n1];
  const g = ymdDays(a, b, fromGDay, gLen, (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY));
  const h = dayToH(a) && dayToH(b) ? ymdDays(a, b, dayToH, hLen, hToDay) : null;
  return { days: b - a, g, h, swapped: n1 > n2 };
}
// العمر: من تاريخ الميلاد (رقم يوم) إلى اليوم
export function age(birth, today) {
  if (birth == null || today == null || birth > today) return null;
  const r = diffDays(birth, today), B = fromGDay(birth), T = fromGDay(today);
  const next = y => { const leap = B.m === 2 && B.d === 29 && gLen(y, 2) === 28; return Math.round(Date.UTC(y, B.m - 1, leap ? 28 : B.d) / DAY); };
  let nb = next(T.y); if (nb < today) nb = next(T.y + 1);
  return { ...r, nextIn: nb - today, weekday: new Date(birth * DAY).getUTCDay() };
}

// ---------- النسب المئوية ----------
export function pct(mode, a, b) {
  const x = num(a), y = num(b);
  if (isNaN(x) || isNaN(y) || !isFinite(x) || !isFinite(y)) return null;
  if (mode === 'of') return { value: x * y / 100 };                 // كم يساوي x% من y
  if (mode === 'what') return y === 0 ? { error: 'ما ينفع القسمة على صفر' } : { value: x / y * 100 };   // x كم نسبة من y
  if (mode === 'disc') { if (x < 0 || y < 0 || y > 100) return { error: 'الخصم لازم يكون بين 0 و 100' }; const save = x * y / 100; return { value: x - save, save }; } // السعر x والخصم y%
  if (mode === 'chg') return x === 0 ? { error: 'القيمة القديمة ما تكون صفر' } : { value: (y - x) / Math.abs(x) * 100 }; // من x إلى y
  return null;
}

// ---------- الزكاة ----------
// v: { cash, trade, owed, debts, g24, g22, g21, g18, silver, goldPrice, silverPrice, basis: 'silver'|'gold' }
export function zakat(v) {
  const n = k => { const s = String(v[k] ?? '').trim(); if (!s) return 0; const x = num(s); return isNaN(x) || x < 0 || !isFinite(x) ? NaN : x; };
  const keys = ['cash', 'trade', 'owed', 'debts', 'g24', 'g22', 'g21', 'g18', 'silver', 'goldPrice', 'silverPrice'];
  const f = {}; for (const k of keys) { f[k] = n(k); if (isNaN(f[k])) return { error: 'اكتب أرقام صحيحة', field: k }; }
  const pureGold = f.g24 + f.g22 * 22 / 24 + f.g21 * 21 / 24 + f.g18 * 18 / 24;
  if (pureGold && !f.goldPrice) return { error: 'اكتب سعر جرام الذهب عيار 24', field: 'goldPrice' };
  if (f.silver && !f.silverPrice) return { error: 'اكتب سعر جرام الفضة', field: 'silverPrice' };
  const goldValue = pureGold * f.goldPrice, silverValue = f.silver * f.silverPrice;
  const total = f.cash + f.trade + f.owed + goldValue + silverValue - f.debts;
  const basis = v.basis === 'gold' ? 'gold' : 'silver';
  const nisab = basis === 'gold' ? (f.goldPrice ? 85 * f.goldPrice : null) : (f.silverPrice ? 595 * f.silverPrice : null);
  const net = Math.max(total, 0);
  const due = nisab == null ? null : net >= nisab;
  return { total: round2(net), pureGold: round2(pureGold), goldValue: round2(goldValue), silverValue: round2(silverValue), nisab: nisab == null ? null : round2(nisab), basis, due, zakat: due ? round2(net * 0.025) : 0 };
}
