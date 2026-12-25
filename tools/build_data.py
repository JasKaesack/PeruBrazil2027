# -*- coding: utf-8 -*-
"""把「秘魯巴西2027_網站行程內容.md」轉成 js/trip-data.js。

用法：python3 tools/build_data.py 內容檔.md js/trip-data.js

原則：
- 行程的事實逐字取自內容檔；這裡只負責拆成欄位。
- EDITS 是唯一會改字的地方：只處理「本檔」「前次對話」「第 N 節」這類指向檔案本身的字眼，
  日期、時間、價格、名稱、海拔、座標、網址都不動。每一條都必須剛好命中指定次數，否則停止。
- DAY_META、SHORT、LANDMARK_ID、BLOCK_SOURCES 是網站版面需要的對應表，不含新的行程事實。
- DECISIONS 段落是使用者看過網站後的決定（不改內容檔，每次產生時套用）。
"""
import io, json, re, sys

SRC, DST = sys.argv[1], sys.argv[2]
raw = io.open(SRC, encoding='utf-8').read()

EDITS = [
    ('（起降時刻不在本檔）', '（起降時刻未提供）', 1),
    ('行程細節尚未規劃（前次對話介紹過歷史城區 Pelourinho；本檔未附來源）', '行程細節尚未規劃（討論過歷史城區 Pelourinho，未附來源）', 1),
    ('（英文、西班牙文信件草稿已在前次對話提供）', '（英文、西班牙文信件草稿已備妥）', 1),
    ('本檔無法確認最新版本', '無法確認最新版本', 1),
    ('先前對話曾查到一般販售期', '先前查到一般販售期', 1),
    ('【待訂：候選 3 家，見第 5 節】', '【待訂：候選 3 家】（見[[stay|住宿]]）', 1),
    ('（詳見第 12 節）', '（詳見[[special|特別的日子]]）', 1),
    ('| 機票（見第 4 節） |', '| 機票（見[[transport|航班與交通]]） |', 1),
    ('| 庫斯科飯店 | — | 見第 5 節 |', '| 庫斯科飯店 | — | 見[[stay|住宿]] |', 1),
    ('出發前和醫師討論（見 8.2）', '出發前和醫師討論（見[[health|健康]]）', 1),
    ('通訊（SIM／eSIM）與換匯管道尚未整理（參考網站有這一區）', '通訊（SIM／eSIM）與換匯管道尚未整理', 1),
    ('| 第 12 節 |', '| [[special|特別的日子]] |', 1),
    ('見 17.1；丙只出現在秘魯段（6/19–7/2）', '中性的戶外服裝，只用外套顏色區分：甲橘色、乙藍色、丙綠色（設計建議）；丙只出現在秘魯段（6/19–7/2）', 1),
    ('服裝細節本檔未查證：用簡化的儀式服裝示意，不附說明文字', '服裝細節【未查證】，只用簡化的服裝示意', 1),
    ('| 球迷 | 同 B3 |', '| 球迷 | 黃綠色系上衣【未查證：一般常識】；不畫任何官方隊徽或品牌標誌 |', 1),
]
text = raw
for a, b, n in EDITS:
    c = text.count(a)
    if c != n:
        sys.exit('EDITS 命中 %d 次（預期 %d）：%s' % (c, n, a))
    text = text.replace(a, b)
LINES = text.split('\n')


# ───────── 切段 ─────────
def block(start_pat, level):
    """回傳標題符合 start_pat 的段落內容（到同級或更高級標題為止）。"""
    out, on = [], False
    for l in LINES:
        m = re.match(r'^(#{1,6}) (.*)$', l)
        if m:
            if on and len(m.group(1)) <= level:
                break
            if not on and len(m.group(1)) == level and re.search(start_pat, m.group(2)):
                on = True
                continue
        if on:
            out.append(l)
    if not on:
        sys.exit('找不到段落：' + start_pat)
    return out


def until_sub(ls):
    out = []
    for l in ls:
        if re.match(r'^#{1,6} ', l):
            break
        out.append(l)
    return out


def split_row(l):
    """拆表格列；[[a|b]] 裡的直線不算分隔。"""
    l = re.sub(r'\[\[([^\]|]+)\|([^\]]+)\]\]', lambda m: '[[%s\x00%s]]' % (m.group(1), m.group(2)), l.strip())
    return [c.strip().replace('\x00', '|') for c in l.strip('|').split('|')]


def table(ls, nth=0):
    tabs, cur = [], []
    for l in ls + ['']:
        if re.match(r'^\s*\|', l):
            cur.append(split_row(l))
        elif cur:
            tabs.append(cur)
            cur = []
    t = tabs[nth]
    return t[0], [r for r in t[2:]]


def tree(ls):
    """巢狀清單 → 字串或 [文字, [子項…]]；跳過表格、引言、空行。"""
    root = []
    stack = [(-1, root)]
    for l in ls:
        m = re.match(r'^(\s*)(?:[-*]|\d+\.) (.*)$', l)
        if not m or re.match(r'^\s*\|', l):
            continue
        ind, t = len(m.group(1)), m.group(2).strip()
        while stack and stack[-1][0] >= ind:
            stack.pop()
        node = [t, []]
        stack[-1][1].append(node)
        stack.append((ind, node[1]))

    def slim(ns):
        return [n[0] if not n[1] else [n[0], slim(n[1])] for n in ns]
    return slim(root)


def quotes(ls):
    return [re.sub(r'^>\s?(- )?', '', l).strip() for l in ls if l.startswith('>') and l.strip('> ').strip()]


def drop(ns, *pats):
    """移除寫給製作者看的項目（用開頭比對），每個樣式都要命中。"""
    out = list(ns)
    for p in pats:
        k = [n for n in out if (n if isinstance(n, str) else n[0]).startswith(p)]
        if len(k) != 1:
            sys.exit('drop 命中 %d：%s' % (len(k), p))
        out.remove(k[0])
    return out


# ───────── 對應表（版面用） ─────────
L_, C_, P_, S_, R_, A_, N_ = ('America/Los_Angeles', 'America/Lima', 'America/Lima', 'America/Bahia',
                              'America/Sao_Paulo', 'America/Lima', 'America/New_York')
# scene, focus, 日期籤地名, 城市, 時區, 氣候列(地點開頭, 月份, 是否只是參考), 地圖連結
DAY_META = {
    1: ('S0', 'LAX', '洛杉磯', '洛杉磯', L_, None, ['TPE', 'LAX']),
    2: ('S1', 'LIM_MIRA', '利馬', '利馬', C_, ('利馬', '6 月', 0), ['LAX', 'LIM', 'LIM_MIRA', 'LIM_BARR']),
    3: ('S1', 'LIM_MIRA', '利馬', '利馬', C_, ('利馬', '6 月', 0), ['LIM_PLAZA', 'LIM_PUCL', 'LIM_MIRA', 'LIM_BARR']),
    4: ('S2', 'MORAY', '聖谷', '庫斯科', C_, ('庫斯科', '6 月', 1), ['LIM', 'CUZ', 'CUS_CATH', 'CHIN', 'MORAY', 'SALT', 'URUB', 'OLLA']),
    5: ('S2', 'PISAC', 'Pisac', '庫斯科', C_, ('庫斯科', '6 月', 1), ['OLLA', 'URUB', 'PISAC']),
    6: ('S2', 'CUS_CATH', '庫斯科', '庫斯科', C_, ('庫斯科', '6 月', 0), ['PISAC', 'CUS_CATH']),
    7: ('S2', 'CUS_SACS', '太陽祭', '庫斯科', C_, ('庫斯科', '6 月', 0), ['CUS_QORI', 'CUS_CATH', 'CUS_SACS']),
    8: ('S2', 'PATA', '古道 1', '庫斯科', C_, ('庫斯科', '6 月', 1), ['PATA']),
    9: ('S2', 'WARMI', '古道 2', '庫斯科', C_, ('庫斯科', '6 月', 1), ['WARMI']),
    10: ('S2', 'WINAY', '古道 3', '庫斯科', C_, ('庫斯科', '6 月', 1), ['RUNKU', 'SAYAC', 'PUYU', 'WINAY']),
    11: ('S2', 'MAPI', '馬丘比丘', '庫斯科', C_, ('庫斯科', '6 月', 1), ['INTI', 'MAPI', 'HUAY', 'AGUAS']),
    12: ('S2', 'CUS_QORI', '庫斯科', '庫斯科', C_, ('庫斯科', '6 月', 0), ['CUS_CATH', 'CUS_QORI']),
    13: ('S3', 'PUNO', '普諾', '普諾', P_, ('普諾', '6 月', 0), ['PUNO']),
    14: ('S3', 'TAQU', '湖上', '普諾', P_, ('普諾', '7 月', 0), ['PUNO', 'UROS', 'TAQU']),
    15: ('S3', 'SILL', 'Sillustani', '普諾', P_, ('普諾', '7 月', 0), ['SILL', 'JUL', 'LIM']),
    16: ('S4', 'SSA_PELO', '薩爾瓦多', '薩爾瓦多', S_, ('薩爾瓦多', '7 月', 0), ['BSB', 'SSA', 'SSA_PELO']),
    17: ('S4', 'SSA_LACE', '薩爾瓦多', '薩爾瓦多', S_, ('薩爾瓦多', '7 月', 0), ['SSA_PELO', 'SSA_LACE', 'SSA_FONT']),
    18: ('S4', 'SSA_LACE', '薩爾瓦多', '薩爾瓦多', S_, ('薩爾瓦多', '7 月', 0), ['SSA_PELO', 'SSA_CATH', 'SSA_LACE', 'SSA_BARRA']),
    19: ('S4', 'SSA_LACE', '薩爾瓦多', '薩爾瓦多', S_, ('薩爾瓦多', '7 月', 0), ['SSA_PELO', 'SSA_CATH', 'SSA_LACE', 'SSA_BARRA']),
    20: ('S5', 'SDU', '里約', '里約', R_, ('里約', '7 月', 0), ['SSA', 'SDU', 'RIO_MARA']),
    21: ('S5', 'RIO_COPA', '里約', '里約', R_, ('里約', '7 月', 0), ['RIO_CHRI', 'RIO_SUGA', 'RIO_COPA', 'RIO_IPAN']),
    22: ('S5', 'RIO_COPA', '里約', '里約', R_, ('里約', '7 月', 0), ['RIO_CHRI', 'RIO_SUGA', 'RIO_COPA', 'RIO_IPAN']),
    23: ('S5', 'RIO_COPA', '里約', '里約', R_, ('里約', '7 月', 0), ['RIO_CHRI', 'RIO_SUGA', 'RIO_COPA', 'RIO_IPAN']),
    24: ('S5', 'GIG', '飛紐約', '里約', R_, ('里約', '7 月', 0), ['GIG']),
    25: ('S6', 'JFK', '紐約', '紐約', N_, None, ['JFK']),
}
# 尚未規劃的日子，地圖連結只是「這一區的地標」，不是行程
REF_DAYS = {3, 12, 17, 18, 19, 21, 22, 23}

SHORT = {  # 地圖標籤用的短名：[中文或慣用名, 原文]
    'TPE': ['台北', 'TPE'], 'LAX': ['洛杉磯', 'LAX'], 'LIM': ['利馬機場', 'LIM'], 'LIM_MIRA': ['Miraflores', ''],
    'LIM_BARR': ['Barranco', ''], 'LIM_PLAZA': ['利馬武器廣場', 'Plaza Mayor'], 'LIM_PUCL': ['Huaca Pucllana', ''],
    'CUZ': ['庫斯科機場', 'CUZ'], 'CUS_CATH': ['庫斯科大教堂', 'Cusco'], 'CUS_QORI': ['Coricancha', '太陽神殿'],
    'CUS_SACS': ['Sacsayhuamán', ''], 'CHIN': ['Chinchero', ''], 'MORAY': ['Moray', ''], 'MARAS': ['Maras 村', ''],
    'SALT': ['Maras 鹽田', ''], 'URUB': ['Urubamba', ''], 'OLLA': ['Ollantaytambo', ''], 'PISAC': ['Pisac', ''],
    'PATA': ['Patallacta', '古道起點附近'], 'WARMI': ['Warmi Wañusqa', '埡口'], 'RUNKU': ['Runkuraqay', ''],
    'SAYAC': ['Sayacmarca', ''], 'PUYU': ['Puyupatamarca', ''], 'WINAY': ['Wiñay Wayna', ''],
    'INTI': ['太陽門', 'Inti Punku'], 'MAPI': ['馬丘比丘', 'Machu Picchu'], 'HUAY': ['Huayna Picchu', ''],
    'AGUAS': ['熱水鎮', 'Aguas Calientes'], 'PK_SALK': ['Salkantay', ''], 'PK_VERO': ['Verónica', ''],
    'PK_CHIC': ['Chicón', ''], 'PK_PITU': ['Pitusiray', ''], 'PK_AUSA': ['Ausangate', ''],
    'PUNO': ['普諾', 'Puno'], 'TITI': ['的的喀喀湖', 'Titicaca'], 'UROS': ['Uros 浮島', ''], 'TAQU': ['Taquile 島', ''],
    'SILL': ['Sillustani', ''], 'UMAYO': ['Umayo 湖', ''], 'JUL': ['Juliaca 機場', 'JUL'], 'BSB': ['巴西利亞', 'BSB'],
    'SSA': ['薩爾瓦多機場', 'SSA'], 'SSA_PELO': ['Largo do Pelourinho', '歷史城區'], 'SSA_CATH': ['薩爾瓦多主教座堂', ''],
    'SSA_LACE': ['Lacerda 電梯', ''], 'SSA_MERC': ['Mercado Modelo', ''], 'SSA_BARRA': ['Barra 堡壘與燈塔', ''],
    'SSA_FONT': ['Arena Fonte Nova', ''], 'SDU': ['Santos Dumont 機場', 'SDU'], 'GIG': ['Galeão 機場', 'GIG'],
    'RIO_CHRI': ['基督像', 'Cristo Redentor'], 'RIO_CORC': ['Corcovado 山', ''], 'RIO_SUGA': ['糖麵包山', 'Pão de Açúcar'],
    'RIO_COPA': ['Copacabana', ''], 'RIO_IPAN': ['Ipanema', ''], 'RIO_LAGO': ['Rodrigo de Freitas 潟湖', ''],
    'RIO_MARA': ['Maracanã 球場', ''], 'RIO_LAPA': ['Carioca 水道橋', 'Arcos da Lapa'], 'JFK': ['甘迺迪機場', 'JFK'],
    'NYC_TSQ': ['時代廣場', 'Times Square'], 'NYC_LIB': ['自由女神像', ''],
}
LANDMARK_ID = {
    '武器廣場（Plaza Mayor）': ['LIM_PLAZA'], 'Huaca Pucllana': ['LIM_PUCL'], 'Miraflores': ['LIM_MIRA'], 'Barranco': ['LIM_BARR'],
    '庫斯科大教堂': ['CUS_CATH'], 'Coricancha': ['CUS_QORI'], 'Sacsayhuamán': ['CUS_SACS'], 'Chinchero': ['CHIN'], 'Moray': ['MORAY'],
    'Maras 鹽田': ['SALT'], 'Ollantaytambo': ['OLLA'], 'Pisac': ['PISAC'], '印加古道': ['PATA'], 'Wiñay Wayna': ['WINAY'],
    'Puyupatamarca': ['PUYU'], '太陽門': ['INTI'], '馬丘比丘': ['MAPI'], 'Huayna Picchu': ['HUAY'], '熱水鎮': ['AGUAS'],
    '雪山（Salkantay、Verónica、Chicón、Pitusiray）': ['PK_SALK', 'PK_VERO', 'PK_CHIC', 'PK_PITU'],
    '的的喀喀湖': ['TITI'], 'Uros 浮島': ['UROS'], 'Taquile 島': ['TAQU'], 'Sillustani': ['SILL'], 'Umayo 湖': ['UMAYO'], '普諾': ['PUNO'],
    '歷史城區（Pelourinho）': ['SSA_PELO'], 'Largo do Pelourinho': ['SSA_PELO'], '主教座堂': ['SSA_CATH'], 'Lacerda 電梯': ['SSA_LACE'],
    'Mercado Modelo': ['SSA_MERC'], 'Santo Antônio da Barra 堡壘與燈塔': ['SSA_BARRA'], 'Arena Fonte Nova': ['SSA_FONT'],
    '基督像': ['RIO_CHRI'], 'Corcovado 山': ['RIO_CORC'], '糖麵包山': ['RIO_SUGA'], 'Copacabana': ['RIO_COPA'],
    'Maracanã 球場': ['RIO_MARA'], 'Carioca 水道橋': ['RIO_LAPA'], '自由女神像': ['NYC_LIB'], '時代廣場': ['NYC_TSQ'],
}
BLOCK_SOURCES = {  # 每個區塊對應第 14 節的哪些來源
    'about': ['S52', 'S60', 'S61', 'S62', 'S63', 'S64', 'S65', 'S66', 'S67', 'S68', 'S100', 'S97'],
    'timeline': ['S52', 'S66', 'S69', 'S84', 'S87', 'S08', 'S11'],
    'safety': ['S03', 'S04'],
    'food': ['S85', 'S89'],
    'cards': ['S52', 'S58', 'S69', 'S84', 'S85', 'S86', 'S87', 'S88', 'S89', 'S90', 'S91'],
    'people': ['S52', 'S58', 'S60', 'S63', 'S64'] + ['S%d' % i for i in range(69, 92)],
    'overview': ['S21', 'S52'],
    'transport': ['S21', 'S22', 'S24', 'S25', 'S27', 'S28', 'S29', 'S30', 'S31', 'S32', 'S33', 'S34', 'S04', 'S41', 'S42', 'S43', 'S44', 'S45', 'S46', 'S01'],
    'days': ['S01', 'S04', 'S05', 'S06', 'S07', 'S08', 'S12', 'S21', 'S22', 'S23', 'S24', 'S26', 'S27', 'S28', 'S30', 'S34', 'S35', 'S40', 'S52', 'S97'],
    'special': ['S08', 'S09', 'S10', 'S11', 'S12', 'S52'],
    'trail': ['S05', 'S06', 'S07', 'S21', 'S52'],
    'altitude': ['S21', 'S26', 'S35', 'S52', 'S56', 'S57', 'S77', 'S96'],
    'entry': ['S01', 'S02', 'S16', 'S19'],
    'health': ['S13', 'S14', 'S15', 'S16', 'S17', 'S18', 'S19', 'S20', 'S21'],
    'help': ['S01', 'S03'],
    'stay': ['S36', 'S37', 'S38', 'S39', 'S40'],
    'tickets': ['S02', 'S05', 'S08', 'S10', 'S11', 'S20', 'S36', 'S41'],
    'lists': ['S02', 'S10', 'S13', 'S41', 'S60', 'S61', 'S62', 'S63', 'S68', 'S95'],
    'money': ['S47', 'S48', 'S49', 'S98'],
    'phrases': ['S92', 'S93', 'S94', 'S99'],
    'cost': ['S08', 'S22', 'S23', 'S27', 'S30', 'S36', 'S37', 'S38', 'S39', 'S41', 'S42', 'S43', 'S45', 'S46', 'S47', 'S98'],
    'open': ['S05', 'S08', 'S13', 'S17', 'S18', 'S55'],
}

# ───────── 各節 ─────────
T = {}
T['meta'] = {
    'name': '2027 秘魯・巴西深度之旅', 'nameEn': 'South America Deep Exploration Expedition 2027',
    'version': 'v2', 'verified': '2026-12-24', 'depart': '2027-06-18T00:00:00+08:00',
    'start': '2027-06-18', 'end': '2027-07-12',
}
assert T['meta']['name'] in text and T['meta']['nameEn'] in text

T['labels'] = [[re.sub('[【】]', '', a), b] for a, b in table(block(r'^0\. ', 2))[1]]
ov = tree(block(r'^2\. ', 2))
T['overview'] = ov

# 每日行程
days = []
for m in re.finditer(r'^### D(\d+)｜(\d+)/(\d+)（(.)）(.*?)｜(.*)$', text, flags=re.M):
    n, mo, da, wd, title, country = int(m[1]), int(m[2]), int(m[3]), m[4], m[5].strip(), m[6].strip()
    sc, focus, chip, city, tz, wx, maps = DAY_META[n]
    d = {'id': 'D%d' % n, 'date': '2027-%02d-%02d' % (mo, da), 'md': '%d/%d' % (mo, da), 'wd': wd, 'title': title, 'country': country,
         'scene': sc, 'focus': focus, 'chip': chip, 'city': city, 'tz': tz, 'wx': list(wx) if wx else None, 'maps': maps}
    if n in REF_DAYS:
        d['mapsRef'] = True
    d['items'] = tree(block(r'^D%d｜' % n, 3))
    days.append(d)
assert len(days) == 25
T['days'] = days

# 交通
tr = []
for m in re.finditer(r'^### (T\d\d)｜(.*)$', text, flags=re.M):
    p = m[2].split('｜')
    tr.append({'id': m[1], 'when': p[0], 'title': p[1], 'who': p[2] if len(p) > 2 else '', 'items': tree(block('^' + m[1] + '｜', 3))})
# T24 標題的欄位順序是「丙｜7/2 利馬 → 台灣」，T25 是「甲、乙｜7/13 起 …」
for t in tr:
    if t['id'] in ('T24', 'T25'):
        t['who'], rest = t['when'], t['title']
        k = re.match(r'^(\S+(?: 起)?) (.*)$', rest)
        t['when'], t['title'] = k[1], k[2]
T['transport'] = tr
T['transportNote'] = quotes(until_sub(block(r'^4\. ', 2)))[:1]
assert len(tr) == 25

# 住宿
b5 = block(r'^5\. ', 2)
T['stays'] = table(until_sub(b5))[1]
hb = block(r'^庫斯科候選飯店', 3)
T['hotels'] = {'title': '庫斯科候選飯店（N06–N07：6/23–6/25 兩晚）', 'notes': quotes(hb), 'rows': table(hb)[1], 'extra': tree(hb)}
assert T['hotels']['title'] in text and len(T['stays']) == 25

T['tickets'] = table(block(r'^6\. ', 2))[1]

todo = {}
for k in ('P1', 'P2', 'P3'):
    ls = block('^%s｜' % k, 3)
    title = re.search(r'^### %s｜(.*)$' % k, text, flags=re.M)[1]
    todo[k] = {'title': title, 'items': [[re.match(r'^(\d+)\. ', l)[1], re.sub(r'^\d+\. ', '', l).strip()] for l in ls if re.match(r'^\d+\. ', l)]}
T['todo'] = todo
assert sum(len(v['items']) for v in todo.values()) == 15

T['visa'] = tree(block(r'^8\.1 ', 3))
T['health'] = tree(block(r'^8\.2 ', 3))
T['safety'] = tree(block(r'^8\.3 ', 3))
T['help'] = table(block(r'^8\.4 ', 3))[1]
b = block(r'^8\.5 ', 3)
T['basics'] = {'head': table(b)[0], 'rows': table(b)[1], 'notes': drop(tree(b), '來源：')}
b = block(r'^8\.6 ', 3)
T['climate'] = table(b)[1]
T['live'] = table(block(r'^8\.7 ', 3))[1]

b9 = block(r'^9\.1 ', 3)
T['rates'] = {'rows': table(b9)[1], 'default': {'TWD': 33.115, 'PEN': 3.478, 'BRL': 5.667}, 'date': '2026-12-24'}
flat91 = '\n'.join(b9)
assert '| 33.115 |' in flat91 and '| 3.478 |' in flat91 and '| 5.667 |' in flat91
b = block(r'^9\.2 ', 3)
T['fares'] = {'rows': table(b)[1], 'notes': tree(b)}
T['local'] = table(block(r'^9\.3 ', 3))[1]
T['costTodo'] = tree(block(r'^9\.4 ', 3))


# 地圖
def num(s):
    return float(s.replace('約', '').strip())


scenes = []
EXAG = {'S1': 3, 'S2': 1.3, 'S3': 1.5, 'S4': 4, 'S5': 1.5, 'S6': 2}
assert 'S1 ×3、S2 ×1.3、S3 ×1.5、S4 ×4、S5 ×1.5、S6 ×2' in text
ZOOM = {'S1': 13, 'S2': 11, 'S3': 11, 'S4': 13, 'S5': 13, 'S6': 12}
assert 'S2、S3 用 z11；S1、S4、S5 用 z13；S6 用 z12' in text
for r in table(block(r'^10\.1 ', 3))[1]:
    s = {'id': r[0], 'name': r[1], 'size': r[3], 'dates': r[5]}
    m = re.findall(r'[−-]?\d+\.\d+', r[2].replace('−', '-'))
    if m:
        a = [float(x) for x in m]
        s['lat'], s['lon'], s['tz'] = sorted(a[:2]), sorted(a[2:]), r[4]
        s['exag'], s['zoom'] = EXAG[r[0]], ZOOM[r[0]]
    scenes.append(s)
places = {}
for r in table(block(r'^10\.2 ', 3))[1]:
    pid, name, la, lo, alt, sc, note = r
    p = {'name': name, 'short': SHORT[pid], 'scenes': re.findall(r'S\d', sc)}
    if la != '—':
        p['lat'], p['lon'] = num(la), num(lo)
        if '約' in la:
            p['approx'] = True
    if alt != '—':
        p['alt'] = alt
    if '範圍外' in sc:
        p['outside'] = True
    if note:
        p['note'] = note
    places[pid] = p
assert set(places) == set(SHORT), set(places) ^ set(SHORT)
marks = []
for r in table(block(r'^10\.7 ', 3))[1]:
    m = re.match(r'(\d+)/(\d+)(?:–(\d+)/(\d+))?$', r[0])
    a = [d['id'] for d in days if (int(d['md'].split('/')[0]), int(d['md'].split('/')[1])) >= (int(m[1]), int(m[2]))
         and (int(d['md'].split('/')[0]), int(d['md'].split('/')[1])) <= (int(m[3] or m[1]), int(m[4] or m[2]))]
    marks.append({'date': r[0], 'scene': re.match(r'S\d', r[1])[0], 'at': r[2], 'text': r[3], 'days': a})
assert sum(len(m['days']) for m in marks) == 25
ID = {v: k for k, v in {}.items()}
T['map'] = {
    'scenes': scenes, 'places': places, 'marks': marks,
    'checks': table(block(r'^10\.2 ', 3), 1)[1],
    'routes': {
        'river': ['PISAC', 'URUB', 'OLLA', 'PATA', 'AGUAS'],
        'trail': ['PATA', 'WARMI', 'RUNKU', 'SAYAC', 'PUYU', 'WINAY', 'INTI', 'MAPI'],
        'rail': ['OLLA', 'AGUAS'],
        'D4': ['CUZ', 'CUS_CATH', 'CHIN', 'MORAY', 'SALT', 'URUB', 'OLLA'],
        'D5': ['OLLA', 'URUB', 'PISAC'],
        'D6': ['PISAC', 'CUS_CATH'],
        'D14': ['PUNO', 'UROS', 'TAQU', 'PUNO'],
        'D15': ['PUNO', 'SILL', 'JUL'],
        'air': [['TPE', 'LAX', 'D1'], ['LAX', 'LIM', 'D2'], ['LIM', 'CUZ', 'D4'], ['JUL', 'LIM', 'D15'], ['LIM', 'BSB', 'D16'],
                ['BSB', 'SSA', 'D16'], ['SSA', 'SDU', 'D20'], ['GIG', 'JFK', 'D24']],
        'land': [['CUZ', 'PUNO', 'D13']],
    },
    'anchors': table(block(r'^10\.6 ', 3))[1],
    'credits': [
        'United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey',
        'Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration', 'Mapzen'],
}
r105 = '\n'.join(block(r'^10\.5 ', 3))
for s in ('PATA → WARMI → RUNKU → SAYAC → PUYU → WINAY → INTI → MAPI', 'PISAC → URUB → OLLA → PATA → AGUAS',
          'CUZ → CUS_CATH（寄放行李）→ CHIN → MORAY → SALT → URUB → OLLA', 'OLLA → URUB → PISAC', 'PISAC → CUS_CATH',
          'PUNO → UROS → TAQU → PUNO', 'PUNO → SILL → JUL',
          'TPE → LAX、LAX → LIM、LIM → CUZ、JUL → LIM、LIM → BSB → SSA、SSA → SDU、GIG → JFK'):
    assert s in r105, s
for c in T['map']['credits'][:2]:
    assert c in text

T['altitude'] = {'nights': table(block(r'^11\.1 ', 3))[1], 'highs': table(block(r'^11\.2 ', 3))[1],
                 'trail': table(block(r'^11\.3 ', 3))[1], 'line': 2500, 'lineNote': tree(block(r'^11\.3 ', 3))[0]}
T['inti'] = tree(block(r'^12\.1 ', 3))
T['wwc'] = tree(block(r'^12\.2 ', 3))
op = tree(block(r'^13\. ', 2))
assert len(op) == 14
T['open'] = {'trip': [op[i] for i in (0, 1, 2, 3, 4, 5, 6, 7, 8, 12)], 'site': [op[i] for i in (9, 11, 13)]}  # 第 11 項（網站放哪裡）已由使用者決定：GitHub

src = []
grp = ''
for l in block(r'^14\. ', 2):
    m = re.match(r'^### (.*)$', l)
    if m:
        grp = re.sub(r'（v2 新增）', '', m[1])
    if re.match(r'^\| S\d+ \|', l):
        i, t, u, s = split_row(l)
        src.append([i, t, u, s, grp])
assert len(src) == 100, len(src)
T['sources'] = src
T['sourceStatus'] = [re.sub(r'\*\*', '', q).split('：', 1) for q in quotes(until_sub(block(r'^14\. ', 2)))[1:]]
app = []
al = block(r'^附錄 A', 2)
for i, l in enumerate(al):
    m = re.match(r'^- (A\d) (.*)：$', l)
    if m:
        app.append([m[1], m[2], al[i + 1].strip().strip('`')])
assert len(app) == 6
T['appendix'] = app
T['blockSources'] = BLOCK_SOURCES
ids = {x[0] for x in src}
for k, v in BLOCK_SOURCES.items():
    assert not [x for x in v if x not in ids], (k, v)

lm = []
for k, pat in (('S1', '^S1 利馬'), ('S2', '^S2 庫斯科'), ('S3', '^S3 普諾'), ('S4', '^S4 薩爾瓦多'), ('S5', '^S5 里約'), ('S6', '^S6 紐約')):
    for r in table(block(pat, 3))[1]:
        lm.append({'scene': k, 'name': r[0], 'at': LANDMARK_ID[r[0]], 'fact': r[1], 'src': r[3]})
T['landmarks'] = lm
T['people'] = {'rows': table(block(r'^17\.2 ', 3))[1], 'movers': table(block(r'^17\.3 ', 3))[1]}
T['history'] = table(block(r'^18\. ', 2))[1]
b = block(r'^19\. ', 2)
T['phrases'] = {'rows': table(b)[1], 'note': tree(b)[0]}
T['cards'] = table(block(r'^20\. ', 2))[1]
T['packing'] = tree(block(r'^21\. ', 2))
b = block(r'^22\. ', 2)
T['food'] = {'note': quotes(b)[0], 'rows': table(b)[1]}

# ───────── DECISIONS：使用者的決定（內容檔不改，在這裡套用） ─────────
def one(cond, what):
    if not cond:
        sys.exit('DECISIONS 對不上內容檔，請檢查：' + what)


# 2026-12-25 之一：洛杉磯、紐約不做在地圖上；6/18、6/19、7/12 不做每日行程。
# 日的編號沿用內容檔，所以網站從 D3 開始。航班、住宿、入境清單是要訂、要辦的事，仍然保留。
SKIP_DAYS, SKIP_SCENES, SKIP_PLACES = {'D1', 'D2', 'D25'}, {'S6'}, {'TPE', 'LAX', 'JFK', 'NYC_TSQ', 'NYC_LIB'}
T['days'] = [d for d in days if d['id'] not in SKIP_DAYS]
one(len(T['days']) == 22 and T['days'][0]['md'] == '6/20' and T['days'][-1]['md'] == '7/11', '每日行程的範圍')
M = T['map']
M['scenes'] = [s for s in M['scenes'] if s['id'] not in SKIP_SCENES]
for sid, k, old, val in (('S0', 'name', '總覽：台北—美洲航線', '總覽：秘魯—巴西航線'),
                         ('S0', 'dates', '6/18–6/19、7/2–7/3、7/11–7/12 的飛行段', '6/21、7/2–7/3、7/7 的飛行段'),
                         ('S1', 'dates', '6/19–6/21、7/2（轉機）', '6/20–6/21、7/2（轉機）')):
    s = next(x for x in M['scenes'] if x['id'] == sid)
    one(s[k] == old, old)
    s[k] = val
M['places'] = {k: v for k, v in M['places'].items() if k not in SKIP_PLACES}
M['routes']['air'] = [r for r in M['routes']['air'] if not SKIP_PLACES & set(r[:2])]
keep = []
for m in M['marks']:
    if m['at'] in SKIP_PLACES:
        continue
    m['days'] = [d for d in m['days'] if d not in SKIP_DAYS]
    if m['date'] == '6/19–6/20':
        m['date'], m['text'] = '6/20', '6/20 利馬'
    keep.append(m)
M['marks'] = keep
one(sum(len(m['days']) for m in keep) == 22 and len(keep) == 18 and len(M['routes']['air']) == 5, '日期牌與航線')
nights = [r for r in T['altitude']['nights'] if r[1] not in ('洛杉磯', '紐約')]
one(nights[0][0] == '6/19–6/20' and len(nights) == len(T['altitude']['nights']) - 2, '每晚海拔')
nights[0][0] = '6/20'
T['altitude']['nights'] = nights
T['landmarks'] = [x for x in T['landmarks'] if x['scene'] not in SKIP_SCENES]
rows = [r for r in T['people']['rows'] if r[1] not in SKIP_SCENES]
one('（6/19–7/2）' in rows[0][3] and len(rows) == len(T['people']['rows']) - 1, '地圖上的人物')
rows[0][3] = rows[0][3].replace('（6/19–7/2）', '（6/20–7/2）')
T['people']['rows'] = rows
h = [r for r in T['history'] if '自由女神像' not in r[1]]
one(len(h) == len(T['history']) - 1, '歷史時間軸')
T['history'] = h

# 2026-12-25 之二：太陽門只寫「比馬丘比丘高 290 m」，不再並列 2,745 m。
# elev 只給 3D 地形與剖面圖定位（馬丘比丘 2,430 m＋290 m），畫面上不顯示這個數字。
GATE = '比馬丘比丘高 290 m'
one(M['places']['INTI']['alt'] == '2,745 m' and M['places']['MAPI']['alt'] == '2,430 m', '太陽門與馬丘比丘的海拔')
M['places']['INTI'].update(alt=GATE, elev=2430 + 290)
for tb in (M['anchors'], T['altitude']['highs'], T['altitude']['trail']):
    hit = [r for r in tb if '太陽門' in r and '2,745 m' in r]
    one(len(hit) == 1, '太陽門海拔表格')
    hit[0][hit[0].index('2,745 m')] = GATE
d11 = next(d for d in T['days'] if d['id'] == 'D11')
i = next(i for i, x in enumerate(d11['items']) if isinstance(x, str) and x.startswith('經太陽門'))
one('（Inti Punku，2,745 m）' in d11['items'][i] and GATE in d11['items'][i], 'D11 的太陽門')
d11['items'][i] = d11['items'][i].replace('（Inti Punku，2,745 m）', '（Inti Punku）')
g = next(x for x in T['landmarks'] if x['name'] == '太陽門')
one(g['fact'].startswith('2,745 m；'), '地標：太陽門')
g['fact'] = g['fact'].replace('2,745 m；', GATE + '；', 1)
c = next(x for x in T['cards'] if x[0].startswith('太陽門'))
one('海拔 2,745 m，從馬丘比丘往上 290 m；' in c[1], '知識卡：太陽門')
c[1] = c[1].replace('海拔 2,745 m，從馬丘比丘往上 290 m；', GATE + '；')
one('2,745' not in json.dumps(T, ensure_ascii=False), '還有地方寫著 2,745 m')

# 2026-12-25 之三：丙自己到利馬，在飯店會合；機場計程車由甲、乙兩人分攤。哪一天、幾點到還不知道。
def swap(lst, i, old, val):
    one(lst[i] == old, old)
    lst[i] = val


mem = next(x for x in T['overview'] if isinstance(x, list) and x[0] == '**成員**')
swap(mem[1], 1, '丙：只走秘魯段，7/2 從利馬返台。丙的去程航班、會合時間與地點、返台航班都【待確認】',
     '丙：只走秘魯段。自己到利馬，在飯店會合；7/2 從利馬返台。去程航班、抵達時間、返台航班都【待確認】')
swap(T['days'][0]['items'], 0, '成員：甲、乙、丙', '成員：甲、乙、丙（丙自己到利馬，在飯店會合；抵達時間【待確認】）')
tk = {t['id']: t for t in T['transport']}
swap(tk['T01']['items'], 1, '成員：甲、乙（丙【待確認】）', '成員：甲、乙')
one(tk['T02']['items'] == ['22:10 抵達【已確認：使用者自訂航班】'], 'T02')
tk['T02']['items'].insert(0, '成員：甲、乙')
one(tk['T03']['items'][0] == '狀態：【待確認：由使用者決定】', 'T03')
tk['T03']['items'].insert(0, '成員：甲、乙（丙自己到飯店會合）')
r = next(r for r in T['local'] if r[0] == '利馬機場官方計程車')
swap(r, 3, '3 人分攤', '甲、乙 2 人分攤')
r = next(r for r in T['todo']['P3']['items'] if r[0] == '14')
swap(r, 1, '確認丙的去程、返台航班與會合點', '確認丙的去程、返台航班與抵達利馬的時間（在飯店會合）')
swap(T['open']['trip'], 0, '丙的去程、返台航班與會合點', '丙的去程、返台航班與抵達利馬的時間（已決定在飯店會合；哪天到會影響 6/19 住 2 人還是 3 人）')

# 2026-12-25 之四：Uros 浮島只寫「約 7 km」，地圖位置不動。頁面本來就只在地點說明寫「約 7 km」，不用改字；
# routes 旁的 checks 是核對座標用的，不顯示。
one('約 7 km' in M['places']['UROS']['note'], 'Uros 的距離')

# 2026-12-25 之五：時區都查到來源，拿掉「未查證」。
T['sources'] += [
    ['S101', 'Wikipedia：Time in Taiwan', 'https://en.wikipedia.org/wiki/Time_in_Taiwan', '本次開啟（2026-12-25）', '天氣、時區、語言、電壓'],
    ['S102', 'time.is：2027 年夏令時間（洛杉磯、紐約）', 'https://time.is/DST_2027', '本次開啟（2026-12-25）', '天氣、時區、語言、電壓'],
]
tz = next(x for x in T['overview'] if isinstance(x, list) and x[0].startswith('**時區**'))
swap(tz, 0, '**時區**【未查證：一般常識】', '**時區**（S65、S66、S101、S102）')
r = next(r for r in T['basics']['rows'] if r[0] == '時區')
swap(r, 3, '7 月：洛杉磯 UTC−7、紐約 UTC−4【未查證：一般常識】', '7 月：洛杉磯 UTC−7、紐約 UTC−4')
T['blockSources']['about'] += ['S101', 'S102']
T['blockSources']['overview'] += ['S65', 'S66', 'S101', 'S102']

# 2026-12-25 之六：標籤說明補上「待辦」「搜尋摘要」（後者用內容檔第 14 節的定義）。
one(['搜尋摘要', '只看到搜尋結果摘要，沒有開啟頁面'] in T['sourceStatus'], '搜尋摘要的定義')
one(not {'待辦', '搜尋摘要'} & {x[0] for x in T['labels']}, '標籤說明')
T['labels'] += [['待辦', '要自己去辦，還沒辦'], ['搜尋摘要', '只看到搜尋結果摘要，沒有開啟頁面']]

# 2026-12-25 之七：6/18 長榮 BR016 已買票（時刻、航廈、機型寫在 js/flights.js，網站自動畫成航班卡並接最新動態）。
swap(tk['T01']['items'], 0, '長榮 BR016【已確認：使用者提供】', '長榮 BR016【已確認：機票已買】')
one(T['stays'][0] == ['N01', '6/18', '洛杉磯', '【待訂】', ''], 'N01')
T['stays'][0][4] = '21:30 落地 LAX'
r = next(r for r in T['tickets'] if r[0].startswith('機票'))
swap(r, 3, '【待訂】', 'T01 已買；其他【待訂】')
T['meta']['depart'] = '2027-06-18T23:55:00+08:00'
LIVE = '航班即時動態'
T['sources'] += [
    ['S103', '交通部 TDX：機場即時航班（桃園機場）', 'https://data.gov.tw/en/datasets/161169', '本次開啟（2026-12-25）', LIVE],
    ['S104', '政府資料開放平臺：TDX 使用規則（瀏覽器可免金鑰，每個 IP 每天 50 次）', 'https://data.gov.tw/about/doc?chapter=32&doc=9', '本次開啟（2026-12-25）', LIVE],
    ['S105', '長榮航空：航班動態查詢', 'https://booking.evaair.com/flyeva/EVA/B2C/flight-status.aspx', '本次開啟（2026-12-25）', LIVE],
    ['S106', 'FlightStats：BR16', 'https://www.flightstats.com/v2/flight-tracker/BR/16', '本次開啟（2026-12-25）', LIVE],
    ['S107', 'Flightradar24：BR16', 'https://www.flightradar24.com/data/flights/br16', '本次開啟（2026-12-25）', LIVE],
]
T['blockSources']['transport'] += ['S103', 'S104', 'S105', 'S106', 'S107']

# 2026-12-25 之八：真實地形圖磚、天氣、匯率已在 GitHub Pages 網域用 Chrome 實測讀得到，拿掉「未實測」。
hit = [x for x in T['open']['site'] if x.startswith('真實地形圖磚能否在瀏覽器跨網域讀取')]
one(len(hit) == 1, '地形圖磚的待確認')
T['open']['site'].remove(hit[0])

# 核對內容檔時發現、還要請使用者決定的地方；目前都已決定。以後有新的就加在這裡，網站的「未決事項」會自動出現。
T['found'] = []


# ───────── 輸出 ─────────
def dump(v, ind=0):
    pad, pad2 = '  ' * ind, '  ' * (ind + 1)
    one = json.dumps(v, ensure_ascii=False)
    if not isinstance(v, (dict, list)) or len(one) <= 150 - 2 * ind:
        return one
    if isinstance(v, dict):
        return '{\n' + ',\n'.join('%s%s: %s' % (pad2, json.dumps(k, ensure_ascii=False), dump(x, ind + 1)) for k, x in v.items()) + '\n' + pad + '}'
    return '[\n' + ',\n'.join(pad2 + dump(x, ind + 1) for x in v) + '\n' + pad + ']'


CMT = {
    'meta': '基本資料（depart＝倒數計時的目標，台灣時間）', 'labels': '標籤說明', 'overview': '行程概要', 'days': '每日行程 D3–D24（6/18、6/19、7/12 不做，編號沿用內容檔）；items 是巢狀清單：字串，或 [文字, [子項…]]',
    'transport': '交通 T01–T25', 'stays': '住宿：編號、日期、地點、狀態、備註', 'hotels': '庫斯科候選飯店', 'tickets': '票券與重要日期', 'todo': '待辦清單',
    'visa': '入境與簽證', 'health': '健康', 'safety': '安全', 'help': '急難聯絡', 'basics': '國家基本資訊', 'climate': '6–7 月氣候平均值', 'live': '即時服務',
    'rates': '匯率（default＝拿不到即時匯率時用的值，1 美元兌換）', 'fares': '已知交通費', 'local': '已知當地費用', 'costTodo': '尚未估算',
    'map': '地圖：場景、座標（elev＝只用來定位、不顯示的高度）、日期牌、路線、海拔錨點、地形資料標示', 'altitude': '海拔', 'inti': '太陽祭', 'wwc': '女足世界盃', 'open': '未決事項',
    'sources': '資料來源：編號、內容、網址、狀態、分類', 'landmarks': '地標的已查證重點', 'people': '地圖上的人物與交通工具', 'history': '歷史時間軸',
    'phrases': '常用語', 'cards': '背景知識卡', 'packing': '行李清單', 'food': '美食', 'found': '製作網站時發現、請使用者確認的地方', 'blockSources': '每個區塊的來源編號',
}
out = ['/* 2027 秘魯・巴西深度之旅｜行程資料',
       ' * 由內容檔（v2，2026-12-24 查證）轉出，並套用使用者 2026-12-25 的決定：tools/build_data.py',
       ' * 行程有變時：先改內容檔，再重新產生這個檔案；小修也可以直接改這裡。',
       ' * 文字裡的【…】會變成狀態徽章，**…** 是粗體，T01／N01／S01 會變成連結，[[區塊|文字]] 是站內連結。',
       ' */', 'window.TRIP = {']
keys = list(T)
for i, k in enumerate(keys):
    if k in CMT:
        out.append('  // ' + CMT[k])
    out.append('  %s: %s%s' % (k, dump(T[k], 1), ',' if i < len(keys) - 1 else ''))
out.append('};')
io.open(DST, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print('OK', DST, len('\n'.join(out).encode('utf-8')), 'bytes;', len(M['places']), '地點', len(T['landmarks']), '地標', len(T['days']), '天', len(T['people']['rows']), '人物')
