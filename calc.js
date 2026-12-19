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
  const to = (y, m, d) => toGDay(y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'));
  const r = ymdDays(s, e + 1, fromGDay, gLen, to);
  // للحساب: السنوات الكاملة + الأيام الفعلية بعد آخر سنة ÷ 365
  // (عشان 400 يوم بالتاريخ = 400 يوم بالمدة، والسنة الكاملة سنة حتى لو كبيسة)
  const g = fromGDay(s), ay = g.y + r.y;
  r.yrs = r.y + (e + 1 - to(ay, g.m, Math.min(g.d, gLen(ay, g.m)))) / 365;
  return r;
}
export const years = p => p.yrs ?? p.y + p.m / 12 + p.d / 365;

// مكافأة نهاية الخدمة حسب المادة 84 و 85 من نظام العمل السعودي
// wage: الأجر الشهري الأخير كامل، svc: مدة الخدمة بالسنوات، resign: استقالة
// أسباب انتهاء العلاقة (مثل حاسبة وزارة الموارد البشرية)
export const EOS_REASONS = [
  ['end', 'انتهاء العقد أو الفصل'], ['resign', 'استقالة'], ['art81', 'ترك العمل (مادة 81)'],
  ['woman', 'زواج أو ولادة (مادة 87)'], ['force', 'قوة قاهرة'], ['art80', 'فصل (مادة 80)'],
];
export function eosb(wage, svc, reason) {
  if (reason === true) reason = 'resign'; else if (reason === false || !reason) reason = 'end';
  const W = num(wage);
  if (isNaN(W) || W <= 0) return { error: 'اكتب الراتب' };
  if (!(svc >= 0)) return { error: 'المدة غلط' };
  const first = Math.min(svc, 5), rest = Math.max(svc - 5, 0);
  const full = first * W / 2 + rest * W;
  let ratio = 1, note = '';
  if (reason === 'resign') {
    if (svc < 2) { ratio = 0; note = 'الاستقالة قبل سنتين ما لها مكافأة'; }
    else if (svc <= 5) { ratio = 1 / 3; note = 'ثلث المكافأة (استقالة من سنتين إلى 5 سنوات)'; }
    else if (svc < 10) { ratio = 2 / 3; note = 'ثلثين المكافأة (استقالة بعد 5 سنوات وقبل 10)'; }
    else { ratio = 1; note = 'المكافأة كاملة (استقالة بعد 10 سنوات أو أكثر)'; }
  } else if (reason === 'art80') { ratio = 0; note = 'ما فيه مكافأة: الفصل حسب المادة 80 (مخالفة جسيمة)'; }
  else if (reason === 'art81') note = 'المكافأة كاملة: ترك العمل لأن صاحب العمل أخلّ بالعقد أو اعتدى أو فيه خطر (المادة 81)';
  else if (reason === 'woman') note = 'المكافأة كاملة: العاملة أنهت العقد خلال 6 أشهر من زواجها أو 3 أشهر من ولادتها (المادة 87)';
  else if (reason === 'force') note = 'المكافأة كاملة: ترك العمل لقوة قاهرة خارجة عن الإرادة (المادة 87)';
  else note = 'المكافأة كاملة (المادة 84)';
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
import { hToDay, dayToH, monthLen as hLen, Y0 as HY0, Y1 as HY1 } from './hijri/uq.js?v=71';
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
  // إذا اليوم ما يوجد في الشهر الأخير (31 مايو ← 30 يونيو، أو مواليد 29 فبراير)، آخر يوم في الشهر يكمّل الشهر
  if (b.d < a.d && b.d < len(b.y, b.m)) months--;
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

// ===== التأمينات الاجتماعية (GOSI) =====
// الأجر الخاضع = الأساسي + السكن (حده الأعلى 45,000). النظام الجديد (م/273) لمن سُجل أول مرة بعد 3 يوليو 2024:
// نسبة المعاشات ترتفع 0.5% كل 1 يوليو لين 11% في 2028. ساند 0.75% على الموظف السعودي، والأخطار المهنية 2% على صاحب العمل.
export const GOSI_CAP = 45000;
export function pensionRate(kind, ymd) {
  if (kind === 'old') return 9;
  if (kind === 'gov') return 9;
  if (kind !== 'new') return 0;
  const steps = [['2025-07-01', 9], ['2026-07-01', 9.5], ['2027-07-01', 10], ['2028-07-01', 10.5]];
  for (const [d, r] of steps) if (ymd < d) return r;
  return 11;
}
export function gosi({ basic = 0, housing = 0, other = 0, kind = 'old', ymd }) {
  const subject = Math.min(Math.max(0, basic) + Math.max(0, housing), GOSI_CAP), gross = Math.max(0, basic) + Math.max(0, housing) + Math.max(0, other);
  const pen = pensionRate(kind, ymd), saned = kind === 'old' || kind === 'new' ? 0.75 : 0;
  const empRate = pen + saned, erRate = kind === 'non' ? 2 : kind === 'gov' ? pen : pen + saned + 2;
  const ded = round2(subject * empRate / 100);
  return { subject, gross, empRate, erRate, ded, net: round2(gross - ded), employer: round2(subject * erRate / 100), capped: basic + housing > GOSI_CAP };
}

// ===== موعد الراتب =====
// رواتب الدولة يوم 27 ميلادي؛ الجمعة تتقدم للخميس، والسبت تتأخر للأحد (وزارة المالية). المعاشات يوم 1 بنفس القاعدة.
export function payDay(y, m, day = 27) {
  const d = new Date(Date.UTC(y, m - 1, day)), w = d.getUTCDay();
  if (w === 5) d.setUTCDate(d.getUTCDate() - 1); else if (w === 6) d.setUTCDate(d.getUTCDate() + 1);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}
export function nextPay(todayYmd, day = 27) {
  let [y, m] = todayYmd.split('-').map(Number);
  for (let k = 0; k < 3; k++) {
    const p = payDay(y, m, day), s = p.y + '-' + String(p.m).padStart(2, '0') + '-' + String(p.d).padStart(2, '0');
    if (s >= todayYmd) return { ...p, ymd: s, days: gDay(s) - gDay(todayYmd) };
    m++; if (m > 12) { m = 1; y++; }
  }
}

// ===== القرض =====
// flat: نسبة ربح ثابتة سنوية على أصل المبلغ (اللي تعلنها أغلب البنوك للتمويل الشخصي)
// apr: نسبة متناقصة على الرصيد المتبقي (القسط الثابت المعتاد)
export function loan(P, ratePct, months, type = 'flat', fee = 0) {
  if (!(P > 0) || !(months > 0) || !(ratePct >= 0)) return null;
  let monthly, total;
  if (type === 'flat') { total = P + P * ratePct / 100 * months / 12; monthly = total / months; }
  else { const r = ratePct / 100 / 12; monthly = r ? P * r / (1 - Math.pow(1 + r, -months)) : P / months; total = monthly * months; }
  // النسبة الفعلية السنوية: نلقى r اللي يخلي القيمة الحالية للأقساط = المبلغ ناقص الرسوم
  const net = P - (fee || 0); let lo = 0, hi = 1;
  const pv = r => r ? monthly * (1 - Math.pow(1 + r, -months)) / r : monthly * months;
  if (pv(0) <= net) lo = hi = 0; else for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (pv(mid) > net) lo = mid; else hi = mid; }
  return { monthly: round2(monthly), total: round2(total), profit: round2(total - P), apr: round2((Math.pow(1 + (lo + hi) / 2, 12) - 1) * 100), aprNominal: round2((lo + hi) / 2 * 1200) };
}

// كم أقدر آخذ: أعلى مبلغ يتحمله قسط شهري معيّن
export function maxLoan(inst, ratePct, months, type = 'flat') {
  if (!(inst > 0) || !(months > 0) || !(ratePct >= 0)) return null;
  if (type === 'flat') return round2(inst * months / (1 + ratePct / 100 * months / 12));
  const r = ratePct / 100 / 12; return round2(r ? inst * (1 - Math.pow(1 + r, -months)) / r : inst * months);
}
// جدول الأقساط: الربح والأصل كل شهر بالرصيد المتناقص على النسبة الفعلية (طريقة السداد المبكر تقريباً)
export function schedule(P, monthly, months) {
  const pv = r => r ? monthly * (1 - Math.pow(1 + r, -months)) / r : monthly * months;
  let lo = 0, hi = 1; if (pv(0) <= P) hi = 0; else for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (pv(mid) > P) lo = mid; else hi = mid; }
  // كل شي بالهللة، وآخر شهر يقفل الباقي بالضبط عشان مجموع الأصل = المبلغ
  const r = (lo + hi) / 2, out = []; let bal = round2(P);
  for (let k = 1; k <= months; k++) { let prof = round2(bal * r), prin = round2(monthly - prof); if (k === months || prin > bal) { prin = bal; if (k === months) prof = Math.max(0, round2(monthly - prin)); } bal = round2(bal - prin);
    out.push({ n: k, pay: round2(prin + prof), profit: prof, principal: prin, left: bal }); }
  return out;
}
// أيام العمل من يوم lo لين قبل hi (أرقام أيام من 1970): بدون الجمعة والسبت
export function workDays(lo, hi) {
  if (hi <= lo) return 0; const full = Math.floor((hi - lo) / 7); let n = full * 5;
  for (let d = lo + full * 7; d < hi; d++) { const w = new Date(d * 864e5).getUTCDay(); if (w !== 5 && w !== 6) n++; }
  return n;
}

// ===== الآيبان السعودي =====
export const BANKS = { '05': 'مصرف الإنماء', '10': 'البنك الأهلي السعودي', '15': 'بنك البلاد', '20': 'بنك الرياض', '30': 'البنك العربي الوطني',
  '40': 'البنك الأهلي السعودي (حساب سامبا سابقاً)', '45': 'البنك السعودي الأول (ساب)', '50': 'البنك السعودي الأول (حساب الأول سابقاً)', '55': 'البنك السعودي الفرنسي',
  '60': 'بنك الجزيرة', '65': 'البنك السعودي للاستثمار', '71': 'بنك البحرين الوطني', '75': 'بنك الكويت الوطني', '76': 'بنك مسقط', '80': 'مصرف الراجحي',
  '81': 'دويتشه بنك', '82': 'البنك الوطني الباكستاني', '84': 'بنك زراعات التركي', '86': 'جي بي مورغان', '90': 'بنك الخليج الدولي', '95': 'بنك الإمارات دبي الوطني' };
export function iban(s) {
  // نشيل كل شي مو حرف إنجليزي أو رقم: المسافات والرموز المخفية (من الواتساب مثلاً) والنقطتين وكلمة «آيبان»
  // ونشيل «IBAN» لو انلصقت قبل الرقم مثل ما تجي من تطبيق البنك
  const t = String(s ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(IBAN(NO|NUMBER)?)(?=[A-Z]{2}\d)/, '');
  if (!t) return { ok: false, why: '' };
  if (/^[A-Z]{2}\d{2}/.test(t) && !t.startsWith('SA')) {
    const cn = { AE: 'الإمارات', KW: 'الكويت', BH: 'البحرين', QA: 'قطر', OM: 'عُمان', EG: 'مصر', JO: 'الأردن', LB: 'لبنان', TR: 'تركيا', GB: 'بريطانيا', DE: 'ألمانيا', FR: 'فرنسا', PK: 'باكستان' }[t.slice(0, 2)];
    return { ok: false, short: 'مو سعودي', why: 'هذا آيبان ' + (cn ? 'من ' + cn : 'من دولة ثانية (يبدأ بـ ' + t.slice(0, 2) + ')') + '، والأداة تفحص الآيبان السعودي بس (يبدأ بـ SA).', t };
  }
  if (!t.startsWith('SA')) return { ok: false, why: 'الآيبان السعودي يبدأ بـ SA', t };
  if (!/^SA\d+$/.test(t)) return { ok: false, why: 'بعد SA لازم تكون كلها أرقام', t };
  if (t.length !== 24) { const d = 24 - t.length, n = k => k === 1 ? 'خانة وحدة' : k === 2 ? 'خانتين' : k + (k <= 10 ? ' خانات' : ' خانة');
    return { ok: false, short: d > 0 ? 'ناقص' : 'زايد', why: (d > 0 ? 'الرقم ناقص ' + n(d) : 'الرقم زايد ' + n(-d)) + ': الآيبان السعودي 24 خانة (SA وبعدها 22 رقم)، واللي كتبته ' + t.length + ' خانة. تأكد إنك نسخته صح.', t }; }
  const r = t.slice(4) + '2810' + t.slice(2, 4); let m = 0; for (const c of r) m = (m * 10 + +c) % 97;
  const code = t.slice(4, 6), fmt = t.replace(/(.{4})/g, '$1 ').trim();
  if (m !== 1) return { ok: false, why: 'فيه رقم مكتوب غلط أو رقمين متبدلين (رقم التحقق ما يطابق)', t, fmt, code, bank: BANKS[code] };
  // الرقم سليم حسابياً بس رمز البنك ما يطابق أي بنك نعرفه: ننبّه بدل ما نقول «صحيح»
  if (!BANKS[code]) return { ok: false, short: 'رمز بنك غير معروف', why: 'رقم التحقق سليم، بس رمز البنك (' + code + ') ما يطابق أي بنك سعودي نعرفه. تأكد من الرقم مع صاحبه قبل التحويل.', t, fmt, code, bank: null };
  return { ok: true, t, fmt, code, bank: BANKS[code], account: t.slice(6) };
}

// ===== الحمل =====
// قاعدة نيجل: الولادة = أول يوم آخر دورة + 280 يوم، وتُعدّل حسب طول الدورة
export function pregnancy(lmpDay, todayDay, cycle = 28) {
  const due = lmpDay + 280 + (cycle - 28), ga = todayDay - lmpDay - (cycle - 28);
  return { due, conceive: lmpDay + 14 + (cycle - 28), weeks: Math.floor(ga / 7), days: ga - Math.floor(ga / 7) * 7, left: due - todayDay, tri: ga < 14 * 7 ? 1 : ga < 28 * 7 ? 2 : 3, ga };
}
// ===== كتلة الجسم =====
export function bmi(kg, cm) {
  if (!(kg > 0) || !(cm > 0)) return null;
  const h = cm / 100, v = kg / (h * h);
  const cat = v < 18.5 ? 'نقص في الوزن' : v < 25 ? 'وزن طبيعي' : v < 30 ? 'زيادة في الوزن' : v < 35 ? 'سمنة درجة أولى' : v < 40 ? 'سمنة درجة ثانية' : 'سمنة مفرطة';
  return { v: round2(v), cat, lo: round2(18.5 * h * h), hi: round2(24.9 * h * h) };
}

// ---------- الإجازة السنوية (نظام العمل: المادة 109 و111) ----------
// 21 يوم عن كل سنة، و30 يوم بعد ما يكمل 5 سنين متصلة، وتنحسب لأجزاء السنة بنسبة ما اشتغل.
// البدل عند ترك العمل = الأيام الباقية × (الأجر الفعلي الشهري ÷ 30)
// contract: أيام الإجازة في العقد لو أكثر من النظام (اختياري)
export function leave(a, b, wage, taken, contract) {
  const s = toGDay(a), e = toGDay(b);
  if (s == null || e == null) return { error: 'اختر تاريخ البداية والنهاية' };
  if (e < s) return { error: 'تاريخ النهاية قبل تاريخ البداية' };
  // نمشي سنة سنة من تاريخ البداية: كل سنة كاملة تاخذ أيامها كاملة (حتى لو كبيسة)، والسنة الناقصة بنسبة أيامها ÷ 365
  const g = fromGDay(s), ann = k => { const y = g.y + k; return toGDay(y + '-' + String(g.m).padStart(2, '0') + '-' + String(Math.min(g.d, gLen(y, g.m))).padStart(2, '0')); };
  const days = e - s + 1;
  const c = contract > 0 ? contract : 0, r1 = Math.max(21, c), r2 = Math.max(30, c);
  let earned = 0, k = 0;
  while (ann(k + 1) <= e + 1) { earned += k < 5 ? r1 : r2; k++; }
  earned += (e + 1 - ann(k)) / 365 * (k < 5 ? r1 : r2);
  const after = k >= 5 ? 1 : 0;
  const t = taken > 0 ? taken : 0, left = earned - t;
  const dayWage = wage > 0 ? wage / 30 : 0;
  return { days, dur: betweenIncl(a, b), earned: round2(earned), taken: t, left: round2(left), now: after > 0 ? r2 : r1, five: after > 0, dayWage: round2(dayWage), pay: left > 0 ? round2(left * dayWage) : 0 };
}

// ---------- فاتورة الكهرباء (القطاع السكني) ----------
// المصدر: الهيئة السعودية لتنظيم الكهرباء (التعرفة الحالية) والشركة السعودية للكهرباء (التعرفة من 1 يناير 2027)
// السعة: a أقل من 100 أمبير، b من 100 لأقل من 200، c من 200 لأقل من 300، d من 300 لأقل من 400، e 400، f أكثر من 400
export const POWER = {
  old: { r1: 0.18, r2: 0.30, fee: { a: 10, b: 15, c: 21, d: 22, e: 25, f: 30 }, feeName: 'قراءة وصيانة العداد' },
  new: { r1: 0.21, r2: 0.33, fee: { a: 70, b: 80, c: 90, d: 100, e: 100, f: 100 }, feeName: 'التعرفة الثابتة', from: '2027-01-01' },
};
export function power(kwh, cap, which) {
  const T = POWER[which], k = Math.max(0, kwh);
  const t1 = Math.min(k, 6000), t2 = Math.max(0, k - 6000);
  const use = round2(t1 * T.r1 + t2 * T.r2), fee = T.fee[cap] ?? T.fee.a;
  const before = round2(use + fee), vat = round2(before * 0.15);
  return { t1, t2, use, fee, before, vat, total: round2(before + vat) };
}
