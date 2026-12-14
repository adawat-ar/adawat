// يمرّر صفحات تسجيل الدخول من adawat-ar.com/__/auth/ إلى Firebase
// عشان نافذة قوقل تكتب adawat-ar.com بدل adawat-ed363.firebaseapp.com
// (طريقة Firebase الرسمية: https://firebase.google.com/docs/auth/web/redirect-best-practices)
const UP = 'https://adawat-ed363.firebaseapp.com';
const OK = p => p.startsWith('/__/auth/') || p === '/__/firebase/init.json';

export default {
  async fetch(req) {
    const u = new URL(req.url);
    if (!OK(u.pathname)) return new Response('Not found', { status: 404 });
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const h = new Headers(req.headers);
    h.delete('cookie');
    const r = await fetch(UP + u.pathname + u.search, {
      method: req.method, headers: h, body: req.method === 'POST' ? req.body : undefined, redirect: 'manual',
    });
    const out = new Response(r.body, r);
    out.headers.delete('set-cookie');
    return out;
  },
};
