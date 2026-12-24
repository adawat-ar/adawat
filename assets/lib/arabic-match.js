/**
 * arabic-match
 * تطبيع النص العربي ومطابقته بتسامح مع الأخطاء الإملائية.
 * Arabic text normalization and fuzzy matching.
 *
 * MIT License
 */

// التشكيل والعلامات القرآنية والألف الخنجرية
const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭ]/g;
const TATWEEL = /ـ/g;
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

const DEFAULTS = {
  diacritics: true,   // إزالة التشكيل
  tatweel: true,      // إزالة التطويل: مـــرحبا -> مرحبا
  alef: true,         // أ إ آ ٱ -> ا
  taMarbuta: true,    // ة -> ه
  alefMaqsura: true,  // ى -> ي
  hamza: true,        // ؤ -> و ، ئ -> ي
  persian: true,      // ک -> ك ، ی -> ي ، گ -> ك
  digits: true,       // ٠١٢ -> 012
  punctuation: true,  // إزالة علامات الترقيم والرموز
  lowercase: true,    // تصغير الحروف اللاتينية
  spaces: true,       // دمج المسافات وقص الأطراف
  article: false,     // حذف "ال" التعريف من بداية الكلمات
  keepAl: [],         // كلمات إضافية تبدأ بـ "ال" وهي مو أداة تعريف
};

// كلمات مشهورة تبدأ بـ "ال" وهي جزء من الكلمة (مكتوبة بدون همزة)
const KEEP_AL = ['المانيا', 'البانيا', 'الف', 'الفين', 'الاف', 'الم', 'الام', 'البوم', 'الماس', 'الاسكا', 'الو',
  'الان', 'الكتروني', 'الكترونيه', 'الكترونيات', 'الغاء', 'الزامي', 'الزاميه', 'الله'];
const lightNorm = w => w.replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const KEEP_AL_SET = new Set(KEEP_AL);

/*
 * يحذف "ال" التعريف بس لما تكون أداة تعريف فعلاً:
 * - أداة التعريف تنكتب "ال" بدون همزة، فـ"ألمانيا" و"ألف" ما نلمسهم
 * - والكلمات المشهورة المكتوبة بدون همزة (المانيا) في قائمة KEEP_AL
 */
function stripArticle(s, extra = []) {
  const keep = extra.length ? new Set([...KEEP_AL, ...extra.map(lightNorm)]) : KEEP_AL_SET;
  return s.replace(/(?<![\p{L}\p{M}])ال([\p{L}\p{M}]+)/gu, (w, rest) => {
    if ([...rest.replace(/[\p{M}]/gu, '')].length < 2) return w;
    if (keep.has(lightNorm(w).replace(/[\p{M}]/gu, ''))) return w;
    return rest;
  });
}

function toWesternDigits(s) {
  let out = '';
  for (const ch of s) {
    let i = ARABIC_DIGITS.indexOf(ch);
    if (i < 0) i = PERSIAN_DIGITS.indexOf(ch);
    out += i < 0 ? ch : String(i);
  }
  return out;
}

/**
 * يطبّع النص العربي عشان تصير الكتابات المختلفة لنفس الكلمة متساوية.
 * normalize('أحمَد') === normalize('احمد')
 */
export function normalize(text, options = {}) {
  const o = { ...DEFAULTS, ...options };
  let s = text == null ? '' : String(text);
  if (o.diacritics) s = s.replace(DIACRITICS, '');
  if (o.tatweel) s = s.replace(TATWEEL, '');
  if (o.article) s = stripArticle(s, o.keepAl);
  if (o.alef) s = s.replace(/[أإآٱ]/g, 'ا');
  if (o.taMarbuta) s = s.replace(/ة/g, 'ه');
  if (o.alefMaqsura) s = s.replace(/ى/g, 'ي');
  if (o.hamza) s = s.replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  if (o.persian) s = s.replace(/ک/g, 'ك').replace(/[یۍې]/g, 'ي').replace(/گ/g, 'ك');
  if (o.digits) s = toWesternDigits(s);
  if (o.lowercase) s = s.toLowerCase();
  if (o.punctuation) s = s.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ');   // \p{M}: نخلي الحركات لو المستخدم ما يبي يشيلها
  if (o.spaces) s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/** يشيل التشكيل فقط: مُحَمَّد -> محمد */
export function removeDiacritics(text) {
  return String(text ?? '').replace(DIACRITICS, '');
}

/** يشيل التطويل فقط: مـــرحبا -> مرحبا */
export function removeTatweel(text) {
  return String(text ?? '').replace(TATWEEL, '');
}

/** يحوّل الأرقام العربية والفارسية للأرقام الغربية: ٢٠٢٦ -> 2026 */
export function normalizeDigits(text) {
  return toWesternDigits(String(text ?? '')).replace(/(\d)٫(?=\d)/g, '$1.').replace(/(\d)٬(?=\d)/g, '$1,');
}

/**
 * يحوّل الأرقام الغربية للأرقام العربية: 2026 -> ٢٠٢٦
 * options.persian: true للأرقام الفارسية (۲۰۲۶)
 * options.separators: true يحوّل الفاصلة العشرية ٣٫٥ وفاصل الآلاف ١٬٠٠٠ بين الأرقام
 */
export function toArabicDigits(text, options = {}) {
  const set = options.persian ? PERSIAN_DIGITS : ARABIC_DIGITS;
  let s = String(text ?? '').replace(/[0-9]/g, d => set[d]);
  if (options.separators) {
    const D = '[' + set + ']';
    s = s.replace(new RegExp('(' + D + ')\\.(?=' + D + ')', 'g'), '$1٫').replace(new RegExp('(' + D + '),(?=' + D + ')', 'g'), '$1٬');
  }
  return s;
}

/** هل النص يحتوي حروف عربية؟ */
export function isArabic(text) {
  return /[؀-ۿݐ-ݿࢠ-ࣿ]/.test(String(text ?? ''));
}

// ---------- الكيبورد الغلط ----------
// لوحة المفاتيح العربية القياسية (Arabic 101): الحرف الإنجليزي -> الحرف العربي في نفس المكان
const KB_EN_AR = {
  q: 'ض', w: 'ص', e: 'ث', r: 'ق', t: 'ف', y: 'غ', u: 'ع', i: 'ه', o: 'خ', p: 'ح', '[': 'ج', ']': 'د',
  a: 'ش', s: 'س', d: 'ي', f: 'ب', g: 'ل', h: 'ا', j: 'ت', k: 'ن', l: 'م', ';': 'ك', "'": 'ط',
  z: 'ئ', x: 'ء', c: 'ؤ', v: 'ر', b: 'لا', n: 'ى', m: 'ة', ',': 'و', '.': 'ز', '/': 'ظ', '`': 'ذ',
  H: 'أ', Y: 'إ', N: 'آ', G: 'لأ', T: 'لإ', B: 'لآ', '?': '؟', K: '،', P: '؛', J: 'ـ',
};
const KB_AR_EN = {};
for (const [en, ar] of Object.entries(KB_EN_AR)) if (!(ar in KB_AR_EN)) KB_AR_EN[ar] = en.toLowerCase();

const hasArabic = s => /[؀-ۿ]/.test(s);
const hasLatin = s => /[A-Za-z]/.test(s);

/**
 * يصلّح النص اللي انكتب واللغة غلط في الكيبورد.
 * fixKeyboard('hgvdhq') === 'الرياض'   ،   fixKeyboard('ثةشهم') === 'email'
 * options.to: 'ar' أو 'en' أو 'auto' (الافتراضي: يحدد لحاله)
 */
export function fixKeyboard(text, options = {}) {
  const s = String(text ?? '');
  let to = options.to || 'auto';
  if (to === 'auto') to = hasArabic(s) && !hasLatin(s) ? 'en' : 'ar';
  if (to === 'ar') {
    let out = '';
    for (const ch of s) out += KB_EN_AR[ch] ?? KB_EN_AR[ch.toLowerCase()] ?? ch;
    return out;
  }
  let out = '';
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const two = chars[i] + (chars[i + 1] || '');
    if (KB_AR_EN[two]) { out += KB_AR_EN[two]; i++; continue; }   // لا ، لأ ...
    out += KB_AR_EN[chars[i]] ?? chars[i];
  }
  return out;
}

// ---------- الحروف اللي تتلخبط في الكتابة واللهجة ----------
// تبديل حرف بشبيهه يُحسب نص خطأ بدل خطأ كامل
const CONFUSABLE = [['ض', 'ظ'], ['ذ', 'ز'], ['ذ', 'د'], ['ث', 'س'], ['ث', 'ت'], ['ص', 'س'], ['ط', 'ت'], ['ق', 'غ'], ['ح', 'ه']];
const CONF = new Set(CONFUSABLE.flatMap(([a, b]) => [a + b, b + a]));

/** هل الحرفين من الحروف اللي تتلخبط؟ areConfusable('ض', 'ظ') === true */
export function areConfusable(a, b) {
  return CONF.has(String(a) + String(b));
}

/**
 * مسافة ليفنشتاين: عدد التعديلات (إضافة/حذف/تبديل حرف) بين نصين
 * { confusable: true }: الحرف الشبيه ونسيان الهمزة "ء" = نص خطأ
 * { names: true }: نفسها، بس أي حرف زايد أو ناقص أو مختلف (غير الشبيه) = 10، يعني اسم ثاني
 */
export function distance(a, b, options = {}) {
  const names = options.names === true;
  const weighted = names || options.confusable === true;
  const HARD = names ? 10 : 1;
  a = [...String(a)]; b = [...String(b)];
  const w = ch => (weighted && ch === 'ء' ? 0.5 : HARD);   // الهمزة اللي ناس كثير ما يكتبونها: سما = سماء
  const sub = (x, y) => (x === y ? 0 : weighted && CONF.has(x + y) ? 0.5 : HARD);
  const m = a.length, n = b.length;
  if (!m || !n) return [...a, ...b].reduce((t, ch) => t + w(ch), 0);
  let prev = [0];
  for (let j = 1; j <= n; j++) prev[j] = prev[j - 1] + w(b[j - 1]);
  for (let i = 1; i <= m; i++) {
    const cur = [prev[0] + w(a[i - 1])];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + w(a[i - 1]), cur[j - 1] + w(b[j - 1]), prev[j - 1] + sub(a[i - 1], b[j - 1]));
    }
    prev = cur;
  }
  return prev[n];
}

/** نسبة التشابه بين نصين بعد التطبيع، من 0 إلى 1 */
export function similarity(a, b, options = {}) {
  const x = normalize(a, { article: true, ...options }).replace(/ /g, '');
  const y = normalize(b, { article: true, ...options }).replace(/ /g, '');
  const len = Math.max([...x].length, [...y].length);
  if (!len) return 1;
  return 1 - distance(x, y, { confusable: true }) / len;
}

// كم خطأ إملائي نسمح فيه حسب طول الكلمة
const defaultTolerance = len => (len <= 3 ? 0 : len <= 6 ? 1 : 2);

// الحد المسموح: الكلمات القصيرة (3 حروف) تقبل حرف شبيه واحد بس
// والطول يُحسب بدون "ال" عشان "الليل" و"الخيل" ما يتطابقون بسببها
const coreLen = x => x.replace(/(^| )ال(?=\S{2})/g, '$1').length;
function limitFor(tol, a, b) {
  const la = coreLen(a), lb = coreLen(b);
  const lim = Math.min(tol(la), tol(lb));
  return lim === 0 && Math.min(la, lb) >= 3 ? 0.5 : lim;
}

/*
 * درجة المطابقة (الأقل أفضل):
 * 0 تطابق كامل، 1 الاسم موجود داخل الإجابة، 2 الإجابة جزء من الاسم،
 * 3+ تطابق مع أخطاء إملائية (الحرف الشبيه = نص خطأ)، Infinity ما فيه تطابق
 */
function scorePair(n, toks, m, tol, names = false) {
  if (n === m) return 0;
  // الأسماء المركّبة: عبدالرحمن = عبد الرحمن ، ابومحمد = أبو محمد
  const compact = x => x.replace(/ /g, '').replace(/(عبد|ابو|ابي|ام)ال/g, '$1');
  const nc = compact(n), mc = compact(m);
  if (nc === mc) return 0;   // عبدالله = عبد الله
  // وضع الأسماء: الاسم لازم يكون كلمة كاملة، مو جزء من كلمة
  if (!names && m.length >= 4 && n.includes(m)) return 1;
  if (names && m.length >= 3 && (' ' + n + ' ').includes(' ' + m + ' ')) return 1;
  if (m.length >= 3 && toks.includes(m)) return 1;
  if (n.length >= 4 && (' ' + m + ' ').includes(' ' + n + ' ')) return 2;
  const dist = (x, y) => distance(x, y, names ? { names: true } : { confusable: true });
  // في وضع الأسماء: حرف شبيه واحد أو همزة للأسماء القصيرة، واثنين للطويلة، وما فيه غيرها
  const lim = (x, y) => (names ? (Math.min(coreLen(x), coreLen(y)) <= 6 ? 0.5 : 1) : limitFor(tol, x, y));
  let best = Infinity;
  if (nc.length >= 3 && mc.length >= 3) {
    const d = dist(nc, mc);
    if (d <= lim(nc, mc)) best = 3 + d;
  }
  for (const t of toks) {
    if (t.length >= 3 && m.length >= 3 && t !== n) {
      const d = dist(t, m);
      if (d <= lim(t, m) && 3 + d < best) best = 3 + d;
    }
  }
  return best;
}

// حروف قبل "ال": بالرياض، والرياض، للمدرسة
const PREFIX = /(^|\s)(?:[وفبك]ال|لل)(?=\S{3,})/g;

// صيغ ثانية للإجابة نجربها، كل وحدة مع "غرامة" تنضاف على الدرجة
const PREFIX1 = /(^|\s)[وبلف](?=\S{3,})/g;
function queryVariants(raw, norm, opts, normNo) {
  const base = norm(raw);
  const out = [{ n: base, penalty: 0, via: null }];
  const add = (n, penalty, via) => { if (n && [...n].length >= 2 && !out.some(v => v.n === n)) out.push({ n, penalty, via }); };
  add(normNo(raw), 0, null);   // نقارن كمان مع "ال" (المانيا = ألمانيا)
  if (opts.prefixes === true || (opts.prefixes !== false && opts.names !== true)) {
    add(base.replace(PREFIX, '$1'), 1, 'prefix');
    // و ب ل ف بدون "ال" (وجدة، بجدة): مطفية افتراضياً لأنها غالباً من أصل الكلمة (وردة، وزير، بحر)
    if (opts.conjunctions === true) add(base.replace(PREFIX1, '$1'), 1, 'prefix');
  }
  if (opts.keyboard !== false) {
    const s = String(raw ?? '');
    if (hasLatin(s) && !hasArabic(s)) add(norm(fixKeyboard(s, { to: 'ar' })), 1, 'keyboard');
    else if (hasArabic(s) && !hasLatin(s)) add(norm(fixKeyboard(s, { to: 'en' })), 1, 'keyboard');
  }
  return out.map(v => ({ ...v, toks: v.n.split(' ').filter(t => t.length >= 3) }));
}

// اسم لاتيني مقابل اسم عربي (أو العكس): Mohammed = محمد
function translitScore(query, names) {
  const q = String(query ?? '');
  const qLatin = hasLatin(q) && !hasArabic(q), qArabic = hasArabic(q) && !hasLatin(q);
  if (!qLatin && !qArabic) return Infinity;
  let best = Infinity;
  for (const name of names) {
    const s = String(name);
    let d = Infinity;
    if (qLatin && hasArabic(s) && !hasLatin(s)) d = translitDistance(q, s);
    else if (qArabic && hasLatin(s) && !hasArabic(s)) d = translitDistance(s, q);
    if (d <= 0.6 && 3 + d < best) best = 3 + d;
  }
  return best;
}

function prepCandidates(candidates, norm, normNo) {
  return candidates.map((c, index) => {
    const names = (typeof c === 'string' ? [c] : [c.value, ...(c.aliases || [])]).filter(Boolean);
    const keys = [...new Set([...names.map(norm), ...names.map(normNo)])];
    return { index, item: c, value: typeof c === 'string' ? c : c.value, keys, names };
  });
}

/**
 * يدوّر على أقرب عنصر للإجابة من قائمة.
 * candidates: نصوص، أو كائنات { value, aliases: [] }
 * يرجّع { value, item, index, score, exact, via } أو null
 */
export function findBest(query, candidates, options = {}) {
  const { tolerance = defaultTolerance, ignoreAlone = [], allowTies = false, normalizeOptions = {} } = options;
  const norm = s => normalize(s, { article: true, ...normalizeOptions });
  const normNo = s => normalize(s, { ...normalizeOptions, article: false });
  const tol = typeof tolerance === 'number' ? () => tolerance : tolerance;
  const variants = queryVariants(query, norm, options, normNo);
  const n = variants[0].n;
  if ([...n].length < 2) return null;
  const generic = new Set(ignoreAlone.map(norm)).has(n);
  let best = null, bd = Infinity, via = null, tie = false;
  for (const c of prepCandidates(candidates, norm, normNo)) {
    let cd = Infinity, cv = null;
    for (const k of c.keys) for (const v of variants) {
      const d = scorePair(v.n, v.toks, k, tol, options.names === true) + v.penalty;
      if (d < cd) { cd = d; cv = v.via; }
    }
    if (options.names === true) {
      const t = translitScore(query, c.names);
      if (t < cd) { cd = t; cv = 'transliteration'; }
    }
    if (cd < bd) { bd = cd; best = c; via = cv; tie = false; }
    else if (cd === bd && best && cd < Infinity) tie = true;
  }
  if (bd === Infinity) return null;
  if (generic && bd > 0) return null;
  if (bd > 0 && tie && !allowTies) return null;
  return { value: best.value, item: best.item, index: best.index, score: bd, exact: bd === 0, via };
}

/** هل النصين نفس الشي مع التسامح في الإملاء؟ isMatch('مدرسة', 'مدرسه') === true */
export function isMatch(a, b, options = {}) {
  return findBest(a, [b], options) !== null;
}

/**
 * يصفّي قائمة حسب نص البحث ويرتّبها من الأقرب للأبعد.
 * search('الرياض', ['جدة', 'رياض', 'الرياضة'])
 */
export function search(query, candidates, options = {}) {
  const { tolerance = defaultTolerance, normalizeOptions = {}, limit = Infinity } = options;
  const norm = s => normalize(s, { article: true, ...normalizeOptions });
  const normNo = s => normalize(s, { ...normalizeOptions, article: false });
  const tol = typeof tolerance === 'number' ? () => tolerance : tolerance;
  const variants = queryVariants(query, norm, options, normNo);
  if (!variants[0].n) return [];
  const out = [];
  for (const c of prepCandidates(candidates, norm, normNo)) {
    let best = Infinity, via = null;
    for (const k of c.keys) for (const v of variants) {
      let d = scorePair(v.n, v.toks, k, tol, options.names === true);
      if (d === Infinity && v.n && k.startsWith(v.n)) d = 2;   // بداية الكلمة تكفي في البحث
      d += v.penalty;
      if (d < best) { best = d; via = v.via; }
    }
    if (options.names === true) {
      const t = translitScore(query, c.names);
      if (t < best) { best = t; via = 'transliteration'; }
    }
    if (best < Infinity) out.push({ value: c.value, item: c.item, index: c.index, score: best, via });
  }
  out.sort((a, b) => a.score - b.score || a.index - b.index);
  return out.slice(0, limit);
}

// ---------- الأسماء بين العربي واللاتيني ----------
// مطابقة الأسماء بين الكتابة العربية واللاتينية: محمد = Mohammed = Muhammad = Mo7amed
// الفكرة: نحوّل الاسمين لوحدات صوتية، ونحسب أقل تكلفة لمطابقتها حرف بحرف.
// الحركات القصيرة ما تنكتب بالعربي، فحرف علة قصير في الاسم اللاتيني ما يُحسب خطأ.
// أما الحرف الطويل (ا و ي) والتاء المربوطة فلازم يقابلها حرف علة مناسب، عشان حسن ≠ حسين ومنير ≠ منيرة.

const DIAC = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

// الحرف اللاتيني (أو الرقم في العربيزي) ← الحروف العربية اللي ممكن يمثّلها
const CONS = {
  b: 'ب', p: 'ب', t: 'تطة', th: 'ثذظت', j: 'ج', dj: 'ج', g: 'جقغك', h: 'حهة', kh: 'خ', d: 'دض', dh: 'ذضظ',
  r: 'ر', z: 'زذظ', s: 'سصث', sh: 'ش', ch: 'ش', gh: 'غ', f: 'ف', v: 'ف', ph: 'ف', q: 'قك', k: 'كق', c: 'كقس',
  l: 'ل', m: 'م', n: 'ن', w: 'و', y: 'ي',
  2: 'ء', 3: 'ع', 5: 'خ', 6: 'ط', 7: 'ح', 8: 'ق', 9: 'ص',
};
const LONG_V = ['aa', 'ee', 'ii', 'oo', 'ou', 'uu', 'ei', 'ai', 'ay', 'ie', 'ey', 'oe'];
const SHORT_V = ['a', 'e', 'i', 'o', 'u'];
const UNITS = ['kh', 'gh', 'sh', 'ch', 'th', 'dh', 'dj', 'ph', ...LONG_V];
const VOWEL_OF = { a: 'a', aa: 'a', e: 'i', i: 'i', ee: 'i', ii: 'i', ei: 'i', ai: 'i', ay: 'i', ie: 'i', ey: 'i', o: 'u', u: 'u', oo: 'u', ou: 'u', uu: 'u', oe: 'u' };

const DIPHTHONG = ['ai', 'ei', 'ay', 'ey', 'ie', 'oe'];
function latinUnits(s, split = false) {
  s = String(s).toLowerCase().replace(/[^a-z0-9'’]/g, '');
  const out = [];
  for (let i = 0; i < s.length;) {
    const two = s.slice(i, i + 2);
    let u = UNITS.includes(two) ? two : s[i];
    if (split && DIPHTHONG.includes(u)) {   // Ismail: "ai" ممكن تكون حرفين (ا ، ي)
      out.push({ u: u[0], kind: 'short', fromLong: true }, { u: u[1] === 'y' ? 'i' : u[1], kind: 'short', fromLong: true });
      i += 2; continue;
    }
    i += u.length;
    if (u === '’') u = "'";
    const last = out[out.length - 1];
    if (last && last.u === u && CONS[u]) continue;   // mm ← m
    out.push({ u, kind: u === "'" ? 'glottal' : CONS[u] ? 'cons' : LONG_V.includes(u) ? 'long' : SHORT_V.includes(u) ? 'short' : 'other' });
  }
  return out;
}

function arabicUnits(s) {
  const words = String(s).replace(DIAC, '').replace(/[^ء-ي\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const out = [];
  words.forEach(w => {
    // "ال" التعريف، حتى داخل الأسماء المركّبة: عبدالرحمن ، أبوبكر
    const m = /^(عبد|ابو|أبو|ابي|أبي|ام|أم)?(ال)(.{2,})$/.exec(w);
    let start = 0;
    if (m && w.length > 3) {
      if (m[1]) for (const ch of m[1]) out.push(unitOf(ch, out.length === 0));
      out.push({ ar: 'ا', kind: 'artAlif' }, { ar: 'ل', kind: 'artLam' });
      start = (m[1] || '').length + 2;
    }
    [...w].slice(start).forEach((ch, i, arr) => out.push(unitOf(ch, start === 0 && i === 0, i === arr.length - 1)));
  });
  // الحرف المكرر يصير واحد (الله ، محمّد بعد حذف الشدة)
  return out.filter((u, i) => !(i > 0 && out[i - 1].ar === u.ar && u.kind !== 'long' && u.kind !== 'artLam' && out[i - 1].kind !== 'artLam'));
}

function unitOf(ch, first, last) {
  if ('عءأإآئؤ'.includes(ch) || (ch === 'ا' && first)) return { ar: ch, kind: 'glottal', first };
  if (ch === 'ا') return { ar: ch, kind: 'long', v: 'a' };
  if (ch === 'و') return { ar: ch, kind: 'long', v: 'u', cons: true };
  if (ch === 'ي') return { ar: ch, kind: 'long', v: 'i', cons: true };
  if (ch === 'ى') return { ar: ch, kind: 'long', v: 'a' };
  if (ch === 'ة') return { ar: ch, kind: 'ta' };
  if (ch === 'ه' && last) return { ar: ch, kind: 'cons', soft: true };
  return { ar: ch, kind: 'cons' };
}

// تكلفة حذف وحدة لاتينية (ما يقابلها شي بالعربي)
function delL(l) {
  if (l.fromLong) return 0.5;   // حرف من "ai" ما يقابله شي: Hussein ≠ حسن
  if (l.kind === 'short' || l.kind === 'glottal') return 0;
  if (l.u === 'h') return 0.5;   // Fatimah ، Allah
  return 1;
}
// تكلفة حذف وحدة عربية (ما يقابلها شي باللاتيني)
function delA(a) {
  if (a.kind === 'artAlif' || a.kind === 'artLam') return 0;   // Abdurrahman ، Abd Rahman
  if (a.kind === 'glottal') return a.first ? 0.7 : 0.3;   // علي ≠ عالي ، بس Ismail = إسماعيل
  if (a.soft) return 0.5;
  return 1;
}
function sub(l, a) {
  if (l.kind === 'cons') {
    const set = CONS[l.u] || '';
    if (set.includes(a.ar)) return 0;
    if (a.kind === 'artLam' && l.u !== 'l' && 'تثدذرزسشصضطظلن'.includes(a.ar)) return 1;
    return 1;
  }
  if (l.kind === 'glottal') return a.kind === 'glottal' ? 0 : 1;
  if (l.kind === 'short' || l.kind === 'long') {
    const v = VOWEL_OF[l.u];
    if (a.kind === 'glottal' || a.kind === 'artAlif') return 0;
    if (a.kind === 'long') return a.v === v || (a.v === 'u' && l.u === 'o') ? 0 : 1;
    if (a.kind === 'ta') return v === 'a' || l.u === 'e' ? 0 : 1;
    return 1;
  }
  return 1;
}

/** كم يبعد اسم مكتوب بحروف لاتينية عن اسم مكتوب بالعربي (0 = نفس الاسم) */
export function translitDistance(latin, arabic) {
  const A = arabicUnits(arabic);
  return Math.min(align(latinUnits(latin), A), align(latinUnits(latin, true), A));
}

function align(L, A) {
  if (!L.length || !A.length) return Infinity;
  let prev = [0];
  for (let j = 1; j <= A.length; j++) prev[j] = prev[j - 1] + delA(A[j - 1]);
  for (let i = 1; i <= L.length; i++) {
    const cur = [prev[0] + delL(L[i - 1])];
    for (let j = 1; j <= A.length; j++) {
      cur[j] = Math.min(prev[j] + delL(L[i - 1]), cur[j - 1] + delA(A[j - 1]), prev[j - 1] + sub(L[i - 1], A[j - 1]));
    }
    prev = cur;
  }
  return Math.round(prev[A.length] * 10) / 10;
}

/** هل الاسم اللاتيني هو نفس الاسم العربي؟ isSameName('Mohammed', 'محمد') === true */
export function isSameName(latin, arabic, options = {}) {
  const { threshold = 0.6 } = options;
  return translitDistance(latin, arabic) <= threshold;
}

// ---------- التظليل ----------
// تطبيع حرف واحد (بدون حذف "ال" ولا الرموز) عشان نقدر نرجع لمكانه في النص الأصلي
function charKey(ch) {
  if (DIACRITICS_ONE.test(ch) || ch === 'ـ') return '';
  return normalize(ch, { punctuation: false, spaces: false });
}
const DIACRITICS_ONE = /^[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭ]$/;
const isWordChar = ch => /[\p{L}\p{M}\p{N}]/u.test(ch);

/**
 * يلقى الكلمة داخل نص (حتى لو النص مشكّل أو فيه أخطاء) ويرجّع النص مقسّم لأجزاء:
 * highlight('خُلِقْتَ طَلِيقًا كَطَيْفِ النَّسِيمِ', 'النسيم')
 * => [{ text: 'خُلِقْتَ طَلِيقًا كَطَيْفِ ', match: false }, { text: 'النَّسِيمِ', match: true }]
 * النص الأصلي يبقى كما هو بتشكيله، بس ينقسم.
 */
export function highlight(text, query, options = {}) {
  const { fuzzy = true } = options;
  const src = [...String(text ?? '')];
  const q = [...String(query ?? '')].map(charKey).join('').replace(/\s+/g, ' ').trim();
  if (!src.length) return [];
  if (!q) return [{ text: src.join(''), match: false }];

  // النص بعد التطبيع، ومع كل خانة مكان حرفها في الأصل
  let norm = '', map = [];
  src.forEach((ch, i) => { const key = charKey(ch); norm += key; for (let u = 0; u < key.length; u++) map.push(i); });   // الإيموجي ياخذ خانتين

  const spans = [];
  // 1) تطابق مباشر بعد التطبيع
  for (let at = norm.indexOf(q); at !== -1; at = norm.indexOf(q, at + 1)) {
    spans.push([map[at], map[at + q.length - 1] + 1]);
  }
  const exact = spans.slice();
  // 2) تطابق تقريبي كلمة بكلمة (أخطاء إملائية، حروف متشابهة، بالرياض...)
  if (fuzzy) {
    const words = [];
    for (let i = 0; i < src.length;) {
      if (!isWordChar(src[i])) { i++; continue; }
      let j = i; while (j < src.length && isWordChar(src[j])) j++;
      words.push([i, j]); i = j;
    }
    const k = q.split(' ').length;
    for (let w = 0; w + k <= words.length; w++) {
      const [a] = words[w], [, b] = words[w + k - 1];
      const piece = src.slice(a, b).join('');
      if (exact.some(([x, y]) => x < b && y > a)) continue;   // فيها تطابق مباشر: نكتفي فيه
      if (findBest(piece, [query], { ...options, keyboard: false })) spans.push([a, b]);
    }
  }
  if (!spans.length) return [{ text: src.join(''), match: false }];

  // نمدّ نهاية كل جزء عشان تشمل الحركات اللي بعده، وندمج المتداخل
  spans.forEach(sp => { while (sp[1] < src.length && charKey(src[sp[1]]) === '' && src[sp[1]] !== ' ' && isWordChar(src[sp[1]])) sp[1]++; });
  spans.sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]); else merged.push([...sp]);
  }
  const out = [];
  let pos = 0;
  for (const [a, b] of merged) {
    if (a > pos) out.push({ text: src.slice(pos, a).join(''), match: false });
    out.push({ text: src.slice(a, b).join(''), match: true });
    pos = b;
  }
  if (pos < src.length) out.push({ text: src.slice(pos).join(''), match: false });
  return out;
}

/**
 * نفس highlight بس يرجّع HTML جاهز، والكلمة داخل <mark>.
 * النص ينحمى من الأكواد (escape) قبل الإخراج.
 */
export function highlightHTML(text, query, options = {}) {
  const { tag = 'mark', ...rest } = options;
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return highlight(text, query, rest).map(p => (p.match ? `<${tag}>${esc(p.text)}</${tag}>` : esc(p.text))).join('');
}

export default { translitDistance, isSameName, highlight, highlightHTML, toArabicDigits, normalize, removeDiacritics, removeTatweel, normalizeDigits, isArabic, fixKeyboard, areConfusable, distance, similarity, findBest, isMatch, search };
