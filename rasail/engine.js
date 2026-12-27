// فحص وتنسيق الرسائل الجامعية: يقرأ ملف Word، يفحصه على قواعد الجامعة، ويصلّح التنسيق.
// القواعد كلها تتطبق بكود ثابت (مقارنة أرقام). النص نفسه ما يتغير فيه حرف.
// env = { JSZip, DOMParser, XMLSerializer } عشان يشتغل في المتصفح وفي الاختبارات.

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const TW_CM = 566.929; // twips في السنتي

// ترتيب العناصر حسب مواصفة Word (لازم عشان الملف يفتح بدون رسالة خطأ)
const RPR_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath', 'rPrChange'];
const PPR_ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
const SECT_ORDER = ['headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type', 'pgSz', 'pgMar', 'paperSrc', 'pgBorders', 'lnNumType', 'pgNumType', 'cols', 'formProt', 'vAlign', 'noEndnote', 'titlePg', 'textDirection', 'bidi', 'rtlGutter', 'docGrid', 'printerSettings', 'sectPrChange'];

// ---------- أدوات XML ----------
const isW = (n, name) => n && n.nodeType === 1 && n.namespaceURI === W && (!name || n.localName === name);
const kids = (el, name) => { const o = []; if (!el) return o; for (let n = el.firstChild; n; n = n.nextSibling) if (isW(n, name)) o.push(n); return o; };
const kid = (el, name) => { if (!el) return null; for (let n = el.firstChild; n; n = n.nextSibling) if (isW(n, name)) return n; return null; };
const all = (el, name) => el ? Array.from(el.getElementsByTagNameNS(W, name)) : [];
const att = (el, name) => { if (!el) return null; const v = el.getAttributeNS(W, name); return v === '' && !el.hasAttributeNS(W, name) ? null : v; };
const setAtt = (el, name, v) => el.setAttributeNS(W, 'w:' + name, String(v));
const mk = (doc, name, attrs) => { const e = doc.createElementNS(W, 'w:' + name); if (attrs) for (const k in attrs) setAtt(e, k, attrs[k]); return e; };
const on = el => { if (!el) return null; const v = att(el, 'val'); return v == null || !/^(0|false|off|none)$/i.test(v); };
function ensure(parent, name, order) {
  let e = kid(parent, name);
  if (e) return e;
  e = mk(parent.ownerDocument, name);
  const i = order.indexOf(name);
  let ref = null;
  for (let n = parent.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.namespaceURI === W && order.indexOf(n.localName) > i) { ref = n; break; }
  parent.insertBefore(e, ref);
  return e;
}
const pPrOf = (p, make) => kid(p, 'pPr') || (make ? p.insertBefore(mk(p.ownerDocument, 'pPr'), p.firstChild) : null);
const rPrOf = (r, make) => kid(r, 'rPr') || (make ? r.insertBefore(mk(r.ownerDocument, 'rPr'), r.firstChild) : null);

// النص داخل الفقرة (بدون نتائج الحقول المخفية والكلام المحذوف)
const textOf = el => all(el, 't').map(t => t.textContent).join('');
const AR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/, LAT = /[A-Za-z\u00C0-\u024F]/;
const AR_G = /[\u0621-\u064A\u0671-\u06D3]/g, LAT_G = /[A-Za-z]/g;
const langOf = s => { const a = (s.match(AR_G) || []).length, l = (s.match(LAT_G) || []).length; return a === 0 && l === 0 ? null : a >= l ? 'ar' : 'en'; };
const norm = s => s.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[:：.\-–—]+\s*$/, '').replace(/\s+/g, ' ').trim();
const words = s => (s.trim().match(/\S+/g) || []).length;
const snippet = s => { const w = s.trim().split(/\s+/).slice(0, 6).join(' '); return w.length < s.trim().length ? w + '…' : w; };

// ---------- العناوين المعروفة ----------
const FRONT = [
  ['basmala', /^بسم الله الرحمن الرحيم$/],
  ['approval', /^(اجازة الرسالة|الاجازة|صفحة الاجازة|نموذج اجازة الرسالة|examination committee approval|approval page)$/i],
  ['dedication', /^(الاهداء|اهداء|dedication)$/i],
  ['thanks', /^(الشكر والتقدير|شكر وتقدير|الشكر والعرفان|شكر وعرفان|الشكر|acknowledge?ments?)$/i],
  ['abs_ar', /^(المستخلص|الملخص|مستخلص الدراسة|ملخص الدراسة|مستخلص الرسالة|ملخص الرسالة|المستخلص باللغة العربية|المستخلص العربي|الملخص العربي|الملخص باللغة العربية|arabic abstract)$/i],
  ['abs_en', /^(abstract|english abstract)$/i],
  ['toc', /^(قائمة المحتويات|فهرس المحتويات|المحتويات|الفهرس|table of contents|contents)$/i],
  ['los', /^(قائمة الرموز.*|قائمة المصطلحات.*|قائمة المختصرات.*|list of (symbols|abbreviations).*)$/i],
  ['lof', /^(قائمة الاشكال|فهرس الاشكال|list of figures)$/i],
  ['lot', /^(قائمة الجداول|فهرس الجداول|list of tables)$/i],
  ['refs', /^(المراجع|قائمة المراجع|المصادر والمراجع|المراجع والمصادر|references|bibliography)$/i],
  ['refs_ar', /^(المراجع العربية|اولا:? المراجع العربية)$/],
  ['refs_en', /^(المراجع الاجنبية|المراجع الانجليزية|ثانيا:? المراجع الاجنبية|ثانيا:? المراجع الانجليزية)$/],
  ['appendix', /^(الملاحق|ملاحق الدراسة|appendices)$/i],
];
const ORD = 'الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي عشر|الثاني عشر';
const CHAPTER = new RegExp('^(الباب|الفصل)\\s+(' + ORD + '|\\d+|[٠-٩]+)(\\s|:|$)');
// سطر فيه اسم الباب بس بدون عنوانه (مثل «الفصل الرابع»)
const LABEL_ONLY = new RegExp('^(الباب|الفصل)\\s+(' + ORD + '|\\d+|[٠-٩]+)\\s*(يتضمن|ويتضمن)?\\s*[:：]?$');
const CHAPTER_EN = /^chapter\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
const CAPTION = /^(جدول|الجدول|table)\s*(رقم\s*)?[(\[]?\s*[\d٠-٩]+/i;
const CAPTION_F = /^(شكل|الشكل|figure)\s*(رقم\s*)?[(\[]?\s*[\d٠-٩]+/i;
const NAMES = { basmala: 'البسملة', approval: 'الإجازة', dedication: 'الإهداء', thanks: 'الشكر والتقدير', abs_ar: 'المستخلص العربي', abs_en: 'المستخلص الإنجليزي', toc: 'قائمة المحتويات', los: 'قائمة الرموز', lof: 'قائمة الأشكال', lot: 'قائمة الجداول', refs: 'المراجع', appendix: 'الملاحق', cover: 'صفحة العنوان' };
const ORDN = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];

// ---------- قراءة الملف ----------
export async function load(buf, env) {
  let zip;
  const u8 = new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
  if (u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) throw Object.assign(new Error('pdf'), { code: 'pdf' });
  if (u8[0] === 0xD0 && u8[1] === 0xCF) throw Object.assign(new Error('old'), { code: 'old' });
  try { zip = await env.JSZip.loadAsync(u8); } catch (e) { throw Object.assign(new Error('bad'), { code: 'bad' }); }
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw Object.assign(new Error('notdocx'), { code: 'notdocx' });
  const parse = async path => { const f = zip.file(path); if (!f) return null; const d = new env.DOMParser().parseFromString(await f.async('string'), 'application/xml'); if (!d || !d.documentElement || d.getElementsByTagName('parsererror').length) throw Object.assign(new Error('bad'), { code: 'bad' }); return d; };
  const m = { env, zip, files: {} };
  m.doc = await parse('word/document.xml');
  m.files['word/document.xml'] = m.doc;
  m.rels = await parse('word/_rels/document.xml.rels');
  m.styles = await parse('word/styles.xml');
  m.settings = await parse('word/settings.xml');
  m.theme = await parse('word/theme/theme1.xml');
  m.ct = await parse('[Content_Types].xml');
  m.parts = {};
  if (m.rels) for (const r of Array.from(m.rels.getElementsByTagNameNS(PR, 'Relationship'))) {
    const t = r.getAttribute('Type') || '', id = r.getAttribute('Id'), target = r.getAttribute('Target') || '';
    if (/\/(header|footer)$/.test(t) && r.getAttribute('TargetMode') !== 'External') {
      const path = 'word/' + target.replace(/^\/?word\//, '').replace(/^\.\//, '');
      const d = await parse(path);
      if (d) { m.parts[id] = { path, doc: d, kind: /header$/.test(t) ? 'header' : 'footer' }; m.files[path] = d; }
    }
  }
  if (m.styles) m.files['word/styles.xml'] = m.styles;
  if (m.settings) m.files['word/settings.xml'] = m.settings;
  index(m);
  return m;
}

function index(m) {
  // الأنماط
  m.st = {}; m.defPara = null; m.defRPr = null; m.defPPr = null;
  if (m.styles) {
    for (const s of all(m.styles.documentElement, 'style')) {
      const id = att(s, 'styleId'), type = att(s, 'type');
      const name = (att(kid(s, 'name'), 'val') || '').toLowerCase();
      m.st[id] = { el: s, id, type, name, basedOn: att(kid(s, 'basedOn'), 'val'), pPr: kid(s, 'pPr'), rPr: kid(s, 'rPr') };
      if (type === 'paragraph' && /^(1|true|on)$/i.test(att(s, 'default') || '')) m.defPara = id;
    }
    const dd = kid(m.styles.documentElement, 'docDefaults');
    m.defRPr = kid(kid(dd, 'rPrDefault'), 'rPr');
    m.defPPr = kid(kid(dd, 'pPrDefault'), 'pPr');
  }
  m.body = kid(m.doc.documentElement, 'body');
}

const styleChain = (m, id) => { const o = []; let s = m.st[id], n = 0; while (s && n++ < 20) { o.push(s); s = s.basedOn ? m.st[s.basedOn] : null; } return o; };
const paraStyleId = (m, p) => att(kid(pPrOf(p), 'pStyle'), 'val') || m.defPara;

function themeFont(m, v) {
  if (!m.theme || !v) return null;
  const major = /^major/.test(v), fs = m.theme.getElementsByTagNameNS(A, major ? 'majorFont' : 'minorFont')[0];
  if (!fs) return null;
  if (/Bidi$/.test(v)) {
    const cs = fs.getElementsByTagNameNS(A, 'cs')[0];
    if (cs && cs.getAttribute('typeface')) return cs.getAttribute('typeface');
    for (const f of Array.from(fs.getElementsByTagNameNS(A, 'font'))) if (f.getAttribute('script') === 'Arab') return f.getAttribute('typeface');
    return null;
  }
  const la = fs.getElementsByTagNameNS(A, 'latin')[0];
  return la ? la.getAttribute('typeface') : null;
}

// القيمة الفعلية لخاصية في النص: التنسيق المباشر ثم نمط الحرف ثم نمط الفقرة ثم الافتراضي
function rprChain(m, r, p) {
  const o = [];
  const rp = rPrOf(r); if (rp) o.push(rp);
  const rs = att(kid(rp, 'rStyle'), 'val'); if (rs) for (const s of styleChain(m, rs)) if (s.rPr) o.push(s.rPr);
  for (const s of styleChain(m, paraStyleId(m, p))) if (s.rPr) o.push(s.rPr);
  if (m.defRPr) o.push(m.defRPr);
  return o;
}
function runProp(m, chain, key) {
  for (const rp of chain) {
    if (key === 'ascii' || key === 'cs' || key === 'hAnsi') {
      const f = kid(rp, 'rFonts'); if (!f) continue;
      const th = att(f, key + 'Theme'); if (th) { const t = themeFont(m, th); if (t) return t; }
      const v = att(f, key); if (v) return v;
    } else if (key === 'sz' || key === 'szCs') {
      const v = att(kid(rp, key), 'val'); if (v != null) return +v / 2;
    } else if (key === 'color') {
      const v = att(kid(rp, 'color'), 'val'); if (v != null) return v;
    } else {
      const e = kid(rp, key); if (e) return on(e);
    }
  }
  return key === 'sz' || key === 'szCs' ? 10 : key === 'ascii' || key === 'cs' || key === 'hAnsi' ? null : key === 'color' ? null : false;
}
function pprProp(m, p, el, a) {
  const chain = [];
  const pp = pPrOf(p); if (pp) chain.push(pp);
  for (const s of styleChain(m, paraStyleId(m, p))) if (s.pPr) chain.push(s.pPr);
  if (m.defPPr) chain.push(m.defPPr);
  for (const c of chain) { const e = kid(c, el); if (e) { if (!a) return e; const v = att(e, a); if (v != null) return v; } }
  return null;
}

// كل الـ runs داخل الفقرة (حتى اللي داخل الروابط)
const runsOf = p => all(p, 'r').filter(r => { for (let n = r.parentNode; n && n !== p; n = n.parentNode) if (isW(n, 'del') || isW(n, 'moveFrom')) return false; return true; });
const runText = r => kids(r, 't').map(t => t.textContent).join('');

// مفتاح ثابت للفقرة: نصها ورقم تكرارها (يبقى نفسه لو انتقلت الفقرة أو تغير ترتيب الفهرس)
const hashStr = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const FRONT_KEYS = ['basmala', 'approval', 'dedication', 'thanks', 'abs_ar', 'abs_en', 'toc', 'los', 'lof', 'lot', 'refs', 'appendix'];

// ---------- تقسيم الرسالة ----------
// سطر يبدأ بـ«جدول (1)» ممكن يكون عنوان جدول أو جملة من المتن («جدول (1) يوضح أن…»).
// عنوان الجدول: بعد الرقم نقطتين أو شرطة، أو سطر قصير بدون نقطة في آخره وجنبه جدول أو صورة
function capLike(blocks, i, m) {
  const b = blocks[i], t = b.text.trim();
  if (!CAPTION.test(t) && !CAPTION_F.test(t)) return true; // عنوان ما يبدأ برقم (من النموذج) نخليه
  const rest = t.replace(CAPTION, '').replace(CAPTION_F, '').replace(/^\s*[)\]]/, '').trim();
  if (/^[:：\-–—]/.test(rest)) return true;
  if (words(t) > 25 || /[.؟?!]$/.test(t)) return false;
  const vis = x => x && (x.tbl || (x.el && x.el.getElementsByTagNameNS && (x.el.getElementsByTagNameNS(W, 'drawing').length || x.el.getElementsByTagNameNS(W, 'pict').length)));
  for (const d of [-1, 1, -2, 2]) if (vis(blocks[i + d])) return true;
  return false;
}
function classify(m) {
  const blocks = [];
  let fieldDepth = 0, inToc = false;
  for (const el of Array.from(m.body.childNodes)) {
    if (isW(el, 'tbl')) { blocks.push({ el, tbl: true, text: textOf(el) }); continue; }
    if (isW(el, 'sdt')) { // فهرس داخل عنصر محتوى
      const c = kid(el, 'sdtContent');
      for (const p of kids(c, 'p')) blocks.push(mkBlock(p, true));
      continue;
    }
    if (!isW(el, 'p')) continue;
    const b = mkBlock(el, false);
    // حقول الفهرس التلقائي
    const instr = all(el, 'instrText').map(t => t.textContent).join(' ') + ' ' + all(el, 'fldSimple').map(f => att(f, 'instr') || '').join(' ');
    if (/\bTOC\b/.test(instr)) { inToc = true; b.tocField = true; }
    if (inToc) b.tocEntry = true;
    for (const fc of all(el, 'fldChar')) { const t = att(fc, 'fldCharType'); if (t === 'begin') fieldDepth++; else if (t === 'end') { fieldDepth--; if (fieldDepth <= 0) { fieldDepth = 0; if (inToc) { inToc = false; } } } }
    blocks.push(b);
  }
  function mkBlock(p, sdt) {
    const text = textOf(p);
    return { el: p, p: true, sdt, text, n: norm(text), empty: !text.trim() && !all(p, 'drawing').length && !all(p, 'pict').length && !all(p, 'oMath').length };
  }
  // مفاتيح الفقرات
  const seen = {};
  for (const b of blocks) if (b.p && !b.empty && !b.tocEntry) { const h = hashStr(b.n); seen[h] = (seen[h] || 0) + 1; b.key = h + '#' + seen[h]; }
  const labels = m.labels || {};
  // نوع كل فقرة
  let region = 'cover', chapter = 0, chapterTitle = '', sub = '', refLang = null, used = 0;
  const sections = [];
  // الأقسام القصيرة لها حد: إذا ما لقينا نهايتها ما نكمل نفحص على قاعدتها
  const CAP = { cover: 60, basmala: 20, approval: 250, dedication: 250, thanks: 700, abs_ar: 1000, abs_en: 1000 };
  const PAGES = { basmala: 1, approval: 1, dedication: 1, thanks: 1, abs_ar: 2, abs_en: 2 };
  let pages = 0;
  m.lost = []; m.blocks = blocks;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    b.i = i;
    if (b.tbl) { b.region = region; b.chapter = chapter; continue; }
    const st = (m.st[paraStyleId(m, b.el)] || {}).name || '';
    const lvl = /^heading (\d)/.exec(st);
    const tocLike = /\t/.test(b.text) || kids(b.el, 'r').some(r => kid(r, 'tab')) ? /[\d٠-٩]+\s*$/.test(b.text) : false;
    b.tocLike = tocLike;
    const lab = b.key && labels[b.key] ? labels[b.key].type : null;
    b.lab = lab; b.conf = b.key && labels[b.key] ? labels[b.key].conf : null;
    let front = null, src = null;
    if (lab && lab.startsWith('front:')) { front = lab.slice(6); if (!FRONT_KEYS.includes(front)) front = null; src = 'label'; }
    if (!front && !lab && !b.empty && !tocLike && !b.tocEntry && words(b.text) <= 8) for (const [k, re] of FRONT) if (re.test(b.n)) { front = k; src = 'pattern'; break; }
    if (front === 'refs_ar' || front === 'refs_en') {
      if (region === 'refs') { b.role = 'refs_sub'; refLang = front === 'refs_ar' ? 'ar' : 'en'; b.region = region; continue; }
      front = 'refs';
    }
    if (front) {
      region = front; refLang = null; sub = ''; used = 0; pages = 1;
      b.role = 'front_h'; b.front = front; b.src = src; b.region = region; b.chapter = 0;
      if (front !== 'basmala') sections.push({ key: front, i });
      continue;
    }
    const pat = !lab && !b.empty && !tocLike && !b.tocEntry && words(b.text) <= 16 && (CHAPTER.test(b.n) || CHAPTER_EN.test(b.n));
    const sty = !lab && lvl && lvl[1] === '1' && !b.empty && !b.tocEntry && region !== 'cover';
    // «الفصل الرابع» وبعده عنوان الفصل في سطر لحاله: نفس الباب
    const prevH1 = (() => { for (let j = i - 1; j >= 0; j--) { const c = blocks[j]; if (c.tbl) return false; if (c.empty) continue; return c.role === 'h1' && !c.h1b && LABEL_ONLY.test(c.n.replace(/[()]/g, '').trim()); } return false; })();
    // السطر اللي بعد «الفصل الأول» مباشرة هو عنوانه، حتى لو النموذج سماه فرعي (إلا إذا الطالب حدد غير كذا)
    const userSaid = b.key && labels[b.key] && labels[b.key].conf === 1 && labels[b.key].type !== 'h1';
    const titleLike = !b.empty && !b.tocEntry && !tocLike && !/[.؟?!،]\s*$/.test(b.text.trim()) && !CAPTION.test(b.n) && !CAPTION_F.test(b.n);
    if (prevH1 && region === 'chapter' && words(b.text) <= 16 && !userSaid && (lab === 'h1' || pat || sty || (titleLike && lab !== 'caption' && !/^front/.test(lab || '')))) {
      chapterTitle = (chapterTitle + ': ' + b.text.trim()); b.role = 'h1'; b.h1b = true; b.src = lab ? 'label' : pat ? 'pattern' : 'style'; b.region = region; b.chapter = chapter; b.chapterTitle = chapterTitle;
      for (let j = i - 1; j >= 0; j--) { const c = blocks[j]; if (!c.empty) { c.chapterTitle = chapterTitle; break; } }
      continue;
    }
    if (lab === 'h1' || pat || sty) {
      chapter++; region = 'chapter'; chapterTitle = b.text.trim(); sub = ''; used = 0;
      b.role = 'h1'; b.src = lab ? 'label' : pat ? 'pattern' : 'style'; b.region = region; b.chapter = chapter; b.chapterTitle = chapterTitle;
      sections.push({ key: 'chapter', i, chapter });
      continue;
    }
    if (!b.empty && PAGES[region] && used > 0 && startsPage(m, i) && ++pages > PAGES[region]) { m.lost.push({ region, i, page: true }); region = 'unknown'; }
    if (!b.empty && CAP[region] != null) { used += region === 'cover' || region === 'basmala' ? 1 : words(b.text); if (used > CAP[region]) { m.lost.push({ region, i }); region = 'unknown'; } }
    b.region = region; b.chapter = region === 'chapter' ? chapter : 0; b.chapterTitle = region === 'chapter' ? chapterTitle : '';
    if (b.empty) { b.role = 'empty'; continue; }
    if (b.tocEntry) { b.role = 'toc_entry'; continue; }
    if (lab === 'h2') { b.role = 'h2'; b.src = 'label'; b.hlvl = headLevel(b, lvl); sub = b.text.trim(); b.sub = sub; continue; }
    if (lab === 'caption' && capLike(blocks, i, m)) { b.role = /^(جدول|الجدول|table)/i.test(b.n) ? 'caption_table' : 'caption_figure'; continue; }
    if (/[﴿﴾]/.test(b.text) && b.text.replace(/﴿[^﴾]*﴾/g, '').replace(/[\s\d٠-٩().:،\[\]{}-]/g, '').length < 3) { b.role = 'quran'; continue; }
    switch (region) {
      case 'cover': case 'basmala': case 'approval': case 'dedication': b.role = 'cover'; break;
      case 'thanks': b.role = 'thanks'; break;
      case 'abs_ar': b.role = 'abs_ar'; break;
      case 'abs_en': b.role = 'abs_en'; break;
      case 'toc': b.role = tocLike ? 'toc_entry' : 'toc_other'; break;
      case 'lot': b.role = tocLike ? 'lot_entry' : 'lot_other'; break;
      case 'lof': b.role = tocLike ? 'lof_entry' : 'lof_other'; break;
      case 'los': b.role = 'los'; break;
      case 'refs': b.role = 'ref'; b.refLang = refLang || langOf(b.text); break;
      case 'appendix': b.role = 'appendix'; break;
      case 'chapter': {
        if (CAPTION.test(b.n) && capLike(blocks, i, m)) { b.role = 'caption_table'; break; }
        if (CAPTION_F.test(b.n) && capLike(blocks, i, m)) { b.role = 'caption_figure'; break; }
        if (lab === 'body') { b.role = 'body'; b.sub = sub; break; }
        const bold = isBoldPara(m, b.el);
        const shortLine = words(b.text) <= 12 && b.text.trim().length <= 90 && !/[.؟?!]\s*$/.test(b.text.trim());
        if ((lvl && +lvl[1] >= 2) || (shortLine && bold)) { b.role = 'h2'; b.src = lvl ? 'style' : 'format'; b.hlvl = headLevel(b, lvl); sub = b.text.trim(); b.sub = sub; break; }
        b.role = b.text.trim() ? 'body' : 'figure'; b.sub = sub;
        break;
      }
      default: b.role = 'other';
    }
  }
  m.blocks = blocks; m.sections = sections;
  return blocks;
}
function isBoldPara(m, p) {
  const rs = runsOf(p).filter(r => runText(r).trim());
  if (!rs.length) return false;
  return rs.every(r => { const ch = rprChain(m, r, p); const l = langOf(runText(r)) || 'ar'; return runProp(m, ch, l === 'ar' ? 'bCs' : 'b'); });
}

// ---------- مكان الفقرة ----------
function where(b) {
  const head = b.region === 'chapter' ? (b.chapterTitle || ('الباب ' + (ORDN[b.chapter - 1] || b.chapter))) : (NAMES[b.region] || '');
  const parts = [head];
  if (b.sub && b.role !== 'h2') parts.push(b.sub);
  if (b.role !== 'h1' && b.role !== 'front_h') parts.push('«' + snippet(b.text) + '»');
  return parts.filter(Boolean).join(' ‹ ');
}
const regionLabel = b => b.region === 'chapter' ? (b.chapterTitle || 'الباب ' + b.chapter) : (NAMES[b.region] || b.region);

// ---------- الصفحات ----------
const pageBreakIn = p => all(p, 'br').filter(br => att(br, 'type') === 'page');
function endsWithBreak(p) {
  const brs = pageBreakIn(p); if (!brs.length) return false;
  const last = brs[brs.length - 1];
  // ما فيه نص بعد آخر فاصل
  let after = false, seen = false;
  for (const t of all(p, '*')) { if (t === last) { seen = true; continue; } if (seen && (isW(t, 't') && t.textContent.trim() || isW(t, 'drawing'))) { after = true; break; } }
  return !after;
}
function startsWithBreak(p) {
  for (const t of all(p, '*')) { if (isW(t, 'br') && att(t, 'type') === 'page') return true; if (isW(t, 't') && t.textContent.trim()) return false; }
  return false;
}
function startsPage(m, i) {
  const b = m.blocks[i];
  const pbb = pprProp(m, b.el, 'pageBreakBefore');
  if (pbb && on(pbb)) return true;
  if (startsWithBreak(b.el)) return true;
  for (let j = i - 1; j >= 0; j--) {
    const c = m.blocks[j];
    if (c.tbl) return false;
    if (kid(pPrOf(c.el), 'sectPr')) { const nt = nextSectType(m, j); return nt !== 'continuous'; }
    if (endsWithBreak(c.el)) return true;
    if (!c.empty) return false;
  }
  return true;
}
function nextSectType(m, j) {
  for (let k = j + 1; k < m.blocks.length; k++) { const s = m.blocks[k].p && kid(pPrOf(m.blocks[k].el), 'sectPr'); if (s) return att(kid(s, 'type'), 'val') || 'nextPage'; }
  const s = kid(m.body, 'sectPr'); return s ? att(kid(s, 'type'), 'val') || 'nextPage' : 'nextPage';
}
const sectPrs = m => [...m.blocks.filter(b => b.p).map(b => kid(pPrOf(b.el), 'sectPr')).filter(Boolean), kid(m.body, 'sectPr')].filter(Boolean);

// ---------- الحقول ----------
function hasPageField(el) {
  const instr = all(el, 'instrText').map(t => t.textContent).join(' ') + ' ' + all(el, 'fldSimple').map(f => att(f, 'instr') || '').join(' ');
  return /\bPAGE\b/.test(instr);
}

// ---------- الفحص ----------
// rules: ملف قواعد الجامعة. opts: { lang: 'ar' | 'en' }
// لغة الرسالة من نصها (المستخلص باللغة الثانية ما يأثر لأنه جزء صغير)
export function docLang(m) {
  if (!m.blocks) classify(m);
  let a = 0, l = 0;
  for (const b of m.blocks) if (b.text) { a += (b.text.match(AR_G) || []).length; l += (b.text.match(LAT_G) || []).length; }
  if (a + l < 200) return null;
  return a / (a + l) >= 0.6 ? 'ar' : l / (a + l) >= 0.6 ? 'en' : null;
}
export const wordCount = m => { if (!m.blocks) classify(m); return m.blocks.reduce((n, b) => n + (b.text && b.text.trim() ? b.text.trim().split(/\s+/).length : 0), 0); };
// أنواع فقرات موجودة في الرسالة والدليل ما حدد خطها وحجمها: نقولها للطالب بدل ما نسكت عنها
const UNTOUCHED = [['front_h', 'عناوين الأقسام (المستخلص والشكر والمراجع وغيرها)'], ['h2', 'العناوين الفرعية'], ['caption_table', 'عناوين الجداول'], ['caption_figure', 'عناوين الأشكال'], ['ref', 'قائمة المراجع'], ['abs_ar', 'نص المستخلص العربي'], ['abs_en', 'نص المستخلص الإنجليزي'], ['thanks', 'نص الشكر والتقدير']];
export function untouched(m, rules) {
  if (!m.blocks) classify(m);
  const ruled = new Set(rules.rules.filter(r => r.status === 'confirmed' && r.type === 'text').flatMap(r => r.roles));
  return UNTOUCHED.filter(([role]) => !ruled.has(role) && m.blocks.some(b => b.p && b.role === role && b.text.trim())).map(([, n]) => n);
}
export function analyze(m, rules, opts = {}) {
  m.labels = opts.labels || m.labels || null;
  classify(m);
  const lang = opts.lang || 'ar';
  const issues = [];
  const R_ = id => rules.rules.find(r => r.id === id && r.status === 'confirmed');
  const add = (o) => issues.push(Object.assign({ kind: 'fix' }, o));
  const src = r => ({ url: rules.source ? rules.source + (r.page ? '#page=' + (r.page + (rules.pageOffset || 0)) : '') : '', page: r.page, note: r.note, mine: !rules.source });

  // الورق
  const paper = R_('paper');
  const sects = sectPrs(m);
  if (paper) {
    const bad = sects.filter(s => { const g = kid(s, 'pgSz'); const w = +att(g, 'w') || 12240, h = +att(g, 'h') || 15840; const a = Math.min(w, h) / TW_CM, b2 = Math.max(w, h) / TW_CM; return Math.abs(a - paper.value.w) > 0.1 || Math.abs(b2 - paper.value.h) > 0.1; });
    if (bad.length) { const g = kid(bad[0], 'pgSz'); const w = (+att(g, 'w') / TW_CM).toFixed(1), h = (+att(g, 'h') / TW_CM).toFixed(1); add({ rule: 'paper', title: 'مقاس الورق', found: paperName(w, h) + ' (' + w + ' × ' + h + ' سم)', expected: paperName(paper.value.w, paper.value.h) + ' (' + paper.value.w + ' × ' + paper.value.h + ' سم)', where: bad.length === sects.length ? 'الرسالة كلها' : bad.length + ' من أقسام الملف', src: src(paper) }); }
  }
  // الهوامش: هامش التجليد (جهته حسب لغة الرسالة) وباقي الهوامش (رقم واحد أو لكل جهة رقم)
  const { mb, mo } = marginRules(m, R_, lang);
  if (mb || mo) {
    const side = mb ? mb.side[lang] || 'right' : null;
    let badBind = null, badOther = null, otherSide = null;
    for (const s of sects) {
      const g = kid(s, 'pgMar'); if (!g) continue;
      const v = marginsOf(s);
      // «min»: الدليل حدد حد أدنى (مثل «2.5 سم على الأقل»)
      const ok = (x, e, r) => r && r.min ? x >= e - 0.05 : Math.abs(x - e) <= 0.05;
      let bind = side;
      if (mb) {
        const opp = side === 'right' ? 'left' : 'right';
        if (!ok(v[side], mb.value, mb) && ok(v[opp], mb.value, mb) && mb.acceptOther) { bind = opp; otherSide = v; }
        if (!ok(v[bind], mb.value, mb)) badBind = badBind || v;
      }
      if (mo) {
        const rest = ['top', 'bottom', 'left', 'right'].filter(k => k !== bind && expMargin(mo, k) != null);
        const bad = rest.filter(k => !ok(v[k], expMargin(mo, k), mo));
        if (bad.length) badOther = badOther || { v, rest: bad };
      }
    }
    const sideN = k => mb && mb.mirror && (k === 'left' || k === 'right') ? (k === 'left' ? 'الداخلي' : 'الخارجي') : SIDE[k];
    const sideAr = mb && mb.mirror ? 'الجهة الداخلية' : side === 'right' ? 'اليمين' : 'اليسار';
    if (badBind) add({ rule: 'margin_bind', title: 'هامش التجليد', found: fmtCm(badBind[side]) + ' في ' + sideAr, expected: (mb.min ? 'على الأقل ' : '') + mb.value + ' سم في ' + sideAr, where: 'إعداد الصفحة', src: src(mb) });
    if (badOther) add({ rule: 'margin_other', title: mb ? 'باقي الهوامش' : 'الهوامش', found: badOther.rest.map(k => sideN(k) + ' ' + fmtCm(badOther.v[k])).join('، '), expected: (mo.min ? 'على الأقل: ' : '') + badOther.rest.map(k => sideN(k) + ' ' + expMargin(mo, k) + ' سم').join('، '), where: 'إعداد الصفحة', src: src(mo) });
    if (otherSide && !badBind) add({ kind: 'warn', rule: 'margin_bind_side', title: 'جهة هامش التجليد', found: 'هامش ' + mb.value + ' في ' + (side === 'right' ? 'اليسار' : 'اليمين'), expected: 'الدليل يقول ' + sideAr + '. تأكد من قسمك.', where: 'إعداد الصفحة', src: src(mb) });
  }
  // رقم الصفحة
  const pn = R_('page_number');
  if (pn) {
    const want = posOf(pn.value, opts.lang || 'ar');
    const r = pageNumberState(m, want);
    // «warnOnly»: الدليل ما حدد الجهة، فننبّه وما نحط الرقم بأنفسنا
    const k = pn.warnOnly ? 'warn' : 'fix', tail = pn.warnOnly ? '. ضيف الأرقام من Word (إدراج ← رقم الصفحة)' : '';
    if (!r.any) add({ kind: k, rule: 'page_number', title: 'رقم الصفحة', found: 'ما فيه أرقام صفحات', expected: posName(want) + tail, where: 'رأس وتذييل الصفحة', src: src(pn) });
    else if (r.bad.length) add({ kind: k, rule: 'page_number', title: 'مكان رقم الصفحة', found: r.bad[0], expected: posName(want), where: 'رأس وتذييل الصفحة', src: src(pn) });
  }

  // الخطوط والمقاسات حسب نوع الفقرة
  const groups = new Map();
  const note = (key, info) => { let g = groups.get(key); if (!g) { g = Object.assign({ paras: [], diffs: new Map() }, info); groups.set(key, g); } return g; };
  for (const rule of rules.rules.filter(r => r.status === 'confirmed' && r.type === 'text')) {
    for (const b of m.blocks) {
      if (!b.p || !rule.roles.includes(b.role)) continue;
      const pl = b.role === 'ref' ? b.refLang : (rule.paraLang === 'en' ? 'en' : rule.paraLang === 'ar' ? 'ar' : (langOf(b.text) || lang));
      const spec = rule[pl]; if (!spec) continue;
      const d0 = textDiffs(m, b, pl, spec), lw = d0.filter(x => x.unknownLevel), d = d0.filter(x => !x.unknownLevel);
      // العنوان حجمه غلط بس ما نعرف مستواه (رئيس ولا فرعي): ننبّه وما نصلّح
      if (lw.length) { const key = 'lvl|' + rule.id + '|' + pl + '|' + lw[0].found; const g = note(key, { rule: rule.id, b, pl, spec, ruleObj: rule, lvlWarn: lw[0] }); g.paras.push(b.i); }
      if (d.length) {
        // نفس المخالفة بالضبط تنجمع، واللي قيمها مختلفة (خط ثاني أو حجم ثاني) تطلع لحالها
        const key = rule.id + '|' + groupKey(b, rule) + '|' + pl + '|' + d.map(x => x.found + '>' + x.expected).join('،');
        const g = note(key, { rule: rule.id, b, pl, spec, ruleObj: rule });
        g.paras.push(b.i);
        for (const x of d) { const k = x.prop; if (!g.diffs.has(k)) g.diffs.set(k, x); }
      }
      // كلمات باللغة الثانية داخل الفقرة (مثل SPSS في نص عربي)
      if (b.role === 'ref') continue;
      const ol = pl === 'ar' ? 'en' : 'ar';
      if (rule[ol]) {
        const d2 = textDiffs(m, b, ol, rule[ol]);
        if (d2.length) { const key = rule.id + '|' + groupKey(b, rule) + '|in-' + ol + '|' + d2.map(x => x.found).join('،'); const g = note(key, { rule: rule.id, b, pl: ol, spec: rule[ol], ruleObj: rule, inner: ol }); g.paras.push(b.i); for (const x of d2) if (!g.diffs.has(x.prop)) g.diffs.set(x.prop, x); }
      } else if (spec.size) {
        const z = otherSizes(m, b, ol).filter(v => Math.abs(v - spec.size) > 2);
        if (z.length) { const key = 'innersize|' + rule.id + '|' + ol; const g = note(key, { rule: rule.id, b, pl: ol, spec, ruleObj: rule, innerWarn: { ol, size: z[0] } }); g.paras.push(b.i); }
      }
    }
  }
  // التباعد («lines» إذا يختلف حسب لغة الرسالة)
  for (const rule of rules.rules.filter(r => r.status === 'confirmed' && r.type === 'spacing').map(r => r.lines ? Object.assign({}, r, { line: r.lines[lang] }) : r).filter(r => r.line != null || r.exact != null)) {
    for (const b of m.blocks) {
      if (!b.p || !rule.roles.includes(b.role)) continue;
      const lr = pprProp(m, b.el, 'spacing', 'lineRule') || 'auto', line = pprProp(m, b.el, 'spacing', 'line');
      const val = line == null ? 1 : +line / 240;
      // «exact»: تباعد ثابت بالنقاط (مثل «تام 26 نقطة»)، و line ممكن تكون أكثر من قيمة مقبولة
      const ok = rule.exact != null ? (lr === 'exact' && line != null && Math.abs(+line / 20 - rule.exact) < 0.1) : (lr === 'auto' && [].concat(rule.line).some(l => Math.abs(val - l) < 0.02));
      if (ok) continue;
      // كل تباعد غلط لحاله (مثلاً 4 فقرات مفرد و5 سطر ونص)، عشان العدد والقيمة يطلعون صح
      const found = lr === 'auto' ? spacingName(val) : 'ثابت ' + (+line / 20) + ' نقطة';
      const key = rule.id + '|' + groupKey(b, rule) + '|' + found;
      const g = note(key, { rule: rule.id, b, ruleObj: rule });
      g.paras.push(b.i);
      if (!g.diffs.size) g.diffs.set('line', { prop: 'line', found, expected: rule.exact != null ? 'ثابت ' + rule.exact + ' نقطة' : [].concat(rule.line).map(spacingName).join(' أو ') });
    }
  }
  for (const g of groups.values()) {
    const r = g.ruleObj, b = g.b;
    const diffs = Array.from(g.diffs.values());
    const inName = x => x === 'en' ? 'الكلمات الإنجليزية' : 'الكلمات العربية';
    if (g.lvlWarn) { add({ kind: 'warn', rule: r.id, title: 'حجم ' + r.title, found: g.lvlWarn.found, expected: g.lvlWarn.expected + ' حسب الدليل. ما قدرنا نعرف مستوى العنوان، فصلّح حجمه بنفسك', where: where(b) + (g.paras.length > 1 ? ' و' + more(g.paras.length - 1) : ''), paras: g.paras, src: src(r) }); continue; }
    if (g.innerWarn) { add({ kind: 'warn', rule: r.id, title: inName(g.innerWarn.ol) + ' داخل ' + r.title, found: 'حجمها ' + g.innerWarn.size + ' والنص ' + g.spec.size, expected: 'الدليل ما حدد حجمها، راجعها إذا تبيها بحجم النص', where: where(b) + (g.paras.length > 1 ? ' و' + more(g.paras.length - 1) : ''), paras: g.paras, src: src(r) }); continue; }
    // قاعدة صياغتها في الدليل تحتمل أكثر من معنى: ننبّه ونعطي نص الدليل، وما نصلّح تلقائي
    if (r.warnOnly) { add({ kind: 'warn', rule: r.id, title: r.title, found: diffs.map(x => x.found).join('، '), expected: diffs.map(x => x.expected).join('، ') + ' حسب الدليل، راجعها', where: where(b) + (g.paras.length > 1 ? ' و' + more(g.paras.length - 1) : ''), paras: g.paras, src: src(r) }); continue; }
    add({ rule: r.id, title: g.inner ? r.title + ' (' + inName(g.inner) + ' داخل النص)' : r.title, found: diffs.map(x => x.found).join('، '), expected: diffs.map(x => x.expected).join('، '), where: where(b) + (g.paras.length > 1 ? ' و' + more(g.paras.length - 1) : ''), paras: g.paras, src: src(r), lang: g.pl });
  }

  // عناوين الأقسام (المستخلص والشكر والمراجع…): الدليل حدد تنسيق عناوين الفصول، فنقترح نوحّدها معها
  const fl = frontLike(m, rules, lang);
  if (fl) add({ kind: 'suggest', rule: 'front_like_h1', title: 'عناوين الأقسام', found: 'تنسيقها غير عن عناوين الفصول (' + fl.blocks.map(b => '«' + snippet(b.text) + '»').slice(0, 3).join('، ') + (fl.blocks.length > 3 ? '…' : '') + ')', expected: 'نفس تنسيق عنوان الفصل: ' + specText(fl.spec), where: where(fl.blocks[0]) + (fl.blocks.length > 1 ? ' و' + more(fl.blocks.length - 1) : ''), paras: fl.blocks.map(b => b.i), src: Object.assign(src(fl.rule), { note: 'الدليل حدد تنسيق عناوين الفصول، وتوحيد عناوين الأقسام معها اختياري' }) });

  // بداية الباب في صفحة جديدة
  const cnp = R_('chapter_new_page');
  if (cnp) for (const b of m.blocks) if (b.role === 'h1' && !b.h1b && !startsPage(m, b.i)) add({ rule: 'chapter_new_page', title: 'بداية الباب', found: 'يبدأ وسط الصفحة', expected: 'يبدأ في صفحة جديدة', where: where(b), paras: [b.i], src: src(cnp) });
  // كل قائمة في صفحة مستقلة
  const lnp = R_('lists_new_page');
  if (lnp) for (const b of m.blocks) if (b.role === 'front_h' && ['toc', 'lot', 'lof', 'los'].includes(b.front) && !startsPage(m, b.i)) add({ rule: 'lists_new_page', title: NAMES[b.front], found: 'في نفس الصفحة مع اللي قبلها', expected: 'في صفحة مستقلة', where: NAMES[b.front], paras: [b.i], src: src(lnp) });
  // المستخلص الإنجليزي بعد العربي
  const aea = R_('abstract_en_after_ar');
  if (aea) {
    const ar = m.sections.findIndex(s => s.key === 'abs_ar'), en = m.sections.findIndex(s => s.key === 'abs_en');
    if (ar >= 0 && en >= 0 && en !== ar + 1) add({ kind: 'suggest', rule: 'abstract_en_after_ar', title: 'مكان المستخلص الإنجليزي', found: en > ar ? 'بعد ' + secName(m.sections[en - 1]) : 'قبل المستخلص العربي', expected: 'بعد المستخلص العربي مباشرة', where: 'المستخلص الإنجليزي', paras: [m.sections[en].i], src: src(aea), move: { from: en, after: ar } });
  }
  // الفهرس
  // الفهرس وقائمة الجداول نفحصها دايماً: إذا الدليل ذكرها مخالفة، وإذا ما ذكرها تنبيه
  const toc = R_('toc_numbers') || { fallback: true };
  if (toc) {
    const ent = m.blocks.filter(b => b.role === 'toc_entry' && !b.tocEntryField && b.tocLike);
    const fieldToc = m.blocks.some(b => b.tocField);
    if (!fieldToc && ent.length) {
      const nums = ent.map(b => ({ b, n: tailNum(b.text) }));
      const badAt = [];
      for (let k = 1; k < nums.length; k++) if (nums[k].n < nums[k - 1].n) badAt.push(k);
      if (badAt.length) { const k = badAt[0]; add({ rule: 'toc_numbers', title: 'أرقام صفحات الفهرس', found: '«' + snippet(stripNum(nums[k - 1].b.text)) + '» ' + nums[k - 1].n + ' ثم «' + snippet(stripNum(nums[k].b.text)) + '» ' + nums[k].n, expected: 'أرقام صحيحة ومرتبة. الأداة تحط فهرس Word تلقائي يحسب الأرقام بنفسه', where: 'قائمة المحتويات', paras: ent.map(b => b.i), src: toc.fallback ? { note: 'الدليل ما ذكرها، بس الفهرس الغلط يلاحظه المشرف' } : src(toc), toc: true, ...(toc.fallback ? { kind: 'warn' } : {}) }); }
      const missing = m.blocks.filter(b => b.role === 'h1').filter(h => !ent.some(e => { const et = norm(stripNum(e.text)), ht = norm(h.text).slice(0, 20); return et.startsWith(ht) || (h.h1b && et.includes(ht)); }));
      if (missing.length) add({ rule: 'toc_numbers', title: 'عناوين ناقصة من الفهرس', found: missing.map(h => '«' + snippet(h.text) + '»').join('، '), expected: 'كل الأبواب في قائمة المحتويات', where: 'قائمة المحتويات', paras: ent.map(b => b.i), src: toc.fallback ? { note: 'الدليل ما ذكرها، بس الفهرس الغلط يلاحظه المشرف' } : src(toc), toc: true, ...(toc.fallback ? { kind: 'warn' } : {}) });
    }
  }
  // قائمة الجداول وقائمة الأشكال: كل العناوين موجودة وأرقامها مرتبة
  const lot = R_('lot_complete') || { fallback: true };
  for (const L of [{ key: 'lot', cap: 'caption_table', ent: 'lot_entry', re: /^(جدول|الجدول|table)\s*(رقم)?/i, what: 'جداول', name: 'قائمة الجداول' }, { key: 'lof', cap: 'caption_figure', ent: 'lof_entry', re: /^(شكل|الشكل|figure)\s*(رقم)?/i, what: 'أشكال', name: 'قائمة الأشكال' }]) {
    const ent = m.blocks.filter(b => b.role === L.ent);
    const caps = m.blocks.filter(b => b.role === L.cap);
    const fieldList = m.blocks.some(b => b.region === L.key && b.tocField);
    if (fieldList || !caps.length || !m.sections.some(s => s.key === L.key)) continue;
    // قائمة الأشكال تطلع تنبيه دايماً، عشان أغلب الأدلة ما تذكرها بالاسم
    const warn = L.key === 'lof' || lot.fallback;
    const sr = lot.fallback || L.key === 'lof' ? { note: 'الدليل ما ذكرها، بس القائمة الناقصة يلاحظها المشرف' } : src(lot);
    const num = s => { const x = /[(\[]?\s*([\d٠-٩]+(?:\s*[-.]\s*[\d٠-٩]+)?)/.exec(s.replace(L.re, '')); return x ? x[1].replace(/\s/g, '') : null; };
    const have = new Set(ent.map(e => num(norm(e.text))));
    const miss = caps.filter(c => !have.has(num(c.n)));
    const o = { rule: 'lot_complete', where: L.name, paras: ent.map(b => b.i), src: sr, [L.key]: true, ...(warn ? { kind: 'warn' } : {}) };
    if (miss.length) add({ ...o, title: L.what + ' ناقصة من ' + L.name, found: miss.map(c => '«' + snippet(c.text) + '»').join('، '), expected: 'كل ' + L.what + ' الرسالة في القائمة' });
    const nums = ent.map(b => tailNum(b.text)); if (nums.some((n, k) => k && n < nums[k - 1])) add({ ...o, title: 'أرقام صفحات ' + L.name, found: 'الأرقام مو مرتبة', expected: 'أرقام صحيحة ومرتبة' });
  }

  // جداول وصور أعرض من النص (تطلع برا الهامش)
  const wide = wideItems(m);
  if (wide.length) {
    const nt = wide.filter(x => x.kind === 'tbl').length, ni = wide.length - nt;
    const max = Math.max(...wide.map(x => x.width)), av = Math.max(...textWidths(m).values());
    const cnt = (n, a, b, c) => n === 1 ? a : n === 2 ? b : n + ' ' + c;
    const inCell = wide.some(x => x.kind === 'img' && x.avail < av - 30);
    add({ rule: 'fit_width', title: 'جداول أو صور أعرض من الصفحة', found: [nt ? cnt(nt, 'جدول', 'جدولين', 'جداول') : '', ni ? cnt(ni, 'صورة', 'صورتين', 'صور') : ''].filter(Boolean).join(' و') + '، أعرضها ' + (max / TW_CM).toFixed(1) + ' سم', expected: 'ما تزيد عن عرض النص (' + (av / TW_CM).toFixed(1) + ' سم)' + (inCell ? '، والصورة اللي داخل جدول ما تزيد عن خليتها' : ''), where: 'الرسالة', src: { note: 'اللي يطلع برا الهامش ينقص عند الطباعة' } });
  }

  // تنبيهات
  const abw = R_('abstract_words');
  if (abw) for (const k of ['abs_ar', 'abs_en']) { const n = m.blocks.filter(b => b.role === k).reduce((s, b) => s + words(b.text), 0); if (abw.value && n > abw.value) add({ kind: 'warn', rule: 'abstract_words', title: 'طول ' + NAMES[k], found: n + ' كلمة', expected: abw.value + ' كلمة بالكثير', where: NAMES[k], src: src(abw) }); else if (abw.min && n && n < abw.min) add({ kind: 'warn', rule: 'abstract_words', title: 'طول ' + NAMES[k], found: n + ' كلمة', expected: abw.min + ' كلمة على الأقل', where: NAMES[k], src: src(abw) }); }
  const req = R_('sections');
  if (req) {
    const have = new Set(m.sections.map(s => s.key));
    const miss = req.required.filter(k => !have.has(k) && !(k === 'lof' && !m.blocks.some(b => b.role === 'caption_figure')) && !(k === 'lot' && !m.blocks.some(b => b.role === 'caption_table' || b.tbl)));
    if (!m.blocks.some(b => b.role === 'h1')) miss.unshift('chapters');
    if (miss.length) add({ kind: 'warn', rule: 'sections', title: 'أقسام ما لقيناها', found: miss.map(k => k === 'chapters' ? 'الأبواب' : NAMES[k]).join('، '), expected: 'إذا موجودة بعنوان مختلف تجاهل التنبيه', where: 'الرسالة', src: src(req) });
  }
  const div = R_('chapter_divider');
  if (div) {
    const no = m.blocks.filter(b => b.role === 'h1' && !b.h1b).filter(h => { for (let k = h.i + 1; k < m.blocks.length; k++) { const c = m.blocks[k]; if (c.tbl) return true; if (c.empty) continue; if (startsPage(m, k)) return false; if (c.role === 'body' || c.role === 'h2' || c.role === 'caption_table') return true; } return false; });
    if (no.length) add({ kind: 'warn', rule: 'chapter_divider', title: 'صفحة فاصل قبل الباب', found: no.length === m.blocks.filter(b => b.role === 'h1' && !b.h1b).length ? 'ما لقينا صفحات فاصلة' : 'ناقصة قبل ' + no.map(h => '«' + snippet(h.text) + '»').join('، '), expected: 'عنوان كل باب في صفحة مستقلة قبله، وما ينكتب عليها رقم', where: 'الأبواب', src: src(div) });
  }
  // عناوين خمّنا نوعها وما سألنا الطالب عنها
  if (opts.unconfirmed && opts.unconfirmed.length) {
    const set = new Set(opts.unconfirmed), bs = m.blocks.filter(b => b.key && set.has(b.key));
    if (bs.length) add({ kind: 'warn', rule: 'unconfirmed', title: 'عناوين ما تأكدنا منها', found: bs.length + ' سطر خمّنا نوعه وما سألناك عنه، مثل: ' + bs.slice(0, 4).map(b => '«' + snippet(b.text) + '» (' + (b.role === 'h1' ? 'باب' : b.role === 'h2' ? 'عنوان فرعي' : 'متن') + ')').join('، '), expected: 'راجعها في الملف. لو فيها غلط ارجع وغيّرها من «كل العناوين»', where: 'الرسالة', paras: bs.map(b => b.i) });
  }
  // اللي ما قدرنا نعرف نوعه
  for (const l of m.lost.filter(l => !l.page)) add({ kind: 'warn', rule: 'unknown', title: 'ما عرفنا وين ينتهي قسم «' + (NAMES[l.region] || l.region) + '»', found: 'من «' + snippet(m.blocks[l.i].text) + '» ما قدرنا نعرف نوع الفقرات', expected: 'ما فحصناها لين أول عنوان نعرفه (باب أو قسم). تأكد إن عناوين الأبواب مكتوبة نص عادي مثل «الفصل الأول»', where: NAMES[l.region] || '', paras: [l.i] });
  const unk = m.blocks.filter(b => b.role === 'other').length;
  if (unk > 30 && !m.lost.filter(l => !l.page).length) add({ kind: 'warn', rule: 'unknown', title: 'فقرات ما فحصناها', found: unk + ' فقرة ما قدرنا نعرف نوعها', expected: 'تأكد إن عناوين الأبواب مكتوبة نص عادي مثل «الفصل الأول»', where: 'الرسالة' });
  // الآيات
  const q = m.blocks.filter(b => b.role === 'quran' || (b.p && /﴿/.test(b.text) && b.role === 'body'));
  if (q.length) add({ kind: 'warn', rule: 'quran', title: 'الآيات القرآنية', found: q.length + ' موضع فيه آيات', expected: 'ما غيرنا خط الآيات ولا رسمها، راجعها بنفسك', where: where(q[0]), paras: q.map(b => b.i) });

  const pos = x => x.paras && x.paras.length ? Math.min(...x.paras) + 1 : 0;
  issues.sort((a, b) => (a.kind === 'warn') - (b.kind === 'warn') || pos(a) - pos(b));
  return { issues: mergeSame(issues), blocks: m.blocks.length, chapters: m.blocks.filter(b => b.role === 'h1' && !b.h1b).length, unsure: m.blocks.filter(b => b.role === 'other').length };
}

// ---------- العناوين المرشحة للنموذج ----------
// الكود يتعرف أول (أنماط Word والعناوين المعروفة)، والباقي من الفقرات القصيرة يروح للنموذج مع تنسيقها بس
export function candidates(m, opts = {}) {
  m.labels = null;
  classify(m);
  const lang = opts.lang || 'ar';
  // حجم المتن: الأكثر بين الفقرات الطويلة
  const cnt = {};
  for (const b of m.blocks) if (b.p && words(b.text) > 20) { const s = paraSize(m, b); if (s) cnt[s] = (cnt[s] || 0) + words(b.text); }
  const base = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || 0;
  const out = [];
  for (const b of m.blocks) {
    if (!b.p || b.empty || !b.key || b.tocEntry || b.tocLike) continue;
    // الأبواب اللي عرفها الكود نرسلها للنموذج عشان يشوف حدود الأبواب، بس ما ناخذ رده عليها
    const known = b.src === 'pattern' || b.src === 'style' || !!b.h1b;
    if (/^(caption_table|caption_figure|quran|refs_sub|toc_entry|lot_entry|lof_entry)$/.test(b.role)) continue;
    if (b.region === 'cover' && b.i < 60 && !m.lost.length) continue;
    const t = b.text.trim(), n = words(t);
    if (n > 15 || t.length > 150) continue;
    const size = paraSize(m, b), bold = isBoldPara(m, b.el), center = jcOf(m, b.el) === 'center';
    const looks = bold || (size && base && size > base + 0.5) || (center && b.region !== 'cover') || (/[:：؟?][\s\-ـ()]*$/.test(t) && n <= 8);
    if (!looks && b.role !== 'h2' && !known) continue;
    out.push({ key: b.key, i: b.i, t: t.slice(0, 150), b: bold, s: size || 0, c: center, pb: startsPage(m, b.i), n, role: b.role, known });
  }
  return { base, lang, items: out.slice(0, 400), more: out.length > 400 };
}
function paraSize(m, b) {
  let best = 0, len = 0;
  for (const r of runsOf(b.el)) { const t = runText(r); if (!t.trim()) continue; const l = langOf(t) || 'ar'; const s = runProp(m, rprChain(m, r, b.el), l === 'ar' ? 'szCs' : 'sz'); if (t.length > len) { len = t.length; best = s; } }
  return best;
}
// نجمع ردين من النموذج (يختلف رده من مرة لمرة): إذا واحد منهم قال عنوان نعتبره عنوان،
// وإذا اختلفوا نطلب من الطالب يتأكد
const MAPT = t => t === 'chapter' ? 'h1' : t === 'section' ? 'h2' : t;
export function mergeRuns(items, runs) {
  const per = runs.filter(Boolean).map(r => { const o = {}; for (const l of r) o[l.id] = { type: MAPT(l.type), conf: l.conf }; return o; });
  const labels = {};
  items.forEach((it, id) => {
    if (it.known) return;
    const vs = per.map(p => p[id]).filter(Boolean); if (!vs.length) return;
    const head = vs.filter(v => v.type !== 'body');
    if (head.length) {
      const cnt = {}; for (const v of head) cnt[v.type] = (cnt[v.type] || 0) + 1;
      const t = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      labels[it.key] = { type: t, conf: head.length === vs.length && Object.keys(cnt).length === 1 ? Math.min(...vs.map(v => v.conf)) : 0.5 };
    } else labels[it.key] = { type: 'body', conf: Math.min(...vs.map(v => v.conf)) };
  });
  return labels;
}

// سطر له نفس شكل عنوانين فرعيين أو أكثر في نفس الباب: نعتبره عنوان فرعي ونطلب من الطالب يتأكد
// جمل تمهيدية (مو عناوين): تنتهي بكلمة ربط قبل النقطتين، أو تبدأ بواو أو فعل
const INTRO = /(^|\s)(ما يلي|بما يلي|ما يأتي|ما ياتي|الآتي|الاتي|الآتية|الاتية|بالآتي|التالي|التالية|هي|هو|هما|وهي|وهما|كالآتي|كالاتي|يلي|منها|يتضمن|تتضمن|إلى|الى|في|من خلال|بياناته|بالتالي)\s*[:：\-ـ()]*\s*$/;
const SENT = /^(و[\u0621-\u064A]|ف[\u0621-\u064A]{3,}|هناك|هنالك|توجد|يوجد|تشمل|يشمل|يمكن|تتلخص|يتأثر|تتأثر|بعد|بعدها|إما|اما|أما|ثم|كما|لذا|لذلك|حيث)/;
export function promote(m, labels) {
  // إذا الرسالة فيها أبواب مسماة («الباب الأول»، «الفصل الثاني») عرفها الكود، فباقي العناوين فرعية
  m.labels = {}; classify(m);
  // الأبواب اللي عرفها الكود من نصها أو نمطها ما نغيرها برد النموذج
  labels = Object.assign({}, labels);
  for (const b of m.blocks) if (b.key && (b.src === 'pattern' || b.src === 'style' || b.h1b) && labels[b.key] && labels[b.key].conf !== 1) delete labels[b.key];
  const named = m.blocks.filter(b => b.role === 'h1' && (b.src === 'pattern' || b.src === 'style') && !b.h1b).length;
  if (named >= 2) { labels = Object.assign({}, labels); for (const k in labels) if (labels[k].type === 'h1' && labels[k].conf !== 1) labels[k] = Object.assign({}, labels[k], { type: 'h2' }); }
  m.labels = labels; classify(m);
  const cnt = {};
  for (const b of m.blocks) if (b.p && words(b.text) > 20) { const s = paraSize(m, b); if (s) cnt[s] = (cnt[s] || 0) + words(b.text); }
  const base = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || 0;
  const sig = b => { const t = b.text.trim(); return [isBoldPara(m, b.el) ? 1 : 0, paraSize(m, b), jcOf(m, b.el) === 'center' ? 1 : 0, /[:：][\s\-ـ()]*$/.test(t) ? 1 : 0, /^\s*[(\[].*[)\]]\s*$/.test(t) ? 1 : 0].join('|'); };
  const plain = s => { const [b, sz, , col, par] = s.split('|'); return b === '0' && +sz <= base + 0.5 && col === '0' && par === '0'; };
  const groups = {};
  for (const b of m.blocks) if (b.p && b.role === 'h2') { const k = b.chapter + '#' + sig(b); groups[k] = (groups[k] || 0) + 1; }
  const out = Object.assign({}, labels);
  let n = 0;
  for (const b of m.blocks) {
    if (!b.p || b.empty || !b.key || b.tocEntry || b.tocLike) continue;
    if (!/^(body|other)$/.test(b.role)) continue;
    if (labels[b.key] && labels[b.key].conf === 1) continue; // الطالب حدده
    const t = b.text.trim(), w = words(t);
    if (w > 10 || t.length > 90 || /[.!،,]\s*$/.test(t) || /[.،]\s+\S/.test(t) || INTRO.test(t) || SENT.test(norm(t))) continue;
    const s = sig(b); if (plain(s)) continue;
    if ((groups[b.chapter + '#' + s] || 0) >= 2) { out[b.key] = { type: 'h2', conf: 0.5, promoted: true }; n++; }
  }
  return { labels: out, promoted: n };
}

// الأسئلة للطالب: الأبواب اللي مو متأكدين منها كل واحد لحاله، والباقي نجمعه حسب الشكل (سؤال واحد لكل شكل)
export function questions(m, labels, max = 15) {
  const ol = outline(m, { labels });
  const cnt = {};
  for (const b of m.blocks) if (b.p && words(b.text) > 20) { const s = paraSize(m, b); if (s) cnt[s] = (cnt[s] || 0) + words(b.text); }
  const base = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || 0;
  const byI = new Map(m.blocks.map(b => [b.i, b]));
  const desc = b => { const t = b.text.trim(), sz = paraSize(m, b), parts = []; parts.push(isBoldPara(m, b.el) ? 'عريض' : 'مو عريض'); if (sz) parts.push('حجم ' + sz + (base && sz > base + 0.5 ? ' (أكبر من المتن)' : base && Math.abs(sz - base) <= 0.5 ? ' (نفس المتن)' : '')); if (jcOf(m, b.el) === 'center') parts.push('في الوسط'); if (/[:：][\s\-ـ()]*$/.test(t)) parts.push('آخره نقطتين'); if (/^\s*[(\[].*[)\]]\s*$/.test(t)) parts.push('بين قوسين'); return parts.join('، '); };
  const unsure = ol.filter(o => o.unsure);
  const qs = [];
  for (const o of unsure.filter(o => o.role === 'h1')) qs.push({ role: 'h1', desc: desc(byI.get(o.i)), items: [o] });
  const groups = new Map();
  for (const o of unsure.filter(o => o.role !== 'h1')) { const b = byI.get(o.i), k = o.role + '|' + desc(b); if (!groups.has(k)) groups.set(k, { role: o.role, desc: desc(b), items: [] }); groups.get(k).items.push(o); }
  const order = r => r.startsWith('front') ? 0 : r === 'h2' ? 1 : 2;
  qs.push(...[...groups.values()].sort((a, b) => order(a.role) - order(b.role) || b.items.length - a.items.length));
  qs.forEach((q, i) => { q.id = i; });
  return { asked: qs.slice(0, max), rest: qs.slice(max), outline: ol };
}

// قائمة العناوين اللي انعرفت، عشان الطالب يراجعها قبل الفحص
export function outline(m, opts = {}) {
  m.labels = opts.labels || null;
  classify(m);
  return m.blocks.filter(b => b.p && (b.role === 'h1' || b.role === 'h2' || (b.role === 'front_h' && b.front !== 'basmala') || (b.lab && b.conf != null && b.conf < 0.6)))
    .map(b => ({ key: b.key, i: b.i, text: b.text.trim(), role: b.role === 'front_h' ? 'front:' + b.front : b.role, src: b.src || (b.lab ? 'label' : 'format'), conf: b.conf, unsure: b.conf != null && b.conf < 0.6, h1b: !!b.h1b }));
}

const SIDE = { top: 'الأعلى', bottom: 'الأسفل', left: 'اليسار', right: 'اليمين' };
const fmtCm = v => (Math.round(v * 100) / 100) + ' سم';
const paperName = (w, h) => { const a = Math.min(w, h), b = Math.max(w, h); if (Math.abs(a - 21.6) < 0.15 && Math.abs(b - 27.9) < 0.15) return 'Letter'; if (Math.abs(a - 21) < 0.15 && Math.abs(b - 29.7) < 0.15) return 'A4'; if (Math.abs(a - 21.6) < 0.15 && Math.abs(b - 35.6) < 0.15) return 'Legal'; return 'مقاس مختلف'; };
const spacingName = v => Math.abs(v - 1) < 0.02 ? 'مفرد' : Math.abs(v - 1.5) < 0.02 ? 'سطر ونص (1.5)' : Math.abs(v - 2) < 0.02 ? 'مزدوج' : String(Math.round(v * 100) / 100);
const more = n => n === 1 ? 'فقرة ثانية' : n === 2 ? 'فقرتين ثانيتين' : n <= 10 ? n + ' فقرات ثانية' : n + ' فقرة ثانية';
const tailNum = s => { const x = /([\d٠-٩]+)\s*$/.exec(s); return x ? +x[1].replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)) : NaN; };
const stripNum = s => s.replace(/[\s.…·_-]*[\d٠-٩]+\s*$/, '');
const secName = s => s.key === 'chapter' ? 'الأبواب' : NAMES[s.key] || s.key;
const groupKey = (b, rule) => rule.byRegion === false ? 'all' : (b.region + ':' + b.chapter);

function otherSizes(m, b, ol) {
  const out = [];
  for (const r of runsOf(b.el)) { const t = runText(r); if (!t.trim() || langOf(t) !== ol || inQuran(r, b.el)) continue; const v = runProp(m, rprChain(m, r, b.el), ol === 'ar' ? 'szCs' : 'sz'); if (v) out.push(v); }
  return out;
}
const specText = sp => [sp.font ? [].concat(sp.font)[0] : '', sp.size ? 'حجم ' + sp.size : '', sp.bold ? 'عريض' : ''].filter(Boolean).join('، ');
function frontLike(m, rules, lang) {
  const rule = rules.rules.find(r => r.status === 'confirmed' && r.type === 'text' && r.roles.includes('h1'));
  if (!rule || rules.rules.some(r => r.status === 'confirmed' && r.type === 'text' && r.roles.includes('front_h'))) return null;
  const spec = rule[lang]; if (!spec) return null;
  const blocks = m.blocks.filter(b => b.p && b.role === 'front_h' && !['basmala', 'approval', 'dedication'].includes(b.front) && b.text.trim() && langOf(b.text) === lang && textDiffs(m, b, lang, spec).length);
  return blocks.length ? { rule, spec, blocks } : null;
}
// مستوى العنوان الفرعي: 2 رئيس، 3 فرعي، 4 جانبي. من نمط Word (Heading 2 / 3 / 4)، أو من بداية العنوان (المبحث/المطلب، 1.1 / 1.1.1 / 1.1.1.1).
// وإذا ما عرفناه يرجع null، وما نخمّن
function headLevel(b, lvl) {
  if (lvl && +lvl[1] >= 2) return Math.min(+lvl[1], 4);
  const t = (b.n || b.text || '').trim();
  if (/^(ال)?مبحث/.test(t)) return 2;
  if (/^(ال)?مطلب/.test(t)) return 3;
  if (/^[\d٠-٩]+\s*[.\-]\s*[\d٠-٩]+\s*[.\-]\s*[\d٠-٩]+\s*[.\-]\s*[\d٠-٩]/.test(t)) return 4;
  if (/^[\d٠-٩]+\s*[.\-]\s*[\d٠-٩]+\s*[.\-]\s*[\d٠-٩]+/.test(t)) return 3;
  if (/^[\d٠-٩]+\s*[.\-]\s*[\d٠-٩]+(?!\s*[.\-]?\s*[\d٠-٩])/.test(t)) return 2;
  return null;
}
// «sizes»: الحجم حسب مستوى العنوان، مثل { "2": 15, "3": 14 }. يرجع الحجم المطلوب لمستوى العنوان،
// أو null إذا المستوى معروف بس الدليل ما حدد له حجم (ما نفحصه)، أو undefined إذا المستوى مو معروف.
// المستوى 4 (جانبي) إذا الدليل ما حدده ياخذ حجم الفرعي (3)
function sizeFor(spec, b) {
  if (!spec.sizes) return spec.size || null;
  if (!b.hlvl) return undefined;
  const v = spec.sizes[b.hlvl] != null ? spec.sizes[b.hlvl] : b.hlvl > 3 ? spec.sizes[3] : null;
  return v != null ? v : null;
}
const LVL_NAME = { 2: 'الرئيس', 3: 'الفرعي', 4: 'الجانبي' };
const sizesText = spec => Object.keys(spec.sizes).sort().map(k => LVL_NAME[k] + ' ' + spec.sizes[k]).join(' و');
// ننبّه على عنوان ما عرفنا مستواه بس إذا الدليل حدد حجم الرئيس والفرعي كلهم (وإلا أي حجم ممكن يكون صح)
const sizesFull = spec => spec.sizes[2] != null && spec.sizes[3] != null;
// «sizeRange»: مدى مسموح للحجم، مثل [14, 16]. اللي برا المدى يتصلح لأقرب حد
const inRange = (s, r) => s >= r[0] - 0.01 && s <= r[1] + 0.01;
function textDiffs(m, b, pl, spec) {
  const out = [];
  const seen = new Set();
  for (const r of runsOf(b.el)) {
    const t = runText(r); if (!t.trim() || inQuran(r, b.el)) continue;
    const rl = langOf(t); if (!rl || rl !== pl) continue;
    const ch = rprChain(m, r, b.el);
    const fk = pl === 'ar' ? 'cs' : 'ascii', sk = pl === 'ar' ? 'szCs' : 'sz', bk = pl === 'ar' ? 'bCs' : 'b';
    if (spec.font) { const f = runProp(m, ch, fk), ok = [].concat(spec.font).map(x => x.toLowerCase()); if (!f || !ok.includes(f.trim().toLowerCase())) { if (!seen.has('font')) { seen.add('font'); out.push({ prop: 'font', found: 'الخط ' + (f || 'غير محدد'), expected: [].concat(spec.font).join(' أو ') }); } } }
    if (spec.sizes && !seen.has('size')) {
      const s = runProp(m, ch, sk), want = sizeFor(spec, b);
      if (want != null) { if (Math.abs(s - want) > 0.01) { seen.add('size'); out.push({ prop: 'size', found: 'الحجم ' + s, expected: 'حجم ' + want }); } }
      else if (want === undefined && sizesFull(spec) && !Object.values(spec.sizes).some(v => Math.abs(s - v) < 0.01)) { seen.add('size'); out.push({ prop: 'size', found: 'الحجم ' + s, expected: sizesText(spec), unknownLevel: true }); }
    }
    if (spec.sizeRange && !seen.has('size')) {
      const s = runProp(m, ch, sk), r = spec.sizeRange;
      if (!inRange(s, r)) { seen.add('size'); out.push({ prop: 'size', found: 'الحجم ' + s, expected: 'حجم من ' + r[0] + ' إلى ' + r[1], want: s < r[0] ? r[0] : r[1] }); }
    }
    if (spec.size) { const s = runProp(m, ch, sk); if (Math.abs(s - spec.size) > 0.01) { if (!seen.has('size')) { seen.add('size'); out.push({ prop: 'size', found: 'الحجم ' + s, expected: 'حجم ' + spec.size }); } } }
    if (spec.bold != null) { const v = runProp(m, ch, bk); if (v !== spec.bold) { if (!seen.has('bold')) { seen.add('bold'); out.push({ prop: 'bold', found: v ? 'عريض' : 'مو عريض', expected: spec.bold ? 'عريض' : 'بدون عريض' }); } } }
  }
  return out;
}
// النص بين ﴿ ﴾ ما نلمسه
function inQuran(r, p) {
  let open = false;
  for (const x of runsOf(p)) {
    const t = runText(x);
    const was = open;
    for (const c of t) { if (c === '﴿') open = true; else if (c === '﴾') open = false; }
    if (x === r) return was || /[﴿﴾]/.test(t);
  }
  return false;
}

function pageNumberState(m, want = { kind: 'footer', align: 'center' }) {
  const bad = []; let any = false; const kinds = new Set();
  const types = ['default', 'first', 'even'];
  const cur = { header: {}, footer: {} };
  const evenOn = m.settings && kid(m.settings.documentElement, 'evenAndOddHeaders');
  for (const s of sectPrs(m)) {
    for (const kind of ['header', 'footer']) for (const ref of kids(s, kind + 'Reference')) cur[kind][att(ref, 'type') || 'default'] = ref.getAttributeNS(R, 'id');
    const titlePg = !!kid(s, 'titlePg');
    for (const kind of ['header', 'footer']) for (const t of types) {
      if (t === 'first' && !titlePg) continue;
      if (t === 'even' && !evenOn) continue;
      const part = m.parts[cur[kind][t]]; if (!part) continue;
      for (const p of all(part.doc.documentElement, 'p')) {
        if (!hasPageField(p)) continue;
        any = true; kinds.add(kind);
        const al = physAlign(m, p);
        if ((want.kind !== 'any' && kind !== want.kind) || (want.align !== 'any' && al !== want.align)) bad.push(posName({ kind, align: al }));
      }
    }
  }
  return { any, bad, kinds };
}
// المكان: «bottom-center»، أو «any-center» إذا الدليل حدد الوسط بس، أو { ar, en } إذا يختلف حسب لغة الرسالة
const posOf = (v, lang) => { if (v && typeof v === 'object') v = v[lang] || v.ar || v.en; const [a, b] = String(v || 'bottom-center').split('-'); return { kind: a === 'top' ? 'header' : a === 'any' ? 'any' : 'footer', align: b || 'center' }; };
const posName = p => (p.kind === 'header' ? 'أعلى الصفحة' : p.kind === 'any' ? 'في وسط الصفحة (أعلى أو أسفل)' : 'أسفل الصفحة') + (p.kind === 'any' || p.align === 'any' ? '' : p.align === 'center' ? ' في الوسط' : p.align === 'left' ? ' على اليسار' : ' على اليمين');
// المحاذاة الفعلية على الورقة (في الفقرة العربية «left» يعني بداية السطر = اليمين)
function physAlign(m, p) {
  if (all(p, 'ptab').some(t => att(t, 'alignment') === 'center')) return 'center';
  const j = jcOf(m, p), bidi = !!kid(pPrOf(p), 'bidi');
  if (j === 'center') return 'center';
  if (j === 'right' || j === 'end') return bidi ? 'left' : 'right';
  return bidi ? 'right' : 'left';
}
// «opp»: الدليل ذكر الجهة المقابلة للتجليد بس (مثل 3 سم للتجليد و2 للجهة الثانية)
const oppMargin = (mo, mb, lang) => { if (!mo || mo.opp == null || !mb) return mo; const side = (mb.side && mb.side[lang]) || 'right'; return Object.assign({}, mo, { sides: Object.assign({}, mo.sides, { [side === 'right' ? 'left' : 'right']: mo.opp }) }); };
// الطباعة على الوجهين (mirrorMargins): Word يحفظ الداخلي في left والخارجي في right، فجهة التجليد هي الداخلية
function marginRules(m, R_, lang) {
  let mb = R_('margin_bind'); const rawMo = R_('margin_other');
  const mirror = mb && mb.mirrorOk && m.settings && kid(m.settings.documentElement, 'mirrorMargins');
  if (mirror) mb = Object.assign({}, mb, { side: { ar: 'left', en: 'left' }, acceptOther: false, mirror: true });
  return { mb, mo: oppMargin(rawMo, mb, lang) };
}
const expMargin = (mo, k) => mo.sides && mo.sides[k] != null ? mo.sides[k] : mo.value != null ? mo.value : null;
function marginsOf(s) {
  const g = kid(s, 'pgMar'); const gut = +att(g, 'gutter') || 0, rtlG = !!kid(s, 'rtlGutter');
  return { top: +att(g, 'top') / TW_CM, bottom: +att(g, 'bottom') / TW_CM, left: (+att(g, 'left') + (rtlG ? 0 : gut)) / TW_CM, right: (+att(g, 'right') + (rtlG ? gut : 0)) / TW_CM };
}
function jcOf(m, p) { const j = att(kid(pPrOf(p), 'jc'), 'val'); if (j) return j; const sid = att(kid(pPrOf(p), 'pStyle'), 'val'); for (const s of styleChain(m, sid || m.defPara)) { const e = kid(s.pPr, 'jc'); if (e) return att(e, 'val'); } return 'start'; }
function jcName(p, m) { const bidi = !!kid(pPrOf(p), 'bidi'); const j = jcOf(m, p); const map = { left: bidi ? 'اليمين' : 'اليسار', start: bidi ? 'اليمين' : 'اليسار', right: bidi ? 'اليسار' : 'اليمين', end: bidi ? 'اليسار' : 'اليمين', center: 'الوسط', both: 'اليمين' }; return map[j] ? (j === 'center' ? ' في الوسط' : ' على ' + map[j]) : ''; }

// ---------- التصليح ----------
// opts: { lang, move: true إذا وافق الطالب على نقل المستخلص الإنجليزي }
export async function fix(m, rules, opts = {}) {
  const lang = opts.lang || 'ar';
  m.labels = opts.labels || null;
  const before = analyze(m, rules, opts);
  const snapBefore = snapshot(m);
  const done = [];
  const R_ = id => rules.rules.find(r => r.id === id && r.status === 'confirmed');
  const has = id => before.issues.some(x => x.rule === id && x.kind === 'fix');

  // 1) نقل المستخلص الإنجليزي (بموافقة الطالب فقط)
  let moved = null;
  const mv = before.issues.find(x => x.rule === 'abstract_en_after_ar');
  if (mv && opts.move) { moved = moveAbstract(m); if (moved) done.push('نقلنا المستخلص الإنجليزي بعد المستخلص العربي'); }
  classify(m);

  // 2) الفهارس التلقائية
  if (before.issues.some(x => x.toc)) { if (autoToc(m, 'toc')) done.push('حطينا فهرس Word تلقائي بدل الفهرس اليدوي'); }
  if (before.issues.some(x => x.lot)) { if (autoToc(m, 'lot')) done.push('حطينا قائمة جداول تلقائية'); }
  if (before.issues.some(x => x.lof)) { classify(m); if (autoToc(m, 'lof')) done.push('حطينا قائمة أشكال تلقائية'); }
  classify(m);

  // 3) الورق والهوامش
  const paper = R_('paper');
  if (paper && has('paper')) { for (const s of sectPrs(m)) { const g = ensure(s, 'pgSz', SECT_ORDER); const land = att(g, 'orient') === 'landscape'; const pw = Math.round(paper.value.w * TW_CM), ph = Math.round(paper.value.h * TW_CM); setAtt(g, 'w', land ? ph : pw); setAtt(g, 'h', land ? pw : ph); } done.push('غيرنا الورق إلى ' + paperName(paper.value.w, paper.value.h)); }
  const { mb, mo } = marginRules(m, R_, lang);
  if ((mb || mo) && (has('margin_bind') || has('margin_other'))) {
    const side = mb ? mb.side[lang] || 'right' : null;
    for (const s of sectPrs(m)) {
      const g = ensure(s, 'pgMar', SECT_ORDER);
      const cur = marginsOf(s);
      let bind = side;
      if (mb) { const opp = side === 'right' ? 'left' : 'right'; if (Math.abs(cur[side] - mb.value) > 0.05 && mb.acceptOther && Math.abs(cur[opp] - mb.value) <= 0.05) bind = opp; }
      const gut = +att(g, 'gutter') || 0;
      if (gut) { setAtt(g, 'gutter', 0); if (kid(s, 'rtlGutter')) setAtt(g, 'right', Math.round(cur.right * TW_CM)); else setAtt(g, 'left', Math.round(cur.left * TW_CM)); }
      const after = marginsOf(s);
      if (mb && !(mb.min && after[bind] >= mb.value - 0.05)) setAtt(g, bind, Math.round(mb.value * TW_CM));
      if (mo) for (const k of ['top', 'bottom', 'left', 'right']) if (k !== bind && expMargin(mo, k) != null && !(mo.min && after[k] >= expMargin(mo, k) - 0.05)) setAtt(g, k, Math.round(expMargin(mo, k) * TW_CM));
    }
    done.push('ضبطنا الهوامش' + (mb ? ': ' + mb.value + ' سم للتجليد' + (mo && mo.value != null ? ' و' + mo.value + ' للباقي' : '') : ''));
  }
  // الجداول والصور اللي صارت أعرض من النص بعد تغيير الورق أو الهوامش
  const fw = fitWide(m);
  if (fw.nt || fw.ni) done.push('صغّرنا ' + [fw.nt ? (fw.nt === 1 ? 'جدول' : fw.nt === 2 ? 'جدولين' : fw.nt + ' جداول') : '', fw.ni ? (fw.ni === 1 ? 'صورة' : fw.ni === 2 ? 'صورتين' : fw.ni + ' صور') : ''].filter(Boolean).join(' و') + ' كانت أعرض من النص، وحافظنا على نسبها');
  // 4) رقم الصفحة
  if (R_('page_number') && has('page_number')) {
    const want = posOf(R_('page_number').value, lang);
    // الدليل حدد الوسط بس: نخلي الرقم في مكانه (أعلى أو أسفل) ونوسّطه
    if (want.kind === 'any') { const st = pageNumberState(m, want); want.kind = st.kinds.size === 1 && st.kinds.has('header') ? 'header' : 'footer'; }
    fixPageNumbers(m, want); done.push('حطينا رقم الصفحة ' + posName(want));
  }

  // 5) أنماط العناوين (عشان الفهرس التلقائي ولوحة التنقل)
  if (m.needUpdate) { headingStyles(m); classify(m); }

  // 6) بداية الباب والقوائم في صفحة جديدة
  let pb = 0;
  for (const b of m.blocks) {
    const need = (b.role === 'h1' && !b.h1b && R_('chapter_new_page')) || (b.role === 'front_h' && ['toc', 'lot', 'lof', 'los'].includes(b.front) && R_('lists_new_page')) || (moved && b.role === 'front_h' && b.front === 'abs_en');
    if (need && !startsPage(m, b.i)) { ensure(pPrOf(b.el, true), 'pageBreakBefore', PPR_ORDER); pb++; }
  }
  if (pb) done.push(pb === 1 ? 'خلينا عنوان يبدأ في صفحة جديدة' : pb === 2 ? 'خلينا عنوانين يبدأون في صفحة جديدة' : 'خلينا ' + pb + ' عناوين تبدأ في صفحة جديدة');
  dropTrailingBreaks(m);

  // 7) الخطوط والمقاسات والتباعد
  const nfs = new Set();
  // عناوين الأقسام مثل عناوين الفصول (بموافقة الطالب فقط)
  const fl = opts.unify ? frontLike(m, rules, lang) : null;
  if (fl) for (const b of fl.blocks) applyText(m, b, lang, fl.spec);
  if (fl) done.push('وحّدنا ' + (fl.blocks.length === 1 ? 'عنوان قسم' : fl.blocks.length === 2 ? 'عنوانين' : fl.blocks.length + ' عناوين') + ' مع تنسيق عناوين الفصول');
  for (const rule of rules.rules.filter(r => r.status === 'confirmed' && r.type === 'text' && !r.warnOnly)) for (const b of m.blocks) {
    if (!b.p || !rule.roles.includes(b.role)) continue;
    const pl = b.role === 'ref' ? b.refLang : (langOf(b.text) || lang);
    const spec0 = rule[pl]; if (!spec0) continue;
    let spec = spec0.sizes ? Object.assign({}, spec0, { sizes: undefined, size: sizeFor(spec0, b) || undefined }) : spec0;
    if (spec.sizeRange) { const w = textDiffs(m, b, pl, spec).find(x => x.want != null); spec = Object.assign({}, spec, { sizeRange: undefined, size: w ? w.want : undefined }); }
    if (textDiffs(m, b, pl, spec).length) { applyText(m, b, pl, spec); nfs.add(b.el); }
    const ol = pl === 'ar' ? 'en' : 'ar';
    if (b.role !== 'ref' && rule[ol] && textDiffs(m, b, ol, rule[ol]).length) { applyText(m, b, ol, rule[ol], true); nfs.add(b.el); }
  }
  for (const rule of rules.rules.filter(r => r.status === 'confirmed' && r.type === 'spacing').map(r => r.lines ? Object.assign({}, r, { line: r.lines[lang] }) : r).filter(r => r.line != null || r.exact != null)) for (const b of m.blocks) {
    if (!b.p || !rule.roles.includes(b.role)) continue;
    const lr = pprProp(m, b.el, 'spacing', 'lineRule') || 'auto', line = pprProp(m, b.el, 'spacing', 'line');
    if (rule.exact != null) {
      if (lr === 'exact' && line != null && Math.abs(+line / 20 - rule.exact) < 0.1) continue;
      const sp = ensure(pPrOf(b.el, true), 'spacing', PPR_ORDER); setAtt(sp, 'line', Math.round(rule.exact * 20)); setAtt(sp, 'lineRule', 'exact'); nfs.add(b.el); continue;
    }
    const lines = [].concat(rule.line);
    if (lr === 'auto' && lines.some(l => Math.abs((line == null ? 1 : +line / 240) - l) < 0.02)) continue;
    const sp = ensure(pPrOf(b.el, true), 'spacing', PPR_ORDER); setAtt(sp, 'line', Math.round(lines[0] * 240)); setAtt(sp, 'lineRule', 'auto'); nfs.add(b.el);
  }
  const nf = nfs.size;
  if (nf) done.push('صلحنا الخط والحجم والتباعد في ' + (nf === 1 ? 'فقرة وحدة' : nf === 2 ? 'فقرتين' : nf <= 10 ? nf + ' فقرات' : nf + ' فقرة'));

  // إعداد ناقص في بعض الملفات (zoom بدون نسبة) نكمله عشان الملف يطابق المواصفة
  if (m.settings) for (const z of all(m.settings.documentElement, 'zoom')) if (att(z, 'percent') == null) { setAtt(z, 'percent', 100); m.files['word/settings.xml'] = m.settings; }
  // 7) الفهرس التلقائي: أنماطه، واتجاه قسمه في الرسالة العربية
  if (m.needUpdate) { classify(m); tocStyles(m, rules, lang); if (lang === 'ar') rtlListSections(m); }
  // 8) حدّث الحقول عند فتح الملف
  if (m.needUpdate && m.settings) { const u = ensureSettings(m, 'updateFields'); setAtt(u, 'val', 'true'); }

  // التأكد إن النص ما تغير
  const snapAfter = snapshot(m);
  const check = compareText(snapBefore, snapAfter, moved);
  if (!check.ok) throw Object.assign(new Error('textchanged'), { code: 'textchanged', detail: check.detail });

  const bytes = await save(m);
  // إعادة الفحص على الملف الجديد
  const m2 = await load(bytes, m.env);
  const after = analyze(m2, rules, opts);
  // اللي باقي يحتاج يد الطالب: تعليقات داخل الملف المصلّح
  let out = bytes;
  const extra = [];
  const tocSec = m.needUpdate && (m2.sections.find(x => x.key === 'toc') || m2.sections.find(x => (m.autoKinds || []).includes(x.key)));
  if (tocSec) extra.push({ kind: 'warn', title: 'حدّث أرقام الصفحات', found: 'ممكن تطلع كلها «1» أول ما تفتح الملف', expected: 'في Word على الكمبيوتر: اضغط داخل الفهرس ثم F9 (أو Fn + F9) واختر تحديث أرقام الصفحات، وسوها لقائمة المحتويات والجداول والأشكال. أو زر يمين ← Update Field', paras: [tocSec.i] });
  if (opts.comments !== false && (after.issues.length || extra.length)) { annotate(m2, extra.concat(after.issues), rules); out = await save(m2); }
  return { bytes: out, done, before, after, tocUpdated: !!m.needUpdate };
}

function ensureSettings(m, name) {
  const root = m.settings.documentElement;
  let e = kid(root, name); if (e) return e;
  e = mk(m.settings, name);
  // updateFields يجي بعد عناصر معينة، نحطه قبل أول عنصر من نهاية القائمة
  const after = ['defaultTabStop', 'autoHyphenation', 'consecutiveHyphenLimit', 'hyphenationZone', 'doNotHyphenateCaps', 'showEnvelope', 'summaryLength', 'clickAndTypeStyle', 'defaultTableStyle', 'evenAndOddHeaders', 'bookFoldRevPrinting', 'bookFoldPrinting', 'bookFoldPrintingSheets', 'drawingGridHorizontalSpacing', 'drawingGridVerticalSpacing', 'displayHorizontalDrawingGridEvery', 'displayVerticalDrawingGridEvery', 'doNotUseMarginsForDrawingGridOrigin', 'drawingGridHorizontalOrigin', 'drawingGridVerticalOrigin', 'doNotShadeFormData', 'noPunctuationKerning', 'characterSpacingControl', 'printTwoOnOne', 'strictFirstAndLastChars', 'noLineBreaksAfter', 'noLineBreaksBefore', 'savePreviewPicture', 'doNotValidateAgainstSchema', 'saveInvalidXml', 'ignoreMixedContent', 'alwaysShowPlaceholderText', 'doNotDemarcateInvalidXml', 'saveXmlDataOnly', 'useXSLTWhenSaving', 'saveThroughXslt', 'showXMLTags', 'alwaysMergeEmptyNamespace', 'updateFields'];
  const order = ['writeProtection', 'view', 'zoom', 'removePersonalInformation', 'removeDateAndTime', 'doNotDisplayPageBoundaries', 'displayBackgroundShape', 'printPostScriptOverText', 'printFractionalCharacterWidth', 'printFormsData', 'embedTrueTypeFonts', 'embedSystemFonts', 'saveSubsetFonts', 'saveFormsData', 'mirrorMargins', 'alignBordersAndEdges', 'bordersDoNotSurroundHeader', 'bordersDoNotSurroundFooter', 'gutterAtTop', 'hideSpellingErrors', 'hideGrammaticalErrors', 'activeWritingStyle', 'proofState', 'formsDesign', 'attachedTemplate', 'linkStyles', 'stylePaneFormatFilter', 'stylePaneSortMethod', 'documentType', 'mailMerge', 'revisionView', 'trackRevisions', 'doNotTrackMoves', 'doNotTrackFormatting', 'documentProtection', 'autoFormatOverride', 'styleLockTheme', 'styleLockQFSet'].concat(after);
  const i = order.indexOf(name); let ref = null;
  for (let n = root.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.namespaceURI === W) { const k = order.indexOf(n.localName); if (k > i || k < 0) { ref = n; break; } }
  root.insertBefore(e, ref);
  return e;
}

// نسخة من نص الرسالة للمقارنة (بدون الفهارس)
function snapshot(m) {
  classify(m);
  const paras = [];
  for (const b of m.blocks) {
    if (b.p && /^(toc_entry|lot_entry|lof_entry)$/.test(b.role)) continue;
    if (b.p && (b.region === 'lot' || b.region === 'lof') && b.tocField) continue;
    paras.push({ text: b.tbl ? textOf(b.el) : b.text, front: b.front || null });
  }
  const count = n => all(m.doc.documentElement, n).length;
  return { paras, tables: count('tbl'), drawings: count('drawing') + count('pict'), math: count('oMath'), notes: count('footnoteReference') + count('endnoteReference') };
}
function compareText(a, b, moved) {
  const strip = arr => arr.map(x => x.text).filter(t => t.length);
  let A1 = strip(a.paras), B1 = strip(b.paras);
  if (moved) { const s = (x) => x.slice().sort(); A1 = s(A1); B1 = s(B1); }
  if (A1.length !== B1.length) return { ok: false, detail: 'عدد الفقرات تغير' };
  for (let i = 0; i < A1.length; i++) if (A1[i] !== B1[i]) return { ok: false, detail: 'تغير نص: «' + snippet(A1[i]) + '»' };
  for (const k of ['tables', 'drawings', 'math', 'notes']) if (a[k] !== b[k]) return { ok: false, detail: 'تغير عدد ' + k };
  return { ok: true };
}

function moveAbstract(m) {
  const s = m.sections, ai = s.findIndex(x => x.key === 'abs_ar'), ei = s.findIndex(x => x.key === 'abs_en');
  if (ai < 0 || ei < 0) return null;
  const from = s[ei].i, to = ei + 1 < s.length ? s[ei + 1].i : m.blocks.length;
  const els = m.blocks.slice(from, to).map(b => b.el);
  const anchor = ai + 1 < s.length ? m.blocks[s[ai + 1].i].el : null;
  if (!anchor || els.includes(anchor)) return null;
  // ما ننقل sectPr الأخير
  const tail = els.filter(e => !(isW(e, 'p') && kid(pPrOf(e), 'sectPr')));
  for (const e of tail) m.body.insertBefore(e, anchor);
  return { count: tail.length };
}
// فواصل الصفحات اللي بقت في آخر الملف بدون شي بعدها
function dropTrailingBreaks(m) {
  classify(m);
  for (let i = m.blocks.length - 1; i >= 0; i--) {
    const b = m.blocks[i];
    if (b.tbl) break;
    const brs = pageBreakIn(b.el);
    if (brs.length && endsWithBreak(b.el)) { const last = brs[brs.length - 1]; const r = last.parentNode; r.removeChild(last); if (isW(r, 'r') && !kids(r).filter(x => !isW(x, 'rPr')).length) r.parentNode.removeChild(r); }
    if (!b.empty) break;
  }
}

function headingStyles(m) {
  const h1 = styleIdByName(m, 'heading 1', 1), h2 = styleIdByName(m, 'heading 2', 2);
  for (const b of m.blocks) {
    if (!b.p) continue;
    let target = null;
    if (b.role === 'h1') target = h1;
    else if (b.role === 'h2') target = h2;
    else if (b.role === 'front_h' && !['toc', 'basmala'].includes(b.front)) target = h1;
    else if (b.role === 'refs_sub') target = h2;
    if (!target || paraStyleId(m, b.el) === target) continue;
    restyle(m, b.el, target);
  }
}
function styleIdByName(m, name, lvl) {
  for (const id in m.st) if (m.st[id].type === 'paragraph' && m.st[id].name === name) return id;
  // نضيف النمط إذا ما كان موجود
  const id = 'Heading' + lvl;
  const s = mk(m.styles, 'style', { type: 'paragraph', styleId: id });
  s.appendChild(mk(m.styles, 'name', { val: name }));
  if (m.defPara) s.appendChild(mk(m.styles, 'basedOn', { val: m.defPara }));
  if (m.defPara) s.appendChild(mk(m.styles, 'next', { val: m.defPara }));
  s.appendChild(mk(m.styles, 'uiPriority', { val: 9 }));
  s.appendChild(mk(m.styles, 'qFormat'));
  const pp = mk(m.styles, 'pPr'); pp.appendChild(mk(m.styles, 'keepNext')); pp.appendChild(mk(m.styles, 'outlineLvl', { val: lvl - 1 })); s.appendChild(pp);
  m.styles.documentElement.appendChild(s);
  index(m);
  return id;
}
// نغير نمط الفقرة ونثبت شكلها الحالي عشان ما يتغير
function restyle(m, p, id) {
  const pp = pPrOf(p, true);
  const keepP = { before: pprProp(m, p, 'spacing', 'before'), after: pprProp(m, p, 'spacing', 'after'), line: pprProp(m, p, 'spacing', 'line'), lineRule: pprProp(m, p, 'spacing', 'lineRule'), jc: jcOf(m, p) };
  const runs = runsOf(p).map(r => { const ch = rprChain(m, r, p); return { r, v: { ascii: runProp(m, ch, 'ascii'), hAnsi: runProp(m, ch, 'hAnsi'), cs: runProp(m, ch, 'cs'), sz: runProp(m, ch, 'sz'), szCs: runProp(m, ch, 'szCs'), b: runProp(m, ch, 'b'), bCs: runProp(m, ch, 'bCs'), i: runProp(m, ch, 'i'), iCs: runProp(m, ch, 'iCs'), caps: runProp(m, ch, 'caps'), color: runProp(m, ch, 'color') || 'auto' } }; });
  const ps = ensure(pp, 'pStyle', PPR_ORDER); setAtt(ps, 'val', id);
  const sp = ensure(pp, 'spacing', PPR_ORDER);
  for (const k of ['before', 'after', 'line', 'lineRule']) if (keepP[k] != null && att(sp, k) == null) setAtt(sp, k, keepP[k]);
  if (keepP.before == null && att(sp, 'before') == null) setAtt(sp, 'before', 0);
  if (keepP.after == null && att(sp, 'after') == null) setAtt(sp, 'after', 0);
  if (!kid(pp, 'jc')) setAtt(ensure(pp, 'jc', PPR_ORDER), 'val', keepP.jc === 'start' ? (kid(pp, 'bidi') ? 'right' : 'left') : keepP.jc);
  // نمط فيه ترقيم؟ نوقفه
  if (styleChain(m, id).some(s => kid(s.pPr, 'numPr')) && !kid(pp, 'numPr')) { const np = ensure(pp, 'numPr', PPR_ORDER); np.appendChild(mk(m.doc, 'numId', { val: 0 })); }
  for (const { r, v } of runs) {
    const rp = rPrOf(r, true);
    const f = ensure(rp, 'rFonts', RPR_ORDER);
    for (const k of ['ascii', 'hAnsi', 'cs']) if (!att(f, k) && v[k]) { setAtt(f, k, v[k]); }
    for (const k of ['asciiTheme', 'hAnsiTheme', 'cstheme', 'csTheme']) if (f.hasAttributeNS(W, k)) f.removeAttributeNS(W, k);
    for (const k of ['b', 'bCs', 'i', 'iCs', 'caps']) if (!kid(rp, k)) setAtt(ensure(rp, k, RPR_ORDER), 'val', v[k] ? 1 : 0);
    if (!kid(rp, 'color')) setAtt(ensure(rp, 'color', RPR_ORDER), 'val', v.color);
    if (!kid(rp, 'sz')) setAtt(ensure(rp, 'sz', RPR_ORDER), 'val', Math.round(v.sz * 2));
    if (!kid(rp, 'szCs')) setAtt(ensure(rp, 'szCs', RPR_ORDER), 'val', Math.round(v.szCs * 2));
  }
  index(m);
}

function applyText(m, b, pl, spec, strict = false) {
  for (const r of runsOf(b.el)) {
    const t = runText(r); if (!t.length || inQuran(r, b.el)) continue;
    const rl = langOf(t);
    if (rl ? rl !== pl : strict) continue; // كلمات باللغة الثانية ما نلمسها
    const rp = rPrOf(r, true);
    const hasAr = AR.test(t), hasLat = LAT.test(t);
    const f = ensure(rp, 'rFonts', RPR_ORDER);
    for (const k of ['asciiTheme', 'hAnsiTheme', 'cstheme', 'csTheme']) if (f.hasAttributeNS(W, k)) f.removeAttributeNS(W, k);
    const setAr = pl === 'ar' || !hasLat, setLat = pl === 'en' || !hasLat;
    // إذا الدليل يقبل أكثر من خط: نخلي خطه إذا هو واحد منها، وإلا نحط أول خط
    let font = spec.font;
    if (Array.isArray(font)) { const cur = runProp(m, rprChain(m, r, b.el), pl === 'ar' ? 'cs' : 'ascii'); font = cur && font.map(x => x.toLowerCase()).includes(cur.trim().toLowerCase()) ? null : font[0]; }
    if (font) { if (pl === 'ar' || !hasAr) setAtt(f, 'cs', font); if (setLat || pl === 'en') { setAtt(f, 'ascii', font); setAtt(f, 'hAnsi', font); } }
    if (spec.size) { if (pl === 'ar' || !hasAr) setAtt(ensure(rp, 'szCs', RPR_ORDER), 'val', Math.round(spec.size * 2)); if (setLat || pl === 'en') setAtt(ensure(rp, 'sz', RPR_ORDER), 'val', Math.round(spec.size * 2)); }
    if (spec.bold != null) { setAtt(ensure(rp, 'b', RPR_ORDER), 'val', spec.bold ? 1 : 0); setAtt(ensure(rp, 'bCs', RPR_ORDER), 'val', spec.bold ? 1 : 0); }
    void setAr;
  }
}

function fixPageNumbers(m, want = { kind: 'footer', align: 'center' }) {
  const doc = m.doc, other = want.kind === 'footer' ? 'header' : 'footer';
  const jcFor = al => al === 'center' || al === 'any' ? 'center' : al; // نشيل bidi من فقرة الرقم، فاليسار يسار واليمين يمين
  // نشيل الرقم من المكان الغلط
  for (const id in m.parts) {
    const part = m.parts[id]; if (part.kind !== other) continue;
    for (const p of all(part.doc.documentElement, 'p')) if (hasPageField(p)) removePageField(p);
  }
  const cur = {};
  let created = null;
  const ref = want.kind + 'Reference';
  for (const s of sectPrs(m)) {
    for (const r of kids(s, ref)) cur[att(r, 'type') || 'default'] = r.getAttributeNS(R, 'id');
    let id = cur.default;
    if (!id || !m.parts[id]) {
      if (!created) created = newPart(m, want.kind);
      id = created;
      const r = mk(doc, ref, { type: 'default' }); r.setAttributeNS(R, 'r:id', id);
      let at = s.firstChild; while (at && (isW(at, 'headerReference') || isW(at, 'footerReference'))) at = at.nextSibling;
      s.insertBefore(r, at);
      cur.default = id;
    }
    const part = m.parts[id];
    const ps = all(part.doc.documentElement, 'p').filter(hasPageField);
    if (ps.length) for (const p of ps) { const pp = pPrOf(p, true); for (const x of kids(pp, 'bidi')) pp.removeChild(x); setAtt(ensure(pp, 'jc', PPR_ORDER), 'val', jcFor(want.align)); for (const tb of kids(pp, 'tabs')) pp.removeChild(tb); for (const t of all(p, 'tab')) if (isW(t.parentNode, 'r')) t.parentNode.removeChild(t); for (const t of all(p, 'ptab')) t.parentNode.removeChild(t); }
    else { const p = pageParagraph(part.doc); setAtt(kid(kid(p, 'pPr'), 'jc'), 'val', jcFor(want.align)); part.doc.documentElement.appendChild(p); }
  }
}
function removePageField(p) {
  for (const f of all(p, 'fldSimple')) if (/\bPAGE\b/.test(att(f, 'instr') || '')) f.parentNode.removeChild(f);
  // حقل معقد: من begin إلى end
  const runs = kids(p, 'r');
  let inF = false, isPage = false, buf = [];
  for (const r of runs) {
    const fc = kid(r, 'fldChar'), t = fc && att(fc, 'fldCharType');
    if (t === 'begin') { inF = true; isPage = false; buf = []; }
    if (inF) { buf.push(r); for (const it of kids(r, 'instrText')) if (/\bPAGE\b/.test(it.textContent)) isPage = true; }
    const ends = all(r, 'fldChar').some(x => att(x, 'fldCharType') === 'end');
    if (inF && ends) { if (isPage) for (const x of buf) x.parentNode.removeChild(x); inF = false; }
  }
}
function pageParagraph(doc) {
  const p = mk(doc, 'p'); const pp = mk(doc, 'pPr'); pp.appendChild(mk(doc, 'jc', { val: 'center' })); p.appendChild(pp);
  const r = (child) => { const x = mk(doc, 'r'); x.appendChild(child); return x; };
  p.appendChild(r(mk(doc, 'fldChar', { fldCharType: 'begin' })));
  const it = mk(doc, 'instrText'); it.setAttribute('xml:space', 'preserve'); it.textContent = ' PAGE '; p.appendChild(r(it));
  p.appendChild(r(mk(doc, 'fldChar', { fldCharType: 'separate' })));
  const t = mk(doc, 't'); t.textContent = '1'; p.appendChild(r(t));
  p.appendChild(r(mk(doc, 'fldChar', { fldCharType: 'end' })));
  return p;
}
function newPart(m, kind) {
  let n = 1; while (m.zip.file('word/' + kind + n + '.xml') || m.files['word/' + kind + n + '.xml']) n++;
  const path = 'word/' + kind + n + '.xml', tag = kind === 'footer' ? 'ftr' : 'hdr';
  const d = new m.env.DOMParser().parseFromString('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:' + tag + ' xmlns:w="' + W + '" xmlns:r="' + R + '"></w:' + tag + '>', 'application/xml');
  m.files[path] = d;
  const id = 'rIdAdawat' + kind + n;
  const rel = m.rels.createElementNS(PR, 'Relationship'); rel.setAttribute('Id', id); rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + kind); rel.setAttribute('Target', kind + n + '.xml');
  m.rels.documentElement.appendChild(rel);
  m.files['word/_rels/document.xml.rels'] = m.rels;
  const ov = m.ct.createElementNS(CT, 'Override'); ov.setAttribute('PartName', '/' + path); ov.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.wordprocessingml.' + kind + '+xml');
  m.ct.documentElement.appendChild(ov); m.files['[Content_Types].xml'] = m.ct;
  m.parts[id] = { path, doc: d, kind };
  return id;
}

// فهرس تلقائي بدل اليدوي. kind: toc أو lot
function autoToc(m, kind) {
  classify(m);
  const sec = m.sections.find(s => s.key === kind); if (!sec) return false;
  const role = kind + '_entry';
  const ent = []; for (let k = sec.i + 1; k < m.blocks.length; k++) { const b = m.blocks[k]; if (b.role === role || (b.empty && ent.length === 0)) { if (b.role === role) ent.push(b); continue; } if (b.empty) continue; break; }
  if (!ent.length) return false;
  const doc = m.doc;
  let instr, items;
  if (kind === 'toc') {
    instr = ' TOC \\o "1-2" \\h \\z \\u ';
    items = m.blocks.filter(b => ['h1', 'h2', 'refs_sub'].includes(b.role) || (b.role === 'front_h' && !['toc', 'basmala'].includes(b.front) && b.i > sec.i)).map(b => ({ text: b.text.trim(), lvl: b.role === 'h2' || b.role === 'refs_sub' ? 2 : 1 }));
  } else {
    const fig = kind === 'lof', nm = fig ? 'Figure Title' : 'Table Title';
    const capId = captionStyle(m, nm, fig ? 'AdawatFigureTitle' : 'AdawatTableTitle');
    const caps = m.blocks.filter(b => b.role === (fig ? 'caption_figure' : 'caption_table'));
    for (const c of caps) if (paraStyleId(m, c.el) !== capId) restyle(m, c.el, capId);
    instr = ' TOC \\h \\z \\t "' + nm + ',1" ';
    items = caps.map(b => ({ text: b.text.trim(), lvl: 1 }));
  }
  const keepBreak = ent.some(b => pageBreakIn(b.el).length);
  const tpl = ent[0].el;
  const tplP = pPrOf(tpl);
  const firstRpr = runsOf(tpl).map(r => rPrOf(r)).find(Boolean);
  const mkP = (text, lvl) => {
    const p = mk(doc, 'p');
    if (tplP) { const c = tplP.cloneNode(true); for (const x of kids(c, 'sectPr')) c.removeChild(x); for (const x of kids(c, 'pageBreakBefore')) c.removeChild(x); if (lvl === 2) { const ind = ensure(c, 'ind', PPR_ORDER); setAtt(ind, 'start', 425); } const ts = tocStyleId(m, lvl); if (ts) setAtt(ensure(c, 'pStyle', PPR_ORDER), 'val', ts); p.appendChild(c); }
    if (text) { const r = mk(doc, 'r'); if (firstRpr) r.appendChild(firstRpr.cloneNode(true)); const t = mk(doc, 't'); t.setAttribute('xml:space', 'preserve'); t.textContent = text; r.appendChild(t); p.appendChild(r); }
    return p;
  };
  const fr = (type, dirty) => { const r = mk(doc, 'r'); const f = mk(doc, 'fldChar', { fldCharType: type }); if (dirty) setAtt(f, 'dirty', 'true'); r.appendChild(f); return r; };
  const ps = (items.length ? items : [{ text: '', lvl: 1 }]).map(x => mkP(x.text, x.lvl));
  const first = ps[0], last = ps[ps.length - 1];
  const head = [fr('begin', true)];
  const ir = mk(doc, 'r'); const it = mk(doc, 'instrText'); it.setAttribute('xml:space', 'preserve'); it.textContent = instr; ir.appendChild(it); head.push(ir); head.push(fr('separate'));
  const firstRun = kids(first, 'r')[0] || null;
  for (const h of head) first.insertBefore(h, firstRun);
  last.appendChild(fr('end'));
  if (keepBreak) { const r = mk(doc, 'r'); r.appendChild(mk(doc, 'br', { type: 'page' })); last.appendChild(r); }
  const anchor = ent[0].el;
  for (const p of ps) m.body.insertBefore(p, anchor);
  // فاصل القسم (section) لو كان في سطر من الفهرس القديم: ننقله لآخر سطر في الفهرس الجديد عشان ما يضيع
  const oldSp = ent.map(b => kid(pPrOf(b.el), 'sectPr')).filter(Boolean).pop();
  if (oldSp) { const pp = pPrOf(last, true); pp.replaceChild(oldSp, ensure(pp, 'sectPr', PPR_ORDER)); }
  for (const b of ent) b.el.parentNode.removeChild(b.el);
  m.needUpdate = true;
  m.autoKinds = (m.autoKinds || []).concat(kind);
  return true;
}
function captionStyle(m, nm = 'Table Title', sid = 'AdawatTableTitle') {
  for (const id in m.st) if (m.st[id].name === nm.toLowerCase()) return id;
  const s = mk(m.styles, 'style', { type: 'paragraph', customStyle: 1, styleId: sid });
  s.appendChild(mk(m.styles, 'name', { val: nm }));
  if (m.defPara) s.appendChild(mk(m.styles, 'basedOn', { val: m.defPara }));
  s.appendChild(mk(m.styles, 'qFormat'));
  m.styles.documentElement.appendChild(s);
  index(m);
  return sid;
}

// أنماط الفهرس (toc 1 وtoc 2): بدونها Word يرجع للخط الافتراضي لما يحدّث الفهرس
const STYLE_ORDER = ['name', 'aliases', 'basedOn', 'next', 'link', 'autoRedefine', 'hidden', 'uiPriority', 'semiHidden', 'unhideWhenUsed', 'qFormat', 'locked', 'personal', 'personalCompose', 'personalReply', 'rsid', 'pPr', 'rPr', 'tblPr', 'trPr', 'tcPr', 'tblStylePr'];
function tocStyleId(m, lvl) {
  if (!m.styles) return null;
  for (const id in m.st) if (m.st[id].type === 'paragraph' && m.st[id].name === 'toc ' + lvl) return id;
  const sid = m.st['TOC' + lvl] ? 'AdawatTOC' + lvl : 'TOC' + lvl;
  const st = mk(m.styles, 'style', { type: 'paragraph', styleId: sid });
  st.appendChild(mk(m.styles, 'name', { val: 'toc ' + lvl }));
  if (m.defPara) { st.appendChild(mk(m.styles, 'basedOn', { val: m.defPara })); st.appendChild(mk(m.styles, 'next', { val: m.defPara })); }
  st.appendChild(mk(m.styles, 'uiPriority', { val: 39 })); st.appendChild(mk(m.styles, 'unhideWhenUsed'));
  m.styles.documentElement.appendChild(st);
  index(m);
  return sid;
}
// خط المتن وحجمه حسب الدليل، واللي ما حدده الدليل ناخذه من متن الرسالة نفسها
function tocFont(m, rules, lang) {
  const r = rules.rules.find(x => x.id === 'body_font' && x.status === 'confirmed' && x.type === 'text');
  const spec = (r && r[lang]) || {};
  let font = spec.font ? [].concat(spec.font)[0] : null, size = spec.size || null;
  if (!font || !size) {
    const fk = lang === 'ar' ? 'cs' : 'ascii', sk = lang === 'ar' ? 'szCs' : 'sz', fc = new Map(), sc = new Map();
    for (const b of m.blocks) if (b.p && b.role === 'body') for (const run of runsOf(b.el)) {
      const t = runText(run); if (langOf(t) !== lang) continue;
      const ch = rprChain(m, run, b.el), f = runProp(m, ch, fk), z = runProp(m, ch, sk);
      if (f) fc.set(f, (fc.get(f) || 0) + t.length); if (z) sc.set(z, (sc.get(z) || 0) + t.length);
    }
    const top = mp => [...mp].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || null;
    font = font || top(fc); size = size || top(sc);
  }
  return { font, size };
}
function tocStyles(m, rules, lang) {
  if (!m.styles) return;
  const { font, size } = tocFont(m, rules, lang);
  for (const lvl of [1, 2]) {
    const id = tocStyleId(m, lvl), st = m.st[id].el;
    const pPr = ensure(st, 'pPr', STYLE_ORDER);
    const bd = ensure(pPr, 'bidi', PPR_ORDER); if (lang === 'ar') bd.removeAttributeNS(W, 'val'); else setAtt(bd, 'val', 0);
    const ind = ensure(pPr, 'ind', PPR_ORDER); for (const a of ['start', 'end', 'right', 'hanging', 'firstLine', 'startChars', 'endChars', 'leftChars', 'rightChars']) ind.removeAttributeNS(W, a); setAtt(ind, 'left', lvl === 2 ? 425 : 0);
    setAtt(ensure(pPr, 'jc', PPR_ORDER), 'val', 'left');
    const rPr = ensure(st, 'rPr', STYLE_ORDER);
    if (font) { const f = ensure(rPr, 'rFonts', RPR_ORDER); for (const a of ['asciiTheme', 'hAnsiTheme', 'cstheme']) f.removeAttributeNS(W, a); setAtt(f, 'ascii', font); setAtt(f, 'hAnsi', font); setAtt(f, 'cs', font); }
    if (size) { setAtt(ensure(rPr, 'sz', RPR_ORDER), 'val', Math.round(size * 2)); setAtt(ensure(rPr, 'szCs', RPR_ORDER), 'val', Math.round(size * 2)); }
  }
  index(m);
}
// القسم (section) اللي فيه الفهرس أو القوائم: يكون من اليمين لليسار في الرسالة العربية، عشان Word ما يعكس الفهرس لما يحدّثه
function rtlListSections(m) {
  const done = new Set();
  for (const sec of m.sections.filter(x => (m.autoKinds || []).includes(x.key))) {
    let sp = null;
    for (let k = sec.i; k < m.blocks.length && !sp; k++) { const b = m.blocks[k]; if (b.p) sp = kid(pPrOf(b.el), 'sectPr'); }
    sp = sp || kid(m.body, 'sectPr');
    if (!sp || done.has(sp)) continue; done.add(sp);
    const bd = ensure(sp, 'bidi', SECT_ORDER); bd.removeAttributeNS(W, 'val');
  }
}

// نفس الغلطة في أكثر من مكان (مثلاً في كل فصل): نطلعها مرة وحدة ومعها أماكنها
function mergeSame(issues) {
  const out = [], by = new Map();
  for (const x of issues) {
    if (!x.paras || !x.paras.length || x.toc || x.lot || x.lof || x.move) { out.push(x); continue; }
    const k = [x.kind, x.rule, x.title, x.found, x.expected].join('|');
    const g = by.get(k);
    if (!g) { const y = Object.assign({}, x, { places: [{ where: x.where, paras: x.paras }] }); by.set(k, y); out.push(y); continue; }
    g.places.push({ where: x.where, paras: x.paras });
    g.paras = g.paras.concat(x.paras);
  }
  for (const y of by.values()) if (y.places.length > 1) y.where = 'في ' + (y.places.length === 2 ? 'مكانين' : y.places.length <= 10 ? y.places.length + ' أماكن' : y.places.length + ' مكان');
    else delete y.places;
  return out;
}

// ---------- التعليقات داخل ملف Word ----------
// كل غلط يصير تعليق عند الفقرة نفسها (والغلط اللي يخص الصفحة كلها عند أول فقرة). النص نفسه ما يتغير
export function annotate(m, issues, rules) {
  if (!issues.length) return 0;
  let cdoc = null, path = 'word/comments.xml';
  for (const r of Array.from(m.rels.getElementsByTagNameNS(PR, 'Relationship'))) if (/\/comments$/.test(r.getAttribute('Type') || '')) { path = 'word/' + r.getAttribute('Target').replace(/^\/?word\//, ''); cdoc = m.files[path] || null; }
  if (!cdoc) {
    const f = m.zip.file(path);
    if (f && m.commentsXml) cdoc = new m.env.DOMParser().parseFromString(m.commentsXml, 'application/xml');
  }
  if (!cdoc) {
    cdoc = new m.env.DOMParser().parseFromString('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="' + W + '"></w:comments>', 'application/xml');
    if (!m.zip.file(path)) {
      const rel = m.rels.createElementNS(PR, 'Relationship'); rel.setAttribute('Id', 'rIdAdawatComments'); rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments'); rel.setAttribute('Target', 'comments.xml');
      m.rels.documentElement.appendChild(rel); m.files['word/_rels/document.xml.rels'] = m.rels;
      const ov = m.ct.createElementNS(CT, 'Override'); ov.setAttribute('PartName', '/word/comments.xml'); ov.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml');
      m.ct.documentElement.appendChild(ov); m.files['[Content_Types].xml'] = m.ct;
    }
  }
  m.files[path] = cdoc;
  let id = 0; for (const c of all(cdoc.documentElement, 'comment')) id = Math.max(id, +att(c, 'id') + 1);
  const first = m.blocks.find(b => b.p && !b.empty);
  const date = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  let n = 0;
  const flat = [];
  for (const x of issues) if (x.places) for (const pl of x.places) flat.push(Object.assign({}, x, { paras: pl.paras, places: null })); else flat.push(x);
  for (const x of flat) {
    const b = (x.paras && x.paras.length ? m.blocks[x.paras[0]] : null) || first;
    if (!b || !b.p) continue;
    const kind = x.kind === 'warn' ? 'تنبيه' : x.kind === 'suggest' ? 'اقتراح' : 'مخالفة';
    const extra = x.paras && x.paras.length > 1 ? ' (ونفس الشي في ' + (x.paras.length - 1) + ' فقرة ثانية)' : '';
    const srcTxt = x.src && x.src.page ? ' المصدر: ' + (x.src.mine ? 'دليلك' : 'دليل الجامعة') + ' ص ' + x.src.page + '.' : '';
    const text = kind + ' · ' + x.title + ': ' + x.found + '. المطلوب: ' + x.expected + extra + '.' + srcTxt;
    const c = mk(cdoc, 'comment', { id, author: 'أدوات', initials: 'أ', date });
    const cp = mk(cdoc, 'p'); const cpp = mk(cdoc, 'pPr'); cpp.appendChild(mk(cdoc, 'bidi')); cp.appendChild(cpp);
    const cr = mk(cdoc, 'r'); const crp = mk(cdoc, 'rPr'); crp.appendChild(mk(cdoc, 'rtl')); cr.appendChild(crp);
    const t = mk(cdoc, 't'); t.setAttribute('xml:space', 'preserve'); t.textContent = text; cr.appendChild(t); cp.appendChild(cr); c.appendChild(cp);
    cdoc.documentElement.appendChild(c);
    // في الفقرة: بداية التعليق ونهايته والإشارة له
    const p = b.el, doc = p.ownerDocument;
    const st = mk(doc, 'commentRangeStart', { id }), en = mk(doc, 'commentRangeEnd', { id });
    const pp = kid(p, 'pPr');
    p.insertBefore(st, pp ? pp.nextSibling : p.firstChild);
    p.appendChild(en);
    const rr = mk(doc, 'r'); rr.appendChild(mk(doc, 'commentReference', { id })); p.appendChild(rr);
    id++; n++;
  }
  return n;
}

// ---------- عرض الجداول والصور ----------
const WPD = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const EMU_TW = 635;
// عرض النص لكل عنصر في الملف (حسب القسم اللي هو فيه)
function textWidths(m) {
  const secW = sp => {
    const g = kid(sp, 'pgSz'), mr = kid(sp, 'pgMar'); if (!g || !mr) return null;
    let w = (+att(g, 'w') || 11906) - (+att(mr, 'left') || 0) - (+att(mr, 'right') || 0) - (+att(mr, 'gutter') || 0);
    const cols = kid(sp, 'cols'), n = cols ? +att(cols, 'num') || 1 : 1;
    if (n > 1) w = (w - (+att(cols, 'space') || 720) * (n - 1)) / n;
    return w;
  };
  const out = new Map(); let pend = [];
  for (let n = m.body.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1 || isW(n, 'sectPr')) continue;
    pend.push(n);
    const sp = isW(n, 'p') ? kid(kid(n, 'pPr'), 'sectPr') : null;
    if (sp) { const w = secW(sp); for (const e of pend) out.set(e, w); pend = []; }
  }
  const w = secW(kid(m.body, 'sectPr')); for (const e of pend) out.set(e, w);
  return out;
}
const tblWidth = (t, avail) => {
  const grid = kids(kid(t, 'tblGrid'), 'gridCol').reduce((s, g) => s + (+att(g, 'w') || 0), 0);
  const pr = kid(t, 'tblPr'), tw = kid(pr, 'tblW'), ind = kid(pr, 'tblInd');
  let w = grid;
  if (tw && att(tw, 'type') === 'dxa') w = Math.max(w, +att(tw, 'w') || 0);
  if (tw && att(tw, 'type') === 'pct') { const v = att(tw, 'w') || ''; const pct = /%$/.test(v) ? parseFloat(v) / 100 : (+v || 0) / 5000; w = Math.max(grid, pct * avail); }
  const iv = ind && att(ind, 'type') !== 'pct' ? +att(ind, 'w') || 0 : 0;
  return w + Math.max(0, iv);
};
const drawings = el => Array.from(el.getElementsByTagNameNS(WPD, 'extent'));
// اللي أعرض من النص: نرجع قائمة {kind, el, width, avail}
function wideItems(m) {
  const tw = textWidths(m), out = [];
  for (const [el, avail] of tw) {
    if (!avail) continue;
    const tbls = isW(el, 'tbl') ? [el] : [];
    for (const t of tbls) { const w = tblWidth(t, avail); if (w > avail + 30) out.push({ kind: 'tbl', el: t, width: w, avail }); }
    for (const ex of drawings(el)) {
      let lim = avail;
      for (let a = ex.parentNode; a && a !== el.parentNode; a = a.parentNode) if (isW(a, 'tc')) { const w = kid(kid(a, 'tcPr'), 'tcW'); if (w && att(w, 'type') === 'dxa' && +att(w, 'w')) lim = Math.min(lim, +att(w, 'w') - 216); break; }
      const cx = +ex.getAttribute('cx') / EMU_TW;
      if (cx > lim + 30) out.push({ kind: 'img', el: ex, width: cx, avail: lim });
    }
  }
  return out;
}
// نصغّر الجداول أول (عشان الصور اللي داخلها تاخذ عرض الخلية الجديد)، وبعدها الصور، ونحافظ على النسب
function fitWide(m) {
  let nt = 0, ni = 0;
  for (const x of wideItems(m).filter(x => x.kind === 'tbl')) {
    const f = x.avail / x.width;
    const sc = (e, a = 'w') => { const v = +att(e, a); if (v) setAtt(e, a, Math.max(1, Math.round(v * f))); };
    for (const g of all(x.el, 'gridCol')) sc(g);
    for (const n of ['tcW', 'tblW', 'tblInd']) for (const e of all(x.el, n)) if (att(e, 'type') === 'dxa' || (n === 'tblInd' && !att(e, 'type'))) sc(e);
    nt++;
  }
  for (const x of wideItems(m).filter(x => x.kind === 'img')) {
    const f = x.avail / x.width, ex = x.el;
    const cx = +ex.getAttribute('cx'), cy = +ex.getAttribute('cy');
    ex.setAttribute('cx', String(Math.round(cx * f))); ex.setAttribute('cy', String(Math.round(cy * f)));
    // نفس المقاس داخل الصورة نفسها
    const host = ex.parentNode;
    for (const e of Array.from(host.getElementsByTagNameNS(A, 'ext'))) { if (e.parentNode && e.parentNode.localName === 'xfrm' && +e.getAttribute('cx') === cx) { e.setAttribute('cx', String(Math.round(cx * f))); e.setAttribute('cy', String(Math.round(+e.getAttribute('cy') * f))); } }
    ni++;
  }
  return { nt, ni };
}

// ---------- إعادة الفحص: نقارن فحص النسخة الجديدة بالفحص السابق ----------
// ملخص صغير للفحص: نوع كل ملاحظة ومفاتيح فقراتها (بصمة النص، مو النص نفسه)
export function summary(m, report) {
  // نجمع ملاحظات نفس القاعدة ونفس العنوان في وحدة، ونقارن فقراتها فقرة فقرة
  const by = new Map();
  for (const x of report.issues) {
    const id = x.rule + '|' + x.title;
    const o = by.get(id) || { id, title: x.title, where: x.where || '', kind: x.kind, keys: [] };
    for (const i of x.paras || []) { const k = m.blocks[i] && m.blocks[i].key; if (k && !o.keys.includes(k)) o.keys.push(k); }
    if (!by.has(id)) by.set(id, o); else o.where = '';
  }
  return [...by.values()];
}
export function compare(prev, cur) {
  const P = new Map(prev.map(x => [x.id, x])), C = new Map(cur.map(x => [x.id, x]));
  const fixed = prev.filter(x => !C.has(x.id)), added = cur.filter(x => !P.has(x.id)), left = [];
  for (const x of cur) {
    const o = P.get(x.id); if (!o) continue;
    const both = x.keys.filter(k => o.keys.includes(k)).length, nw = x.keys.length - both;
    // كل فقراتها جديدة: القديمة انصلحت وهذي غلطة جديدة
    if (o.keys.length && x.keys.length && !both) { fixed.push(o); added.push(x); continue; }
    let note = '';
    if (o.keys.length && x.keys.length && both < o.keys.length) note = 'كانت في ' + o.keys.length + ' فقرة وباقي منها ' + both;
    if (nw) note += (note ? '، و' : '') + 'زادت في ' + nw + ' فقرة جديدة';
    left.push(Object.assign({}, x, { note }));
  }
  return { fixed, left, added };
}

// نسخة من الملف الأصلي فيها الأغلاط كتعليقات (بدون تصليح)
export async function commented(m, rules, opts = {}) {
  const r = analyze(m, rules, opts);
  const n = annotate(m, r.issues, rules);
  return { bytes: await save(m), count: n, report: r };
}

async function save(m) {
  const ser = new m.env.XMLSerializer();
  for (const path in m.files) m.zip.file(path, ser.serializeToString(m.files[path]), { createFolders: false });
  for (const p of Object.keys(m.zip.files)) if (m.zip.files[p].dir) delete m.zip.files[p];
  return await m.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
