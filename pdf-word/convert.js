// تحويل PDF إلى Word (docx) داخل الجهاز:
// النص ينقرأ من الملف ويترتب حسب مكانه في الصفحة، ويتجمع في فقرات بنفس الحجم والسماكة والمحاذاة.
// الصفحة اللي هي صورة (سكان) تنقرأ بالذكاء الاصطناعي، وإذا ما انقرأت تنحط كصورة عشان ما يضيع منها شي.
import { pdfLines, pdfDir } from '../common.js?v=75';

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
function paragraphs(lines, pw, fontOf, all = lines) {
  if (!lines.length) return [];
  const body = all.map(l => l.size).sort((a, b) => a - b)[Math.floor(all.length / 2)];
  const L = Math.min(...all.map(l => l.x0)), R = Math.max(...all.map(l => l.x1)), colW = Math.max(1, R - L);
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

// ===== الجداول =====
// نقسم عناصر الصفحة لصفوف (نفس السطر)، وكل صف لقطع بينها فراغ كبير. صفين أو أكثر ورا بعض بنفس عدد القطع
// وأعمدتها فوق بعض = جدول، فيطلع جدول في Word بدل نص ملخبط الترتيب.
function rowsOf(items) {
  const its = items.filter(i => i.str && /\S/.test(i.str)).map(i => ({ it: i, x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || Math.abs(i.height) || 10 }));
  its.sort((a, b) => b.y - a.y);
  const rows = [];
  for (const it of its) { const r = rows.find(l => Math.abs(l.y - it.y) < Math.min(l.h, it.h) * 0.5); if (r) { r.items.push(it); r.h = Math.max(r.h, it.h); } else rows.push({ y: it.y, h: it.h, items: [it] }); }
  rows.sort((a, b) => b.y - a.y);
  for (const r of rows) {
    const v = r.items.slice().sort((a, b) => a.x - b.x), segs = [];
    for (const it of v) {
      const s = segs[segs.length - 1];
      if (s && it.x - s.x1 < Math.max(it.h, r.h) * 0.6) { s.items.push(it); s.x1 = Math.max(s.x1, it.x + it.w); }
      else segs.push({ x0: it.x, x1: it.x + it.w, items: [it] });
    }
    r.segs = segs;
  }
  // المسافات (القطع الفاضية) تروح للقطعة اللي فوقها
  for (const i of items) {
    if (!i.str || /\S/.test(i.str)) continue;
    const r = rows.find(l => Math.abs(l.y - i.transform[5]) < l.h * 0.5), x = i.transform[4] + (i.width || 0) / 2;
    const s = r && r.segs.find(s => x >= s.x0 - 1 && x <= s.x1 + 1);
    if (s) s.items.push({ it: i });
  }
  return rows;
}
function sameCols(a, b) {
  if (a.segs.length !== b.segs.length || a.segs.length < 2) return false;
  if (a.y - b.y > Math.max(a.h, b.h) * 3.2) return false;
  // كل خانة تقع بين جاراتها في الصف الثاني (العناوين في النص والقيم على جنب تعتبر نفس العمود)
  const between = (p, q) => p.segs.every((s, k) => (k === 0 || s.x0 > q.segs[k - 1].x1 - 2) && (k === p.segs.length - 1 || s.x1 < q.segs[k + 1].x0 + 2));
  return between(a, b) && between(b, a);
}
// الصفحة → قطع بالترتيب: {text: عناصر} أو {table: صفوف}
function chunks(items) {
  const rows = rowsOf(items), out = [];
  let i = 0;
  while (i < rows.length) {
    let j = i;
    while (j + 1 < rows.length && sameCols(rows[j], rows[j + 1])) j++;
    if (j > i) { out.push({ table: rows.slice(i, j + 1) }); i = j + 1; continue; }
    const last = out[out.length - 1];
    if (last && last.text) last.text.push(...rows[i].items.map(x => x.it)); else out.push({ text: rows[i].items.map(x => x.it) });
    i++;
  }
  // المسافات للنص العادي
  const inTable = new Set(out.filter(c => c.table).flatMap(c => c.table.flatMap(r => r.segs.flatMap(s => s.items.map(x => x.it)))));
  for (const c of out) if (c.text) {
    const ys = c.text.map(t => t.transform[5]), top = Math.max(...ys), bot = Math.min(...ys);
    c.text.push(...items.filter(t => t.str && !/\S/.test(t.str) && !inTable.has(t) && t.transform[5] <= top + 1 && t.transform[5] >= bot - 1));
  }
  return out;
}
// ===== الجداول اللي لها خطوط مرسومة (الأدق) =====
// نقرأ الخطوط والمستطيلات المرسومة في الصفحة، ومنها نطلع شبكة الصفوف والأعمدة. كذا الخانة اللي نصها نازل
// على أكثر من سطر تبقى خانة وحدة، وما تختلط الخانات ببعض.
function ruledTables(opl, OPS, ox, oy) {
  if (!opl || !OPS) return [];
  const H = [], V = [], st = []; let m = [1, 0, 0, 1, 0, 0];
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  const pt = (x, y) => [m[0] * x + m[2] * y + m[4] - ox, m[1] * x + m[3] * y + m[5] - oy];
  const seg = (a, b) => { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
    if (dy < 1.5 && dx > 4) H.push({ y: (a[1] + b[1]) / 2, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) });
    else if (dx < 1.5 && dy > 4) V.push({ x: (a[0] + b[0]) / 2, y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }); };
  const rect = (x, y, w, h) => { const p = [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)];
    const W = Math.abs(p[1][0] - p[0][0]) + Math.abs(p[1][1] - p[0][1]), Hh = Math.abs(p[3][1] - p[0][1]) + Math.abs(p[3][0] - p[0][0]);
    if (Hh <= 3 && W > 4) seg([p[0][0], p[0][1] + (p[3][1] - p[0][1]) / 2], [p[1][0], p[1][1] + (p[3][1] - p[0][1]) / 2]);
    else if (W <= 3 && Hh > 4) seg([p[0][0] + (p[1][0] - p[0][0]) / 2, p[0][1]], [p[0][0] + (p[1][0] - p[0][0]) / 2, p[3][1]]);
    else if (W > 4 && Hh > 4 && W < 2000) { seg(p[0], p[1]); seg(p[1], p[2]); seg(p[3], p[2]); seg(p[0], p[3]); } };
  const fa = opl.fnArray, aa = opl.argsArray;
  for (let i = 0; i < fa.length; i++) {
    const f = fa[i], a = aa[i];
    if (f === OPS.save) st.push(m); else if (f === OPS.restore) m = st.pop() || [1, 0, 0, 1, 0, 0];
    else if (f === OPS.transform) m = mul(a, m);
    else if (f === OPS.constructPath) {
      const ops = a[0], c = a[1]; let k = 0, cur = null, start = null;
      for (const o of ops) {
        if (o === OPS.rectangle) { rect(c[k], c[k + 1], c[k + 2], c[k + 3]); k += 4; }
        else if (o === OPS.moveTo) { cur = start = pt(c[k], c[k + 1]); k += 2; }
        else if (o === OPS.lineTo) { const p = pt(c[k], c[k + 1]); if (cur) seg(cur, p); cur = p; k += 2; }
        else if (o === OPS.curveTo) { k += 6; cur = null; } else if (o === OPS.curveTo2 || o === OPS.curveTo3) { k += 4; cur = null; }
        else if (o === OPS.closePath) { if (cur && start) seg(cur, start); cur = start; }
      }
    }
  }
  if (H.length < 3 || V.length < 2) return [];
  // نجمع الخطوط الأفقية اللي على نفس الارتفاع
  const merge = (arr, key, lo, hi) => { arr.sort((a, b) => a[key] - b[key]); const out = [];
    for (const l of arr) { const q = out.find(o => Math.abs(o[key] - l[key]) < 1.5 && l[lo] <= o[hi] + 2 && l[hi] >= o[lo] - 2); if (q) { q[lo] = Math.min(q[lo], l[lo]); q[hi] = Math.max(q[hi], l[hi]); } else out.push({ ...l }); }
    return out; };
  const hs = merge(H, 'y', 'x0', 'x1').filter(l => l.x1 - l.x0 > 30).sort((a, b) => b.y - a.y), vs = merge(V, 'x', 'y0', 'y1');
  // جداول: خطوط أفقية ورا بعض بنفس العرض تقريباً، وبينها خطوط عمودية
  const tables = [], used = new Set();
  for (let i = 0; i < hs.length; i++) {
    if (used.has(i)) continue;
    const g = [hs[i]];
    for (let j = i + 1; j < hs.length; j++) { if (used.has(j)) continue; const a = g[g.length - 1], b = hs[j];
      const ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0); if (ov < 0.8 * Math.max(a.x1 - a.x0, b.x1 - b.x0)) continue;
      // لازم يوصل بينهم خط عمودي (حد الجدول أو حد خانة)
      if (!vs.some(v => v.y1 >= a.y - 2 && v.y0 <= b.y + 2 && v.x >= Math.min(a.x0, b.x0) - 2 && v.x <= Math.max(a.x1, b.x1) + 2)) break;
      g.push(b); used.add(j); }
    if (g.length < 3) continue;
    const x0 = Math.min(...g.map(l => l.x0)), x1 = Math.max(...g.map(l => l.x1)), top = g[0].y, bot = g[g.length - 1].y;
    let xs = vs.filter(v => v.x >= x0 - 2 && v.x <= x1 + 2 && Math.min(v.y1, top) - Math.max(v.y0, bot) > (top - bot) * 0.3).map(v => v.x);
    xs = [x0, ...xs, x1].sort((a, b) => a - b).filter((x, k, A) => !k || x - A[k - 1] > 4);
    if (xs.length < 3) continue;
    tables.push({ ys: g.map(l => l.y), xs, top, bot, x0, x1 });
  }
  return tables;
}
// نوزع عناصر النص على خانات الجداول المرسومة، والباقي يروح للطريقة العادية (فقرات أو جداول بدون خطوط)
function pageChunks(items, tables) {
  if (!tables.length) return chunks(items);
  tables.sort((a, b) => b.top - a.top);
  const inT = new Set(), out = [];
  for (const t of tables) {
    const R = t.ys.length - 1, C = t.xs.length - 1, cells = [...Array(R)].map(() => [...Array(C)].map(() => []));
    for (const it of items) {
      if (!it.str) continue;
      const x = it.transform[4] + (it.width || 0) / 2, y = it.transform[5] + Math.abs(it.transform[3] || 10) * 0.3;
      if (x < t.x0 || x > t.x1 || y > t.top || y < t.bot) continue;
      const r = t.ys.findIndex((yy, k) => k < R && y <= yy && y >= t.ys[k + 1]), c = t.xs.findIndex((xx, k) => k < C && x >= xx && x <= t.xs[k + 1]);
      if (r < 0 || c < 0) continue;
      cells[r][c].push({ it }); inT.add(it);
    }
    const rows = cells.map(row => ({ segs: row.map((items, c) => ({ x0: t.xs[c] + 3, x1: t.xs[c + 1] - 3, items })) })).filter(r => r.segs.some(s => s.items.some(x => /\S/.test(x.it.str))));
    t.rows = rows;
  }
  // النص اللي برا الجداول نقسمه حسب مكانه (فوق الجدول الأول، بين الجداول، تحت الأخير)
  const rest = items.filter(i => !inT.has(i));
  let prevTop = Infinity;
  for (const t of tables) {
    const zone = rest.filter(i => i.transform[5] < prevTop && i.transform[5] > t.bot);
    if (zone.length) out.push(...chunks(zone));
    if (t.rows.length && t.rows[0].segs.length >= 2) out.push({ table: t.rows });
    prevTop = t.bot;
  }
  const tail = rest.filter(i => i.transform[5] <= prevTop);
  if (tail.length) out.push(...chunks(tail));
  return out;
}
function tableXml(rows, fontOf, contentW) {
  const tRtl = pdfDir(rows.flatMap(r => r.segs.flatMap(s => s.items.map(x => x.it))));
  const cells = rows.map(r => r.segs.map(s => {
    const ls = pdfLines(s.items.map(x => x.it), tRtl).filter(l => l.text.trim());
    const t = plain(ls.map(l => l.text.trim()).join(' '));
    const size = Math.round(Math.max(...ls.map(l => l.size), 8) * 2) / 2, bold = ls.some(l => fontOf(l.font).bold);
    return { t, size, bold, rtl: AR.test(t), font: ls[0] ? fontOf(ls[0].font).family : '' };
  }));
  const all = cells.flat().map(c => c.t).join(' '), rtl = (all.match(new RegExp(AR.source, 'g')) || []).length > (all.match(/[A-Za-z]/g) || []).length;
  const n = rows[0].segs.length;
  // حدود الأعمدة من أطراف القطع
  const x0 = [...Array(n)].map((_, k) => Math.min(...rows.map(r => r.segs[k].x0))), x1 = [...Array(n)].map((_, k) => Math.max(...rows.map(r => r.segs[k].x1)));
  const edges = [x0[0] - 6, ...x0.slice(1).map((x, k) => (x1[k] + x) / 2), x1[n - 1] + 6];
  let w = edges.slice(1).map((e, k) => Math.max(20, e - edges[k]));
  const tot = w.reduce((a, b) => a + b, 0); if (tot > contentW) w = w.map(x => x * contentW / tot);
  const order = k => rtl ? n - 1 - k : k;
  const bd = '<w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>';
  return '<w:tbl><w:tblPr>' + (rtl ? '<w:bidiVisual/>' : '') + `<w:tblW w:w="0" w:type="auto"/>${rtl ? '<w:jc w:val="right"/>' : ''}<w:tblBorders>${bd}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    '<w:tblGrid>' + [...Array(n)].map((_, k) => `<w:gridCol w:w="${tw(w[order(k)])}"/>`).join('') + '</w:tblGrid>' +
    cells.map(r => '<w:tr>' + [...Array(n)].map((_, k) => { const c = r[order(k)];
      const pPr = (c.rtl ? '<w:bidi/>' : '') + '<w:spacing w:before="20" w:after="20"/>';
      return `<w:tc><w:tcPr><w:tcW w:w="${tw(w[order(k)])}" w:type="dxa"/></w:tcPr><w:p><w:pPr>${pPr}<w:rPr>${c.rtl ? '<w:rtl/>' : ''}</w:rPr></w:pPr>${c.t ? runs(c.t, c.size, c.bold, c.font) : ''}</w:p></w:tc>`; }).join('') + '</w:tr>').join('') +
    '</w:tbl><w:p><w:pPr><w:spacing w:after="0" w:line="120" w:lineRule="auto"/></w:pPr></w:p>';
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
      const opl = await pg.getOperatorList();   // عشان نعرف أسماء الخطوط (العريض)، وخطوط الجداول المرسومة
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
      // جداول الصفحة (إن وجدت) تطلع جداول Word، والباقي فقرات مثل قبل
      const parts = pageChunks(its, ruledTables(opl, lib.OPS, ox, oy));
      if (parts.some(c => c.table)) {
        const contentW = vp.width - Math.max(36, (lines.length ? Math.min(...lines.map(l => l.x0)) : 72) - 4) * 2;
        let xml = '', first = true;
        for (const c of parts) {
          if (c.table) { xml += (first && blocks.length ? '<w:p><w:pPr><w:pageBreakBefore/></w:pPr></w:p>' : '') + tableXml(c.table, fontOf, contentW); first = false; continue; }
          const ps = paragraphs(pdfLines(c.text, pdfDir(its)).filter(l => l.text.trim()), vp.width, fontOf, lines);
          if (ps.length && first && blocks.length) ps[0].pageBreak = true;
          if (ps.length) first = false;
          xml += ps.map(para).join('');
        }
        blocks.push(xml); pg.cleanup(); continue;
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
