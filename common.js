// أدوات مشتركة لكل صفحات الموقع
export const $ = id => document.getElementById(id);

export function say(el, text, warn = false) {
  el.className = 'msg' + (warn ? ' w' : '');
  el.textContent = text;
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

export async function copy(text, msgEl) {
  if (!text) return;
  try { await navigator.clipboard.writeText(text); say(msgEl, 'انسخ ✓'); }
  catch (e) { say(msgEl, 'ما قدرت أنسخ تلقائياً. حدّد النص وانسخه.', true); }
}

export const kb = n => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)).toLocaleString('ar') + ' ك.ب' : (n / 1024 / 1024).toFixed(1) + ' م.ب');

if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('sw.js', import.meta.url)).catch(() => {});

// الحروف المركبة في الخط العربي (مثل "ين" و"بي" و"لا" في ملفات LibreOffice وغيرها) ينكتب كل واحد منها
// كحرف واحد بأكثر من حرف. pdf.js يقلب الكلام العربي لأنه مرسوم من اليسار، فتنقلب حروف المركب معه
// ("بين" تطلع "بني"). نقلب حروف المركب العربي مقدماً، فترجع صح بعد القلب.
export function fixLigatures(w) {
  return w.replace('const d=s.unicode;saveLastChar(d)&&u.str.push(" ");u.str.push(d);',
    'const d=s.unicode;saveLastChar(d)&&u.str.push(" ");u.str.push(d.length>1&&/^[\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF]+$/.test(d)?[...d].reverse().join(""):d);');
}

// pdf.js لعرض صفحات PDF وقراءة نصها (يتحمل وقت الحاجة بس)
export function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  return new Promise((ok, bad) => {
    const sc = document.createElement('script'); sc.src = base + 'pdf.min.js'; sc.onload = ok; sc.onerror = bad; document.head.append(sc);
  }).then(async () => {
    const w = fixLigatures(await (await fetch(base + 'pdf.worker.min.js')).text());
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w], { type: 'text/javascript' }));
    return window.pdfjsLib;
  });
}

// ملفات PDF المقفولة: كشوف البنوك والملفات الحكومية تنفتح بدون كلمة مرور بس مقفولة للتعديل،
// وبعضها يحتاج كلمة مرور للفتح. نفكها داخل الجهاز بـ QPDF ونرجع نسخة عادية.
let qpdfP = null;
function loadQpdf() {
  if (qpdfP) return qpdfP;
  const base = new URL('assets/qpdf/', import.meta.url).href;
  qpdfP = new Promise((ok, bad) => { const sc = document.createElement('script'); sc.src = base + 'qpdf.js'; sc.onload = ok; sc.onerror = bad; document.head.append(sc); })
    .then(() => window.Module).catch(e => { qpdfP = null; throw e; });
  return qpdfP;
}
export const isEncrypted = u => { const n = u.length, part = (a, b) => { let s = ''; for (let i = a; i < b; i++) s += String.fromCharCode(u[i]); return s; };
  // القاموس /Encrypt يكون في ذيل الملف أو في xref stream؛ ندور بآخر 64KB وبأوله لملفات linearized
  return /\/Encrypt\s/.test(part(Math.max(0, n - 65536), n)) || /\/Encrypt\s/.test(part(0, Math.min(n, 65536))); };
async function qpdfCall(bytes, args, more = []) {
  const create = await loadQpdf(), base = new URL('assets/qpdf/', import.meta.url).href;
  const q = await create({ locateFile: () => base + 'qpdf.wasm', noInitialRun: true, print: () => {}, printErr: () => {} });
  q.FS.writeFile('/in.pdf', bytes); more.forEach((b, i) => q.FS.writeFile('/f' + i + '.pdf', b));
  let code; try { code = q.callMain(args); } catch (e) { code = e && e.status != null ? e.status : 2; }
  let out = null; try { out = q.FS.readFile('/out.pdf'); } catch (e) {}
  return { code, out };
}
async function qpdfRun(bytes, pw) {
  const r = await qpdfCall(bytes, ['--decrypt', '--password=' + pw, '/in.pdf', '/out.pdf']);
  return (r.code === 0 || r.code === 3) && r.out ? r.out : null;
}
// فك الحماية بكلمة مرور معروفة (فاضية = مقفول للتعديل بس). يرجع null إذا كلمة المرور غلط
export const unlockPdf = (u, pw = '') => qpdfRun(u, pw);
// حماية بكلمة مرور فتح (AES-256). يرجع الملف الجديد
export async function protectPdf(u, pw) {
  const r = await qpdfCall(u, ['--encrypt', pw, pw, '256', '--', '/in.pdf', '/out.pdf']);
  if ((r.code === 0 || r.code === 3) && r.out) return r.out;
  throw new Error('protect');
}
// دمج أو اختيار صفحات مع الإبقاء على الروابط ونماذج التعبئة والفهرس (pdf-lib يضيعها).
// parts: [{ bytes, pages: '1-z' أو '3,1,5' }] ، الأول هو الأساس. يرجع null إذا ما نفع وترجع الأداة لـ pdf-lib
export async function qpdfPages(parts) {
  try {
    const args = ['/in.pdf', '--pages', '.', parts[0].pages || '1-z'];
    parts.slice(1).forEach((p, i) => args.push('/f' + i + '.pdf', p.pages || '1-z'));
    args.push('--', '/out.pdf');
    const r = await qpdfCall(parts[0].bytes, args, parts.slice(1).map(p => p.bytes));
    return (r.code === 0 || r.code === 3) && r.out ? r.out : null;
  } catch (e) { return null; }
}
export async function pdfBytes(file, msgEl) {
  const u = new Uint8Array(await file.arrayBuffer());
  if (!isEncrypted(u)) return u;
  if (msgEl) say(msgEl, 'الملف مقفول للتعديل، جاري فتحه…');
  // أول محاولة بدون كلمة مرور (أغلب كشوف البنوك كذا)، وإذا ما نفع نطلبها
  let out = await qpdfRun(u, '');
  for (let i = 0; !out && i < 3; i++) {
    const pw = window.prompt(i ? 'كلمة المرور غلط. اكتبها مرة ثانية:' : 'الملف "' + file.name + '" محمي بكلمة مرور. اكتبها عشان نفتحه (ما تطلع من جهازك):');
    if (pw === null) break;
    out = await qpdfRun(u, pw);
  }
  if (msgEl) say(msgEl, '');
  if (!out) { const e = new Error('locked'); e.locked = true; throw e; }
  return out;
}

// يفتح صورة (مع اتجاه الكاميرا الصحيح) ويرجعها canvas بأقصى مقاس
export async function readImg(file, max = 2400) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}
export const toBlob = (c, type = 'image/jpeg', q = 0.9) => new Promise(r => c.toBlob(r, type, q));
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
