/* 已經買好的機票。之後要加航班，只要改這個檔，再上傳到 repo 的 js 資料夾。
 *
 * 做法：複製一段「{ … },」貼在下面，改成新的航班。
 *   t      對應「航班與交通」的編號（T01–T25）；同一個編號有好幾段就寫好幾筆
 *   no     航空公司代碼＋班次，例如 BR016
 *   by     航空公司名稱
 *   plane  機型（不知道就刪掉）
 *   from、to 裡面：at 機場代碼、day 日期、time 時刻（都寫當地時間）、term 航廈（不知道就刪掉）
 *
 * 加上去以後，網站會自動畫出航班卡、算飛行時間、放進當天行程，並接上最新動態：
 *   在台灣起飛或降落的航班 → 直接顯示機場的即時資料（交通部 TDX，前一天、當天、隔天）
 *   其他航段 → 用按鈕開啟航空公司與追蹤網站
 *
 * 這個檔是公開的：不要寫姓名、訂位代號、票號。
 */
window.FLIGHTS = [
  {
    t: 'T01', no: 'BR016', by: '長榮航空 EVA Air', plane: 'Boeing 777-300ER',
    from: { at: 'TPE', day: '2027-06-18', time: '23:55', term: '第 2 航廈' },
    to: { at: 'LAX', day: '2027-06-18', time: '21:30', term: 'B 航廈' },
  },
];

/* 機場：城市、名稱、時區。這裡沒有的機場，在 from、to 裡多寫 city、name、tz 就可以。 */
window.AIRPORTS = {
  TPE: ['台北', '臺灣桃園機場', 'Asia/Taipei'], LAX: ['洛杉磯', '洛杉磯國際機場', 'America/Los_Angeles'],
  LIM: ['利馬', '利馬 Jorge Chávez 國際機場', 'America/Lima'], CUZ: ['庫斯科', '庫斯科國際機場', 'America/Lima'], JUL: ['Juliaca', 'Juliaca 機場', 'America/Lima'],
  BSB: ['巴西利亞', '巴西利亞機場', 'America/Sao_Paulo'], SSA: ['薩爾瓦多', '薩爾瓦多機場', 'America/Bahia'], SDU: ['里約', '里約 Santos Dumont 機場', 'America/Sao_Paulo'], GIG: ['里約', '里約 Galeão 機場', 'America/Sao_Paulo'],
  JFK: ['紐約', '紐約甘迺迪國際機場', 'America/New_York'], GRU: ['聖保羅', '', 'America/Sao_Paulo'], PTY: ['巴拿馬', '', 'America/Panama'], BOG: ['波哥大', '', 'America/Bogota'], MIA: ['邁阿密', '', 'America/New_York'],
};

/* 航空公司自己的航班動態頁：代碼 → [按鈕文字, 網址]。沒列到的航空公司，仍然會有兩個追蹤網站的按鈕。 */
window.AIRLINES = {
  BR: ['長榮官網', 'https://booking.evaair.com/flyeva/EVA/B2C/flight-status.aspx'],
};
