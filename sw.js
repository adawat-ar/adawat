// يخزن صفحات الموقع عشان تفتح حتى بدون إنترنت، ويجيب الجديد أول إذا فيه نت
// يخزن بس ملفات الموقع نفسه (adawat-ar.com) بدون ? في الرابط: ما يخزن صفحات الدخول (/__/)، ولا ملفات المواقع الثانية
// (الخطوط والنماذج والسيرفر)، ولا أي رد مكتوب عليه no-store
const CACHE = 'adawat-v91';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/__/')) return; // يروح للشبكة مباشرة بدون تخزين
  const plain = !url.search;
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then(res => {
      const cc = res.headers.get('Cache-Control') || '';
      if (plain && res.ok && res.type === 'basic' && !/no-store|private/i.test(cc)) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, plain || req.mode !== 'navigate' ? undefined : { ignoreSearch: true }).then(r => r || Response.error()))
  );
});
