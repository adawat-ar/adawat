// الاتصال بسيرفر أدوات للأدوات اللي فيها ذكاء اصطناعي (التدقيق الإملائي، القرامر، استخراج النص، PDF إلى Word، صانع الجداول):
// مكان واحد لعنوان السيرفر ومفتاح Turnstile ورسائل الأخطاء
export const AI_URL = 'https://adawat-ocr.saad-alshmrani.workers.dev/';

// مفتاح الموقع (Site Key) من Cloudflare Turnstile. فاضي = التحقق مطفي (ولا شي يتغير).
// لما تحطه هنا لازم كمان: 1) Secret باسم TURNSTILE_SECRET في السيرفر، 2) تشغّل python3 tools/csp.py (يضيف challenges.cloudflare.com
// لصفحات الذكاء الاصطناعي بس)، 3) ترفع رقم ?v= لـ ai.js في الصفحات. التفاصيل في ملف المراجعة
export const TURNSTILE_SITEKEY = '';

const KEY = 'adawat_st';
let pending = null, serverOff = false; // serverOff: السيرفر لسا ما فيه TURNSTILE_SECRET (يرد 404)، فنكمل بدون جلسة
function saved() {
  try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && typeof s.st === 'string' && s.exp > Date.now() + 60000) return s.st; } catch (e) {}
  return null;
}
function forget() { try { sessionStorage.removeItem(KEY); } catch (e) {} }
function loadScript() {
  return new Promise((ok, no) => {
    if (window.turnstile) return ok();
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    s.onload = () => ok(); s.onerror = () => no(new Error('human'));
    document.head.append(s);
  });
}
// يحل تحدي Turnstile (غالباً بدون ما يطلع شي للمستخدم؛ إذا احتاج ضغطة يطلع مربع صغير تحت الصفحة) ويبدّله بجلسة من السيرفر
async function solve() {
  await loadScript();
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'fixed', bottom: '12px', left: '50%', transform: 'translateX(-50%)', zIndex: '9999' });
  document.body.append(box);
  let id = null;
  try {
    const token = await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('human')), 120000);
      id = window.turnstile.render(box, {
        sitekey: TURNSTILE_SITEKEY, action: 'ai', appearance: 'interaction-only', language: 'ar',
        callback: v => { clearTimeout(t); ok(v); },
        'error-callback': () => { clearTimeout(t); no(new Error('human')); },
        'timeout-callback': () => { clearTimeout(t); no(new Error('human')); },
      });
    });
    const r = await fetch(AI_URL + 'session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
    if (r.status === 404) { serverOff = true; return null; } // مفتاح الموقع انحط قبل Secret السيرفر: نشتغل مثل قبل
    if (r.status === 429) throw new Error('daily'); // الشبكة أخذت كل جلساتها لليوم (NET_SESSIONS_DAY في السيرفر)
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || typeof d.st !== 'string') throw new Error('human');
    try { sessionStorage.setItem(KEY, JSON.stringify({ st: d.st, exp: +d.exp || Date.now() + 3600000 })); } catch (e) {}
    return d.st;
  } finally {
    try { if (id !== null) window.turnstile.remove(id); } catch (e) {}
    box.remove();
  }
}
// الجلسة الحالية (أو جديدة). null إذا التحقق مطفي
export async function session(fresh) {
  if (!TURNSTILE_SITEKEY || serverOff) return null;
  if (fresh) forget(); else { const s = saved(); if (s) return s; }
  return pending || (pending = solve().finally(() => { pending = null; }));
}

// يرسل الطلب للسيرفر ويرجع الرد (Response) مثل fetch. إذا السيرفر قال الجلسة انتهت (401)، يجيب جلسة جديدة ويعيد مرة وحدة
export async function aiFetch(body, opt = {}) {
  const send = st => fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(st ? { ...body, st } : body), signal: opt.signal });
  let r = await send(await session());
  if (r.status === 401 && TURNSTILE_SITEKEY) { serverOff = false; r = await send(await session(true)); }
  return r;
}

// نوع الخطأ من رد السيرفر: limit (حد الساعة) / daily (حد اليوم للجهاز أو الشبكة) / off (ميزانية الأداة خلصت لليوم) / busy / human / ...
export async function aiError(r) {
  let e = '';
  try { const d = await r.clone().json(); if (d && typeof d.error === 'string') e = d.error; } catch (x) {}
  return e || (r.status === 429 ? 'limit' : 'ai');
}

// اليوم الجديد يبدأ 00:00 بتوقيت UTC = الساعة 3 الفجر بتوقيت السعودية
export const AI_MSG = {
  limit: 'وصلت حد الاستخدام لهالساعة. يرجع يشتغل مع بداية الساعة الجاية (مثلاً لو الساعة 4:20 يرجع 5:00). والحد مشترك بين أدوات الذكاء: التدقيق الإملائي والقرامر، واستخراج النص من الصور وملفات PDF، وصانع السيرة، وفحص الرسائل.',
  daily: 'وصلت الحد اليومي لجهازك أو شبكتك، يتجدد الساعة ٣ الفجر بتوقيت السعودية.',
  off: 'الذكاء الاصطناعي في هذي الأداة واقف لين الساعة ٣ الفجر بتوقيت السعودية (خلص رصيد اليوم).',
  busy: 'الخدمة مشغولة الحين، جرب بعد دقيقة.',
  human: 'ما قدرت أتحقق إنك مو برنامج آلي، حدّث الصفحة وجرب مرة ثانية.',
};
// الأخطاء اللي معناها «لا تحاول مرة ثانية الحين» (الطلبات الجاية بتنرفض بعد)
export const AI_STOP = new Set(['limit', 'daily', 'off']);
