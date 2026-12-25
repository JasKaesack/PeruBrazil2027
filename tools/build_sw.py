# -*- coding: utf-8 -*-
"""更新 sw.js 的檔案清單與版本號（版本號＝所有檔案內容的雜湊）。

用法：python3 tools/build_sw.py .
改過任何檔案後、上傳前跑一次即可。沒跑也能更新，只是離線快取會晚一次造訪才換新。
"""
import hashlib, io, os, re, sys

ROOT = sys.argv[1]
SKIP = ('tools/', 'README', 'sw.js', 'fonts/OFL.txt', 'vendor/THREE-LICENSE', '.')
files = []
for d, _, fs in os.walk(ROOT):
    for f in fs:
        p = os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/')
        if not p.startswith(SKIP) and '/.' not in p:
            files.append(p)
files.sort()
h = hashlib.sha256()
for p in files:
    h.update(p.encode()); h.update(open(os.path.join(ROOT, p), 'rb').read())
ver = h.hexdigest()[:10]
sw = os.path.join(ROOT, 'sw.js')
s = io.open(sw, encoding='utf-8').read()
s, a = re.subn(r"const VERSION = '[^']*';", "const VERSION = '%s';" % ver, s)
s, b = re.subn(r'const FILES = \[[^\]]*\];', 'const FILES = [\n  %s\n];' % ',\n  '.join("'%s'" % p for p in ['./'] + files), s)
if a != 1 or b != 1:
    sys.exit('sw.js 的格式不對')
io.open(sw, 'w', encoding='utf-8').write(s)
print('版本 %s，%d 個檔案' % (ver, len(files)))
