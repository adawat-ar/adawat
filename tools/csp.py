# يحدّث سياسة أمان المحتوى (CSP) في كل صفحات الموقع
# كل سكربت مكتوب داخل الصفحة يحتاج بصمة sha256، فإذا عدّلت أي سكربت داخلي شغّل:
#   python3 tools/csp.py
# وإلا المتصفح بيمنع السكربت والأداة بتتعطل.
import base64, glob, hashlib, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

POLICY = [
    "default-src 'self'",
    "script-src 'self' {hashes} 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://static.cloudflareinsights.com",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: blob: https://fonts.gstatic.com https://cdn.jsdelivr.net",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self' data: blob: https://adawat-ocr.saad-alshmrani.workers.dev https://cdn.jsdelivr.net"
    " https://fonts.googleapis.com https://fonts.gstatic.com https://huggingface.co https://*.huggingface.co https://*.hf.co"
    " https://cloudflareinsights.com",  # إحصائيات Cloudflare Web Analytics
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
]

# صفحات تحتاج استثناء: مكتبة heic2any مبنية بـ Emscripten وتحتاج new Function لتشتغل
EXTRA = {'heic': "'unsafe-eval'"}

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
    return '; '.join(POLICY).replace('{hashes}', ' '.join(hashes)).replace('  ', ' ')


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
    if check and stale:
        print('CSP قديمة في:', *stale, sep='\n  ')
        sys.exit(1)
    print(('محتاجة تحديث: ' if check else 'تحدّثت: ') + str(len(stale)))


if __name__ == '__main__':
    main()
