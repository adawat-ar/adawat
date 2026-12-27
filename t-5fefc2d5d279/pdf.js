// تحويل السيرة إلى PDF مباشرة في المتصفح
// الشكل: نرسم الصفحة على canvas بنفس خطوط وألوان المعاينة، ونحطها صورة
// النص: طبقة نص مخفية بحروف منفصلة وبترتيب صحيح، عشان أنظمة ATS تقرأ كل كلمة صح
const W = 794, H = 1123, SCALE = 2, TOP = 53, BOTTOM = 45, PT = 0.75;
const FONT_FILES = {
  'Tajawal': { 400: 'https://fonts.gstatic.com/s/tajawal/v12/Iura6YBj_oCad4k1rzY.ttf', 700: 'https://fonts.gstatic.com/s/tajawal/v12/Iurf6YBj_oCad4k1l4qkLrY.ttf' },
  'Cairo': { 400: 'https://fonts.gstatic.com/s/cairo/v31/SLXgc1nY6HkvangtZmpQdkhzfH5lkSs2SgRjCAGMQ1z0hOA-W1Q.ttf', 700: 'https://fonts.gstatic.com/s/cairo/v31/SLXgc1nY6HkvangtZmpQdkhzfH5lkSs2SgRjCAGMQ1z0hAc5W1Q.ttf' },
  'IBM Plex Sans Arabic': { 400: 'https://fonts.gstatic.com/s/ibmplexsansarabic/v15/Qw3CZRtWPQCuHme67tEYUIx3Kh0PHR9N6bs6.ttf', 700: 'https://fonts.gstatic.com/s/ibmplexsansarabic/v15/Qw3NZRtWPQCuHme67tEYUIx3Kh0PHR9N6YOG-dCT.ttf' },
  'Noto Naskh Arabic': { 400: 'https://fonts.gstatic.com/s/notonaskharabic/v44/RrQ5bpV-9Dd1b1OAGA6M9PkyDuVBePeKNaxcsss0Y7bwvc5krA.ttf', 700: 'https://fonts.gstatic.com/s/notonaskharabic/v44/RrQ5bpV-9Dd1b1OAGA6M9PkyDuVBePeKNaxcsss0Y7bwWslkrA.ttf' },
  'Readex Pro': { 400: 'https://fonts.gstatic.com/s/readexpro/v27/SLXnc1bJ7HE5YDoGPuzj_dh8uc7wUy8ZQQyX2KY8TL0kGZN6blTC4USmgg.ttf', 700: 'https://fonts.gstatic.com/s/readexpro/v27/SLXnc1bJ7HE5YDoGPuzj_dh8uc7wUy8ZQQyX2KY8TL0kGZN6blTCBkOmgg.ttf' },
  'El Messiri': { 400: 'https://fonts.gstatic.com/s/elmessiri/v25/K2FhfZBRmr9vQ1pHEey6GIGo8_pv3myYjuXwe65g.ttf', 700: 'https://fonts.gstatic.com/s/elmessiri/v25/K2FhfZBRmr9vQ1pHEey6GIGo8_pv3myYjuUXfK5g.ttf' },
  Amiri: { 400: 'https://fonts.gstatic.com/s/amiri/v30/J7aRnpd8CGxBHqUp.ttf', 700: 'https://fonts.gstatic.com/s/amiri/v30/J7acnpd8CGxBHp2VkZY4.ttf' },
  Almarai: { 400: 'https://fonts.gstatic.com/s/almarai/v19/tsstApxBaigK_hnnc1o.ttf', 700: 'https://fonts.gstatic.com/s/almarai/v19/tssoApxBaigK_hnnS-aghng.ttf', 800: 'https://fonts.gstatic.com/s/almarai/v19/tssoApxBaigK_hnnS_qjhng.ttf' },
};
const load = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('net')); document.head.append(s); });
async function libs() {
  if (!window.PDFLib) await load('../assets/lib/pdf-lib.min.js');
  if (!window.fontkit) await load('../assets/lib/fontkit.umd.min.js');
}
// أول خط في font-family لو عندنا ملفه، وإلا المراعي
const famOf = ff => { const f = String(ff).split(',')[0].trim().replace(/^["']|["']$/g, ''); return FONT_FILES[f] ? f : 'Almarai'; };
const fontCache = {};
async function fontBytes(fam, w) {
  const files = FONT_FILES[fam] || FONT_FILES.Almarai, ws = Object.keys(files).map(Number);
  const best = ws.reduce((a, b) => Math.abs(b - w) < Math.abs(a - w) ? b : a, ws[0]), url = files[best];
  return fontCache[url] ||= fetch(url).then(r => { if (!r.ok) throw new Error('net'); return r.arrayBuffer(); });
}

// ---- تقسيم الصفحات: نزحزح أي جزء ينقص بين صفحتين للصفحة اللي بعدها
function paginate(cv) {
  const blocks = [...cv.querySelectorAll('.it, h2, p, .tags, li, .hd')];
  blocks.forEach(b => { b.style.marginTop = ''; });
  for (let pass = 0; pass < 400; pass++) {
    const top0 = cv.getBoundingClientRect().top; let moved = false;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]; if (b.closest('.it') && b !== b.closest('.it') && b.tagName !== 'LI') continue;
      const r = b.getBoundingClientRect(), t = r.top - top0, bt = r.bottom - top0;
      const page = Math.floor(t / H), end = (page + 1) * H - BOTTOM;
      if (r.height < H - TOP - BOTTOM && bt > end) {
        // العنوان يروح مع اللي بعده
        let target = b; const prev = blocks[i - 1];
        if (prev && prev.tagName === 'H2' && prev.getBoundingClientRect().top - top0 >= page * H) target = prev;
        const tt = target.getBoundingClientRect().top - top0, need = (page + 1) * H + TOP - tt;
        const cur = parseFloat(getComputedStyle(target).marginTop) || 0;
        target.style.marginTop = (cur + need) + 'px'; moved = true; break;
      }
      if (t >= page * H && t < page * H + TOP && page > 0 && !b.classList.contains('hd')) {
        const cur = parseFloat(getComputedStyle(b).marginTop) || 0;
        b.style.marginTop = (cur + (page * H + TOP - t)) + 'px'; moved = true; break;
      }
    }
    if (!moved) break;
  }
  return Math.max(1, Math.ceil(cv.scrollHeight / H - 0.02));
}

// ---- قراءة الأسطر من الصفحة كما يرسمها المتصفح
function textLines(cv) {
  const out = [], top0 = cv.getBoundingClientRect().top, left0 = cv.getBoundingClientRect().left;
  const walker = document.createTreeWalker(cv, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const t = n.nodeValue; if (!t.trim()) continue;
    const el = n.parentElement, cs = getComputedStyle(el);
    const words = [...t.matchAll(/\S+/g)], groups = [];
    // كلمة انقسمت على سطرين (مثل e-commerce) نقسمها حسب مكان حروفها
    const pieces = [];
    for (const m of words) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const rr = [...r.getClientRects()].filter(x => x.width > 0);
      if (rr.length > 1 && Math.abs(rr[0].top - rr[rr.length - 1].top) > 3) {
        let st = 0, top = null;
        for (let i = 0; i < m[0].length; i++) {
          const c = document.createRange(); c.setStart(n, m.index + i); c.setEnd(n, m.index + i + 1);
          const cr = c.getClientRects()[0]; if (!cr) continue;
          if (top === null) top = cr.top; else if (Math.abs(cr.top - top) > 3) { pieces.push({ 0: m[0].slice(st, i), index: m.index + st }); st = i; top = cr.top; }
        }
        pieces.push({ 0: m[0].slice(st), index: m.index + st });
      } else pieces.push(m);
    }
    for (const m of pieces) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const rects = [...r.getClientRects()].filter(x => x.width > 0); if (!rects.length) continue;
      const box = rects.reduce((a, b) => ({ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
      const g = groups.find(g => Math.abs(g.top - box.top) < 3);
      if (g) { g.words.push(m[0]); g.left = Math.min(g.left, box.left); g.right = Math.max(g.right, box.right); g.bottom = Math.max(g.bottom, box.bottom); }
      else groups.push({ words: [m[0]], ...box });
    }
    let dir = cs.direction;
    if (cs.unicodeBidi === 'plaintext') { const s = /[֐-ࣿ]/.exec(t), l = /[A-Za-z0-9]/.exec(t); dir = s && (!l || s.index < l.index) ? 'rtl' : 'ltr'; }
    for (const g of groups) {
      let s = g.words.join(' '); if (cs.textTransform === 'uppercase') s = s.toUpperCase();
      out.push({ text: s, x0: g.left - left0, x1: g.right - left0, y0: g.top - top0, y1: g.bottom - top0, dir,
        font: cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, size: parseFloat(cs.fontSize), weight: +cs.fontWeight || 400,
        family: famOf(cs.fontFamily), color: cs.color, ls: cs.letterSpacing, side: !!el.closest('.side') });
    }
  }
  return out;
}

// ---- الرسم
function roundRect(x, X, Y, w, h, r) { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); }
function paintPage(cv, lines, p, photo) {
  const c = document.createElement('canvas'); c.width = W * SCALE; c.height = H * SCALE;
  const x = c.getContext('2d'); x.scale(SCALE, SCALE); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.translate(0, -p * H);
  const top0 = cv.getBoundingClientRect().top, left0 = cv.getBoundingClientRect().left;
  for (const el of [cv, ...cv.querySelectorAll('*')]) {
    const r = el.getBoundingClientRect(), X = r.left - left0, Y = r.top - top0;
    if (Y > (p + 1) * H || Y + r.height < p * H) continue;
    const cs = getComputedStyle(el), rad = parseFloat(cs.borderTopLeftRadius) || 0;
    if (el !== cv && cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) { x.fillStyle = cs.backgroundColor; roundRect(x, X, Y, r.width, r.height, rad); x.fill(); }
    const bw = ['Top', 'Right', 'Bottom', 'Left'].map(s => parseFloat(cs['border' + s + 'Width']) || 0);
    if (bw.some(Boolean)) {
      if (bw.every(v => v === bw[0]) && rad) { x.strokeStyle = cs.borderTopColor; x.lineWidth = bw[0]; roundRect(x, X + bw[0] / 2, Y + bw[0] / 2, r.width - bw[0], r.height - bw[0], rad); x.stroke(); }
      else {
        const sides = [[bw[0], cs.borderTopColor, X, Y, r.width, bw[0]], [bw[1], cs.borderRightColor, X + r.width - bw[1], Y, bw[1], r.height], [bw[2], cs.borderBottomColor, X, Y + r.height - bw[2], r.width, bw[2]], [bw[3], cs.borderLeftColor, X, Y, bw[3], r.height]];
        for (const [w, col, a, b, ww, hh] of sides) if (w) { x.fillStyle = col; x.fillRect(a, b, ww, hh); }
      }
    }
    if (el.tagName === 'IMG' && el.complete && el.naturalWidth && !el.classList.contains('photo')) { x.drawImage(el, X, Y, r.width, r.height); continue; }
    if (el.tagName === 'IMG' && el.complete && el.naturalWidth) {
      // دائرة أو مربع بزوايا حسب شكل الصورة
      const pr = cs.borderTopLeftRadius, round = /%/.test(pr) || parseFloat(pr) >= r.width / 2 - 1;
      x.save(); x.beginPath(); if (round) x.ellipse(X + r.width / 2, Y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2); else roundRect(x, X, Y, r.width, r.height, parseFloat(pr) || 0); x.clip(); x.drawImage(el, X, Y, r.width, r.height); x.restore();
      const b = parseFloat(cs.borderTopWidth) || 0; if (b) { x.strokeStyle = cs.borderTopColor; x.lineWidth = b; x.beginPath(); x.ellipse(X + r.width / 2, Y + r.height / 2, r.width / 2 - b / 2, r.height / 2 - b / 2, 0, 0, Math.PI * 2); x.stroke(); }
    }
    if (el.tagName === 'LI') { // نقطة القائمة
      const rtl = cs.direction === 'rtl', fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) || fs * 1.6;
      x.fillStyle = cs.color; x.beginPath(); x.arc(rtl ? X + r.width + 10 : X - 10, Y + lh / 2, fs * 0.16, 0, Math.PI * 2); x.fill();
    }
  }
  for (const l of lines) {
    if (l.y1 < p * H || l.y0 > (p + 1) * H) continue;
    x.font = l.font; x.fillStyle = l.color; x.direction = l.dir; x.textAlign = l.dir === 'rtl' ? 'right' : 'left'; x.textBaseline = 'alphabetic';
    if ('letterSpacing' in x) x.letterSpacing = l.ls === 'normal' ? '0px' : l.ls;
    const m = x.measureText(l.text), asc = m.fontBoundingBoxAscent || l.size * 0.9, desc = m.fontBoundingBoxDescent || l.size * 0.3;
    const y = l.y0 + ((l.y1 - l.y0) - (asc + desc)) / 2 + asc;
    x.fillText(l.text, l.dir === 'rtl' ? l.x1 : l.x0, y);
  }
  return c;
}

// ---- طبقة النص المخفية: حروف منفصلة (بدون وصل) عشان كل حرف يرجع لأصله لما تنسخ أو تقرأ الأنظمة النص
const A = '\\u0590-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF';
const RUNS = new RegExp('[' + A + '](?:[\\s' + A + '،؛؟]*[' + A + '])?[،؛؟.]?|[^' + A + ']+', 'g');

// قوالب الشريط الجانبي: بعض أنظمة ATS تقرا الصفحة سطر سطر بالعرض وتخلط العمودين.
// فنخلي نص الشريط الجانبي المخفي تحت آخر سطر في العمود الرئيسي (الشكل نفسه ما يتغير، الكلام صورة).
// العمود الرئيسي يبقى في مكانه بالضبط. وإذا ما فيه مكان كافي نصغّر النص المخفي، وإذا مرة ضيق نخليه في مكانه
function atsOrder(lines, pages) {
  const main = lines.filter(l => !l.side), side = lines.filter(l => l.side).sort((a, b) => a.y0 - b.y0 || b.x1 - a.x1);
  if (!side.length || !main.length) return lines;
  const start = Math.max(...main.map(l => l.y1)) + 14, end = pages * H - 10;
  const need = side.reduce((a, l) => a + (l.y1 - l.y0) + 2, 0);
  const k = Math.min(1, (end - start) / need);
  if (!(k >= 0.35)) return [...main, ...side];
  let cur = start; const moved = [];
  for (const l of side) {
    const h = (l.y1 - l.y0) * k, pg = Math.floor(cur / H);
    if (Math.floor((cur + h) / H) !== pg) cur = (pg + 1) * H + 10;
    if (cur + h > end) return [...main, ...side];
    const size = l.size * k;
    moved.push(Object.assign({}, l, { y0: cur, y1: cur + h, size, font: l.font.replace(/[\d.]+px/, size.toFixed(2) + 'px') }));
    cur += h + 2 * k;
  }
  return [...main, ...moved];
}
// صور PNG لصفحات السيرة (نفس رسم الـ PDF، مع النص)
export async function makeImages(cv) {
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;pointer-events:none';
  const clone = cv.cloneNode(true); host.append(clone); document.body.append(host); clone.style.minHeight = '0';
  try {
    await document.fonts.ready;
    const pages = paginate(clone); clone.style.minHeight = (pages * H) + 'px';
    const lines = textLines(clone), out = [];
    for (let p = 0; p < pages; p++) out.push(await new Promise(ok => paintPage(clone, lines, p).toBlob(ok, 'image/png')));
    return out;
  } finally { host.remove(); }
}
export async function makePdf(cv, name) {
  await libs();
  const { PDFDocument, rgb, PDFOperator, PDFOperatorNames, PDFNumber } = window.PDFLib; const mx = document.createElement('canvas').getContext('2d');
  // نشتغل على نسخة مخفية بحجم A4 الحقيقي
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;pointer-events:none';
  const clone = cv.cloneNode(true); host.append(clone); document.body.append(host);
  clone.style.minHeight = '0';
  try {
    await document.fonts.ready;
    const pages = paginate(clone); clone.style.minHeight = (pages * H) + 'px';
    const lines = textLines(clone);
    // نص الصفحة المخفي: العمود الرئيسي (الاسم والخبرات) قبل الشريط الجانبي، عشان أنظمة فرز السير (ATS) تقراه بالترتيب
    const tl = atsOrder(lines, pages);
    const doc = await PDFDocument.create(); doc.registerFontkit(window.fontkit);
    doc.setTitle(name); doc.setCreator('adawat-ar.com'); doc.setProducer('adawat-ar.com'); doc.setLanguage(clone.lang === 'en' ? 'en' : 'ar');
    const fonts = {};
    const getFont = async (fam, w) => { const k = fam + (w >= 600 ? 700 : 400); return fonts[k] ||= doc.embedFont(await fontBytes(fam, w >= 600 ? 700 : 400), { subset: true, features: { init: false, medi: false, fina: false, isol: false, rlig: false, liga: false, calt: false, dlig: false, ccmp: false, mark: false, mkmk: false, curs: false, kern: false } }); };
    for (let p = 0; p < pages; p++) {
      const canvas = paintPage(clone, lines, p);
      const jpg = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.72));
      const img = await doc.embedJpg(await jpg.arrayBuffer());
      const page = doc.addPage([W * PT, H * PT]);
      page.drawImage(img, { x: 0, y: 0, width: W * PT, height: H * PT });
      for (const l of tl) {
        if (l.y0 < p * H - 2 || l.y0 >= (p + 1) * H) continue;
        const f = await getFont(l.family, l.weight);
        // نقسم السطر لمقاطع عربية وغير عربية، والخط نفسه يرتب حروف المقطع العربي من اليمين لليسار
        const runs = (l.text.replace(/[\u200c\u200d\u200e\u200f]/g, '').match(RUNS) || []);
        // نفس حجم الخط الظاهر، ونمط العرض أفقيًا (Tz) عشان التحديد ينطبق على الكلام بالضبط
        let size = (l.size || 14) * PT; if (!isFinite(size) || size <= 0) size = 14 * PT;
        const sp = f.widthOfTextAtSize(' ', size) || size * 0.25;
        const parts = runs.map(r => { const core = r.trim(); return { core, lead: r.length - r.trimStart().length, trail: r.length - r.trimEnd().length, w: core ? (f.widthOfTextAtSize(core, size) || 0) : 0 }; });
        const total = parts.reduce((a, q) => a + q.w + (q.lead + q.trail) * sp, 0), target = (l.x1 - l.x0) * PT;
        let hz = total > 0 && target > 0 ? target / total : 1; if (!isFinite(hz)) hz = 1; hz = Math.max(0.2, Math.min(4, hz));
        mx.font = l.font; const m = mx.measureText(l.text), asc = m.fontBoundingBoxAscent || l.size * 0.9, desc = m.fontBoundingBoxDescent || l.size * 0.3;
        const base = l.y0 + ((l.y1 - l.y0) - (asc + desc)) / 2 + asc;
        const y = (H - (base - p * H)) * PT; let cur = l.dir === 'rtl' ? l.x1 * PT : l.x0 * PT; const k = l.dir === 'rtl' ? -1 : 1;
        page.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(+(hz * 100).toFixed(2))]));
        // المسافات نفسها تنكتب حروف مخفية (مو بس فراغ)، عشان أنظمة ATS ما تلصق الكلمات ببعض ("المحتوىExcel")
        const gap = c => { if (c <= 0) return; const w = c * sp * hz; page.drawText(' '.repeat(c), { x: k < 0 ? cur - w : cur, y, size, font: f, color: rgb(0, 0, 0), opacity: 0 }); cur += k * w; };
        for (const q of parts) {
          gap(q.lead);
          if (q.core) { const w = q.w * hz; if (k < 0) cur -= w; page.drawText(q.core, { x: cur, y, size, font: f, color: rgb(0, 0, 0), opacity: 0 }); if (k > 0) cur += w; }
          gap(q.trail);
        }
        // مسافة بعد آخر السطر: العنوان والتاريخ في نفس السطر يصيرون كلمتين منفصلتين
        if (!parts.length || parts[parts.length - 1].trail === 0) gap(1);
        page.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(100)]));
      }
    }
    return new Blob([await doc.save()], { type: 'application/pdf' });
  } finally { host.remove(); }
}
