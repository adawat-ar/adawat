// سيرفر أدوات: يستقبل صورة من موقع adawat-ar.com ويرسلها لـ Claude يطلّع النص
// ويدقق الإملاء: يستقبل نص ويرجعه مصحح (task: 'imla')
// ويصحح القرامر الإنجليزي (task: 'grammar')
// وصانع الجداول (task: 'sheets'): يمرر محادثة الأداة لـ Claude مع تعليماتها (sheets-rules.js) وأدواتها
// يتحط في Cloudflare Workers. مفتاح Claude يتحط كـ Secret باسم ANTHROPIC_API_KEY (مو هنا في الكود)

// الموقع، وتطبيق أدوات (المحرك داخل التطبيق يشتغل على localhost:8765)
import { RULES as SHEETS_RULES } from './sheets-rules.js';

const ALLOWED = ['https://adawat-ar.com', 'https://www.adawat-ar.com', 'http://localhost:8765'];
const MODEL = 'claude-haiku-5-5';
const MAX_B64 = 2_500_000;          // أقصى حجم للصورة (تقريباً 1.8 ميقا)
const PER_HOUR = 30;                // أقصى عدد صور لكل جهاز في الساعة
const SYSTEM = `أنت قارئ نصوص (OCR) دقيق جداً.
- انسخ كل النص الظاهر في الصورة حرفياً، بنفس الترتيب ونفس تقسيم الأسطر.
- العربي يبقى عربي، والإنجليزي يبقى إنجليزي، والأرقام مثل ما هي.
- لا تترجم، ولا تصحح، ولا تلخص، ولا تضيف أي شرح أو مقدمة أو علامات تنسيق.
- الجداول: كل صف في سطر، والخانات بينها مسافة.
- إذا ما فيه أي نص في الصورة، اكتب بالضبط: [لا يوجد نص]`;

const MAX_BODY = 2_600_000;          // أقصى حجم للطلب كامل
const MAX_TEXT = 5000;               // أقصى طول للنص في التدقيق
const IMLA = `أنت مدقق إملائي عربي دقيق.
صحح الأخطاء الإملائية فقط:
- الهمزات (أ إ آ ء ؤ ئ) وهمزة الوصل والقطع.
- التاء المربوطة والهاء، والألف المقصورة والياء، والألف الفارقة.
- ألف واو الجماعة: قولو ← قولوا، كانو ← كانوا.
- الكلمات الملتصقة أو المفصولة غلط، والأخطاء الشائعة مثل: انشاء الله ← إن شاء الله، لاكن ← لكن، هاذا ← هذا، اللذين ← الذين.
- أمثلة ثانية: رايكم ← رأيكم، مقدمه ← مقدمة، ابي ← أبي، اذا ← إذا، الاداره ← الإدارة.
راجع كل كلمة في النص وحدة وحدة، حتى الكلمات اللي في سطر فيه رابط أو أرقام أو إنجليزي.
- علامات الترقيم العربية (، ؛ ؟) والمسافات حولها.
ممنوع:
- تغيير الكلمات أو الأسلوب أو ترتيب الكلام، أو تحويل العامية للفصحى (اللهجة تبقى مثل ما هي).
- تصحيح النحو أو الإعراب، أو إضافة تشكيل.
- إضافة أو حذف أي كلام.
- تغيير الكلمات الإنجليزية والأرقام والروابط والإيميلات والأسماء.
لا تكتب أي تفكير أو شرح أو ملاحظات.
النص يجيك داخل وسم text. اكتب النص بعد التصحيح كاملاً داخل وسم out فقط، بنفس الأسطر والفقرات. إذا ما فيه أخطاء اكتبه مثل ما هو داخل وسم out.`;

const GRAMMAR = `You are a careful English proofreader.
The input may be one short sentence or a long passage with several paragraphs. Correct every real error in it:
- grammar: subject-verb agreement, verb tenses and forms, articles (a / an / the), prepositions, plurals, pronouns, comparatives, missing or extra small words (to, is, the, of).
- spelling, punctuation, and words wrongly joined or split.
- capitalization: always capitalize the first word of every sentence (also when the text is a single short sentence), the pronoun I, names, days, and months.
- missing apostrophes: dont → don't, im → I'm, its → it's when it means "it is".
- clearly wrong word choice only when it is an obvious mistake (their / there, then / than, its / it's, your / you're).
Do NOT:
- rephrase, rewrite, shorten, expand, or reorder sentences; do not change the tone, style, or level of formality.
- replace informal or slang words (u, gonna, wanna, lol, bro); keep them as they are, but still fix the real errors around them. A lowercase "i" as a pronoun is always an error, even in casual text.
- replace correct words with "better" ones, or change the meaning.
- add or remove sentences, greetings, or comments; do not translate.
- change names, numbers, URLs, emails, code, hashtags, emojis, or any non-English words.
Before answering, check every verb against its subject (I have, he has, they are, she doesn't) and every a / an.
A wrong perfect form like "has went" or "have ate" in a story about a finished past time (yesterday, then, last week, after that) becomes the simple past (went, ate), not the past perfect (had gone). Use the past perfect only when the text clearly needs an earlier past.
Examples:
<text>i has a apple</text> → <out>I have an apple.</out>
<text>he go school</text> → <out>He goes to school.</out>
<text>lol i dont know what u mean</text> → <out>Lol, I don't know what u mean.</out>
<text>Their going to there house</text> → <out>They're going to their house.</out>
<text>yesterday i go to the market, then i has went home</text> → <out>Yesterday I went to the market, then I went home.</out>
Keep the same line breaks, paragraphs, bullet points, and numbering. Keep the writer's spelling variety (British or American) consistent with the text.
Do not write any reasoning, explanation, or notes.
The text arrives inside a text tag. Write the full corrected text inside a single out tag and nothing else. If there are no errors, write the text unchanged inside the out tag.`;

const hits = new Map(); // عداد بسيط لكل جهاز
const logHits = new Map(); // سجل أخطاء صانع الجداول

// صانع الجداول: نموذج أقوى لأن بناء الجداول والصيغ يحتاج فهم أدق من التدقيق
const SHEETS_MODEL = 'claude-sonnet-5-5';
const SHEETS_TOOLS = new Set(['apply', 'manage', 'read_range']);
const SHEETS_MAX_MSGS = 60;
const SHEETS_PER_HOUR = 300;  // جولات مع Claude لكل عنوان IP في الساعة (شبكات الجوال والدوامات فيها ناس كثير على عنوان واحد)
const SHEETS_PER_DAY = 40;    // طلبات جديدة لكل جهاز في اليوم
const SHEETS_IP_DAY = 150;    // سقف الطلبات الجديدة لكل عنوان IP في اليوم (حتى لو غيّر رقم الجهاز)
const SHEETS_MAX_CHARS = 300_000; // أقصى نص في المحادثة كاملة (الصور برا هالحد)
const RID_TTL = 15 * 60_000;  // تذكرة الطلب: الجولات اللي بعد أول جولة لازم تجي معها خلال 15 دقيقة
const RID_ROUNDS = 12;        // أقصى جولات لكل تذكرة
const ridUse = new Map();
const RID_ENFORCE = Date.parse('2026-12-16T00:00:00Z'); // بعده التذكرة إلزامية لكل الجولات
const sheetHits = new Map(), sheetDay = new Map();
const OK_BLOCKS = new Set(['text', 'image', 'tool_use', 'tool_result']);
function cleanMsgs(list) {
  if (!Array.isArray(list) || !list.length) return null;
  const out = [];
  for (const m of list.slice(-SHEETS_MAX_MSGS)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return null;
    if (typeof m.content === 'string') { out.push({ role: m.role, content: m.content.slice(0, 400_000) }); continue; }
    if (!Array.isArray(m.content)) return null;
    const blocks = m.content.filter(b => b && OK_BLOCKS.has(b.type)).slice(0, 40);
    if (!blocks.length) return null;
    out.push({ role: m.role, content: blocks });
  }
  while (out.length && out[0].role !== 'user') out.shift(); // المحادثة لازم تبدأ من المستخدم
  return out.length ? out : null;
}

// تذكرة الطلب: السيرفر يعطيها مع أول جولة (اللي تنحسب من الحد اليومي)، وباقي الجولات لازم تجي معها
// عشان ما أحد يتجاوز الحد اليومي بإرسال جولات «متابعة» مزيفة. المفتاح مشتق من مفتاح Claude (ما يطلع برا السيرفر)
let ridKey = null;
async function hmacKey(env) {
  if (!ridKey) {
    const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('adawat-rid|' + env.ANTHROPIC_API_KEY));
    ridKey = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  }
  return ridKey;
}
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function makeRid(env, ip) {
  const t = Date.now().toString(36) + '.' + crypto.randomUUID().slice(0, 8);
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(ip + '|' + t));
  return t + '.' + b64u(sig).slice(0, 32);
}
async function checkRid(env, ip, rid) {
  if (typeof rid !== 'string' || rid.length > 80) return false;
  const i = rid.lastIndexOf('.'); if (i < 0) return false;
  const t = rid.slice(0, i), age = Date.now() - parseInt(t.split('.')[0], 36);
  if (!(age >= 0 && age < RID_TTL)) return false;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(ip + '|' + t));
  if (b64u(sig).slice(0, 32) !== rid.slice(i + 1)) return false;
  const n = (ridUse.get(rid) || 0) + 1; ridUse.set(rid, n);
  if (ridUse.size > 5000) { for (const k of ridUse.keys()) { ridUse.delete(k); if (ridUse.size <= 4000) break; } }
  return n <= RID_ROUNDS;
}
const textSize = msgs => { let n = 0; for (const m of msgs) { if (typeof m.content === 'string') { n += m.content.length; continue; } for (const b of m.content) { if (b.type === 'image') continue; n += JSON.stringify(b).length; } } return n; };

// يحول عنوان IPv6 المختصر (مثل 2001:db8::1) إلى 8 أجزاء كاملة، ويرجع مفتاح /64 للجهاز ومفتاح /48 للشبكة
// IPv4 (أو IPv6 فيه IPv4 مثل ::ffff:1.2.3.4) يرجع كما هو، وnet فاضي
function ipKeys(raw) {
  raw = String(raw).trim().toLowerCase().replace(/%.*$/, '');
  if (!raw.includes(':')) return { ip: raw.slice(0, 45), net: null };
  let hex = raw;
  const m = /^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hex); // آخر 32 بت مكتوبة كـ IPv4
  if (m) { const b = m.slice(2).map(Number); hex = m[1] + ((b[0] << 8) | b[1]).toString(16) + ':' + ((b[2] << 8) | b[3]).toString(16); }
  const halves = hex.split('::');
  if (halves.length > 2) return { ip: 'bad:' + raw.slice(0, 45), net: null };
  const head = halves[0] ? halves[0].split(':') : [], tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return { ip: 'bad:' + raw.slice(0, 45), net: null };
  const parts = [...head, ...Array(fill).fill('0'), ...tail];
  if (parts.length !== 8 || !parts.every(x => /^[0-9a-f]{1,4}$/.test(x))) return { ip: 'bad:' + raw.slice(0, 45), net: null };
  const full = parts.map(x => x.padStart(4, '0'));
  if (full.slice(0, 5).every(x => x === '0000') && full[5] === 'ffff') { // ::ffff:1.2.3.4 = عنوان IPv4
    const n = parseInt(full[6], 16) * 65536 + parseInt(full[7], 16);
    return { ip: [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'), net: null };
  }
  return { ip: full.slice(0, 4).join(':') + '::/64', net: full.slice(0, 3).join(':') + '::/48' };
}

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Expose-Headers': 'X-Rid',
    'Vary': 'Origin',
  };
}
const json = (obj, status, h) => new Response(JSON.stringify(obj), { status, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8' } });

const OZ = 31.1034768, SAR = 3.75;
async function metals(h) {
  const cache = caches.default, key = new Request('https://adawat-cache.local/metals-v1');
  const hit = await cache.match(key);
  if (hit) return json(await hit.json(), 200, h);
  try {
    const get = async s => { const r = await fetch('https://api.gold-api.com/price/' + s, { cf: { cacheTtl: 900 } }); if (!r.ok) throw new Error('src'); const d = await r.json(); const v = +d.price; if (!(v > 0)) throw new Error('bad'); return v; };
    const [xau, xag] = await Promise.all([get('XAU'), get('XAG')]);
    const gold = Math.round(xau / OZ * SAR * 100) / 100, silver = Math.round(xag / OZ * SAR * 100) / 100;
    // حماية من رقم غريب من المصدر
    if (!(gold > 50 && gold < 5000 && silver > 0.5 && silver < 100)) throw new Error('range');
    const out = { gold, silver, at: new Date().toISOString() };
    await cache.put(key, new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=3600' } }));
    return json(out, 200, h);
  } catch (e) { console.log('metals error', String(e && e.message || e)); return json({ error: 'metals' }, 502, h); }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const h = cors(origin);
    if (req.method === 'OPTIONS') return new Response(null, { headers: h });
    // فحص المراقبة: يرد "ok" بدون ما يكلم Claude (عشان التنبيه إذا طاح السيرفر)
    if (req.method === 'GET' && new URL(req.url).pathname === '/health') return new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } });
    // سعر جرام الذهب (عيار 24) والفضة بالريال لحاسبة الزكاة: من السعر العالمي، ونخزنه ساعة عشان ما نضغط على المصدر
    if (req.method === 'GET' && new URL(req.url).pathname === '/metals') {
      if (!ALLOWED.includes(origin)) return json({ error: 'origin' }, 403, h);
      return metals(h);
    }
    if (req.method !== 'POST') return json({ error: 'method' }, 405, h);
    if (!ALLOWED.includes(origin)) return json({ error: 'origin' }, 403, h);
    if (!env.ANTHROPIC_API_KEY) { console.log('missing ANTHROPIC_API_KEY'); return json({ error: 'ai' }, 500, h); }

    // حد الحجم: نرفض الطلب الكبير قبل ما نقرأه (أكبر طلب مسموح = صورة 2.5 مليون حرف + هامش)
    const len = +(req.headers.get('Content-Length') || 0);
    if (len > MAX_BODY) return json({ error: 'big' }, 413, h);

    // حد الاستخدام
    // عنوان IPv6: نفك الاختصار (::) ونعتبر أول 64 بت جهاز واحد، وأول 48 بت (net) شبكة واحدة لها سقف أكبر
    const { ip, net } = ipKeys(req.headers.get('CF-Connecting-IP') || 'x'), now = Date.now();

    // سجل أخطاء صانع الجداول (بدون محتوى المستخدم): يُكتب في سجلات Cloudflare بس، وله حد خاص وما يكلم Claude
    if (new URL(req.url).pathname === '/log') {
      if (len > 6000) return json({ error: 'big' }, 413, h);
      const ll = (logHits.get(ip) || []).filter(t => now - t < 3600_000);
      if (ll.length >= 60) return json({ ok: false }, 429, h);
      logHits.delete(ip); ll.push(now); logHits.set(ip, ll);
      if (logHits.size > 5000) { for (const k of logHits.keys()) { logHits.delete(k); if (logHits.size <= 4000) break; } }
      let e; try { e = JSON.parse((await req.text()).slice(0, 6000)); } catch (x) { return json({ error: 'bad' }, 400, h); }
      const S = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
      // نوع الخطأ والأرقام بس: ولا نص من طلب المستخدم ولا من جدوله (ولا صيغ ولا أسماء أوراق)
      const code = v => S(v, 40).replace(/[^\w#!/?.-]/g, '');
      const ev = { t: 'sheets-log', kind: code(e.kind).slice(0, 20), ok: !!e.ok, err: code(e.err), ms: +e.ms || 0, rounds: +e.rounds || 0,
        fx: typeof e.fx === 'object' && e.fx ? Object.fromEntries(Object.entries(e.fx).slice(0, 8).map(([k, v]) => [code(k).slice(0, 12), +v || 0])) : {}, issues: +e.issues || 0, plan: !!e.plan, img: !!e.img };
      console.log(JSON.stringify(ev));
      return json({ ok: true }, 200, h);
    }
    // 1) حد Cloudflare الثابت: ما ينمسح، ومشترك بين كل نسخ السيرفر في نفس الموقع
    if (env.PER_IP && !(await env.PER_IP.limit({ key: ip })).success) return json({ error: 'limit' }, 429, h);
    if (env.ALL && !(await env.ALL.limit({ key: 'all' })).success) return json({ error: 'busy' }, 429, h);

    let body;
    try {
      const buf = await req.arrayBuffer();
      if (buf.byteLength > MAX_BODY) return json({ error: 'big' }, 413, h);
      body = JSON.parse(new TextDecoder().decode(buf));
    } catch (e) { return json({ error: 'bad' }, 400, h); }
    // 2) حد الساعة لكل جهاز (داخل نسخة السيرفر). صانع الجداول له حد خاص تحت لأن الطلب الواحد فيه أكثر من جولة
    if (!(body && body.task === 'sheets')) {
      const list = (hits.get(ip) || []).filter(t => now - t < 3600_000);
      if (list.length >= PER_HOUR) return json({ error: 'limit' }, 429, h);
      hits.delete(ip); list.push(now); hits.set(ip, list);
      // إذا كبرت القائمة نحذف الأقدم بس (ما نمسح الكل، وإلا أي أحد يقدر يصفّر الحد)
      if (hits.size > 5000) { for (const k of hits.keys()) { hits.delete(k); if (hits.size <= 4000) break; } }
    }

    // صانع الجداول
    if (body && body.task === 'sheets') {
      const messages = cleanMsgs(body.messages);
      if (!messages) return json({ error: 'bad' }, 400, h);
      const tools = (Array.isArray(body.tools) ? body.tools : []).filter(t => t && SHEETS_TOOLS.has(t.name) && t.input_schema && typeof t.input_schema === 'object')
        .map(t => ({ name: t.name, description: String(t.description || '').slice(0, 4000), input_schema: t.input_schema }));
      if (textSize(messages) > SHEETS_MAX_CHARS) return json({ error: 'big' }, 413, h);
      const hl = (sheetHits.get(ip) || []).filter(t => now - t < 3600_000);
      if (hl.length >= SHEETS_PER_HOUR) return json({ error: 'limit' }, 429, h);
      const last = messages[messages.length - 1];
      const fresh = last.role === 'user' && !(Array.isArray(last.content) && last.content.some(b => b.type === 'tool_result'));
      // الجولات اللي بعد أول جولة لازم تجي بتذكرة من نفس العنوان (وإلا ما تنحسب وتنرفض)
      // فترة انتقال قصيرة: الصفحات المفتوحة من قبل التحديث ما ترسل تذكرة، فنسمح لها لين RID_ENFORCE
      const strict = env.RID_STRICT || now >= RID_ENFORCE || body.rid !== undefined;
      if (!fresh && strict && !(await checkRid(env, ip, body.rid))) return json({ error: 'bad' }, 400, h);
      const dev = typeof body.dev === 'string' && /^[A-Za-z0-9-]{8,40}$/.test(body.dev) ? body.dev : 'x';
      const day = new Date().toISOString().slice(0, 10), dk = ip + '|' + day;
      // الحد اليومي محفوظ في KV (مفتاح واحد لكل عنوان: المجموع + كل جهاز)، والعداد اللي في الذاكرة احتياط
      let rec = sheetDay.get(dk) || { t: 0, d: {} };
      if (fresh && env.LIMITS) { try { const v = await env.LIMITS.get('d:' + dk); if (v) { const o = /^\d+$/.test(v) ? { t: +v, d: {} } : JSON.parse(v); if (o && o.t >= rec.t) rec = { t: +o.t || 0, d: o.d && typeof o.d === 'object' ? o.d : {} }; } } catch (e) {} }
      if (fresh && ((rec.d[dev] || 0) >= SHEETS_PER_DAY || rec.t >= SHEETS_IP_DAY)) return json({ error: 'daily' }, 429, h);
      sheetHits.delete(ip); hl.push(now); sheetHits.set(ip, hl);
      let rid = null;
      if (fresh) {
        rec = { t: rec.t + 1, d: { ...rec.d, [dev]: (rec.d[dev] || 0) + 1 } };
        if (Object.keys(rec.d).length > 300) rec.d = Object.fromEntries(Object.entries(rec.d).slice(-300));
        sheetDay.set(dk, rec); rid = await makeRid(env, ip);
        if (env.LIMITS) { try { await env.LIMITS.put('d:' + dk, JSON.stringify(rec), { expirationTtl: 60 * 60 * 30 }); } catch (e) { console.log('kv put', e && e.message); } }
      }
      const hx = rid ? { ...h, 'X-Rid': rid } : h;
      if (sheetHits.size > 5000) { for (const k of sheetHits.keys()) { sheetHits.delete(k); if (sheetHits.size <= 4000) break; } }
      if (sheetDay.size > 20000) { for (const k of sheetDay.keys()) { if (!k.endsWith(day)) sheetDay.delete(k); } if (sheetDay.size > 20000) sheetDay.clear(); }
      // كاش التعليمات والمحادثة: التعليمات الطويلة تنحسب بعُشر السعر من ثاني جولة، والجولات مع الأدوات تعيد استخدام اللي قبلها
      const lastMsg = messages[messages.length - 1];
      if (typeof lastMsg.content === 'string') lastMsg.content = [{ type: 'text', text: lastMsg.content }];
      lastMsg.content[lastMsg.content.length - 1] = { ...lastMsg.content[lastMsg.content.length - 1], cache_control: { type: 'ephemeral' } };
      const stream = body.stream === true;
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: SHEETS_MODEL, max_tokens: 16000, system: [{ type: 'text', text: SHEETS_RULES, cache_control: { type: 'ephemeral' } }], messages, ...(tools.length ? { tools } : {}), ...(stream ? { stream: true } : {}) }),
      });
      if (!r.ok) { let detail = ''; try { const e = await r.json(); detail = (e.error && (e.error.type + ': ' + e.error.message)) || ''; } catch (e) {} console.log('sheets claude error', r.status, detail.slice(0, 300)); return json({ error: r.status === 429 || r.status === 529 ? 'busy' : 'ai' }, 502, h); }
      // الرد ينكتب أول بأول عند المستخدم (يمرر البث كما هو)
      if (stream && r.body) return new Response(r.body, { status: 200, headers: { ...hx, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' } });
      const data = await r.json();
      return json({ content: data.content || [], stop_reason: data.stop_reason }, 200, hx);
    }

    // التدقيق الإملائي العربي، وتصحيح القرامر الإنجليزي
    if (body && (body.task === 'imla' || body.task === 'grammar')) {
      const en = body.task === 'grammar', text = body.text;
      if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) return json({ error: 'text' }, 400, h);
      if (en && !/[A-Za-z]{2,}/.test(text)) return json({ error: 'lang' }, 400, h);
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: 8000, system: en ? GRAMMAR : IMLA, messages: [{ role: 'user', content: '<text>\n' + text + '\n</text>' }] }),
      });
      if (!r.ok) { let detail = ''; try { const e = await r.json(); detail = (e.error && (e.error.type + ': ' + e.error.message)) || ''; } catch (e) {} console.log('claude error', r.status, detail.slice(0, 300)); return json({ error: r.status === 429 || r.status === 529 ? 'busy' : 'ai' }, 502, h); }
      const data = await r.json();
      const all = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
      // ناخذ النص اللي بين <out> و </out> (أي كلام ثاني يتجاهل)
      // المرشحين: كل نص داخل out، والرد كامل بدون الوسوم. نختار الأقرب للنص الأصلي (التصحيح = تغيير بسيط)
      const cands = [...all.matchAll(/<out>([\s\S]*?)<\/out>/g)].map(x => x[1]);
      if (cands.length > 1) cands.push(cands.map(c => c.trim()).join('\n')); // أحياناً يحط كل سطر في وسم لحاله
      cands.push(all.replace(/<\/?(out|text)>/g, ''));
      // نقارن الكلمات بعد التوحيد: العربي (الهمزات والتاء المربوطة والألف المقصورة)، والإنجليزي (الحروف الكبيرة والصغيرة)
      const norm = en ? w => w.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']/gu, '').replace(/^'+|'+$/g, '')
        : w => w.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]/gu, '');
      const words = t => t.split(/\s+/).map(norm).filter(Boolean), A = words(text);
      const score = c => { // نسبة الكلمات المشتركة بالترتيب
        const B = words(c); if (!B.length) return 0;
        let prev = new Array(B.length + 1).fill(0);
        for (let i = 0; i < A.length; i++) { const cur = [0]; for (let j = 0; j < B.length; j++) cur.push(A[i] === B[j] ? prev[j] + 1 : Math.max(prev[j + 1], cur[j])); prev = cur; }
        return 2 * prev[B.length] / (A.length + B.length);
      };
      // الجملة القصيرة ممكن يزيد طولها كثير بالتصحيح (he go school ← He goes to school.)
      const short = A.length <= 12, lo = en ? (short ? 0.5 : 0.75) : 0.8, hi = en ? (short ? 2.2 : 1.35) : 1.25, min = en && short ? 0.25 : 0.4;
      const arab = /[\u0621-\u064A]/;
      let out = null, best = -1;
      for (const c of cands) {
        const t = c.replace(/^\s*\n|\n\s*$/g, '').trim(), ratio = t.length / text.trim().length;
        if (ratio < lo || ratio > hi) continue;
        if (!en && /[A-Za-z]{3,}/.test(t.replace(/\S*[@.\/]\S*/g, '')) && !/[A-Za-z]{3,}/.test(text)) continue; // ترجمه للإنجليزي
        if (en && arab.test(t) && !arab.test(text)) continue; // ترجمه للعربي
        const sc = score(t); if (sc > best) { best = sc; out = t; }
      }
      if (out === null || best < min) { console.log(body.task + ' format', all.length); return json({ error: 'ai' }, 502, h); }
      out = en ? out.replace(/ +([,;:!?.](?:\s|$))/g, '$1') : out.replace(/ +([،؛؟!.:])/g, '$1');
      return json({ text: out }, 200, h);
    }

    const image = body && body.image, type = body && body.type;
    if (typeof image !== 'string' || !image || image.length > MAX_B64 || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 200))) return json({ error: 'image' }, 400, h);
    const media = ['image/jpeg', 'image/png', 'image/webp'].includes(type) ? type : 'image/jpeg';

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        system: SYSTEM,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: media, data: image } },
          { type: 'text', text: 'استخرج النص من الصورة.' },
        ] }],
      }),
    });
    if (!r.ok) { let detail = ''; try { const e = await r.json(); detail = (e.error && (e.error.type + ': ' + e.error.message)) || ''; } catch (e) {} console.log('claude error', r.status, detail.slice(0, 300)); return json({ error: r.status === 429 || r.status === 529 ? 'busy' : 'ai' }, 502, h); }
    const data = await r.json();
    let text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
    if (text === '[لا يوجد نص]') text = '';
    return json({ text }, 200, h);
  },
};
