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

// pdf.js لعرض صفحات PDF وقراءة نصها (يتحمل وقت الحاجة بس)
export function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  return new Promise((ok, bad) => {
    const sc = document.createElement('script'); sc.src = base + 'pdf.min.js'; sc.onload = ok; sc.onerror = bad; document.head.append(sc);
  }).then(async () => {
    const w = await (await fetch(base + 'pdf.worker.min.js')).text();
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w], { type: 'text/javascript' }));
    return window.pdfjsLib;
  });
}
