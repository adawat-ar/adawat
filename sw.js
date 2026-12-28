// يخزن صفحات الموقع عشان تفتح حتى بدون إنترنت، ويجيب الجديد أول إذا فيه نت
// يخزن بس ملفات الموقع نفسه (adawat-ar.com): الصفحات بدون ? في الرابط، والملفات الثابتة (css/js/خطوط/صور) حتى لو فيها ?v=رقم
// (رقم النسخة). ما يخزن صفحات الدخول (/__/)، ولا ملفات المواقع الثانية (الخطوط والنماذج والسيرفر)، ولا أي رد مكتوب عليه no-store
const CACHE = 'adawat-v101';
const STATIC = /\.(?:css|js|mjs|json|wasm|woff2?|ttf|otf|png|jpe?g|webp|gif|svg|ico|webmanifest|traineddata|gz)$/i;
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/__/')) return; // يروح للشبكة مباشرة بدون تخزين
  const asset = req.mode !== 'navigate' && STATIC.test(url.pathname);
  // ينخزن: رابط بدون ?، أو ملف ثابت رابطه ?v=رقم النسخة بس (أي ? ثاني ما ينخزن)
  const keep = !url.search || (asset && /^\?v=[\w.-]{1,20}$/.test(url.search));
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then(res => {
      const cc = res.headers.get('Cache-Control') || '';
      if (keep && res.ok && res.type === 'basic' && !/no-store|private/i.test(cc)) {
        const copy = res.clone();
        caches.open(CACHE).then(async c => {
          await c.put(req, copy);
          // النسخ القديمة من نفس الملف (?v= أقدم) تنحذف عشان التخزين ما يكبر
          if (url.search) for (const k of await c.keys(req, { ignoreSearch: true })) if (k.url !== req.url) await c.delete(k);
        });
      }
      return res;
    }).catch(() => caches.match(req).then(r => r
      // بدون نت: الصفحة برابط فيه ? تفتح من نسختها بدون ?، والملف الثابت من أي نسخة مخزنة منه
      || (req.mode === 'navigate' || asset ? caches.match(req, { ignoreSearch: true }) : null)).then(r => r || Response.error()))
  );
});
