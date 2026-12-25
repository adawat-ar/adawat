// دليل الجامعة اللي يرفعه الطالب: نطلّع نصه (PDF أو Word)، ونرسل الصفحات اللي فيها قواعد التنسيق للنموذج،
// وبعدها نحوّل القواعد اللي أكدها الطالب لنفس شكل ملفات القواعد الجاهزة
const KEY = /هامش|هوامش|الخط|خط |بنط|حجم|تباعد|مسافة|سم|ترقيم|رقم الصفحة|مستخلص|ملخص|عناوين|العنوان|المراجع|ورق|A4|Times|Arabic|Majalla|Simplified|margin|font|spacing|size|bold/gi;

export async function guideText(bytes, env) {
  const u8 = new Uint8Array(bytes);
  if (u8[0] === 0x25 && u8[1] === 0x50) return pdfPages(u8, env);
  if (u8[0] === 0x50 && u8[1] === 0x4B) return docxPages(u8, env);
  throw Object.assign(new Error('type'), { code: 'guidetype' });
}
async function pdfPages(u8, env) {
  const pdfjs = await env.loadPdfJs();
  const d = await pdfjs.getDocument({ data: u8 }).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(d.numPages, 300); n++) {
    const pg = await d.getPage(n), tc = await pg.getTextContent();
    let text = '', lastY = null;
    for (const it of tc.items) { const y = it.transform ? Math.round(it.transform[5]) : 0; if (lastY !== null && Math.abs(y - lastY) > 2) text += '\n'; else if (text && !text.endsWith(' ')) text += ' '; text += it.str; lastY = y; }
    pages.push({ n, text: text.replace(/[ \t]+/g, ' ').trim() });
  }
  return pages;
}
async function docxPages(u8, env) {
  const zip = await env.JSZip.loadAsync(u8);
  const f = zip.file('word/document.xml'); if (!f) throw Object.assign(new Error('type'), { code: 'guidetype' });
  const doc = new env.DOMParser().parseFromString(await f.async('string'), 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const pages = [{ n: 1, text: '' }];
  for (const p of Array.from(doc.getElementsByTagNameNS(W, 'p'))) {
    // Word يحفظ مكان آخر فاصل صفحة شافه، نستخدمه لترقيم الصفحات تقريباً
    const brk = p.getElementsByTagNameNS(W, 'lastRenderedPageBreak').length + Array.from(p.getElementsByTagNameNS(W, 'br')).filter(b => b.getAttributeNS(W, 'type') === 'page').length;
    for (let k = 0; k < brk; k++) pages.push({ n: pages.length + 1, text: '' });
    const t = Array.from(p.getElementsByTagNameNS(W, 't')).map(x => x.textContent).join('');
    if (t.trim()) pages[pages.length - 1].text += t + '\n';
  }
  return pages.filter(p => p.text.trim());
}
// الصفحات اللي فيها كلام عن التنسيق أول، بترتيبها في الدليل، لين الحد
export function pickText(pages, max = 58000) {
  const scored = pages.map(p => ({ p, s: (p.text.match(KEY) || []).length }));
  const keep = new Set();
  let len = 0;
  for (const x of scored.slice().sort((a, b) => b.s - a.s)) { if (!x.s) break; const add = x.p.text.length + 12; if (len + add > max) continue; keep.add(x.p.n); len += add; }
  return pages.filter(p => keep.has(p.n)).map(p => '[ص ' + p.n + ']\n' + p.text).join('\n\n');
}

// حقول جدول المراجعة
export const FIELDS = [
  { k: 'paper', label: 'مقاس الورق', kind: 'paper' },
  { k: 'margin_bind', label: 'هامش التجليد', kind: 'bind' },
  { k: 'margin_other', label: 'باقي الهوامش', kind: 'margins' },
  { k: 'page_number', label: 'مكان رقم الصفحة', kind: 'pos' },
  { k: 'body_ar', label: 'خط المتن العربي', kind: 'font' },
  { k: 'body_en', label: 'خط المتن الإنجليزي', kind: 'font' },
  { k: 'body_spacing', label: 'تباعد أسطر المتن', kind: 'num' },
  { k: 'h1_ar', label: 'عنوان الباب (عربي)', kind: 'fontb' },
  { k: 'h1_en', label: 'عنوان الباب (إنجليزي)', kind: 'fontb' },
  { k: 'h2_ar', label: 'العناوين الفرعية (عربي)', kind: 'fontb' },
  { k: 'h2_en', label: 'العناوين الفرعية (إنجليزي)', kind: 'fontb' },
  { k: 'thanks_ar', label: 'صفحة الشكر (عربي)', kind: 'font' },
  { k: 'thanks_en', label: 'صفحة الشكر (إنجليزي)', kind: 'font' },
  { k: 'abs_ar', label: 'المستخلص العربي', kind: 'font' },
  { k: 'abs_en', label: 'المستخلص الإنجليزي', kind: 'font' },
  { k: 'abs_spacing', label: 'تباعد أسطر المستخلص', kind: 'num' },
  { k: 'abstract_words', label: 'أقصى عدد كلمات للمستخلص', kind: 'int' },
  { k: 'refs_ar', label: 'المراجع العربية', kind: 'font' },
  { k: 'refs_en', label: 'المراجع الأجنبية', kind: 'font' },
  { k: 'chapter_new_page', label: 'كل باب يبدأ في صفحة جديدة', kind: 'bool' },
  { k: 'lists_new_page', label: 'كل قائمة في صفحة مستقلة', kind: 'bool' },
  { k: 'abstract_en_after_ar', label: 'المستخلص الإنجليزي بعد العربي', kind: 'bool' },
];

// نتأكد إن القاعدة اللي عدّلها الطالب منطقية قبل ما نعتمدها (يرجع سبب الرفض أو null)
export function checkRow(kind, r) {
  const n = v => v === undefined || v === '' || v === null ? null : +v;
  const inR = (v, a, b) => v != null && Number.isFinite(v) && v >= a && v <= b;
  if (kind === 'font' || kind === 'fontb') {
    if (!r.font || !String(r.font).trim()) return 'اكتب اسم الخط';
    if (n(r.size) != null && !inR(n(r.size), 6, 48)) return 'الحجم لازم يكون بين 6 و48';
  } else if (kind === 'bind') { if (!inR(n(r.value), 0.5, 8)) return 'الهامش لازم يكون بين 0.5 و8 سم'; }
  else if (kind === 'margins') {
    const vs = ['value', 'top', 'bottom', 'left', 'right'].map(k => n(r[k])).filter(v => v != null);
    if (!vs.length) return 'اكتب الهوامش';
    if (vs.some(v => !inR(v, 0.5, 8))) return 'الهوامش لازم تكون بين 0.5 و8 سم';
  } else if (kind === 'num') { if (!inR(n(r.value), 0.5, 3)) return 'التباعد لازم يكون بين 0.5 و3'; }
  else if (kind === 'int') { const v = n(r.value); if (!inR(v, 50, 3000) || !Number.isInteger(v)) return 'عدد الكلمات لازم يكون رقم صحيح بين 50 و3000'; }
  return null;
}

// القواعد اللي أكدها الطالب ← نفس شكل ملف القواعد الجاهز
export function toRules(ex, name) {
  const R = [], m = (r, extra) => Object.assign({ status: 'confirmed', page: r.page, note: r.quote ? '«' + r.quote + '»' : undefined }, extra);
  const font = (r, keys) => { const o = {}; if (r.font) o.font = r.font; if (r.size) o.size = +r.size; if (keys && typeof r.bold === 'boolean') o.bold = r.bold; return Object.keys(o).length ? o : null; };
  if (ex.paper) R.push(m(ex.paper, { id: 'paper', value: ex.paper.value === 'Letter' ? { w: 21.59, h: 27.94 } : { w: 21, h: 29.7 } }));
  if (ex.margin_bind && ex.margin_bind.value) { const r = ex.margin_bind; R.push(m(r, { id: 'margin_bind', value: +r.value, side: { ar: r.side_ar || 'right', en: r.side_en || 'left' }, acceptOther: !r.side_ar && !r.side_en })); }
  if (ex.margin_other) { const r = ex.margin_other, sides = {}; for (const k of ['top', 'bottom', 'left', 'right']) if (r[k]) sides[k] = +r[k]; R.push(m(r, { id: 'margin_other', value: r.value ? +r.value : undefined, sides: Object.keys(sides).length ? sides : undefined })); }
  if (ex.page_number) R.push(m(ex.page_number, { id: 'page_number', value: ex.page_number.value }));
  const pair = (id, title, roles, a, e, bold, extra) => { const ar = a && font(a, bold), en = e && font(e, bold); if (!ar && !en) return; R.push(m(a || e, Object.assign({ id, type: 'text', title, roles, byRegion: true }, ar ? { ar } : {}, en ? { en } : {}, extra || {}))); };
  pair('body_font', 'خط المتن', ['body'], ex.body_ar, ex.body_en);
  if (ex.body_spacing) R.push(m(ex.body_spacing, { id: 'body_spacing', type: 'spacing', title: 'تباعد أسطر المتن', roles: ['body'], line: +ex.body_spacing.value }));
  pair('h1_font', 'عنوان الباب', ['h1'], ex.h1_ar, ex.h1_en, true);
  pair('h2_font', 'العناوين الفرعية', ['h2'], ex.h2_ar, ex.h2_en, true);
  pair('thanks_font', 'صفحة الشكر والتقدير', ['thanks'], ex.thanks_ar, ex.thanks_en, false, { byRegion: false });
  if (ex.abs_ar && font(ex.abs_ar)) R.push(m(ex.abs_ar, { id: 'abs_ar_font', type: 'text', title: 'المستخلص العربي', roles: ['abs_ar'], paraLang: 'ar', ar: font(ex.abs_ar) }));
  if (ex.abs_en && font(ex.abs_en)) R.push(m(ex.abs_en, { id: 'abs_en_font', type: 'text', title: 'المستخلص الإنجليزي', roles: ['abs_en'], paraLang: 'en', en: font(ex.abs_en) }));
  if (ex.abs_spacing) R.push(m(ex.abs_spacing, { id: 'abs_spacing', type: 'spacing', title: 'تباعد أسطر المستخلص', roles: ['abs_ar', 'abs_en'], line: +ex.abs_spacing.value }));
  if (ex.abstract_words) R.push(m(ex.abstract_words, { id: 'abstract_words', value: +ex.abstract_words.value }));
  pair('refs_font', 'المراجع', ['ref'], ex.refs_ar, ex.refs_en, false, { byRegion: false });
  for (const k of ['chapter_new_page', 'lists_new_page', 'abstract_en_after_ar']) if (ex[k]) R.push(m(ex[k], { id: k }));
  return { id: 'custom', name: name || 'دليل جامعتك', scope: 'student', edition: 'الدليل اللي رفعته', source: '', rules: R };
}
