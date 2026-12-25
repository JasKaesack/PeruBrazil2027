/* 每個場景的配方：備援地形怎麼長、地表什麼顏色、哪裡有城鎮、鏡頭從哪裡看。
 * 地點座標與海拔一律讀 TRIP（內容檔），這裡只放「示意」的造型參數。 */
import * as THREE from 'three';
import { Field, shoreField, lineField, valleyPath, fbm, noise, ridge, alps } from './terrain.js';
import { clamp, lerp, smooth, Path } from './kit.js';

const T = () => window.TRIP.map, G = () => window.GEO;
const C = (h) => new THREE.Color(h);
const num = (s) => { const m = String(s || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*m/); return m ? +m[1] : null; };
export const altOf = (id) => { const p = T().places[id] || {}; return p.elev || num(p.alt); };   // elev：畫面上不寫海拔、只用來定位的地點（太陽門）

/* 鏡頭：[距離, 俯角（度）, 方位（度，0＝從南往北看）] */
export const VIEW = {
  S1: { home: [118, 50, 0], LIM_MIRA: [30, 38, -18], LIM_BARR: [26, 34, -24], LIM_PLAZA: [22, 38, 10], LIM_PUCL: [15, 34, -10], LIM: [30, 40, 0] },
  S2: { home: [112, 47, 0], MORAY: [15, 40, -12], PISAC: [13, 36, 14], CUS_CATH: [11, 38, -10], CUS_SACS: [9, 34, 8], CUS_QORI: [8.5, 36, -16], PATA: [11.5, 40, 56], WARMI: [13, 33, 14], WINAY: [10, 34, -30], MAPI: [7.8, 31, 20],
    AGUAS: [9, 38, 0], INTI: [7.5, 32, -36], HUAY: [8, 30, 18], OLLA: [12, 36, -20], CHIN: [11, 36, 10], SALT: [10, 36, 20], URUB: [14, 38, 0], CUZ: [12, 40, 0], MARAS: [11, 38, 0], PK_SALK: [34, 24, 0], PK_VERO: [30, 24, 10], PK_CHIC: [28, 24, 0], PK_PITU: [24, 26, 0], PK_AUSA: [46, 20, 20] },
  S3: { home: [106, 46, 0], PUNO: [20, 36, -16], TAQU: [20, 34, 20], SILL: [15, 32, -20], UROS: [12, 33, -10], UMAYO: [26, 40, 0], JUL: [26, 40, 0] },
  S4: { home: [96, 47, 0], SSA_PELO: [9.5, 38, 24], SSA_LACE: [9.5, 23, -58], SSA_CATH: [8.5, 36, 26], SSA_MERC: [8.5, 25, -54], SSA_BARRA: [11, 32, 22], SSA_FONT: [10, 38, 0], SSA: [24, 40, 0] },
  S5: { home: [112, 47, 0], SDU: [20, 36, 26], RIO_COPA: [22, 34, -20], GIG: [24, 42, 0], RIO_CHRI: [13.5, 21, 58], RIO_CORC: [17, 26, 48], RIO_SUGA: [16, 25, 40], RIO_IPAN: [20, 34, -6], RIO_LAGO: [20, 42, 0], RIO_MARA: [13, 38, 0], RIO_LAPA: [10, 34, -30] },
};

/* 地標的重要度：1 永遠顯示；2 拉近一點才顯示；3 很近才顯示（數字是鏡頭距離上限） */
export const TIER = {
  LIM_PLAZA: 1, LIM_PUCL: 1, LIM_BARR: 1, LIM_MIRA: 1, LIM: 2,
  MAPI: 1, MORAY: 1, SALT: 2, CHIN: 1, OLLA: 1, PISAC: 1, URUB: 2, MARAS: 3, CUS_CATH: 1, CUS_SACS: 3, CUS_QORI: 3, CUZ: 3, PATA: 2, WARMI: 1, RUNKU: 3, SAYAC: 3, PUYU: 3, WINAY: 3, INTI: 3, HUAY: 3, AGUAS: 2,
  PK_SALK: 1, PK_VERO: 1, PK_CHIC: 1, PK_PITU: 1, PK_AUSA: 1,
  PUNO: 1, UROS: 1, TAQU: 1, SILL: 1, UMAYO: 2, JUL: 1, TITI: 1,
  SSA_PELO: 1, SSA_CATH: 3, SSA_LACE: 1, SSA_MERC: 3, SSA_BARRA: 1, SSA_FONT: 2, SSA: 1,
  RIO_CHRI: 1, RIO_CORC: 3, RIO_SUGA: 1, RIO_COPA: 1, RIO_IPAN: 1, RIO_LAGO: 2, RIO_MARA: 1, RIO_LAPA: 2, SDU: 2, GIG: 1,
};
export const TIER_DIST = { 1: 1e9, 2: 62, 3: 24 };

/* 示意的河道：內容檔 10.5 的河邊地點，加上 Huayna Picchu 北側的彎（示意） */
const RIVER_EXT = { head: [[-71.66, -13.575], [-71.79, -13.478]], loop: [[-72.5365, -13.1478], [-72.5490, -13.1478], [-72.5592, -13.1560], [-72.5588, -13.1710], [-72.5720, -13.1800], [-72.6150, -13.1600], [-72.7400, -13.1150]] };

const pt = (pr, id) => { const p = T().places[id]; return pr.xz(p.lon, p.lat); };
const pin = (f, list, it = 4) => {                     // 讓錨點的海拔剛好等於已查證的數值
  for (let k = 0; k < it; k++) for (const [x, z, m, r] of list) { const d = m - f.elev(x, z); if (Math.abs(d) < 0.5) continue; f.each((a, b, h) => { const q = ((a - x) ** 2 + (b - z) ** 2) / (r * r); return q > 9 ? h : h + d * Math.exp(-q); }); }
};

/* ───────── 備援（示意）地形 ───────── */
const FALLBACK = {
  S1(f) {
    const { pr } = f, sd = shoreField(pr, f.W, f.D, G().S1);
    f.level = 0;
    f.each((x, z) => { const n = fbm(x * 0.22 + 3, z * 0.22, 4), s = sd(x, z) + (n - 0.5) * 1.1;
      if (s < 0) return Math.max(-60, -3 + s * 9);
      const east = clamp((x + 20) / 70);                // 往東慢慢升高
      return 3 + smooth(0.5, 1.25, s) * 46 + east * 90 + smooth(0.62, 0.9, n) * smooth(20, 44, x) * 260 + (fbm(x * 0.6, z * 0.6, 2) - 0.5) * 8; });
  },
  S2(f) {
    const { pr } = f, km = 1 / (pr.k * 1000);           // 1 單位幾公里
    const R = [...RIVER_EXT.head.map((p) => pr.xz(...p)), ...T().routes.river.map((id) => pt(pr, id)), ...RIVER_EXT.loop.map((p) => pr.xz(...p))];
    const E = [3160, 3040, 2972, 2870, 2792, 2600, 2040, 2025, 2005, 1985, 1965, 1940, 1880, 1700].slice(0, R.length);
    const rv = lineField(R, E);
    const A = ['CUS_CATH', 'CUZ', 'CUS_SACS', 'CHIN', 'MORAY', 'SALT', 'PUYU', 'WARMI', 'WINAY', 'INTI', 'MAPI', 'HUAY'].map((id) => [...pt(pr, id), altOf(id)]);
    const PK = ['PK_SALK', 'PK_VERO', 'PK_CHIC', 'PK_PITU'].map((id, i) => [...pt(pr, id), altOf(id), [8.5, 7, 8, 6][i]]);
    const west = pr.xz(-72.42, -13.2)[0];
    const N = lineField([[PK[1][0] - 13, PK[1][1] - 9], PK[1], [PK[2][0] - 14, PK[2][1] - 4], PK[2], PK[3], [PK[3][0] + 22, PK[3][1] + 7]]), S = lineField([[PK[0][0] - 12, PK[0][1] - 3], PK[0], [PK[0][0] + 20, PK[0][1] + 3]]);   // 兩道山脈（示意）：把已知雪山連起來
    f.each((x, z) => {
      let s = 0, w = 0; const a1 = alps(x * 0.115 + 7, z * 0.115 + 3, 6), a2 = alps(x * 0.31 + 1, z * 0.31 + 8, 4);
      for (const [a, b, m] of A) { const q = 1 / Math.pow((x - a) ** 2 + (z - b) ** 2 + 0.4, 1.5); s += q * m; w += q; }
      const rn = smooth(11, 0, N(x, z)[0]), rs = smooth(10, 0, S(x, z)[0]);
      const bg = 3520 + a1 * 1250 + rn * (420 + a1 * 1050) + rs * (380 + a1 * 1100), w0 = 0.012; let h = (s + w0 * bg) / (w + w0);
      const free = w0 / (w + w0);                       // 離錨點遠的地方才放雜訊
      h += (a2 - 0.42) * (340 * free + 110) + (fbm(x * 1.3, z * 1.3, 2) - 0.5) * 50;
      for (const [a, b, m, r] of PK) { const dx = x - a, dz = z - b, d = Math.hypot(dx, dz) / r; if (d < 1.6) { const ar = Math.abs(Math.sin(Math.atan2(dz, dx) * 2.5 + a + d * 1.4)), k = d * (0.72 + 0.62 * ar) + (0.5 - a2) * 0.22 * smooth(0, 0.5, d); h = Math.max(h, m - (m - h) * smooth(-0.02, 1, Math.pow(Math.max(0, k), 0.72))); } }
      const [d, fl] = rv(x, z), D = d * km, up = smooth(west - 4, west + 6, x);   // 上游河谷寬、下游峽谷窄
      const hv = fl + Math.max(0, D - lerp(0.16, 0.95, up)) * 1000 * lerp(0.95, 0.42, up) * (0.8 + 0.4 * noise(x * 0.5, z * 0.5));
      const k = 160, t = clamp(0.5 + 0.5 * (hv - h) / k); h = lerp(hv, h, t) - k * t * (1 - t);
      return h; });
    pin(f, [...A.map(([x, z, m], i) => [x, z, m, i < 6 ? 1.1 : 0.62]), ...PK.map(([x, z, m]) => [x, z, m, 1.3]), ...[['URUB', 1], ['OLLA', 0.9], ['PISAC', 0.9], ['AGUAS', 0.5]].map(([id, r]) => [...pt(pr, id), altOf(id), r])], 4);
  },
  S3(f) {
    const { pr } = f, L = 3812; f.level = L; f.base = L;
    const lake = shoreField(pr, f.W, f.D, G().titicaca.filter((r) => !r.hole).map((r) => r.ring), 150);
    const P = pt(pr, 'PUNO'), S = pt(pr, 'SILL'), TQ = pt(pr, 'TAQU'), J = pt(pr, 'JUL'), U = pt(pr, 'UMAYO'), a = 0.32;
    f.each((x, z) => {
      const n = fbm(x * 0.16 + 9, z * 0.16 + 2, 4), hill = ridge(x * 0.11 + 4, z * 0.11 + 6, 5);
      let s = -lake(x, z) + (n - 0.5) * 1.3;             // 正＝陸地
      s = Math.max(s, 1.15 - Math.hypot(x - P[0], z - P[1]) * 0.8);
      const plain = smooth(17, 4, Math.hypot((x - J[0]) * 0.75, z - J[1]));
      let h = s < 0 ? L - 2 + Math.max(-60, s * 9) : L + 3 + Math.min(s, 3) * 5 + smooth(1.2, 9, s) * (0.25 + hill * 0.95) * 460 * (1 - plain * 0.9) + (n - 0.5) * 26;
      const u = (x - TQ[0]) * Math.cos(a) + (z - TQ[1]) * Math.sin(a), v = -(x - TQ[0]) * Math.sin(a) + (z - TQ[1]) * Math.cos(a), q = Math.hypot(u / 1.5, v / 4.5);   // Taquile：長 5.5 km、寬 1.6 km（方向示意）
      if (q < 1.25) h = Math.max(h, L + (1 - q * q * 0.92) * 232 * (0.9 + 0.2 * n) - 14);
      if (q > 1.02 && q < 2.4) h = Math.max(h, L - 5 - smooth(1.02, 2.4, q) * 52);   // 島邊緩緩變深
      return h; });
    pin(f, [[...P, 3827, 1.6], [...S, 3880, 1.5], [...J, 3826, 3], [TQ[0], TQ[1], 3950, 0.8]], 3); umayo(f);
  },
  S4(f) {
    const { pr } = f, sd0 = shoreField(pr, f.W, f.D, G().S4); f.level = 0;
    const L = pt(pr, 'SSA_LACE'), B = pt(pr, 'SSA_BARRA'), u = pr.k * 1000, th = Math.atan2(B[0] - L[0], B[1] - L[1]), dir = [Math.sin(th), Math.cos(th)], nrm = [dir[1], -dir[0]];
    f.each((x, z) => {
      const n = fbm(x * 0.2, z * 0.2 + 5, 4), dx = x - L[0], dz = z - L[1], al = dx * dir[0] + dz * dir[1], ac = dx * nrm[0] + dz * nrm[1];   // al 沿海岸、ac 往內陸
      let s = sd0(x, z) + (n - 0.5) * 0.7;
      const near = smooth(11, 6, Math.abs(al - 4));      // 老城一帶：把海岸拉到上城崖下（示意）
      s = lerp(s, Math.min(s, ac + 1.0 + (n - 0.5) * 0.4), near);
      if (s < 0) return Math.max(-50, -3 + s * 10);
      const cliff = smooth(-0.12, 0.42, ac) * smooth(17, 8, Math.abs(al - 1.5));
      const hills = 6 + smooth(0.4, 5, s) * (18 + n * 52);
      return Math.max(3, lerp(hills, 72, cliff * smooth(0.1, 0.8, s))); });
    f.pad(...pt(pr, 'SSA_BARRA'), 0.7, 9); f.pad(...pt(pr, 'SSA'), 2.6, 14, 0.5);
    f.cliff = { L, dir, nrm, u };
  },
  S5(f) {
    const { pr } = f, sd0 = shoreField(pr, f.W, f.D, G().S5); f.level = 0;
    const p = (id) => pt(pr, id), Cc = p('RIO_CORC'), Su = p('RIO_SUGA'), La = p('RIO_LAGO'), Gi = p('GIG'), Sd = p('SDU'), Cp = p('RIO_COPA'), Ip = p('RIO_IPAN');
    f.each((x, z) => {
      const n = fbm(x * 0.2 + 2, z * 0.2, 4), r = ridge(x * 0.12 + 8, z * 0.12 + 1, 5); let s = sd0(x, z) + (n - 0.5) * 0.6;
      s = Math.max(s, 4.6 - Math.hypot((x - Gi[0]) * 0.8, (z - Gi[1]) * 1.05), 1.0 - Math.hypot(x - Sd[0], z - Sd[1]) * 0.7, 1.5 - Math.hypot(x - Su[0], z - Su[1]));
      if (s < 0) return Math.max(-45, -3 + s * 9);
      const lag = Math.hypot((x - La[0]) / 4.4, (z - La[1]) / 3.2); if (lag < 1) return -3 - (1 - lag) * 9;      // 潟湖（大小示意）
      let h = 4 + Math.min(s, 2) * 3 + n * 6;
      const m = Math.max(smooth(15, 3, Math.hypot((x - Cc[0] + 5) * 0.85, z - Cc[1])), 0.55 * smooth(9, 2, Math.hypot(x - Cc[0] + 19, z - Cc[1] - 1)));
      h += m * smooth(1.02, 1.5, lag) * (70 + r * 480) * smooth(0.6, 2.2, s);
      h += smooth(0.6, 0.85, r) * 120 * smooth(1.2, 3, s) * smooth(3.4, 6.5, Math.min(Math.hypot(x - Cp[0], z - Cp[1]), Math.hypot(x - Ip[0], z - Ip[1]))) * smooth(40, 10, Math.abs(z));
      return h; });
    pin(f, [[...Cc, 700, 1.5]], 3);
  },
};
/* Umayo 湖：8 × 3 km 橢圓、水面 3,844 m（方向未查證，示意） */
export const UMAYO_RY = 0.6;
function umayo(f) {
  const u = pt(f.pr, 'UMAYO'), k = f.pr.k * 1000, a = 4 * k, b = 1.5 * k, c = Math.cos(UMAYO_RY), s = Math.sin(UMAYO_RY);
  f.pondAt = (x, z) => { const dx = x - u[0], dz = z - u[1]; return Math.hypot((dx * c - dz * s) / a, (dx * s + dz * c) / b); };
  f.each((x, z, h) => { const q = f.pondAt(x, z); return q > 1.9 ? h : q < 1.04 ? 3844 - 3 - (1 - Math.min(1, q)) * 18 : lerp(3846, h, smooth(1.04, 1.9, q)); });
}
const FALL_LEVEL = { S1: 0, S3: 3812, S4: 0, S5: 0 };

/* 常看的地方格網切密一點：[地點們, 往外多留幾單位, 加密倍數] */
const FOCUS = {
  S1: [[['LIM_MIRA', 'LIM_BARR'], 5, 1.3]], S2: [[['PATA', 'WARMI', 'MAPI', 'AGUAS', 'PUYU'], 3, 2.6], [['CUS_CATH', 'CUS_SACS', 'CUS_QORI'], 2.4, 1.8]], S3: [[['PUNO', 'UROS'], 5, 1.2], [['TAQU'], 4, 1.4], [['UMAYO', 'SILL'], 5, 0.9]],
  S4: [[['SSA_PELO', 'SSA_LACE', 'SSA_BARRA'], 4, 2.4]], S5: [[['RIO_CORC', 'RIO_SUGA', 'RIO_IPAN', 'RIO_COPA'], 4, 1.8]],
};
const focus = (id, pr) => (FOCUS[id] || []).map(([ids, m, k]) => { const q = ids.map((p) => pt(pr, p)), x = q.map((p) => p[0]), z = q.map((p) => p[1]), a = Math.min(...x), b = Math.max(...x), c = Math.min(...z), d = Math.max(...z); return { x: (a + b) / 2, z: (c + d) / 2, rx: (b - a) / 2 + m, rz: (d - c) / 2 + m, k }; });
const GRID = { S2: [128, 190, 252], S3: [120, 180, 232] };

export function makeField(sc, q) {
  const pr0 = new Field(sc, 48).pr, f = new Field(sc, (GRID[sc.id] || [112, 160, 192])[q], focus(sc.id, pr0));
  if (sc.id === 'S2') f.base = 1950;
  return f;
}
export function fallback(f) { FALLBACK[f.sc.id](f); return f; }

/* 真實圖磚 → 高度場；只在必要的地方微調（湖面、要站在陸地上的地點、山頂高度） */
export function applyReal(f, h) {
  const id = f.sc.id, { pr } = f, back = fallback(makeFieldLike(f)).h;
  for (let i = 0; i < h.length; i++) f.h[i] = h[i] === h[i] ? h[i] : back[i];
  f.real = true;
  if (id === 'S3') {
    const L = 3812; f.level = L; f.base = L;
    const lake = shoreField(pr, f.W, f.D, G().titicaca.filter((r) => !r.hole).map((r) => r.ring), 150);
    f.each((x, z, e) => { const s = lake(x, z); return e < L + 2.5 || (s > 0.4 && e < L + 12) ? L - 3 - clamp(s, 0, 6) * 8 : Math.max(e, L + 3); });
    f.pad(...pt(pr, 'PUNO'), 0.6, L + 15, 0.8); umayo(f);
  } else if (id in FALL_LEVEL) {
    f.level = 0;
    f.each((x, z, e) => (e <= 0.4 ? Math.max(-60, Math.min(e, -3)) : Math.max(e, 3)));
    const land = { S4: ['SSA_BARRA', 'SSA_LACE'], S5: ['SDU', 'GIG', 'RIO_SUGA', 'RIO_COPA', 'RIO_IPAN'], S1: ['LIM_BARR'] }[id];
    for (const p of land) { const [x, z] = pt(pr, p); if (f.elev(x, z) < 3) f.pad(x, z, 0.55, 5, 0.7); }
    if (id === 'S4') { const a = T().places.SSA_LACE, [x, z] = pr.xz(a.lon - 0.0024, a.lat + 0.0006); if (f.elev(x, z) < 4) f.pad(x, z, 0.5, 5, 0.7); }   // Mercado Modelo（電梯旁、面海）
  }
  const pk = { S2: ['PK_SALK', 'PK_VERO', 'PK_CHIC', 'PK_PITU'], S5: ['RIO_CORC'] }[id] || [];
  pin(f, pk.map((p) => [...pt(pr, p), altOf(p), id === 'S5' ? 0.8 : 0.9]).filter((a) => a[2] > f.elev(a[0], a[1]) && a[2] - f.elev(a[0], a[1]) < 900), 2);
  return f;
}
const makeFieldLike = (f) => { const g = new Field(f.sc, 48); Object.assign(g, { nx: f.nx, nz: f.nz, xs: f.xs, zs: f.zs, W: f.W, D: f.D, lx: f.lx, lz: f.lz, base: f.base, h: new Float32Array(f.h.length) }); return g; };

/* 河、步道、道路、鐵路：示意折線；真實地形上讓河和鐵路貼著谷底 */
export function routes(f) {
  const id = f.sc.id, { pr } = f, r = T().routes, P = (a) => a.map((x) => pt(pr, x)), out = {};
  if (id === 'S2') {
    const st = P(r.river), hd = RIVER_EXT.head.map((p) => pr.xz(...p)), lp = RIVER_EXT.loop.map((p) => pr.xz(...p));
    let riv = [...hd, ...st, ...lp];
    if (f.real) { const w = [hd[1], ...st]; riv = [hd[0]]; for (let i = 0; i < w.length - 1; i++) riv.push(...valleyPath(f, w[i], w[i + 1], { up: 1.4 }).slice(i ? 1 : 0)); riv.push(...lp); }
    else {                                             // 示意地形：兩個河邊地點之間加一點彎
      const m = [riv[0]]; for (let i = 0; i < riv.length - 1; i++) { const [a, b] = [riv[i], riv[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.1)), wide = Math.min(a[0], b[0]) > pr.xz(-72.42, -13.2)[0] ? 0.3 : 0.07; for (let j = 1; j <= n; j++) { const t = j / n, e = Math.sin(Math.PI * t) ** 0.5, o = j === n ? 0 : (noise(i * 9.1 + j * 0.83, 4.2) - 0.5) * 2 * wide * e; m.push([lerp(a[0], b[0], t) - (b[1] - a[1]) / L * o, lerp(a[1], b[1], t) + (b[0] - a[0]) / L * o]); } } riv = m;
    }
    out.river = new Path(riv, false, 0.16);
    const near = (p) => { let b = 0, d = 1e9; out.river.p.forEach((q, i) => { const e = Math.hypot(q.x - p[0], q.z - p[1]); if (e < d) { d = e; b = i; } }); return b; };
    const side = (a, b, off) => { const s = [], n = Math.max(4, Math.round(Math.abs(b - a) / 9)); for (let i = 0; i <= n; i++) { const k = Math.round(lerp(a, b, i / n)), q = out.river.at(k / out.river.n * out.river.len), c = Math.cos(q.a), d = -Math.sin(q.a); s.push([q.x + c * off, q.z + d * off]); } return s; };
    const O = pt(pr, 'OLLA'), A = pt(pr, 'AGUAS'), U = pt(pr, 'URUB'), S = pt(pr, 'PISAC');
    out.rail = new Path(side(near(O) + 4, near(A) - 1, 0.3), false, 0.16);
    out.trail = new Path(P(r.trail), false, 0.08);
    const road = (a, b, up = 0.6) => (f.real ? valleyPath(f, a, b, { up, N: 110 }) : [a, b]);
    const leg = (ids) => { const o = []; ids.forEach((q, i) => { if (!i) return; const s = road(pt(pr, ids[i - 1]), pt(pr, q)); o.push(...(o.length ? s.slice(1) : s)); }); return o; };
    out.D4 = new Path([...leg(['CUZ', 'CUS_CATH', 'CHIN', 'MORAY', 'SALT', 'URUB']), ...side(near(U) + 2, near(O) - 2, 0.36), O], false, 0.14);
    out.D5 = new Path([O, ...side(near(O) - 2, near(S) + 2, 0.36), S], false, 0.14);
    out.D6 = new Path(leg(['PISAC', 'CUS_CATH']), false, 0.14);
    out.D8 = new Path([...leg(['CUS_CATH', 'CHIN', 'URUB']), ...side(near(U) + 2, near(O) - 2, 0.36), O, ...side(near(O) + 3, near(pt(pr, 'PATA')) - 1, -0.3), pt(pr, 'PATA')], false, 0.14);
  } else if (id === 'S3') {
    const p = pt(pr, 'PUNO'), u = pt(pr, 'UROS'), t = pt(pr, 'TAQU');
    out.D14 = new Path([[p[0] + 1.0, p[1] - 0.1], [lerp(p[0], u[0], 0.6), lerp(p[1], u[1], 0.5) - 0.5], [u[0] - 1.6, u[1] + 1.5], [lerp(u[0], t[0], 0.4), lerp(u[1], t[1], 0.4) - 1.6], [t[0] - 2.6, t[1] + 0.6]], false, 0.2);
    out.D15 = new Path(f.real ? [...valleyPath(f, p, pt(pr, 'SILL'), { up: 0.7, N: 110 }), ...valleyPath(f, pt(pr, 'SILL'), pt(pr, 'JUL'), { up: 0.7, N: 110 }).slice(1)] : [p, [p[0] - 7, p[1] - 9], [pt(pr, 'SILL')[0] + 8, pt(pr, 'SILL')[1] + 6], pt(pr, 'SILL'), [pt(pr, 'SILL')[0] + 5, pt(pr, 'SILL')[1] - 12], pt(pr, 'JUL')], false, 0.2);
  } else {                                             // 其他城市：機場到市區路線未定，用直線虛線示意
    const L = { S1: [['LIM', 'LIM_MIRA', 'D3']], S4: [['SSA', 'SSA_PELO', 'D16']], S5: [['SDU', 'RIO_COPA', 'D20']] }[id] || [];
    for (const [a, b, k] of L) out[k] = new Path([pt(pr, a), pt(pr, b)], false, 0.25);
  }
  return out;
}

/* ───────── 上色 ───────── */
const pal = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, C(v)]));
const PAL = {
  S1: pal({ sand: '#E8D6B0', desert: '#D8BE95', hill: '#C39F74', city: '#D9CFC0', park: '#8FB06C', bed: '#B9B79A' }),
  S2: pal({ farm: '#8FAE5C', slope: '#9AA05E', dry: '#BFA76C', puna: '#CDB681', rust: '#B98A62', rock: '#8C827C', scree: '#A79C92', snow: '#F7FAFF', jungle: '#5A8F56', deep: '#3E7046', town: '#CDB9A0' }),
  S3: pal({ shore: '#A9B765', plain: '#C9B26C', hill: '#B9935C', rust: '#A97950', reed: '#C2BC62', bed: '#7FA08C', town: '#CDB79C' }),
  S4: pal({ sand: '#F3E1B8', green: '#6FA85B', deep: '#4D8A4B', city: '#DDD2BE', cliff: '#A98F6E', bed: '#CFC79A' }),
  S5: pal({ sand: '#F6E7C4', green: '#5E9C55', deep: '#2F7146', rock: '#9A8F84', dark: '#7E756E', city: '#E0D7C8', bed: '#CFC9A0' }),
};
export function painter(f, rt, towns) {
  const id = f.sc.id, P = PAL[id], c = new THREE.Color(), t = new THREE.Color(), R = { c, u: 0, f: 0, r: 0, w: 0 }, { pr } = f;
  const mx = (a, k) => c.lerp(a, clamp(k));
  const urban = (x, z) => { let u = 0; for (const w of towns) { const q = Math.hypot((x - w.x) / w.rx, (z - w.z) / w.rz); if (q < 1.15) u = Math.max(u, smooth(1.12, 0.72, q) * (w.u ?? 1)); } return u; };
  if (id === 'S2') {
    const rv = lineField(rt.river.p.filter((_, i) => i % 6 === 0).map((p) => [p.x, p.z])), west = pr.xz(-72.40, -13.2)[0];
    return (e, s, x, z, n) => {
      const d = rv(x, z)[0], wet = smooth(west + 3, west - 7, x) * smooth(4000, 3350, e + (n - 0.5) * 500);
      const valley = smooth(2.1, 0.5, d) * smooth(0.34, 0.12, s) * smooth(west - 5, west + 3, x);
      c.copy(P.slope); mx(P.dry, smooth(3100, 3700, e) * 0.8 + (n - 0.5)); mx(P.puna, smooth(3700, 4150, e)); mx(P.rust, smooth(0.56, 0.76, n) * smooth(3300, 4300, e) * 0.75);
      mx(P.jungle, wet); mx(P.deep, wet * smooth(0.45, 0.7, n)); mx(P.farm, valley * 0.9);
      const rk = Math.max(smooth(0.62, 1.15, s) * (1 - wet * 0.72), smooth(4550, 5000, e + (n - 0.5) * 300)); mx(n > 0.5 ? P.rock : P.scree, rk);
      const sn = smooth(4750, 5350, e + (n - 0.5) * 300 - s * 180); mx(P.snow, smooth(0.35, 0.75, sn));
      const u = urban(x, z) * smooth(0.55, 0.25, s); mx(P.town, u * 0.75);
      R.u = u; R.f = clamp(valley * 1.1 - u + smooth(0.16, 0.05, s) * smooth(3850, 3500, e) * smooth(3150, 3350, e) * (1 - wet) * 0.75); R.r = rk * (1 - sn); R.w = sn > 0.02 ? sn : -wet * smooth(1.25, 0.8, s) * (1 - u) * (1 - valley); return R; };
  }
  if (id === 'S3') {
    const L = f.level;
    return (e, s, x, z, n) => {
      const a = e - L; if (a < 0) { c.copy(P.bed); const b = pt(pr, 'PUNO'); mx(P.reed, smooth(13, 3, Math.hypot(x - b[0], z - b[1])) * smooth(0.42, 0.6, n) * smooth(-34, -6, a)); R.u = R.f = R.r = 0; return R; }
      c.copy(P.shore); mx(P.plain, smooth(4, 26, a) + (n - 0.5) * 0.7); mx(P.hill, smooth(60, 240, a)); mx(P.rust, smooth(0.52, 0.72, n) * smooth(60, 320, a) * 0.8);
      const u = urban(x, z) * smooth(0.5, 0.2, s); mx(P.town, u * 0.75);
      R.u = u; R.f = clamp(smooth(70, 20, a) * smooth(0.1, 0.03, s) * 0.85 - u); R.r = smooth(0.3, 0.7, s); return R; };
  }
  const sea = f.level;
  return (e, s, x, z, n) => {
    const a = e - sea; R.f = 0; R.r = 0; R.u = 0; R.w = 0;
    if (a < 0) { c.copy(P.bed); return R; }
    if (id === 'S1') {
      c.copy(P.desert); mx(P.hill, smooth(150, 330, e) + smooth(0.25, 0.6, s)); const u = smooth(0.45, 0.2, s) * smooth(230, 150, e) * (0.55 + 0.45 * smooth(0.35, 0.55, n)) * smooth(9, 24, a + 10); mx(P.city, u * 0.85);
      const pk = smooth(0.66, 0.74, n) * u; mx(P.park, pk * 0.8); mx(P.sand, smooth(9, 3.5, a)); R.u = u * (1 - pk) * smooth(4, 9, a); R.r = smooth(0.3, 0.7, s);
    } else if (id === 'S4') {
      c.copy(P.green); mx(P.deep, smooth(0.5, 0.7, n)); mx(P.cliff, smooth(0.5, 1, s) * 0.7); const u = Math.max(urban(x, z), smooth(0.6, 0.35, n) * 0.85) * smooth(0.5, 0.22, s); mx(P.city, u * 0.8); mx(P.sand, smooth(7.5, 3.4, a) * (1 - urban(x, z) * 0.6)); R.u = u * smooth(4, 8, a); R.r = smooth(0.5, 1, s) * 0.6; R.w = -(1 - u) * smooth(0.42, 0.62, n) * smooth(8, 14, a);
    } else {
      const hi = smooth(38, 110, e); c.copy(P.green); mx(P.deep, hi * 0.8 + (n - 0.5) * 0.6); const rk = smooth(0.95, 1.6, s) * smooth(60, 140, e); mx(n > 0.5 ? P.rock : P.dark, rk);
      const u = Math.max(urban(x, z), 0.82 * smooth(0.72, 0.5, n)) * smooth(0.32, 0.12, s) * (1 - hi); mx(P.city, u * 0.85); mx(P.sand, smooth(7.6, 3.6, a)); R.u = u * smooth(4.2, 8, a); R.r = rk; R.w = -(1 - u) * (1 - rk) * Math.max(hi, smooth(0.5, 0.7, n)) * smooth(9, 16, a);
    }
    return R; };
}

/* ───────── 城鎮範圍：[地點, 半寬(單位), 半深, 房屋數, 樣式] ───────── */
export const TOWNS = {
  S1: [['LIM_MIRA', 5.2, 4.6, 230, 'flat'], ['LIM_BARR', 2.8, 3.0, 90, 'low'], ['LIM_PLAZA', 5, 4.4, 170, 'colonial']],
  S2: [['CUS_CATH', 2.7, 2.3, 300, 'andes'], ['CUZ', 1.4, 0.7, 26, 'andes'], ['CHIN', 0.8, 0.7, 34, 'andes'], ['MARAS', 0.7, 0.55, 26, 'andes'], ['URUB', 1.15, 0.8, 64, 'andes'], ['OLLA', 0.75, 0.65, 40, 'andes'], ['PISAC', 0.75, 0.65, 42, 'andes'], ['AGUAS', 0.5, 0.42, 24, 'andes']],
  S3: [['PUNO', 2.5, 3.0, 210, 'puno'], ['TAQU', 0.55, 1.3, 22, 'andes'], ['JUL', 3.4, 2.4, 60, 'puno']],
  S4: [['SSA_PELO', 2.2, 2.6, 170, 'salvador'], ['SSA_LACE', 1.0, 3.2, 40, 'salvador'], ['SSA_BARRA', 2.4, 1.6, 44, 'lowbr'], ['SSA_FONT', 3.0, 2.6, 90, 'lowbr']],
  S5: [['RIO_COPA', 2.6, 2.8, 120, 'mid'], ['RIO_IPAN', 3.6, 1.6, 100, 'mid'], ['RIO_LAPA', 3.8, 3.2, 130, 'mid'], ['RIO_MARA', 4.6, 3.6, 130, 'lowbr'], ['GIG', 3.2, 3, 30, 'lowbr']],
};
