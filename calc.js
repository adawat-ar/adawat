// حسابات الأدوات: النسبة الموزونة، المعدل، نهاية الخدمة، الضريبة
// كلها دوال صافية عشان نختبرها بسهولة

// يقرأ رقم مكتوب بالعربي أو الإنجليزي: ١٢٬٥٠٠٫٥ أو 12,500.5
export function num(s) {
  if (typeof s === 'number') return s;
  let t = String(s ?? '').trim()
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
  const s = new Date(a + 'T00:00:00Z'), e = new Date(b + 'T00:00:00Z');
  if (isNaN(s) || isNaN(e) || e < s) return null;
  let y = e.getUTCFullYear() - s.getUTCFullYear(), m = e.getUTCMonth() - s.getUTCMonth(), d = e.getUTCDate() - s.getUTCDate();
  if (d < 0) { m--; d += new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), 0)).getUTCDate(); }
  if (m < 0) { y--; m += 12; }
  return { y, m, d };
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
