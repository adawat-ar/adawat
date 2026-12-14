// حساب أدوات: زر «حسابي» في أعلى الصفحة، ومزامنة الإعدادات للي سجّل دخول
// - Firebase ما ينحمّل أبداً للزوار اللي ما سجلوا دخول (ولا تروح أي بيانات لأي مكان)
// - الإعدادات اللي تنحفظ في الحساب محددة في SYNC (ولازم تكون نفسها في firebase/firestore.rules)
// - قاعدة البيانات في الدمام (me-central2)، وكل مستخدم يوصل لسجله بس

export const CFG = {
  apiKey: 'AIzaSyAtnWa3USjoFdxcACIjJwErVx7jo_43tFc',
  authDomain: 'adawat-ed363.firebaseapp.com',
  projectId: 'adawat-ed363',
  storageBucket: 'adawat-ed363.firebasestorage.app',
  messagingSenderId: '910702698552',
  appId: '1:910702698552:web:629ff6c0d33d223d8606cd',
};
// المفتاح في جهاز المستخدم ← وصفه للعرض في صفحة حسابي
export const SYNC = {
  'salah-city': 'مدينة مواقيت الصلاة',
};
const FLAG = 'adawat_acct', VER = 1;
const ROOT = new URL('./', import.meta.url);
const ls = (() => { try { const s = window.localStorage; s.getItem('x'); return s; } catch (e) { return null; } })();

let F = null, ready = null;
// تحميل Firebase وتشغيله مرة وحدة بس
export function fb() {
  if (ready) return ready;
  ready = (async () => {
    const m = await import(new URL('assets/lib/firebase-lite.js', ROOT).href);
    const app = m.initializeApp(CFG);
    const auth = m.initializeAuth(app, { persistence: [m.indexedDBLocalPersistence, m.browserLocalPersistence] });
    auth.languageCode = 'ar';
    const db = m.getFirestore(app);
    // للاختبار المحلي بس: يشتغل على المحاكي إذا الصفحة على localhost ومعها ?emu=1
    if (location.hostname === 'localhost' && new URLSearchParams(location.search).has('emu')) {
      m.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      m.connectFirestoreEmulator(db, '127.0.0.1', 8085);
    }
    F = { m, app, auth, db };
    m.onAuthStateChanged(auth, u => {
      if (ls) { try { u ? ls.setItem(FLAG, '1') : ls.removeItem(FLAG); } catch (e) {} }
      paintBtn(u);
      if (u && u.emailVerified) sync(u).catch(() => {});
    });
    return F;
  })();
  return ready;
}

/* ---------- المزامنة ---------- */
let remote = null, pushT = 0, applying = false, hooked = false;
const localSettings = () => { const o = {}; if (!ls) return o; for (const k of Object.keys(SYNC)) { const v = ls.getItem(k); if (v != null) o[k] = v; } return o; };
let syncing = null;
export function sync(u) {
  // مرة وحدة لكل مستخدم في الصفحة (حتى لو انطلبت من أكثر من مكان)
  if (syncing && syncing.uid === u.uid) return syncing.p;
  const p = doSync(u).catch(e => { syncing = null; throw e; });
  syncing = { uid: u.uid, p };
  return p;
}
async function doSync(u) {
  const { m, db } = F;
  const ref = m.doc(db, 'users', u.uid);
  const snap = await m.getDoc(ref);
  const local = localSettings();
  if (!snap.exists()) {
    remote = { createdAt: null, settings: local };
    await write(u);
  } else {
    const d = snap.data();
    remote = { createdAt: d.createdAt, settings: { ...(d.settings || {}) } };
    // الحساب هو المرجع: إعداداته تنطبق على هالجهاز، وأي إعداد موجود هنا بس ينضاف للحساب
    applying = true;
    try { for (const [k, v] of Object.entries(remote.settings)) if (k in SYNC && ls && ls.getItem(k) !== v) ls.setItem(k, v); }
    finally { applying = false; }
    const missing = Object.keys(local).filter(k => !(k in remote.settings));
    // إعدادات قديمة ما عادت تنحفظ في الحساب: تنشال منه
    const stale = Object.keys(remote.settings).some(k => !(k in SYNC));
    if (missing.length || stale) { for (const k of missing) remote.settings[k] = local[k]; await write(u); }
  }
  hook();
  document.dispatchEvent(new CustomEvent('adawat:synced'));
}
async function write(u) {
  const { m, db } = F;
  const settings = {};
  for (const [k, v] of Object.entries(remote.settings)) if (k in SYNC && typeof v === 'string') settings[k] = v;
  const data = { v: VER, email: u.email, createdAt: remote.createdAt || m.serverTimestamp(), updatedAt: m.serverTimestamp(), settings };
  await m.setDoc(m.doc(db, 'users', u.uid), data);
  if (!remote.createdAt) { const s = await m.getDoc(m.doc(db, 'users', u.uid)); remote.createdAt = s.data().createdAt; }
}
// أي تغيير على إعداد من الإعدادات المحددة ينحفظ في الحساب (بعد ثانيتين، وكل التغييرات مع بعض)
function hook() {
  if (hooked || !ls) return; hooked = true;
  const S = Storage.prototype, set = S.setItem, rem = S.removeItem;
  const touched = (store, k) => { if (store === ls && k in SYNC && !applying) schedule(); };
  S.setItem = function (k, v) { set.call(this, k, v); touched(this, k); };
  S.removeItem = function (k) { rem.call(this, k); touched(this, k); };
  addEventListener('pagehide', () => { if (pushT) { clearTimeout(pushT); pushT = 0; push(); } });
}
function schedule() { clearTimeout(pushT); pushT = setTimeout(() => { pushT = 0; push(); }, 2000); }
async function push() {
  const u = F && F.auth.currentUser;
  if (!u || !u.emailVerified || !remote) return;
  remote.settings = localSettings();
  try { await write(u); } catch (e) { /* بدون إنترنت: ينحفظ المرة الجاية */ }
}

/* ---------- زر «حسابي» ---------- */
let btn = null;
function paintBtn(u) {
  if (!btn) return;
  btn.textContent = '';
  if (u) { const dot = document.createElement('i'); btn.append(dot); }
  btn.append(document.createTextNode(u ? 'حسابي' : 'دخول'));
  btn.title = u ? (u.email || 'حسابي') : 'سجّل دخول عشان تنحفظ إعداداتك في كل أجهزتك';
}
function addBtn() {
  const host = document.querySelector('header .in');
  if (!host || host.querySelector('.acct') || location.pathname.includes('/hesabi/')) return;
  btn = document.createElement('a');
  btn.className = 'acct';
  btn.href = new URL('hesabi/', ROOT).href;
  host.prepend(btn);
  paintBtn(signedHere() ? {} : null);
}
export const signedHere = () => !!(ls && ls.getItem(FLAG));

// تشغيل تلقائي: الزر دايماً، و Firebase بس إذا هالجهاز مسجّل دخول
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addBtn, { once: true }); else addBtn();
if (signedHere()) fb().catch(() => {});
