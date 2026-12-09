// تحويل Word إلى PDF داخل الجهاز (نفس الملف في الموقع والتطبيق)
// 1) docx-preview يرسم المستند HTML بصفحاته وهوامشه ورأس وتذييل الصفحة
// 2) نقسم أي صفحة يطول محتواها على أكثر من صفحة (فقرة فقرة، والجداول صف صف)
// 3) كل صفحة تنرسم صورة بدقة عالية + طبقة نص مخفية، عشان النص يتحدد وينسخ وينبحث فيه
(function () {
  const PT = 0.75, SCALE = 2.5;
  const A = '\\u0590-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF';
  const RUNS = new RegExp('[' + A + '](?:[\\s' + A + '،؛؟]*[' + A + '])?[،؛؟.]?|[^' + A + ']+', 'g');
  const load = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('net')); document.head.append(s); });
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function libs(L) {
    if (!window.JSZip) await load(L.jszip);
    if (!window.docx) await load(L.docx);
    if (!window.PDFLib) await load(L.pdflib);
    if (!window.fontkit) await load(L.fontkit);
  }

  // ---- خط الحروف العربية: Word يكتبها بخصائص "النص المعقد" (szCs و bCs و iCs وخط cs)
  // docx-preview يتجاهلها، فننقلها للخصائص العادية في كل مقطع فيه عربي
  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', AR = /[؀-ۿݐ-ࣿﭐ-﷿ﹰ-﻿]/;
  const kid = (el, name) => { if (!el) return null; for (const c of el.children) if (c.localName === name && c.namespaceURI === W_NS) return c; return null; };
  const val = el => el ? (el.getAttributeNS(W_NS, 'val') ?? el.getAttribute('w:val')) : null;
  const on = el => { if (!el) return null; const v = val(el); return v === null || !/^(0|false|off)$/.test(v); };
  function csOf(rPr) {
    if (!rPr) return {};
    const o = {}, sz = kid(rPr, 'szCs'), b = kid(rPr, 'bCs'), i = kid(rPr, 'iCs'), f = kid(rPr, 'rFonts');
    if (sz) o.sz = val(sz); if (b) o.b = on(b); if (i) o.i = on(i);
    if (f) { const cs = f.getAttributeNS(W_NS, 'cs') || f.getAttribute('w:cs'); if (cs) o.font = cs; }
    return o;
  }
  async function fixCs(buf) {
    const zip = await window.JSZip.loadAsync(buf), P = new DOMParser(), S = new XMLSerializer();
    const st = {}, sxml = zip.file('word/styles.xml'), keep = new Set();
    let defs = {}, defPara = null;
    if (sxml) {
      const d = P.parseFromString(await sxml.async('string'), 'application/xml');
      const dd = d.getElementsByTagNameNS(W_NS, 'rPrDefault')[0]; if (dd) defs = csOf(kid(dd, 'rPr'));
      for (const s0 of d.getElementsByTagNameNS(W_NS, 'style')) {
        const id = s0.getAttributeNS(W_NS, 'styleId') || s0.getAttribute('w:styleId'); if (!id) continue;
        st[id] = { base: val(kid(s0, 'basedOn')), cs: csOf(kid(s0, 'rPr')) };
        const kn = kid(kid(s0, 'pPr'), 'keepNext'); if (kn && on(kn)) keep.add('docx_' + id.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
        const ty = s0.getAttributeNS(W_NS, 'type') || s0.getAttribute('w:type'), df = s0.getAttributeNS(W_NS, 'default') || s0.getAttribute('w:default');
        if (ty === 'paragraph' && (df === '1' || df === 'true')) defPara = id;
      }
    }
    const chain = (id, out) => { for (let k = 0; id && st[id] && k < 20; k++, id = st[id].base) for (const [a, v] of Object.entries(st[id].cs)) if (!(a in out)) out[a] = v; return out; };
    const parts = Object.keys(zip.files).filter(n => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n));
    let changed = false;
    for (const name of parts) {
      const d = P.parseFromString(await zip.file(name).async('string'), 'application/xml'); let touched = false;
      // رقم الصفحة وعدد الصفحات: نحط علامة ونبدلها بعد التقسيم بالرقم الصحيح لكل صفحة
      for (const fs of [...d.getElementsByTagNameNS(W_NS, 'fldSimple')]) {
        const ins = (fs.getAttributeNS(W_NS, 'instr') || fs.getAttribute('w:instr') || '').trim().split(/\s+/)[0].toUpperCase();
        if (ins === 'PAGE' || ins === 'NUMPAGES') { const r0 = fs.getElementsByTagNameNS(W_NS, 'r')[0]; const r = d.createElementNS(W_NS, 'w:r'); const rp = r0 && kid(r0, 'rPr'); if (rp) r.append(rp.cloneNode(true)); const t = d.createElementNS(W_NS, 'w:t'); t.textContent = ins === 'PAGE' ? '⁣P⁣' : '⁣N⁣'; r.append(t); fs.replaceWith(r); }
        else { while (fs.firstChild) fs.parentNode.insertBefore(fs.firstChild, fs); fs.remove(); }
        touched = true;
      }
      for (const para of [...d.getElementsByTagNameNS(W_NS, 'p')]) {
        const runs = [...para.getElementsByTagNameNS(W_NS, 'r')]; let f = null;
        for (const r of runs) {
          // بداية الحقل ونصه ونهايته ممكن تكون في مقطع واحد أو أكثر
          for (const c of [...r.children]) {
            const ty = c.localName === 'fldChar' ? (c.getAttributeNS(W_NS, 'fldCharType') || c.getAttribute('w:fldCharType')) : null;
            if (ty === 'begin') { f = { runs: new Set([r]), ins: '', first: r }; continue; }
            if (!f) continue;
            f.runs.add(r); if (c.localName === 'instrText') f.ins += c.textContent;
            if (ty === 'end') {
              const k = f.ins.trim().split(/\s+/)[0].toUpperCase();
              if (k === 'PAGE' || k === 'NUMPAGES') {
                const nr = d.createElementNS(W_NS, 'w:r'), rp = kid(f.first, 'rPr'); if (rp) nr.append(rp.cloneNode(true));
                const t = d.createElementNS(W_NS, 'w:t'); t.textContent = k === 'PAGE' ? '⁣P⁣' : '⁣N⁣'; nr.append(t);
                f.first.parentNode.insertBefore(nr, f.first); f.runs.forEach(x => x.remove()); touched = true;
              }
              f = null;
            }
          }
          if (f) f.runs.add(r);
        }
      }
      for (const r of [...d.getElementsByTagNameNS(W_NS, 'r')]) {
        const t = [...r.getElementsByTagNameNS(W_NS, 't')].map(x => x.textContent).join(''); if (!AR.test(t)) continue;
        let rPr = kid(r, 'rPr');
        const eff = csOf(rPr); chain(val(kid(rPr, 'rStyle')), eff);
        let p = r.parentNode; while (p && p.localName !== 'p') p = p.parentNode;
        chain(val(kid(kid(p, 'pPr'), 'pStyle')) || defPara, eff);
        for (const [a, v] of Object.entries(defs)) if (!(a in eff)) eff[a] = v;
        if (!rPr) { rPr = d.createElementNS(W_NS, 'w:rPr'); r.insertBefore(rPr, r.firstChild); }
        const put = (tag, v) => { let e = kid(rPr, tag); if (!e) { e = d.createElementNS(W_NS, 'w:' + tag); rPr.append(e); } e.setAttributeNS(W_NS, 'w:val', v); };
        if (eff.sz) put('sz', eff.sz);
        put('b', eff.b ? '1' : '0'); put('i', eff.i ? '1' : '0');
        if (eff.font) { let f = kid(rPr, 'rFonts'); if (!f) { f = d.createElementNS(W_NS, 'w:rFonts'); rPr.insertBefore(f, rPr.firstChild); } f.setAttributeNS(W_NS, 'w:ascii', eff.font); f.setAttributeNS(W_NS, 'w:hAnsi', eff.font); f.removeAttributeNS(W_NS, 'asciiTheme'); f.removeAttributeNS(W_NS, 'hAnsiTheme'); }
        touched = true;
      }
      if (touched) { zip.file(name, S.serializeToString(d)); changed = true; }
    }
    const out = changed ? await zip.generateAsync({ type: 'arraybuffer' }) : buf;
    // "صفحة أولى مختلفة": الصفحات اللي نقسمها من الأولى لازم تاخذ الرأس والتذييل العادي
    let alt = null; const dx = zip.file('word/document.xml');
    if (dx) { const t = await dx.async('string'); if (/<w:titlePg(?![^>]*w:val="(0|false)")/.test(t)) { zip.file('word/document.xml', t.replace(/<w:titlePg[^>]*\/>/g, '')); alt = await zip.generateAsync({ type: 'arraybuffer' }); } }
    return { buf: out, alt, keep };
  }

  // ---- التقسيم: صفحة طويلة تصير أكثر من صفحة
  const px = v => parseFloat(v) || 0;
  function pageBox(sec) {
    // طول الصفحة المكتوب في المستند (مو طول المحتوى)
    const cs = getComputedStyle(sec);
    const h = px(cs.minHeight) || (sec.style.height ? px(cs.height) : 0) || 1123;
    return { h, top: px(cs.paddingTop), bottom: px(cs.paddingBottom) };
  }
  function limitOf(sec) {
    const b = pageBox(sec), r = sec.getBoundingClientRect(), f = sec.querySelector(':scope > footer');
    let lim = r.top + b.h - b.bottom;
    // التذييل لو طالع داخل منطقة الكتابة
    if (f) { const fr = f.getBoundingClientRect(); if (fr.height && fr.top < lim && fr.top > r.top + b.h / 2) lim = fr.top; }
    // الحواشي تاخذ مكانها أسفل الصفحة
    const notes = sec.querySelector(':scope > ol'); if (notes) lim -= notes.getBoundingClientRect().height;
    return lim;
  }
  function freshPage(sec) {
    const n = sec.cloneNode(true), art = n.querySelector(':scope > article'); n.dataset.clone = '1';
    n.querySelectorAll(':scope > ol').forEach(o => o.remove()); // الحواشي تبقى في صفحتها، ما تتكرر
    if (art) art.innerHTML = '';
    sec.after(n); return n;
  }
  // جدول طويل: نقسمه صفوف، ونكرر صف العنوان إذا كان معلم كعنوان
  function splitTable(tb, lim) {
    const rows = [...tb.rows]; if (rows.length < 2) return null;
    let cut = -1;
    for (let i = 0; i < rows.length; i++) if (rows[i].getBoundingClientRect().bottom > lim + 0.5) { cut = i; break; }
    if (cut <= 0) return null;
    // صفوف العنوان (المعلّمة "تكرار كصف عنوان" في Word) تتكرر فوق الجدول في الصفحة الجاية
    const heads = []; for (const r of rows) { if (r.getAttribute('data-hdr') === '1' || (heads.length === r.rowIndex && r.querySelector('th'))) heads.push(r); else break; }
    if (cut <= heads.length) return null;
    const rest = tb.cloneNode(false), body = document.createElement('tbody'); rest.append(body);
    heads.forEach(h => body.append(h.cloneNode(true)));
    for (let i = cut; i < rows.length; i++) body.append(rows[i]);
    return rest;
  }
  // مربعات النص والصور العائمة: المكتبة ترسمها SVG فوق الكلام بدون التفاف ولا خلفية.
  // نحولها لمربع عائم (يمين/يسار) يلتف حوله الكلام، بلونه وحدوده
  function fixShapes(root) {
    for (const svg of [...root.querySelectorAll('svg')]) {
      const st = svg.getAttribute('data-style') || svg.getAttribute('style') || ''; if (!/position\s*:\s*absolute/.test(st)) continue;
      const get = k => { const m = st.match(new RegExp('(?:^|;)\\s*' + k + '\\s*:\\s*([^;]+)')); return m ? m[1].trim() : ''; };
      const fo = svg.querySelector('foreignObject'), im = svg.querySelector('image'), g = svg.querySelector('g');
      if (!fo && !im) continue;
      const hp = get('mso-position-horizontal'), box = document.createElement('div');
      let css = 'width:' + (get('width') || 'auto') + ';height:' + (get('height') || 'auto') + ';box-sizing:border-box;';
      if (hp === 'left' || hp === 'right') css += 'float:' + hp + ';' + (hp === 'left' ? 'margin:2pt 9pt 4pt 0;' : 'margin:2pt 0 4pt 9pt;');
      else if (hp === 'center') css += 'display:block;margin:2pt auto 4pt;';
      else css += 'position:absolute;margin-left:' + (get('margin-left') || '0') + ';margin-top:' + (get('margin-top') || '0') + ';';
      if (fo) {
        const fill = g && g.getAttribute('fill'), stroke = g && g.getAttribute('stroke'), sw = (g && g.getAttribute('stroke-width')) || '1px';
        if (fill && fill !== 'none') css += 'background:' + fill + ';';
        if (stroke && stroke !== 'none') css += 'border:' + sw + ' solid ' + stroke + ';';
        css += 'padding:4pt 6pt;overflow:hidden;';
        while (fo.firstChild) box.append(fo.firstChild);
      } else {
        const img = document.createElement('img'); img.src = im.getAttribute('href') || im.getAttribute('xlink:href') || ''; img.style.cssText = 'width:100%;height:100%;display:block;object-fit:fill'; box.append(img);
      }
      box.style.cssText = css; svg.replaceWith(box);
    }
  }
  let KEEP = new Set();
  // عنوان (أو فقرة "مع التالي") ما يبقى لحاله آخر الصفحة: ينزل مع اللي بعده
  const sticky = el => /^H[1-6]$/.test(el.tagName) || [...el.classList].some(c => KEEP.has(c) || /^docx_(heading|title)/.test(c));
  function paginate(root) {
    let guard = 0;
    for (let sec = root.querySelector('section'); sec && guard < 2000; sec = sec.nextElementSibling, guard++) {
      if (sec.tagName !== 'SECTION') continue;
      const art = sec.querySelector(':scope > article'); if (!art) continue;
      const lim = limitOf(sec), kids = [...art.children];
      let i = kids.findIndex(k => k.getBoundingClientRect().bottom > lim + 0.5);
      if (i < 0) continue;
      const next = freshPage(sec), nart = next.querySelector(':scope > article');
      let k = kids[i];
      if (k.tagName === 'TABLE') { const rest = splitTable(k, lim); if (rest) { nart.append(rest); i++; } }
      else if (i === 0) { i = 1; } // عنصر لحاله أطول من الصفحة: يبقى، والباقي ينزل
      else { while (i > 1 && sticky(kids[i - 1])) i--; }
      for (let j = i; j < kids.length; j++) nart.append(kids[j]);
      if (!nart.children.length) next.remove();
    }
    return [...root.querySelectorAll(':scope > section, :scope > .docx-wrapper > section')].filter(s => s.tagName === 'SECTION');
  }

  // ---- الرسم: الصفحة HTML داخل SVG ثم على canvas
  function svgOf(sec, styles, w, h) {
    const box = document.createElement('div');
    box.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    box.style.cssText = `width:${w}px;height:${h}px;background:#fff;margin:0`;
    box.innerHTML = styles;
    const c = sec.cloneNode(true); c.style.margin = '0'; c.style.boxShadow = 'none'; box.append(c);
    const html = new XMLSerializer().serializeToString(box);
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${html}</foreignObject></svg>`);
  }
  function loadImg(u) {
    return new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('draw')); im.src = u; });
  }

  // ---- طبقة النص: كل سطر بمكانه وعرضه (نفس طريقة السيرة)
  function textLines(sec) {
    const out = [], r0 = sec.getBoundingClientRect();
    const walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      const t = n.nodeValue; if (!t.trim()) continue;
      const el = n.parentElement, cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const groups = [];
      for (const m of t.matchAll(/\S+/g)) {
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const rects = [...r.getClientRects()].filter(x => x.width > 0); if (!rects.length) continue;
        const b = rects.reduce((a, q) => ({ left: Math.min(a.left, q.left), right: Math.max(a.right, q.right), top: Math.min(a.top, q.top), bottom: Math.max(a.bottom, q.bottom) }), { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 });
        const g = groups.find(g => Math.abs(g.top - b.top) < 3);
        if (g) { g.words.push(m[0]); g.left = Math.min(g.left, b.left); g.right = Math.max(g.right, b.right); g.bottom = Math.max(g.bottom, b.bottom); }
        else groups.push({ words: [m[0]], ...b });
      }
      for (const g of groups) out.push({ text: g.words.join(' '), x0: g.left - r0.left, x1: g.right - r0.left, y0: g.top - r0.top, y1: g.bottom - r0.top, dir: cs.direction, size: px(cs.fontSize) || 14, font: cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily });
    }
    return out;
  }

  // سطور طبقة النص بأرقام جاهزة (تنرسل للجوال وترجع مع ملف الطباعة)
  function layerOf(sec, h) {
    const mx = document.createElement('canvas').getContext('2d'), out = [];
    for (const l of textLines(sec)) {
      if (l.y0 < -2 || l.y0 >= h) continue;
      mx.font = l.font; const m = mx.measureText(l.text), asc = m.fontBoundingBoxAscent || l.size * 0.9, desc = m.fontBoundingBoxDescent || l.size * 0.3;
      out.push({ t: l.text, x0: l.x0, x1: l.x1, b: l.y0 + ((l.y1 - l.y0) - (asc + desc)) / 2 + asc, s: l.size, r: l.dir === 'rtl' ? 1 : 0 });
    }
    return out;
  }
  // طبقة نص مخفية بالترتيب الصحيح: عشان النسخ والبحث يطلعون صح
  function drawLayer(page, font, lines, h) {
    const { rgb, PDFOperator, PDFOperatorNames, PDFNumber } = window.PDFLib;
    for (const l of lines) {
      try {
        const runs = l.t.replace(/[‌-‏]/g, '').match(RUNS) || [];
        const size = Math.max(1, l.s * PT), sp = font.widthOfTextAtSize(' ', size) || size * 0.25;
        const parts = runs.map(r => { const core = r.trim(); return { core, lead: r.length - r.trimStart().length, trail: r.length - r.trimEnd().length, w: core ? font.widthOfTextAtSize(core, size) : 0 }; });
        const total = parts.reduce((a, q) => a + q.w + (q.lead + q.trail) * sp, 0), target = (l.x1 - l.x0) * PT;
        let hz = total > 0 && target > 0 ? target / total : 1; hz = Math.max(0.2, Math.min(4, isFinite(hz) ? hz : 1));
        const y = (h - l.b) * PT, k = l.r ? -1 : 1; let cur = k < 0 ? l.x1 * PT : l.x0 * PT;
        page.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(+(hz * 100).toFixed(2))]));
        const gap = c => { if (c <= 0) return; const ww = c * sp * hz; page.drawText(' '.repeat(c), { x: k < 0 ? cur - ww : cur, y, size, font, color: rgb(0, 0, 0), opacity: 0 }); cur += k * ww; };
        for (const q of parts) { gap(q.lead); if (q.core) { const ww = q.w * hz; if (k < 0) cur -= ww; page.drawText(q.core, { x: cur, y, size, font, color: rgb(0, 0, 0), opacity: 0 }); if (k > 0) cur += ww; } gap(q.trail); }
        gap(1);
        page.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(100)]));
      } catch (e) { /* سطر فيه حروف ما يعرفها الخط: يبقى ظاهر */ }
    }
  }
  const NOFEAT = { init: false, medi: false, fina: false, isol: false, rlig: false, liga: false, calt: false, dlig: false, ccmp: false, mark: false, mkmk: false, curs: false, kern: false };

  // ---- حروف ملف الطباعة تصير رسومات (خطوط محيط الحرف): نفس الشكل بالضبط وبدقة لا نهائية،
  // بس ما تنسخ كحروف مقطعة. النسخ والبحث من طبقة النص الصحيحة اللي نحطها فوقها
  const mul = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
  const nf = v => { const r = Math.round(v * 10000) / 10000; return Object.is(r, -0) ? '0' : String(r); };
  function lex(src) {
    const out = []; let i = 0; const n = src.length, WS = ' \t\r\n\f\0', DL = '()<>[]{}/%';
    while (i < n) {
      const c = src[i];
      if (WS.includes(c)) { i++; continue; }
      if (c === '%') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
      const st = i;
      if (c === '(') { let d = 0; for (; i < n; i++) { const ch = src[i]; if (ch === '\\') { i++; continue; } if (ch === '(') d++; else if (ch === ')' && --d === 0) { i++; break; } } out.push({ k: 'str', raw: src.slice(st, i) }); continue; }
      if (c === '<' && src[i + 1] === '<') { out.push({ k: '<<', raw: '<<' }); i += 2; continue; }
      if (c === '>' && src[i + 1] === '>') { out.push({ k: '>>', raw: '>>' }); i += 2; continue; }
      if (c === '<') { const e = src.indexOf('>', i); out.push({ k: 'hex', raw: src.slice(i, e + 1) }); i = e + 1; continue; }
      if (c === '[' || c === ']') { out.push({ k: c, raw: c }); i++; continue; }
      if (c === '/') { i++; while (i < n && !WS.includes(src[i]) && !DL.includes(src[i])) i++; out.push({ k: 'name', raw: src.slice(st, i) }); continue; }
      while (i < n && !WS.includes(src[i]) && !DL.includes(src[i])) i++;
      const w = src.slice(st, i); if (!w) { i++; continue; }
      out.push(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w) ? { k: 'num', raw: w, v: +w } : (w === 'true' || w === 'false' || w === 'null') ? { k: 'kw', raw: w } : { k: 'op', raw: w });
    }
    return out;
  }
  function opsOf(src) { const ops = []; let args = []; for (const t of lex(src)) { if (t.k === 'op') { ops.push({ op: t.raw, args }); args = []; } else args.push(t); } return ops; }
  const bytesOfStr = raw => { // نص بين أقواس أو hex إلى بايتات
    if (raw[0] === '<') { const h = raw.slice(1, -1).replace(/\s/g, ''); const u = []; for (let i = 0; i < h.length; i += 2) u.push(parseInt((h.slice(i, i + 2) + '0').slice(0, 2), 16)); return u; }
    const s = raw.slice(1, -1), u = [];
    for (let i = 0; i < s.length; i++) { let c = s[i]; if (c !== '\\') { u.push(s.charCodeAt(i) & 255); continue; } c = s[++i]; const E = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };
      if (c in E) u.push(E[c]); else if (/[0-7]/.test(c)) { let o = c; while (o.length < 3 && /[0-7]/.test(s[i + 1])) o += s[++i]; u.push(parseInt(o, 8) & 255); } else if (c === '\r' || c === '\n') { if (c === '\r' && s[i + 1] === '\n') i++; } else u.push(c.charCodeAt(0) & 255); }
    return u;
  };
  function outline(doc) {
    const { PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFStream, PDFNumber, decodePDFRawStream } = window.PDFLib, ctx = doc.context;
    const dec = st => st instanceof PDFRawStream ? decodePDFRawStream(st).decode() : st.getContents();
    const latin = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return s; };
    const L = (d, k) => d.lookup(PDFName.of(k)); const nums = a => a ? a.asArray().map(x => ctx.lookup(x).asNumber()) : null;
    const fonts = new Map(); // dict → مُرسِم
    function fontOf(fd) {
      if (fonts.has(fd)) return fonts.get(fd);
      const sub = L(fd, 'Subtype').toString(); let F;
      if (sub === '/Type0') {
        const cid = ctx.lookup(L(fd, 'DescendantFonts').get(0)), desc = L(cid, 'FontDescriptor');
        const ff = L(desc, 'FontFile2') || L(desc, 'FontFile3'); if (!ff) throw fail('outline');
        const fk = window.fontkit.create(dec(ff)); const upem = fk.unitsPerEm || 1000;
        const map = L(cid, 'CIDToGIDMap'); let gmap = null; if (map instanceof PDFRawStream || map instanceof PDFStream) gmap = dec(map);
        const W = new Map(), dw = L(cid, 'DW') ? L(cid, 'DW').asNumber() : 1000, wa = L(cid, 'W');
        if (wa) { const a = wa.asArray().map(x => ctx.lookup(x)); for (let i = 0; i < a.length;) { const f0 = a[i].asNumber(); if (a[i + 1] instanceof PDFArray) { a[i + 1].asArray().forEach((x, k) => W.set(f0 + k, ctx.lookup(x).asNumber())); i += 2; } else { const l0 = a[i + 1].asNumber(), w = a[i + 2].asNumber(); for (let k = f0; k <= l0; k++) W.set(k, w); i += 3; } } }
        F = { two: true, upem, width: c => (W.has(c) ? W.get(c) : dw) / 1000, cache: new Map(),
          form(code) { // XObject لكل حرف
            if (this.cache.has(code)) return this.cache.get(code);
            const gid = gmap ? (gmap[code * 2] << 8 | gmap[code * 2 + 1]) : code; let g = null; try { g = fk.getGlyph(gid); } catch (e) { g = null; }
            let ref = null;
            if (g) {
              const cmds = g.path.commands; let d = '', cx = 0, cy = 0;
              for (const c of cmds) { const a = c.args;
                if (c.command === 'moveTo') { d += nf(a[0]) + ' ' + nf(a[1]) + ' m\n'; cx = a[0]; cy = a[1]; }
                else if (c.command === 'lineTo') { d += nf(a[0]) + ' ' + nf(a[1]) + ' l\n'; cx = a[0]; cy = a[1]; }
                else if (c.command === 'quadraticCurveTo') { const [qx, qy, x, y] = a; d += nf(cx + 2 / 3 * (qx - cx)) + ' ' + nf(cy + 2 / 3 * (qy - cy)) + ' ' + nf(x + 2 / 3 * (qx - x)) + ' ' + nf(y + 2 / 3 * (qy - y)) + ' ' + nf(x) + ' ' + nf(y) + ' c\n'; cx = x; cy = y; }
                else if (c.command === 'bezierCurveTo') { d += a.map(nf).join(' ') + ' c\n'; cx = a[4]; cy = a[5]; }
                else if (c.command === 'closePath') d += 'h\n'; }
              if (d) { const bb = g.path.bbox; const st = ctx.flateStream(d + 'f', { Type: 'XObject', Subtype: 'Form', BBox: [Math.floor(bb.minX) - 2, Math.floor(bb.minY) - 2, Math.ceil(bb.maxX) + 2, Math.ceil(bb.maxY) + 2], Matrix: [1 / upem, 0, 0, 1 / upem, 0, 0] }); ref = ctx.register(st); }
            }
            this.cache.set(code, ref); return ref;
          } };
      } else if (sub === '/Type3') {
        const fm = nums(L(fd, 'FontMatrix')), cps = L(fd, 'CharProcs'), enc = L(fd, 'Encoding'), first = L(fd, 'FirstChar').asNumber(), wd = nums(L(fd, 'Widths')) || [];
        const names = {}; const df = enc && L(enc, 'Differences'); if (df) { let c = 0; for (const x of df.asArray()) { const v = ctx.lookup(x); if (v instanceof PDFNumber) c = v.asNumber(); else names[c++] = v.toString().slice(1); } }
        const res = L(fd, 'Resources');
        F = { two: false, width: c => (wd[c - first] || 0) * fm[0], cache: new Map(),
          form(code) {
            if (this.cache.has(code)) return this.cache.get(code);
            let ref = null; const nm = names[code], cp = nm && cps.lookup(PDFName.of(nm));
            if (cp) { const body = latin(dec(cp)).replace(/^[\s\S]*?\bd[01]\b/, ''); const st = ctx.flateStream(body, { Type: 'XObject', Subtype: 'Form', BBox: nums(L(fd, 'FontBBox')), Matrix: fm }); if (res) st.dict.set(PDFName.of('Resources'), res); ref = ctx.register(st); }
            this.cache.set(code, ref); return ref;
          } };
      } else throw fail('outline');
      fonts.set(fd, F); return F;
    }
    let gi = 0;
    for (const page of doc.getPages()) {
      const node = page.node, res = node.Resources(), fdict = res && res.lookup(PDFName.of('Font'));
      const cont = node.lookup(PDFName.of('Contents')); const parts = cont instanceof PDFArray ? cont.asArray().map(r => ctx.lookup(r)) : [cont];
      const src = parts.map(st => latin(dec(st))).join('\n');
      const xo = {}; const out = [];
      let inText = false, Tm = [1, 0, 0, 1, 0, 0], Tlm = Tm, font = null, size = 0, Tc = 0, Tw = 0, Th = 1, TL = 0, Ts = 0, Tr = 0;
      const show = codes => {
        if (!font) return;
        for (const c of codes) {
          if (Tr !== 3 && Tr !== 7) {
            const ref = font.form(c);
            if (ref) { let nm = xo[ref.toString()]; if (!nm) { nm = 'Ag' + (gi++); xo[ref.toString()] = nm; res.set(PDFName.of('XObject'), res.lookup(PDFName.of('XObject')) || ctx.obj({})); res.lookup(PDFName.of('XObject')).set(PDFName.of(nm), ref); }
              const M = mul([size * Th, 0, 0, size, 0, Ts], Tm); out.push('q ' + M.map(nf).join(' ') + ' cm /' + nm + ' Do Q'); }
          }
          const tx = (font.width(c) * size + Tc + (!font.two && c === 32 ? Tw : 0)) * Th; Tm = mul([1, 0, 0, 1, tx, 0], Tm);
        }
      };
      const codesOf = raw => { const u = bytesOfStr(raw), r = []; if (font && font.two) for (let i = 0; i + 1 < u.length; i += 2) r.push(u[i] << 8 | u[i + 1]); else r.push(...u); return r; };
      for (const { op, args } of opsOf(src)) {
        const N = args.map(a => a.v);
        switch (op) {
          case 'BT': inText = true; Tm = Tlm = [1, 0, 0, 1, 0, 0]; continue;
          case 'ET': inText = false; continue;
          case 'BMC': case 'BDC': case 'EMC': continue;
          case 'BI': case 'ID': case 'EI': throw fail('outline');
          case 'Tf': { const fd = fdict && fdict.lookup(PDFName.of(args[0].raw.slice(1))); font = fd ? fontOf(fd) : null; size = N[1]; continue; }
          case 'Tc': Tc = N[0]; continue; case 'Tw': Tw = N[0]; continue; case 'Tz': Th = N[0] / 100; continue; case 'TL': TL = N[0]; continue; case 'Ts': Ts = N[0]; continue; case 'Tr': Tr = N[0]; continue;
          case 'Tm': Tm = Tlm = N.slice(0, 6); continue;
          case 'Td': Tm = Tlm = mul([1, 0, 0, 1, N[0], N[1]], Tlm); continue;
          case 'TD': TL = -N[1]; Tm = Tlm = mul([1, 0, 0, 1, N[0], N[1]], Tlm); continue;
          case 'T*': Tm = Tlm = mul([1, 0, 0, 1, 0, -TL], Tlm); continue;
          case 'Tj': show(codesOf(args[0].raw)); continue;
          case "'": Tm = Tlm = mul([1, 0, 0, 1, 0, -TL], Tlm); show(codesOf(args[0].raw)); continue;
          case '"': Tw = N[0]; Tc = N[1]; Tm = Tlm = mul([1, 0, 0, 1, 0, -TL], Tlm); show(codesOf(args[2].raw)); continue;
          case 'TJ': for (const a of args) { if (a.k === 'str' || a.k === 'hex') show(codesOf(a.raw)); else if (a.k === 'num') Tm = mul([1, 0, 0, 1, -a.v / 1000 * size * Th, 0], Tm); } continue;
          default: if (inText && /^T/.test(op)) throw fail('outline'); out.push(args.map(a => a.raw).join(' ') + (args.length ? ' ' : '') + op);
        }
      }
      if (Tr === 2 || Tr === 1) { /* سميك/محيط: نادر في كروم */ }
      node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(out.join('\n'))));
      if (fdict) res.delete(PDFName.of('Font'));
    }
    // نشيل الخطوط والجداول اللي ما عاد لها استخدام
    const keep = new Set(), walk = o => { if (o instanceof PDFRef) { const k = o.toString(); if (keep.has(k)) return; keep.add(k); walk(ctx.lookup(o)); } else if (o instanceof PDFDict) { for (const [, v] of o.entries()) walk(v); } else if (o instanceof PDFArray) o.asArray().forEach(walk); else if (o && o.dict) walk(o.dict); };
    walk(ctx.trailerInfo.Root); if (ctx.trailerInfo.Info) walk(ctx.trailerInfo.Info);
    for (const [ref] of ctx.enumerateIndirectObjects()) if (!keep.has(ref.toString())) ctx.delete(ref);
  }

  // ملف الطباعة الأصلية (الجوال): النص الظاهر من الطباعة يصير ما ينسخ (حروفه مقطعة ومقلوبة)،
  // ونحط فوقه طبقة النص الصحيحة
  async function layer(pdfList, all, L, name) {
    await libs(L);
    const { PDFDocument } = window.PDFLib;
    if (!Array.isArray(pdfList)) pdfList = [pdfList];
    let doc = await PDFDocument.load(pdfList[0], { updateMetadata: false });
    for (const more of pdfList.slice(1)) { const d2 = await PDFDocument.load(more, { updateMetadata: false }); (await doc.copyPages(d2, d2.getPageIndices())).forEach(p => doc.addPage(p)); }
    const pages = doc.getPages(); if (pages.length !== all.length) throw fail('pages');
    outline(doc);
    doc.registerFontkit(window.fontkit);
    const font = await doc.embedFont(await (await fetch(L.font)).arrayBuffer(), { subset: true, features: NOFEAT });
    pages.forEach((pg, i) => drawLayer(pg, font, all[i].lines, all[i].h));
    doc.setTitle(name || 'document'); doc.setCreator('adawat-ar.com'); doc.setProducer('adawat-ar.com');
    return doc.save();
  }

  // ---- صورة الصفحة بحجم صغير: الأبيض والأسود والرمادي (أغلب المستندات) رمادي 16 درجة بدون فقد،
  // والأجزاء الملونة (شعار، رسم، عنوان ملون) قطع JPEG فوقها. صفحة ملونة أغلبها تصير JPEG كاملة
  async function jpgOf(cv, q) { const b = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', q)); if (!b) throw new Error('draw'); return new Uint8Array(await b.arrayBuffer()); }
  async function paint(doc, page, c, PW, PH) {
    const { PDFName, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } = window.PDFLib;
    const W0 = c.width, H0 = c.height, data = c.getContext('2d').getImageData(0, 0, W0, H0).data;
    const G = 16, gw = Math.ceil(W0 / G), gh = Math.ceil(H0 / G), col = new Uint8Array(gw * gh);
    const row = (W0 + 1) >> 1, gray = new Uint8Array(row * H0); let colored = 0;
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const i = (y * W0 + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx - mn > 28) { const k = ((y / G) | 0) * gw + ((x / G) | 0); if (!col[k]) { col[k] = 1; colored++; } }
      const v = Math.round((0.299 * r + 0.587 * g + 0.114 * b) / 17); // 0..15
      gray[y * row + (x >> 1)] |= (x & 1) ? v : v << 4;
    }
    if (colored > gw * gh * 0.45) { const im = await doc.embedJpg(await jpgOf(c, 0.85)); page.drawImage(im, { x: 0, y: 0, width: PW, height: PH }); return; }
    const st = doc.context.flateStream(gray, { Type: 'XObject', Subtype: 'Image', Width: W0, Height: H0, ColorSpace: 'DeviceGray', BitsPerComponent: 4 });
    const name = page.node.newXObject('Gr', doc.context.register(st));
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(PW, 0, 0, PH, 0, 0), drawObject(name), popGraphicsState());
    if (!colored) return;
    // نجمع الخلايا الملونة المتلاصقة في مستطيلات
    const seen = new Uint8Array(gw * gh);
    for (let k0 = 0; k0 < gw * gh; k0++) {
      if (!col[k0] || seen[k0]) continue;
      let x0 = gw, y0 = gh, x1 = 0, y1 = 0; const stack = [k0]; seen[k0] = 1;
      while (stack.length) {
        const k = stack.pop(), x = k % gw, y = (k / gw) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const nk = ny * gw + nx; if (col[nk] && !seen[nk]) { seen[nk] = 1; stack.push(nk); }
        }
      }
      const X = Math.max(0, x0 * G - 2), Y = Math.max(0, y0 * G - 2), X2 = Math.min(W0, (x1 + 1) * G + 2), Y2 = Math.min(H0, (y1 + 1) * G + 2);
      const pc = document.createElement('canvas'); pc.width = X2 - X; pc.height = Y2 - Y; pc.getContext('2d').drawImage(c, X, Y, pc.width, pc.height, 0, 0, pc.width, pc.height);
      const im = await doc.embedJpg(await jpgOf(pc, 0.9));
      page.drawImage(im, { x: X / W0 * PW, y: PH - Y2 / H0 * PH, width: pc.width / W0 * PW, height: pc.height / H0 * PH });
    }
  }

  // نوع الملف قبل لا نبدأ: docx فعلاً؟ ولا Word قديم أو محمي أو شي ثاني
  function kind(buf) {
    const u = new Uint8Array(buf.slice ? buf.slice(0, 8) : buf);
    if (u[0] === 0x50 && u[1] === 0x4b) return 'docx';
    if (u[0] === 0xd0 && u[1] === 0xcf && u[2] === 0x11 && u[3] === 0xe0) {
      const all = new Uint8Array(buf), pat = [69, 0, 110, 0, 99, 0, 114, 0, 121, 0, 112, 0, 116, 0, 105, 0, 111, 0, 110, 0, 73, 0, 110, 0, 102, 0, 111, 0]; // EncryptionInfo
      for (let i = 0, n = Math.min(all.length, 4e6); i < n; i++) { let k = 0; while (k < pat.length && all[i + k] === pat[k]) k++; if (k === pat.length) return 'encdocx'; }
      return 'olddoc';
    }
    return 'notdocx';
  }
  const fail = st => { const e = new Error(st); e.status = st; return e; };

  async function convert(buf, opt) {
    const t = kind(buf); if (t !== 'docx') throw fail(t);
    const L = opt.libs; await libs(L);
    const { PDFDocument, rgb, PDFOperator, PDFOperatorNames, PDFNumber } = window.PDFLib;
    const host = document.createElement('div');
    // المستند داخل Shadow DOM: تنسيقات الصفحة (الموقع) ما تأثر على شكله، ونفس الشكل في القياس والرسم
    host.style.cssText = 'all:initial;position:fixed;left:-20000px;top:0;width:1400px;pointer-events:none;background:#fff;direction:ltr';
    const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    // تنسيقات المستند (<style>) تنحط في عنصر برا الصفحة، وتنطبق عن طريق adoptedStyleSheets:
    // سياسة الأمان في الموقع تمنع <style> الداخلي، وهذي الطريقة مسموحة وتشتغل بنفس الشكل في التطبيق
    const boxes = [];
    const adopt = () => { const all = boxes.flatMap(b => [...b.querySelectorAll('style')]); if (root.adoptedStyleSheets && window.CSSStyleSheet) root.adoptedStyleSheets = all.map(s => { const sh = new CSSStyleSheet(); sh.replaceSync(s.textContent); return sh; }); else for (const s of all) root.append(s.cloneNode(true)); };
    const css = document.createElement('div'); boxes.push(css); const body = document.createElement('div'); body.style.cssText = 'all:initial;display:block'; root.append(body); boxes.push(body);
    document.body.append(host); let altHF = null; KEEP = new Set();
    const RO = { className: 'docx', inWrapper: false, ignoreWidth: false, ignoreHeight: false, breakPages: true, ignoreLastRenderedPageBreak: false, renderHeaders: true, renderFooters: true, renderFootnotes: true, renderEndnotes: true, useBase64URL: true, experimental: true, renderAltChunks: false };
    try {
      try {
        let alt = null; try { const f = await fixCs(buf); buf = f.buf; alt = f.alt; KEEP = f.keep; } catch (e) { /* ملف غريب: نكمل بدون التعديل */ }
        await window.docx.renderAsync(buf, body, css, RO); adopt();
        body.querySelectorAll(':scope > section').forEach((s, i) => { s.dataset.o = i; });
        if (alt) { // نرسمه مرة ثانية بدون "صفحة أولى مختلفة" عشان ناخذ الرأس والتذييل العادي لكل صفحة
          try { const b2 = document.createElement('div'), c2 = document.createElement('div'); boxes.push(c2, b2); root.append(b2); await window.docx.renderAsync(alt, b2, c2, RO); adopt(); altHF = [...b2.querySelectorAll(':scope > section')].map(s => [s.querySelector(':scope > header'), s.querySelector(':scope > footer')]); b2.remove(); c2.remove(); } catch (e) { altHF = null; }
        }
      } catch (e) { throw fail('docx'); }
      // صور المستند والخطوط تخلص تحميل قبل القياس
      await Promise.all([...body.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
      await Promise.race([document.fonts.ready, wait(1500)]);
      try { fixShapes(body); } catch (e) { /* نكمل بالشكل الأصلي */ }
      const BUL = { f0b7: '•', f0a7: '▪', f0a8: '□', f06c: '●', f06e: '■', f0d8: '➢', f076: '❖', f0fc: '✓', f0e0: '➔', f0a1: '○', f0d0: '–', f02d: '–' };
      const bul = t => t.replace(/\\(f0[0-9a-f]{2})\s?/gi, (m, c) => BUL[c.toLowerCase()] || '•').replace(/[\uf000-\uf0ff]/g, c => BUL[c.charCodeAt(0).toString(16)] || '•');
      for (const s0 of [...css.querySelectorAll('style'), ...body.querySelectorAll('style')]) s0.textContent = bul(s0.textContent);
      adopt();
      const pages = paginate(body);
      if (!pages.length) throw fail('empty');
      if (altHF) for (const p of pages) if (p.dataset.clone && altHF[p.dataset.o]) {
        const [h0, f0] = altHF[p.dataset.o], h = p.querySelector(':scope > header'), f = p.querySelector(':scope > footer');
        if (h) h.replaceWith(h0 ? h0.cloneNode(true) : document.createElement('header')); else if (h0) p.prepend(h0.cloneNode(true));
        if (f) f.replaceWith(f0 ? f0.cloneNode(true) : document.createElement('footer')); else if (f0) p.append(f0.cloneNode(true));
      }
      // ترقيم الصفحات في التذييل والرأس
      pages.forEach((p, i) => { const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); for (let t; (t = w.nextNode());) if (t.nodeValue.includes('⁣')) t.nodeValue = t.nodeValue.replace(/⁣P⁣/g, String(i + 1)).replace(/⁣N⁣/g, String(pages.length)); });
      const styles = [...css.querySelectorAll('style'), ...body.querySelectorAll('style')].map(s => '<style>' + s.textContent.replace(/</g, '\\3c ') + '</style>').join('');
      // للطباعة الأصلية في الجوال (PDF بنص حقيقي): الصفحات جاهزة كـ HTML، كل قسم صفحة بالضبط
      if (opt.html) {
        const sz = pages.map(p => [Math.round(p.getBoundingClientRect().width), Math.round(pageBox(p).h)]);
        // الصفحات المتتالية بنفس المقاس تنطبع مع بعض (الطباعة تقبل مقاس واحد كل مرة)
        const groups = [];
        // تنظيف محتوى الملف قبل ما يروح لطباعة الجوال: بدون إطارات أو سكربتات أو روابط خطيرة
        const clean = n => {
          n.querySelectorAll('iframe,frame,script,object,embed,form,base,meta,link').forEach(e => e.remove());
          [n, ...n.querySelectorAll('*')].forEach(e => {
            for (const a of [...e.attributes]) {
              const k = a.name.toLowerCase();
              if (k.startsWith('on') || k === 'srcdoc' || k === 'formaction') e.removeAttribute(a.name);
              else if ((k === 'href' || k === 'xlink:href') && !/^\s*(https?:|mailto:|#)/i.test(a.value)) e.removeAttribute(a.name);
            }
          });
          return n;
        };
        sz.forEach(([w, h], i) => { const g = groups[groups.length - 1]; if (g && Math.abs(g.w - w) <= 1 && Math.abs(g.h - h) <= 1) g.idx.push(i); else groups.push({ w, h, idx: [i] }); });
        const page = (w, h, idx) => '<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src \'none\'; object-src \'none\'; frame-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>' + String(opt.name || '').replace(/[<&]/g, '') + '</title><style>@page{size:' + w + 'px ' + h + 'px;margin:0}html,body{margin:0;padding:0;background:#fff}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}'
          + 'section.docx{margin:0!important;box-shadow:none!important;width:' + w + 'px!important;height:' + h + 'px!important;min-height:0!important;overflow:hidden!important;break-after:page;page-break-after:always;break-inside:avoid}section.docx:last-of-type{break-after:auto;page-break-after:auto}</style>'
          + styles + '</head><body>' + idx.map(i => { const c = clean(pages[i].cloneNode(true)); c.removeAttribute('data-o'); c.removeAttribute('data-clone'); return c.outerHTML; }).join('') + '</body></html>';
        return { pages: pages.length, groups: groups.map(g => ({ w: g.w, h: g.h, n: g.idx.length, html: page(g.w, g.h, g.idx) })), layer: pages.map((p, i) => ({ h: sz[i][1], lines: layerOf(p, sz[i][1]) })) };
      }
      const doc = await PDFDocument.create(); doc.registerFontkit(window.fontkit);
      doc.setTitle(opt.name || 'document'); doc.setCreator('adawat-ar.com'); doc.setProducer('adawat-ar.com');
      const font = await doc.embedFont(await (await fetch(L.font)).arrayBuffer(), { subset: true, features: NOFEAT });
      for (let p = 0; p < pages.length; p++) {
        if (opt.progress) opt.progress(p + 1, pages.length);
        const sec = pages[p], b = pageBox(sec), w = Math.round(sec.getBoundingClientRect().width), h = Math.round(b.h);
        const im = await loadImg(svgOf(sec, styles, w, h));
        const c = document.createElement('canvas'); c.width = Math.round(w * SCALE); c.height = Math.round(h * SCALE);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(SCALE, SCALE); x.drawImage(im, 0, 0, w, h);
        const page = doc.addPage([w * PT, h * PT]);
        await paint(doc, page, c, w * PT, h * PT);
        drawLayer(page, font, layerOf(sec, h), h);
        await wait(0);
      }
      return { bytes: await doc.save(), pages: pages.length };
    } finally { host.remove(); }
  }
  window.adawatDocxToPdf = convert;
  window.adawatPdfLayer = layer;
})();
