// تنزيل السيرة كملف Word (docx): عمود واحد بدون جداول ولا صور، عشان أنظمة فرز السير (ATS) تقراها صح
// m = { rtl, name, role, contact: [..], sections: [{ title, text } | { paras: [..] } | { title, list: [..] } | { title, lines: [..] } | { title, items: [{ head, sub, date, lines }] }] }
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

export async function makeDocx(JSZip, m, accent) {
  const rtl = !!m.rtl, col = /^#?[0-9a-f]{6}$/i.test(accent || '') ? accent.replace('#', '').toUpperCase() : '0A2540';
  const font = 'Arial';
  const rPr = ({ b, sz, color } = {}) => '<w:rPr><w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:cs="' + font + '"/>' + (b ? '<w:b/><w:bCs/>' : '') + (color ? '<w:color w:val="' + color + '"/>' : '') + '<w:sz w:val="' + (sz || 22) + '"/><w:szCs w:val="' + (sz || 22) + '"/>' + (rtl ? '<w:rtl/>' : '') + '</w:rPr>';
  const run = (t, o) => '<w:r>' + rPr(o) + '<w:t xml:space="preserve">' + esc(t) + '</w:t></w:r>';
  // اتجاه الفقرة، ومسافة قبل وبعد، وحد سفلي للعناوين
  const pPr = ({ before = 0, after = 60, border, keep, ind } = {}) => '<w:pPr>' + (keep ? '<w:keepNext/>' : '') + (border ? '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="' + col + '"/></w:pBdr>' : '') + (rtl ? '<w:bidi/>' : '') + '<w:spacing w:before="' + before + '" w:after="' + after + '"/>' + (ind ? '<w:ind w:start="' + ind + '" w:hanging="200"/>' : '') + '<w:jc w:val="left"/></w:pPr>';
  const para = (runs, o) => '<w:p>' + pPr(o) + runs + '</w:p>';
  const body = [];
  body.push(para(run(m.name || '', { b: true, sz: 40, color: col }), { after: 40 }));
  if (m.role) body.push(para(run(m.role, { sz: 26 }), { after: 40 }));
  if (m.contact && m.contact.length) body.push(para(run(m.contact.join('  |  '), { sz: 20, color: '555555' }), { after: 120 }));
  for (const s of m.sections) {
    if (s.title) body.push(para(run(s.title, { b: true, sz: 26, color: col }), { before: 240, after: 80, border: true, keep: true }));
    if (s.paras) for (const t of s.paras) body.push(para(run(t), { before: 120, after: 120 }));
    if (s.text) body.push(para(run(s.text), { after: 60 }));
    if (s.list) body.push(para(run(s.list.join(rtl ? '، ' : ', ')), { after: 60 }));
    if (s.lines) for (const l of s.lines) body.push(para(run('• ' + l), { after: 40, ind: 360 }));
    if (s.items) for (const it of s.items) {
      body.push(para(run(it.head || '', { b: true, sz: 23 }) + (it.date ? run('   ' + it.date, { sz: 20, color: '555555' }) : ''), { before: 120, after: 20, keep: true }));
      if (it.sub) body.push(para(run(it.sub, { sz: 21, color: '444444' }), { after: 40 }));
      for (const l of it.lines || []) body.push(para(run('• ' + l), { after: 30, ind: 360 }));
    }
  }
  const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>' + (rtl ? '<w:bidi/>' : '') + '</w:sectPr>';
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + body.join('') + sect + '</w:body></w:document>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:cs="' + font + '" w:eastAsia="' + font + '"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="' + (rtl ? 'ar-SA' : 'en-US') + '" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + esc(m.name || 'CV') + '</dc:title><dc:creator>' + esc(m.name || '') + '</dc:creator></cp:coreProperties>');
  z.file('word/document.xml', doc);
  z.file('word/styles.xml', styles);
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
