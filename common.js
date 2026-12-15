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

// زر «حسابي» ومزامنة الإعدادات (Firebase ينحمّل بس للي سجّل دخول)
import('./acct.js?v=3').catch(() => {});

// الحروف المركبة في الخط العربي (مثل "ين" و"بي" و"لا" في ملفات LibreOffice وغيرها) ينكتب كل واحد منها
// كحرف واحد بأكثر من حرف. pdf.js يقلب الكلام العربي لأنه مرسوم من اليسار، فتنقلب حروف المركب معه
// ("بين" تطلع "بني"). نقلب حروف المركب العربي مقدماً، فترجع صح بعد القلب.
// وبعض الخطوط (مثل أميري) فيها فراغ صغير بين حرفين داخل الكلمة ("الر ياض")، و pdf.js يحسبه مسافة.
// في الكلام العربي نطلب فراغ أكبر شوي قبل ما نعتبره مسافة بين كلمتين.
export function fixLigatures(w) {
  return w.replace('function addFakeSpaces(e,t,a){if(a*f.spaceInFlowMin<=e&&e<=a*f.spaceInFlowMax){',
    'function addFakeSpaces(e,t,a){if(a*f.spaceInFlowMin<=e&&e<a*f.spaceInFlowMin*2&&/[\\u0600-\\u06FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF]$/.test(f.str[f.str.length-1]||""))return!1;if(a*f.spaceInFlowMin<=e&&e<=a*f.spaceInFlowMax){').replace('const d=s.unicode;saveLastChar(d)&&u.str.push(" ");u.str.push(d);',
    'const d=s.unicode;saveLastChar(d)&&u.str.push(" ");u.str.push(d.length>1&&/^[\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF]+$/.test(d)?[...d].reverse().join(""):d);');
}

// ترتيب نص صفحة PDF حسب مكان كل قطعة: الأسطر من فوق لتحت، والسطر العربي من اليمين لليسار
// (ملفات كروم تكتب كل حرف لحاله، و LibreOffice يكتب الفواصل والنقاط قطع منفصلة فوق السطر)
const RTL_ = /[֐-ࣿיִ-﷿ﹰ-﻿]/, LTR_ = /[A-Za-z0-9]/;
export function pdfLayout(items) { return pdfLines(items).map(l => l.text).join('\n'); }

// نفس الترتيب، بس كل سطر مع مكانه وحجم خطه (لتحويل PDF إلى Word)
// اتجاه الصفحة كلها: أكثر حروفها عربي ولا إنجليزي (نستخدمه للسطر اللي فيه الاثنين)
export function pdfDir(items) { const t = items.map(i => i.str || '').join(''); return (t.match(new RegExp(RTL_.source, 'g')) || []).length >= (t.match(/[A-Za-z]/g) || []).length; }
export function pdfLines(items, dirHint) {
  const pageRtl = dirHint === undefined ? pdfDir(items) : !!dirHint;
  const its = items.filter(i => i.str)
    .map(i => ({ s: i.str.replace(/[\u0000-\u0008\u000B-\u001F]/g, ''), x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || Math.abs(i.height) || 10, f: i.fontName }))
    // نشيل الرموز الفاضية، والمسافات اللي ما لها عرض (بقايا من بعض البرامج تخربط الترتيب)
    .filter(i => i.s !== '' && !(/^\s+$/.test(i.s) && i.w < i.h * 0.1));
  its.sort((a, b) => b.y - a.y);
  const lines = [];
  for (const it of its) { const L = lines.find(l => Math.abs(l.y - it.y) < Math.min(l.h, it.h) * 0.5); if (L) L.items.push(it); else lines.push({ y: it.y, h: it.h, items: [it] }); }
  lines.sort((a, b) => b.y - a.y);
  let prevRtl = false;
  return lines.map(l => {
    const info = t => { const vis = l.items.filter(i => /\S/.test(i.s)), fc = {}; for (const i of vis) fc[i.f] = (fc[i.f] || 0) + i.s.length;
      return { text: t, y: l.y, size: Math.max(...vis.map(i => i.h), 1), x0: Math.min(...vis.map(i => i.x)), x1: Math.max(...vis.map(i => i.x + i.w)), rtl, font: Object.keys(fc).sort((a, b) => fc[b] - fc[a])[0] }; };
    // سطر فيه عربي وإنجليزي مع بعض: اتجاهه اتجاه الصفحة (قبل كان يعدّ الحروف، فـ«رقم 2026 من Apple Inc» ينقلب)
    const txt = l.items.map(i => i.s).join(''), hasAr = RTL_.test(txt), hasLat = /[A-Za-z]/.test(txt), rtl = hasAr && hasLat ? pageRtl : hasAr ? true : hasLat ? false : pageRtl;
    let list = l.items;
    if (rtl) {
      // فاصلة أو نقطة مرسومة داخل قطعة عربية طويلة: نرجعها لآخر الكلمة اللي قبلها
      const punct = list.filter(p => /^[\s،؛؟.,:;!?]+$/.test(p.s) && /\S/.test(p.s));
      for (const p of punct) {
        const c = p.x + p.w / 2, host = list.find(q => q !== p && RTL_.test(q.s) && q.s.length > 3 && q.x + 1 < c && c < q.x + q.w - 1);
        if (!host) continue;
        const want = Math.round((host.x + host.w - c) / host.w * host.s.length);
        let best = -1;
        for (let k = 0; k < host.s.length; k++) if (host.s[k] === ' ' && (best < 0 || Math.abs(k - want) < Math.abs(best - want))) best = k;
        if (best < 0) continue;
        host.s = host.s.slice(0, best) + p.s.trim() + host.s.slice(best);
        list = list.filter(q => q !== p);
      }
    }
    // ترتيب القطع: العربي من اليمين (القطع بدون عرض نحسب مكانها بنص حرف)، والإنجليزي من اليسار
    const thin = p => p.w <= p.h * 0.1;
    const key = p => {
      if (!thin(p)) return p.x + p.w;
      // حرف بدون عرض (مثل "لاً" في ملفات كروم) فوق مسافة: مكانه قبل المسافة
      const sp = rtl && list.find(q => q !== p && /^\s+$/.test(q.s) && q.x <= p.x && p.x <= q.x + q.w);
      return sp ? sp.x + sp.w + 0.01 : p.x + p.h * 0.5;
    };
    const its2 = list.slice().sort((a, b) => rtl ? (key(b) - key(a)) || (b.w - a.w) : a.x - b.x);
    // نضيف مسافة إذا فيه فراغ واضح بين قطعتين
    const parts = []; let prev = null;
    for (const it of its2) {
      // بين عربي وإنجليزي/أرقام: أي فراغ صغير يعتبر مسافة (بعض الخطوط مسافتها ضيقة فكانت تضيع: «أرقام12345»)
      const cross = prev && (RTL_.test(prev.s) !== RTL_.test(it.s)) && /\S/.test(prev.s) && /\S/.test(it.s);
      if (prev) { const gap = rtl ? prev.x - key(it) : it.x - (prev.x + prev.w); if (gap > it.h * (cross ? 0.08 : 0.2) && !/\s$/.test(prev.s) && !/^\s/.test(it.s) && !/^[.,،:;!?؟]+$/.test(it.s)) parts.push({ s: ' ', sp: 1 }); }
      parts.push(it); prev = it;
    }
    // نقطة آخر الجملة العربية اللي تنتهي بإنجليزي تنرسم يسار الإنجليزي (".Microsoft Word")، نرجعها لآخره
    const endDot = t => t.replace(/(^|\s)([.,،:;!?؟]+)([A-Za-z0-9][^\u0600-\u06FF\n]*?)\s*$/, '$1$3$2');
    if (!rtl) { const t = parts.map(p => p.s).join(''), was = prevRtl; prevRtl = false; return info(was ? endDot(t) : t); }
    prevRtl = true;
    // في السطر العربي: كل مجموعة إنجليزي/أرقام متتالية ترجع لترتيبها من اليسار لليمين
    const out = []; let run = [];
    const flush = () => { while (run.length && run[run.length - 1].sp) run.pop(); if (run.length) out.push(...run.reverse()); run = []; };
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k];
      if (LTR_.test(p.s) && !RTL_.test(p.s)) run.push(p);
      else if (p.sp && run.length) run.push(p);
      else { const tail = []; while (run.length && run[run.length - 1].sp) tail.push(run.pop()); flush(); out.push(...tail, p); }
    }
    flush();
    // ما فيه مسافة قبل النقطة والفاصلة في آخر الكلمة
    return info(endDot(out.map(p => p.s).join('').replace(/\s+([.,،:;!?؟]+)(?=\s|$)/g, '$1')));
  });
}

// أمان: ملف PDF مصمم بخبث ممكن يشغّل كود عن طريق الخطوط (ثغرة CVE-2024-4367).
// نقفلها لكل الملفات: ما نسمح لـ pdf.js يشغّل أي كود من داخل الملف
// (كائن المكتبة للقراءة فقط، فنرجع نسخة فوقه بدالة فتح مقفولة)
let safeLib = null;
export function safePdf(lib) {
  if (safeLib && Object.getPrototypeOf(safeLib) === lib) return safeLib;
  const open = lib.getDocument.bind(lib);
  safeLib = Object.create(lib, { getDocument: { value: src => open(Object.assign(src && typeof src === 'object' && !(src instanceof Uint8Array) && !(src instanceof ArrayBuffer) ? { ...src } : { data: src }, { isEvalSupported: false })) } });
  return safeLib;
}

// pdf.js لعرض صفحات PDF وقراءة نصها (يتحمل وقت الحاجة بس)
export function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(safePdf(window.pdfjsLib));
  // المكتبة من الموقع نفسه (مو من موقع خارجي)
  const base = new URL('assets/lib/pdfjs/', import.meta.url).href;
  return new Promise((ok, bad) => {
    const sc = document.createElement('script'); sc.src = base + 'pdf.min.js'; sc.onload = ok; sc.onerror = bad; document.head.append(sc);
  }).then(async () => {
    const w = fixLigatures(await (await fetch(base + 'pdf.worker.min.js')).text());
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w], { type: 'text/javascript' }));
    return safePdf(window.pdfjsLib);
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
  return /\/Encrypt(?![A-Za-z0-9])/.test(part(Math.max(0, n - 65536), n)) || /\/Encrypt(?![A-Za-z0-9])/.test(part(0, Math.min(n, 65536))); };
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
    const pw = window.prompt(i ? 'كلمة المرور غلط. اكتبها مرة ثانية:' : 'الملف "' + file.name + '" محمي بكلمة مرور. اكتبها عشان نفتحه:');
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
  c.ow = bmp.width; c.oh = bmp.height;   // المقاس الأصلي، عشان الأداة تقول إذا صغّرت الصورة
  return c;
}
export const toBlob = (c, type = 'image/jpeg', q = 0.9) => new Promise(r => c.toBlob(r, type, q));
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
