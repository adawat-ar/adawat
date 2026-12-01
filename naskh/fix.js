// إصلاح النص العربي المنسوخ من ملفات PDF
// المشكلتين الشائعتين: حروف بأشكال العرض (ﺔﺳﺭﺪﻤﻟﺍ) وأسطر مقلوبة الترتيب

const AR = /[؀-ۿﭐ-﷿ﹰ-﻿]/;
const DIAC = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const PRES = /[ﭐ-﷿ﹰ-﻿]/;
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };

// كل حرف بشكل عرض يتحول لأصله، والمركّب (لا ، الله) يبقى وحدة وحدة عشان ما ينقلب داخلياً
const units = line => [...line].map(c => (PRES.test(c) ? c.normalize('NFKC') : c));

function reverseLine(line) {
  let s = units(line).reverse().map(u => MIRROR[u] || u).join('');
  // الكلمات الإنجليزية والأرقام ترجع لترتيبها الصحيح
  return s.replace(/[A-Za-z0-9٠-٩]+(?:[.,:\/\-][A-Za-z0-9٠-٩]+)*/g, w => [...w].reverse().join(''));
}

// كم كلمة شكلها طبيعي مقابل مقلوب
function score(text) {
  const words = text.normalize('NFKC').replace(DIAC, '').split(/[^ء-ي]+/).filter(w => w.length >= 3);
  let ok = 0, rev = 0;
  for (const w of words) {
    if (/^ال/.test(w)) ok++;
    if (/لا$/.test(w) && !/^ال/.test(w)) rev++;
    if (/[ةى]$/.test(w)) ok++;
    if (/^[ةى]/.test(w)) rev += 2;
    if (/^(و|ف|ب)?ال/.test(w) === false && /ل(ا|و|ف|ب)?$/.test(w) && w.endsWith('لا')) rev++;
  }
  return { ok, rev };
}

export function isReversed(text) {
  const { ok, rev } = score(text);
  return rev > ok && rev >= 2;
}

export function fix(text, o = {}) {
  let lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const flip = o.reverse === 'yes' || (o.reverse !== 'no' && isReversed(text));
  lines = lines.map(l => (flip && AR.test(l) ? reverseLine(l) : units(l).join('')));
  let s = lines.join('\n');
  if (o.diacritics) s = s.replace(DIAC, '');
  if (o.tatweel !== false) s = s.replace(/ـ/g, '');
  if (o.joinLines) s = s.replace(/([^\n.!؟?:؛])\n(?!\n)/g, '$1 ');
  if (o.spaces !== false) s = s.replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text: s, reversed: flip };
}
