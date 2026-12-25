# -*- coding: utf-8 -*-
"""產生 js/geo-data.js：地球儀的陸地、各城市場景的海岸線、的的喀喀湖。

資料：Natural Earth（public domain），GitHub nvkelso/natural-earth-vector。
用法：python3 tools/gen_geo.py js/geo-data.js [快取資料夾]
只用 Python 標準函式庫。第一次執行會下載約 17 MB 到快取資料夾。
"""
import io, json, math, os, sys, urllib.request

DST = sys.argv[1]
CACHE = sys.argv[2] if len(sys.argv) > 2 else '.ne-cache'
BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
# 場景範圍（內容檔 10.1），四周再加 PAD 倍，讓地圖邊緣有東西可以淡出
RANGE = {'S1': (-12.16, -12.00, -77.13, -76.99), 'S4': (-13.03, -12.89, -38.55, -38.30),
         'S5': (-23.00, -22.79, -43.26, -43.14), 'S3': (-15.88, -15.44, -70.23, -69.64)}
PAD = 1.0


def load(name):
    os.makedirs(CACHE, exist_ok=True)
    f = os.path.join(CACHE, name)
    if not os.path.exists(f):
        print('下載', name)
        urllib.request.urlretrieve(BASE + name, f)
    return json.load(io.open(f, encoding='utf-8'))


def polys(gj, want=None):
    """→ [[外環, 內環…], …]"""
    out = []
    for ft in gj['features']:
        if want and not want(ft['properties']):
            continue
        g = ft['geometry']
        out += [g['coordinates']] if g['type'] == 'Polygon' else list(g['coordinates'])
    return out


def simplify(pts, tol):
    """Douglas–Peucker（非遞迴），容許誤差 tol 度。"""
    n = len(pts)
    if n < 4:
        return pts
    keep = [False] * n
    keep[0] = keep[-1] = True
    st = [(0, n - 1)]
    while st:
        a, b = st.pop()
        ax, ay = pts[a][:2]
        bx, by = pts[b][:2]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        best, k = 0, -1
        for i in range(a + 1, b):
            px, py = pts[i][:2]
            d = abs(dx * (ay - py) - (ax - px) * dy) / L if L > 1e-12 else math.hypot(px - ax, py - ay)
            if d > best:
                best, k = d, i
        if best > tol:
            keep[k] = True
            st += [(a, k), (k, b)]
    return [p for p, q in zip(pts, keep) if q]


def clip(ring, x0, y0, x1, y1):
    """Sutherland–Hodgman：把環裁到矩形裡。"""
    def side(pts, inside, cut):
        out = []
        for i, p in enumerate(pts):
            q = pts[i - 1]
            if inside(p):
                if not inside(q):
                    out.append(cut(q, p))
                out.append(p)
            elif inside(q):
                out.append(cut(q, p))
        return out

    def cx(v):
        return lambda a, b: (v, a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]))

    def cy(v):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]), v)
    r = [tuple(p[:2]) for p in ring]
    for ins, cut in ((lambda p: p[0] >= x0, cx(x0)), (lambda p: p[0] <= x1, cx(x1)), (lambda p: p[1] >= y0, cy(y0)), (lambda p: p[1] <= y1, cy(y1))):
        r = side(r, ins, cut)
        if not r:
            return []
    return r


def area(r):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1]))) / 2


def flat(r, d):
    out = []
    for p in r:
        out += [round(p[0], d), round(p[1], d)]
    return out


GEO = {}
# 地球儀：1:50m 陸地，簡化到 0.12°，小於 0.25 平方度的島略過
land = []
for poly in polys(load('ne_50m_land.geojson')):
    for ring in poly:
        r = simplify(ring, 0.12)
        if len(r) >= 5 and area(r) > 0.25:
            land.append([int(round(v * 10)) for v in flat(r, 3)])
GEO['world'] = land          # 單位 0.1 度：[經, 緯, 經, 緯, …]
# 城市場景：1:10m 陸地（跟 ne_10m_coastline 是同一條海岸線，但已經是面）
land10 = polys(load('ne_10m_land.geojson')) + polys(load('ne_10m_minor_islands.geojson'))
for k, (a, b, c, d) in RANGE.items():
    if k == 'S3':
        continue
    pa, pc = (b - a) * PAD, (d - c) * PAD
    box = (c - pc, a - pa, d + pc, b + pa)
    out = []
    for poly in land10:
        r = clip(poly[0], *box)
        if len(r) >= 3:
            out.append(flat(simplify(r + [r[0]], 0.0002)[:-1], 5))
    GEO[k] = out
a, b, c, d = RANGE['S3']
pa, pc = (b - a) * PAD, (d - c) * PAD
box = (c - pc, a - pa, d + pc, b + pa)
lake = []
for poly in polys(load('ne_10m_lakes.geojson'), lambda p: 'Titicaca' in str(p.get('name', '')) + str(p.get('name_alt', ''))):
    for i, ring in enumerate(poly):
        r = clip(ring, *box)
        if len(r) >= 3:
            lake.append({'hole': i > 0, 'ring': flat(simplify(r + [r[0]], 0.0004)[:-1], 5)})
GEO['titicaca'] = lake

txt = ['/* 由 tools/gen_geo.py 產生。資料來源：Natural Earth（public domain），https://github.com/nvkelso/natural-earth-vector */', 'window.GEO = {']
txt += ['  %s: %s,' % (k, json.dumps(v, separators=(',', ':'))) for k, v in GEO.items()]
txt.append('};')
io.open(DST, 'w', encoding='utf-8').write('\n'.join(txt) + '\n')
print('OK', os.path.getsize(DST), 'bytes', {k: (len(v), sum(len(x if isinstance(x, list) else x['ring']) // 2 for x in v)) for k, v in GEO.items()})
