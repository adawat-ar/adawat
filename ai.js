// الاتصال بسيرفر أدوات للأدوات اللي فيها ذكاء اصطناعي (التدقيق الإملائي، القرامر، استخراج النص، PDF إلى Word):
// مكان واحد لعنوان السيرفر ورسائل الأخطاء
export const AI_URL = 'https://adawat-ocr.saad-alshmrani.workers.dev/';

// يرسل الطلب للسيرفر ويرجع الرد (Response) مثل fetch
export function aiFetch(body, opt = {}) {
  return fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: opt.signal });
}

// نوع الخطأ من رد السيرفر: limit (حد الساعة) / daily (حد اليوم للجهاز أو الشبكة) / off (ميزانية الأداة خلصت لليوم) / busy / ...
export async function aiError(r) {
  let e = '';
  try { const d = await r.clone().json(); if (d && typeof d.error === 'string') e = d.error; } catch (x) {}
  return e || (r.status === 429 ? 'limit' : 'ai');
}

// اليوم الجديد يبدأ 00:00 بتوقيت UTC = الساعة 3 الفجر بتوقيت السعودية
export const AI_MSG = {
  limit: 'وصلت حد الاستخدام بالساعة، جرب بعد شوي.',
  daily: 'وصلت الحد اليومي لجهازك أو شبكتك، يتجدد الساعة ٣ الفجر بتوقيت السعودية.',
  off: 'الذكاء الاصطناعي في هذي الأداة واقف لين الساعة ٣ الفجر بتوقيت السعودية (خلص رصيد اليوم).',
  busy: 'الخدمة مشغولة الحين، جرب بعد دقيقة.',
};
// الأخطاء اللي معناها «لا تحاول مرة ثانية الحين» (الطلبات الجاية بتنرفض بعد)
export const AI_STOP = new Set(['limit', 'daily', 'off']);
