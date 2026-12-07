// تحويل PDF إلى Word (docx) داخل الجهاز:
// النص ينقرأ من الملف ويترتب حسب مكانه في الصفحة، ويتجمع في فقرات بنفس الحجم والسماكة والمحاذاة.
// الصفحة اللي هي صورة (سكان) تنقرأ بالذكاء الاصطناعي، وإذا ما انقرأت تنحط كصورة عشان ما يضيع منها شي.
import { pdfLines } from '../common.js?v=71';

const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
// أشكال الحروف المرسومة (ﺗﻢ) ترجع حروف عادية (تم) عشان Word يقدر يبحث فيها ويشكّلها صح
const plain = t => t.replace(/[\uFB50-\uFDFF\uFE70-\uFEFF]+/g, m => m.normalize('NFKC'));
const tw = pt => Math.round(pt * 20);   // نقطة → twip
const hs = pt => Math.max(2, Math.round(pt * 2));   // نقطة → نص نقطة (حجم الخط في Word)

// اسم الخط في الملف (مثل ABCDEF+TimesNewRomanPS-BoldMT) → اسم الخط في Word
const KNOWN = { arialmt: 'Arial', arial: 'Arial', timesnewroman: 'Times New Roman', timesnewromanps: 'Times New Roman', traditionalarabic: 'Traditional Arabic',
  simplifiedarabic: 'Simplified Arabic', sakkalmajalla: 'Sakkal Majalla', arabictypesetting: 'Arabic Typesetting', couriernew: 'Courier New', adobearabic: 'Adobe Arabic',
  dejavusans: 'DejaVu Sans', notonaskharabic: 'Noto Naskh Arabic', notosansarabic: 'Noto Sans Arabic', segoeui: 'Segoe UI', calibri: 'Calibri', tahoma: 'Tahoma' };
export function family(name) {
  let n = String(name || '').replace(/^[A-Z]{6}\+/, '').replace(/[-,_](bold|italic|regular|oblique|medium|light|black|heavy|semibold|demibold|book|roman)[a-z]*$/i, '')
    .replace(/(bold|italic)+$/i, '').replace(/(MT|PS|PSMT)$/, '').trim();
  if (!n || /^(g_|f\d|T\d|Type3|\d)/i.test(n)) return '';
  return KNOWN[n.toLowerCase()] || n;
}

// السطر يتقسم لقطع عربي وغير عربي، عشان Word يعرض الاتجاه صح
function runs(text, size, bold, font) {
  const out = [], parts = text.match(/[A-Za-z0-9][A-Za-z0-9 .,:;'"()\/\-_%@&+#=*]*[A-Za-z0-9)%]|[A-Za-z0-9]|[^A-Za-z0-9]+/g) || [];
  for (const p of parts) {
    const rtl = !/[A-Za-z0-9]/.test(p[0]);
    const f = font ? esc(font) : '';
    out.push('<w:r><w:rPr>' + (f ? `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>` : '') + (bold ? '<w:b/><w:bCs/>' : '') + `<w:sz w:val="${hs(size)}"/><w:szCs w:val="${hs(size)}"/>` + (rtl ? '<w:rtl/>' : '') +
      `</w:rPr><w:t xml:space="preserve">${esc(p)}</w:t></w:r>`);
  }
  return out.join('');
}

function para(p) {
  // الترتيب هنا مهم: Word يرفض الملف لو عناصر الفقرة بغير ترتيبها الرسمي
  const pPr = (p.pageBreak ? '<w:pageBreakBefore/>' : '') + (p.rtl ? '<w:bidi/>' : '') +
    `<w:spacing w:before="${tw(p.before || 0)}" w:after="0" w:line="${Math.round(240 * (p.lh || 1.15))}" w:lineRule="auto"/>` +
    (p.center ? '<w:jc w:val="center"/>' : '');
  return `<w:p><w:pPr>${pPr}<w:rPr>${p.rtl ? '<w:rtl/>' : ''}</w:rPr></w:pPr>${runs(p.text, p.size, p.bold, p.font)}</w:p>`;
}

// الأسطر → فقرات: نكمل الفقرة إذا السطر اللي قبله ملي (التفاف) وبنفس الحجم وقريب منه
function paragraphs(lines, pw, fontOf) {
  if (!lines.length) return [];
  const body = lines.map(l => l.size).sort((a, b) => a - b)[Math.floor(lines.length / 2)];
  const L = Math.min(...lines.map(l => l.x0)), R = Math.max(...lines.map(l => l.x1)), colW = Math.max(1, R - L);
  const out = [];
  let cur = null, prev = null;
  for (const l0 of lines) {
    const l = { ...l0, text: plain(l0.text) };
    const w = l.x1 - l.x0, left = l.x0 - L, right = R - l.x1;
    const center = w < colW * 0.8 && Math.abs(left - right) < colW * 0.06 && left > colW * 0.08;
    const fi = fontOf(l.font), bold = fi.bold, size = Math.round(l.size * 2) / 2;
    const gap = prev ? prev.y - l.y : 0;
    // سطر إنجليزي بس (بدون عربي) يكمل فقرة عربية لو التفّ لها
    const sameDir = cur && (cur.rtl === l.rtl || (cur.rtl && !AR.test(l.text)));
    const cont = cur && prev && !center && !cur.center && sameDir && Math.abs(size - cur.size) <= cur.size * 0.15 && bold === cur.bold &&
      gap > 0 && gap < prev.size * 1.75 && (prev.x1 - prev.x0) > colW * 0.82;
    if (cont) cur.text += ' ' + l.text.trim();
    else {
      const before = prev ? Math.max(0, gap - prev.size * 1.25) : 0;
      cur = { text: l.text.trim(), size, bold: bold || size >= body * 1.3, rtl: l.rtl, center, before: Math.min(before, 36), lh: 1.15, font: fi.family };
      out.push(cur);
    }
    prev = l;
  }
  return out.filter(p => p.text);
}

function docxXml(blocks, page, margins) {
  const body = blocks.join('');
  const sect = `<w:sectPr><w:pgSz w:w="${tw(page.w)}" w:h="${tw(page.h)}"${page.w > page.h ? ' w:orient="landscape"' : ''}/>` +
    `<w:pgMar w:top="${tw(margins.t)}" w:right="${tw(margins.r)}" w:bottom="${tw(margins.b)}" w:left="${tw(margins.l)}" w:header="708" w:footer="708" w:gutter="0"/><w:bidi/></w:sectPr>`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' + `<w:body>${body}${sect}</w:body></w:document>`;
}

const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';

function image(rid, idx, wPt, hPt) {
  const cx = Math.round(wPt * 12700), cy = Math.round(hPt * 12700);
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${idx}" name="صفحة ${idx}"/>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${idx}" name="p${idx}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

// lib: pdf.js ، JSZip: مكتبة الضغط ، readImage(canvas) → نص أو null (القراءة بالذكاء الاصطناعي)
export async function pdfToDocx(lib, JSZip, data, { onProgress = () => {}, readImage = null } = {}) {
  const doc = await lib.getDocument({ isEvalSupported: false, data }).promise, n = doc.numPages;
  const blocks = [], media = [];
  let page0 = null, mins = { l: 1e9, r: 1e9, t: 1e9, b: 1e9 }, scanned = 0, imaged = 0;
  for (let i = 1; i <= n; i++) {
    onProgress(i, n);
    // النص نقراه باتجاه كتابته (حتى لو الصفحة معروضة مدوّرة)، والصفحة الصورة نرسمها مثل ما تنعرض
    const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 1, rotation: 0 }), shown = pg.getViewport({ scale: 1 });
    if (!page0) page0 = { w: vp.width, h: vp.height };
    const tc = await pg.getTextContent();
    const chars = tc.items.reduce((k, it) => k + (it.str || '').replace(/\s/g, '').length, 0);
    let paras = [];
    if (chars >= 15) {
      await pg.getOperatorList();   // عشان نعرف أسماء الخطوط (العريض)
      const names = {};
      const fontOf = f => { if (!(f in names)) { let nm = ''; try { nm = pg.commonObjs.has(f) ? (pg.commonObjs.get(f).name || '') : ''; } catch (e) {} names[f] = { bold: /bold|black|heavy|semibold|demi/i.test(nm), family: family(nm) }; } return names[f]; };
      // إحداثيات النص نسبةً لأسفل يسار الصفحة
      const [ox, oy] = [pg.view[0], pg.view[1]];
      const its = tc.items.map(it => ({ ...it, transform: [it.transform[0], it.transform[1], it.transform[2], it.transform[3], it.transform[4] - ox, it.transform[5] - oy] }));
      const lines = pdfLines(its).filter(l => l.text.trim());
      if (lines.length) {
        mins.l = Math.min(mins.l, Math.min(...lines.map(l => l.x0)));
        mins.r = Math.min(mins.r, vp.width - Math.max(...lines.map(l => l.x1)));
        mins.t = Math.min(mins.t, vp.height - lines[0].y - lines[0].size);
        mins.b = Math.min(mins.b, lines[lines.length - 1].y - lines[lines.length - 1].size * 0.3);
      }
      paras = paragraphs(lines, vp.width, fontOf);
    } else {
      // صفحة صورة: نرسمها ونقراها
      scanned++;
      const k = Math.min(2.5, 2000 / Math.max(shown.width, shown.height)), v2 = pg.getViewport({ scale: k });
      const c = document.createElement('canvas'); c.width = Math.round(v2.width); c.height = Math.round(v2.height);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: x, viewport: v2, intent: 'print' }).promise;
      const text = readImage ? await readImage(c) : null;
      if (text && text.trim()) {
        paras = plain(text).split(/\n+/).map(t => t.trim()).filter(Boolean).map(t => ({ text: t, size: 12, rtl: AR.test(t) || !/[A-Za-z]/.test(t), lh: 1.15, before: 4 }));
      } else {
        imaged++;
        const jpg = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
        media.push({ name: `p${i}.jpg`, data: jpg });
        const P = page0 || { w: vp.width, h: vp.height }, s = Math.min((P.w - 90) / shown.width, (P.h - 110) / shown.height);
        blocks.push((blocks.length ? '<w:p><w:pPr><w:pageBreakBefore/></w:pPr></w:p>' : '') + image(`rIdImg${media.length}`, media.length, shown.width * s, shown.height * s));
        continue;
      }
    }
    if (paras.length && blocks.length) paras[0].pageBreak = true;
    blocks.push(paras.map(para).join(''));
    pg.cleanup();
  }
  const m = k => Math.max(36, Math.min(108, isFinite(mins[k]) ? mins[k] - 4 : 72));
  const margins = { l: m('l'), r: m('r'), t: m('t'), b: m('b') };
  if (!blocks.length) blocks.push('<w:p/>');
  // بدون مجلدات فاضية داخل الملف (بعض الخدمات السحابية ما تفتح الملف لو فيه)
  const z0 = new JSZip(), z = { file: (n, d) => z0.file(n, d, { createFolders: false }) };
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    media.map((f, k) => `<Relationship Id="rIdImg${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${f.name}"/>`).join('') + '</Relationships>');
  z.file('word/styles.xml', STYLES);
  z.file('word/document.xml', docxXml(blocks, page0 || { w: 595, h: 842 }, margins));
  for (const f of media) z.file('word/media/' + f.name, f.data);
  const out = await z0.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { bytes: out, pages: n, scanned, imaged };
}
