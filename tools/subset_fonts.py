# -*- coding: utf-8 -*-
"""把中文字型裁成「只含網站用到的字」，並產生 css/fonts.css。

用法：python3 tools/subset_fonts.py 解開的fontsource資料夾 .
需要 fonttools 與 brotli（pip install fonttools brotli）。
改過 js/trip-data.js 之後，如果出現沒看過的新字，再跑一次；沒跑也只是那個字改用系統字型。
"""
import glob, io, os, re, shutil, sys
from fontTools import subset
from fontTools.ttLib import TTFont

SRC, ROOT = sys.argv[1], sys.argv[2]
OUT = os.path.join(ROOT, 'fonts')
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(os.path.join(OUT, '*')):
    os.remove(f)

files = [os.path.join(ROOT, 'index.html')] + glob.glob(os.path.join(ROOT, 'js', '*.js'))
used = set()
for f in files:
    if not f.endswith('geo-data.js'):
        used |= set(io.open(f, encoding='utf-8').read())
# 之後加航班常用到的字先放進來，加了新航班也不用重跑字型
used |= set('長榮華航中華星宇台灣虎航國泰達美聯合美國阿拉斯加捷藍南美智利拉丹高爾藍色哥倫比亞巴拿馬墨西哥加拿大日本全日空新加坡大韓韓亞泰國航空公司國際機場航廈轉機直飛經停第一二三四號班機登機門報到櫃檯行李轉盤準時提早延後延誤取消改降返航備降起飛抵達降落飛行中預計實際表定時間更改加班包機聖地牙哥保羅波哥大邁阿密舊金山西雅圖紐瓦克亞特蘭大達拉斯休士頓東京成田羽田仁川香港松山高雄')
used = {c for c in used if ord(c) >= 0x20}
LATIN = set(chr(i) for i in range(0x20, 0x250)) | set('–—‘’“”…•・×→←↑↓−≤≥°¿¡')


def pick(pkg, name):
    hits = glob.glob(os.path.join(SRC, '*' + pkg + '*', '**', 'files', name), recursive=True)
    if not hits:
        sys.exit('找不到 ' + name)
    return hits[0]


def cut(src, dst, chars):
    font = TTFont(src)
    have = set(font.getBestCmap())
    want = sorted(ord(c) for c in chars if ord(c) in have)
    opt = subset.Options()
    opt.flavor, opt.layout_features, opt.hinting, opt.desubroutinize = 'woff2', ['kern', 'palt', 'locl', 'ccmp', 'liga', 'tnum', 'mark', 'mkmk'], False, True
    opt.name_IDs, opt.notdef_outline = ['*'], True
    s = subset.Subsetter(opt)
    s.populate(unicodes=want)
    s.subset(font)
    font.flavor = 'woff2'
    font.save(os.path.join(OUT, dst))
    return want


def ranges(cs):
    out, a, b = [], None, None
    for c in cs:
        if a is None:
            a = b = c
        elif c == b + 1:
            b = c
        else:
            out.append((a, b)); a = b = c
    if a is not None:
        out.append((a, b))
    return ','.join('U+%X' % x if x == y else 'U+%X-%X' % (x, y) for x, y in out)


FACES = [
    ('Montserrat', 'montserrat', 'montserrat-latin-600-normal.woff2', 600, 'normal', 'la'),
    ('Montserrat', 'montserrat', 'montserrat-latin-700-normal.woff2', 700, 'normal', 'la'),
    ('Montserrat', 'montserrat', 'montserrat-latin-800-normal.woff2', 800, 'normal', 'la'),
    ('Cormorant Garamond', 'cormorant-garamond', 'cormorant-garamond-latin-600-italic.woff2', 600, 'italic', 'la'),
    ('Noto Sans TC', 'noto-sans-tc', 'noto-sans-tc-latin-400-normal.woff2', 400, 'normal', 'la'),
    ('Noto Sans TC', 'noto-sans-tc', 'noto-sans-tc-latin-700-normal.woff2', 700, 'normal', 'la'),
    ('Noto Sans TC', 'noto-sans-tc', 'noto-sans-tc-chinese-traditional-400-normal.woff2', 400, 'normal', 'zh'),
    ('Noto Sans TC', 'noto-sans-tc', 'noto-sans-tc-chinese-traditional-700-normal.woff2', 700, 'normal', 'zh'),
    ('Noto Serif TC', 'noto-serif-tc', 'noto-serif-tc-latin-700-normal.woff2', 700, 'normal', 'la'),
    ('Noto Serif TC', 'noto-serif-tc', 'noto-serif-tc-chinese-traditional-700-normal.woff2', 700, 'normal', 'zh'),
]
css = ['/* 由 tools/subset_fonts.py 產生。字型授權：SIL OFL 1.1（見 fonts/OFL.txt）。 */']
total = 0
for fam, pkg, name, wt, st, kind in FACES:
    dst = name.replace('-chinese-traditional', '-tc').replace('-normal', '')
    chars = (used & LATIN) | set('0123456789:.,/%+-–') if kind == 'la' else used - set(chr(i) for i in range(0x20, 0x100))
    if kind == 'la':
        chars |= set(chr(i) for i in range(0x20, 0x7F))
    got = cut(pick(pkg, name), dst, chars)
    size = os.path.getsize(os.path.join(OUT, dst))
    total += size
    css.append("@font-face{font-family:'%s';font-style:%s;font-weight:%d;font-display:swap;src:url(../fonts/%s) format('woff2');unicode-range:%s}" % (fam, st, wt, dst, ranges(got)))
    print('%-46s %4d 字 %7.1f KB' % (dst, len(got), size / 1024))
io.open(os.path.join(ROOT, 'css', 'fonts.css'), 'w', encoding='utf-8').write('\n'.join(css) + '\n')
lic = sorted(glob.glob(os.path.join(SRC, '*', 'LICENSE*')) + glob.glob(os.path.join(SRC, '*', '*', 'LICENSE*')))
txt = []
for f in lic:
    t = io.open(f, encoding='utf-8').read().strip()
    if 'Open Font License' in t or 'OPEN FONT LICENSE' in t:
        txt.append('=' * 12 + ' ' + os.path.basename(os.path.dirname(f) if os.path.basename(os.path.dirname(f)) != 'package' else os.path.dirname(os.path.dirname(f))) + ' ' + '=' * 12 + '\n' + t)
io.open(os.path.join(OUT, 'OFL.txt'), 'w', encoding='utf-8').write('\n\n'.join(txt) + '\n')
print('合計 %.0f KB；網站用到 %d 個不同的字；授權檔 %d 份' % (total / 1024, len(used), len(txt)))
