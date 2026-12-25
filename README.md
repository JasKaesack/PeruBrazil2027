# 秘魯・巴西 2027 行程網站（v2）

2027 年秘魯、巴西的私人行程網站：3D 地圖＋每日行程（6/20–7/11）。純靜態檔案，沒有後端、沒有追蹤碼、沒有表單。

洛杉磯、紐約不做在地圖上，6/18、6/19、7/12 也不做每日行程（使用者 2026-12-25 決定）；日的編號沿用內容檔，所以從 D3 開始。去回程經過美國的航班、住宿與 ESTA 仍列在「航班與交通」「住宿」「入境須知」。

## 上傳到 GitHub Pages

請開一個新的 repository（例如 `PeruBrazil2027`），不要放進原本的 Cebu2026：Cebu 網站的離線快取會把同一個 repo 底下的網頁存成自己的首頁，混在一起會互相蓋掉。

1. GitHub 右上角「＋」→ New repository → 名稱填 `PeruBrazil2027` → Public → Create repository。
2. 在新的 repo 頁面按「uploading an existing file」（或 Add file → Upload files）。
3. 把這個資料夾**裡面**的全部檔案和資料夾一起拖進去（`index.html` 要在最外層），按 Commit changes。檔案總數不到 50 個，一次就能傳完。
4. Settings → Pages → Build and deployment → Source 選「Deploy from a branch」→ Branch 選 `main`、資料夾選 `/ (root)` → Save。
5. 等一兩分鐘，網址是 `https://你的帳號.github.io/PeruBrazil2027/`。

拖曳資料夾只有電腦版瀏覽器做得到；手機可以先把 zip 傳到電腦再上傳。

## 買了新機票，要加進網站

1. 打開 `js/flights.js`，複製一段 `{ … },` 貼在下面，改成新的航班（檔案開頭有說明）。
2. 只上傳這一個檔就好（repo 裡先點進 `js` 資料夾，再按 Add file → Upload files），等一兩分鐘後重新打開網頁就會看到。

網站會自動畫出航班卡、算飛行時間、放進當天行程，並接上最新動態：

- 在台灣起飛或降落的航班：頁面直接顯示機場即時資料（交通部 TDX，前一天、當天、隔天）。瀏覽器免金鑰，每個網路每天 50 次；網站會把查到的結果留 5–45 分鐘再重查，不會浪費次數。
- 其他航段：用按鈕開啟航空公司、FlightStats、Flightradar24。
- 要讓某家航空公司多一個「官網」按鈕，在同一個檔的 `AIRLINES` 加一行。

這個檔是公開的，不要寫姓名、訂位代號、票號。

## 之後要改行程

- 行程資料只放在 `js/trip-data.js`，改這個檔就好。
- 如果是整份內容檔改版：`python3 tools/build_data.py 內容檔.md js/trip-data.js`
- 改完建議再跑 `python3 tools/build_sw.py .`，讓離線快取馬上換成新版（沒跑也會更新，只是要多開一次網頁）。

## 檔案

| 路徑 | 內容 |
|---|---|
| `index.html`、`css/site.css` | 頁面骨架與樣式 |
| `js/trip-data.js` | 全部行程資料（由內容檔轉成） |
| `js/flights.js` | 已買的機票：加航班只改這個檔 |
| `js/app.js` | 23 個區塊的排版、面板、航班動態、時鐘、天氣、匯率、清單 |
| `js/map.js` | 3D 入口：場景、鏡頭、光線、標籤 |
| `js/scenes.js`、`js/terrain.js` | 每個場景的地形配方、真實地形圖磚、水面 |
| `js/landmarks.js`、`js/life.js`、`js/globe.js`、`js/kit.js` | 地標、人物與交通工具、地球儀、圓角零件 |
| `js/flat.js` | 平面示意圖（3D 不能用時、列印時） |
| `js/sun.js`、`js/music.js`、`js/faces.js` | 日出計算、背景音樂、人物頭像 |
| `js/geo-data.js` | 海岸線與湖泊（`tools/gen_geo.py` 產生） |
| `sw.js`、`manifest.webmanifest` | 離線快取、加到主畫面 |
| `vendor/`、`fonts/` | three.js 0.169.0、字型 |
| `tools/` | 產生資料、地理、字型、快取清單的腳本 |

## 網址小技巧

- `#d8` 直接開 6/25 那天；`#T03`、`#N06`、`#S58` 開交通、住宿、來源的那一筆；`#map-s2` 直接看庫斯科・聖谷。
- `?q=high`、`?q=mid`、`?q=low` 指定畫質；`?flat=1` 用平面圖。
- `?now=2027-06-25T12:00:00Z` 可以預覽旅途中的樣子（今天標記、天氣）。

## 內容怎麼來的

行程的事實（日期、時間、價格、名稱、海拔、座標、網址）逐字取自「秘魯巴西2027_網站行程內容.md」v2。只有指向檔案本身的字眼（「本檔」「前次對話」「見第 N 節」）改成網站上的說法或連結，清單在 `tools/build_data.py` 的 `EDITS`。使用者看過網站後的決定（不做的日子與地點、太陽門的寫法、丙在飯店會合、時區來源、標籤說明、BR016 機票）寫在同一個檔案的 `DECISIONS`。

## 資料來源與授權

- 地形：Terrain Tiles（AWS Open Data），網站執行時讀取。United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey；Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration；Mapzen。讀不到時改用依已查證海拔推算的示意地形。
- 海岸線與湖泊：Made with Natural Earth（public domain）。
- 天氣：[Weather data by Open-Meteo.com](https://open-meteo.com/)，CC BY 4.0，非商業使用。
- 匯率：Currency API（latest.currency-api.pages.dev）。
- 航班動態：交通部 TDX 運輸資料流通服務（政府資料開放授權條款第 1 版）。
- 3D：three.js 0.169.0，MIT（`vendor/THREE-LICENSE.txt`）。
- 字型：Montserrat、Cormorant Garamond、Noto Sans TC、Noto Serif TC，SIL OFL 1.1（`fonts/OFL.txt`），中文只收網站用到的字。
- 3D 模型、圖示、插圖與背景音樂都是本站自製；人物只是示意，不代表真實的個人。沒有使用任何品牌標誌，也沒有放照片。

私人、非商業用途。
