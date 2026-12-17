// مطابقة أسماء الأشخاص (نفس منطق أداة تنظيف الأسماء)
import * as AM from './assets/lib/arabic-match.js';

const isLat = t => /^[a-z0-9']+$/.test(t);
const CLS = { 'ظ': 'ض', 'ذ': 'د', 'ز': 'د', 'ث': 'س', 'ت': 'س', 'ص': 'س', 'ط': 'س', 'غ': 'ق', 'ه': 'ح' };

export function keyOf(raw, dropBin = true) {
  // أشكال الحروف المرسومة (منسوخة من PDF مثل ﻣﺤﻤﺪ) ترجع حروف عادية قبل المقارنة
  let n = AM.normalize(String(raw).replace(/[\uFB50-\uFDFF\uFE70-\uFEFF]+/g, m => m.normalize('NFKC')));
  n = n.replace(/(^| )(عبد|ابو|ابي|ام) (?=\S)/g, '$1$2');
  let t = n.split(' ').filter(Boolean);
  if (dropBin) t = t.filter((w, i) => i === 0 || !['بن', 'بنت', 'ابن', 'bin', 'bint', 'ibn'].includes(w));
  return t;
}

function tokMatch(a, b) {
  if (a === b) return true;
  // فيها رقم (رقم طالب، رقم موظف): لازم تتطابق بالضبط، «12345» و«12346» شخصين
  if (/\d/.test(a) || /\d/.test(b)) return false;
  const la = isLat(a), lb = isLat(b);
  if (la && lb) return Math.min(a.length, b.length) >= 5 && AM.distance(a, b) <= 1;
  if (la) return AM.isSameName(a, b);
  if (lb) return AM.isSameName(b, a);
  return AM.distance(a, b, { names: true }) <= (Math.min(a.length, b.length) <= 6 ? 0.5 : 1);
}

export const sameName = (A, B) => A.length === B.length && A.every((t, i) => tokMatch(t, B[i]));

// مفتاح تجميع سريع: عدد الكلمات + أول حرف (الحروف المتشابهة في مجموعة وحدة)
export function blockKey(t) {
  const latin = t.every(isLat), c = t[0][0];
  return t.length + ':' + (latin ? 'L' + c : (CLS[c] || c)) + ':' + t.filter(w => /\d/.test(w)).join(',');
}
export const isLatinName = t => t.every(isLat);

// التشكيل يفرّق بين أسماء مختلفة (عَلِيّ وعُلَي): إذا الاسمين مشكولين على نفس الحرف بحركة مختلفة فهم مختلفين
// واللي بدون تشكيل (محمد) يطابق المشكول (مُحَمَّد) عادي
const VOW = /[\u064B-\u0650\u0652]/;
const marks = raw => {
  const base = [], v = [];
  for (const ch of String(raw).normalize('NFC')) {
    if (/[\u0621-\u064A\u0671]/.test(ch)) { base.push(ch.replace(/[أإآٱ]/, 'ا').replace('ة', 'ه').replace('ى', 'ي')); v.push(null); }
    else if (VOW.test(ch) && v.length) v[v.length - 1] = ch;
  }
  return { base: base.join(''), v };
};
export function vowelClash(a, b) {
  const x = marks(a), y = marks(b);
  if (x.base !== y.base) return false;
  return x.v.some((c, i) => c && y.v[i] && c !== y.v[i]);
}
