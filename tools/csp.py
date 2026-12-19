# يحدّث سياسة أمان المحتوى (CSP) في كل صفحات الموقع
# كل سكربت وكل <style> مكتوب داخل الصفحة يحتاج بصمة sha256، فإذا عدّلت أي سكربت أو <style> داخلي شغّل:
#   python3 tools/csp.py
# وإلا المتصفح بيمنع السكربت (والأداة بتتعطل) أو التنسيق (والصفحة بتخرب).
# ممنوع style="…" داخل الـ HTML (حتى داخل نص يتحط بـ innerHTML): استخدم كلاس في style.css، أو el.style من الجافاسكربت.
import base64, glob, hashlib, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

POLICY = [
    "default-src 'self'",
    "script-src 'self' {hashes} 'wasm-unsafe-eval' https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/ https://static.cloudflareinsights.com",
    "worker-src 'self' blob:",
    "style-src 'self' {styles} https://fonts.googleapis.com",
    "font-src 'self' data: blob: https://fonts.gstatic.com https://cdn.jsdelivr.net",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self' data: blob: https://adawat-ocr.saad-alshmrani.workers.dev https://cdn.jsdelivr.net"
    " https://fonts.googleapis.com https://fonts.gstatic.com https://huggingface.co https://*.huggingface.co https://*.hf.co"
    " https://cloudflareinsights.com"  # إحصائيات Cloudflare Web Analytics
    " https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com",  # حساب أدوات (Firebase)
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
]

# صفحات تحتاج استثناء: مكتبة heic2any مبنية بـ Emscripten وتحتاج new Function لتشتغل
EXTRA = {'heic': "'unsafe-eval'",
         # صفحة حسابي: نافذة الدخول بقوقل (Firebase) تحتاج سكربت قوقل وإطار صفحة الدخول
         'hesabi': "https://apis.google.com"}

# صانع الجداول يبني الجدول بـ style داخل العناصر (ارتفاع الصفوف، الأعمدة المثبتة)، فنسمح بالـ style داخل العناصر بس
# (الـ <style> والسكربتات تبقى بالبصمة)
DIRECTIVES = {'jadawel': ["style-src-attr 'unsafe-inline'"],
              'hesabi': ["frame-src 'self' https://adawat-ed363.firebaseapp.com https://accounts.google.com"]}

# Cloudflare Turnstile: إذا انحط مفتاح الموقع في ai.js (TURNSTILE_SITEKEY)، صفحات الذكاء الاصطناعي بس (اللي تستورد ai.js)
# تسمح بسكربت التحدي وإطاره من challenges.cloudflare.com. وهو فاضي: ولا صفحة تتغير
TURNSTILE = 'https://challenges.cloudflare.com'


SITEKEY = re.compile(r"""export\s+const\s+TURNSTILE_SITEKEY\s*=\s*(['"`])([^'"`]*)\1""")
SITEKEY_WARN = []


def turnstile_on():
    """مفتاح الموقع بأي نوع علامات تنصيص ('…' أو "…" أو `…`). إذا السطر موجود بس ما انقرا، نحذّر (--check يفشل)
    عشان ما تنطفي سياسة Turnstile بصمت وكل طلبات الذكاء ترجع human"""
    try:
        src = open(os.path.join(ROOT, 'ai.js'), encoding='utf-8').read()
    except OSError:
        return False
    m = SITEKEY.search(src)
    if not m:
        if 'TURNSTILE_SITEKEY' in src and not SITEKEY_WARN:
            SITEKEY_WARN.append('تحذير: ما قدرت أقرأ TURNSTILE_SITEKEY في ai.js (اكتبه كذا: export const TURNSTILE_SITEKEY = \'…\';)، فسياسة Turnstile ما انضافت')
        return False
    return bool(m.group(2).strip())


STYLE = re.compile(r'<style(?:\s[^>]*)?>(.*?)</style>', re.S)
INLINE = re.compile(r'<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>', re.S)
META = re.compile(r'<meta http-equiv="Content-Security-Policy" content="[^"]*">')


def build(html, page=''):
    hashes = []
    for attrs, body in INLINE.findall(html):
        if 'application/ld+json' in attrs:
            continue  # بيانات، ما تنفّذ
        d = base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode()
        hashes.append(f"'sha256-{d}'")
    if page in EXTRA:
        hashes.append(EXTRA[page])
    sh = []
    for body in STYLE.findall(html):
        d = base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode()
        if f"'sha256-{d}'" not in sh:
            sh.append(f"'sha256-{d}'")
    policy, extra = list(POLICY), list(DIRECTIVES.get(page, []))
    if turnstile_on() and 'ai.js?v=' in html:
        policy = [p.replace('{hashes}', '{hashes} ' + TURNSTILE) if p.startswith('script-src') else p for p in policy]
        if any(d.startswith('frame-src') for d in extra):
            extra = [d + ' ' + TURNSTILE if d.startswith('frame-src') else d for d in extra]
        else:
            extra.append('frame-src ' + TURNSTILE)
    return '; '.join(policy + extra).replace('{hashes}', ' '.join(hashes)).replace('{styles}', ' '.join(sh)).replace('  ', ' ')


def main():
    check = '--check' in sys.argv
    stale = []
    for f in sorted(glob.glob(os.path.join(ROOT, '**', '*.html'), recursive=True)):
        html = open(f, encoding='utf-8').read()
        if not META.search(html):
            continue
        new = META.sub(f'<meta http-equiv="Content-Security-Policy" content="{build(html, os.path.basename(os.path.dirname(f)))}">', html, count=1)
        if new != html:
            stale.append(os.path.relpath(f, ROOT))
            if not check:
                open(f, 'w', encoding='utf-8').write(new)
    for w in SITEKEY_WARN:
        print(w, file=sys.stderr)
    if check and stale:
        print('CSP قديمة في:', *stale, sep='\n  ')
        sys.exit(1)
    if check and SITEKEY_WARN:
        sys.exit(1)
    print(('محتاجة تحديث: ' if check else 'تحدّثت: ') + str(len(stale)))


if __name__ == '__main__':
    main()
