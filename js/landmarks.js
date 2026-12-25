/* 地標、城鎮、樹、路線。造型依內容檔第 16 節「已查證的外觀與數據」；
 * 沒查證的外觀一律用簡化量體，所有模型都是用 kit.js 的零件自己拼的。 */
import * as THREE from 'three';
import { Toy, K, V3, clamp, lerp, smooth, rng, mats, instances, Path } from './kit.js';
import { noise, fbm } from './terrain.js';

const C = {
  stone: '#B7A690', inca: '#A9A196', incaD: '#8E867C', adobe: '#DDBE93', adobeD: '#C9A376', wall: '#F4E9D8', cream: '#F8EFDD', white: '#FBF8F1', tile: '#C9704A', tileD: '#A9583B', grass: '#92B45E', grassD: '#6F9750',
  wood: '#9A6B45', dark: '#5E5148', gold: '#E9B44C', coral: '#D9572E', teal: '#1F8A8F', indigo: '#33457E', reed: '#E2C878', reedD: '#C4A455', granite: '#9B9188', road: '#7C7A78', rail: '#6B6259', water: '#5FB7C1', salt: '#F6F1E6', palm: '#5C9A55', trunk: '#A98360', metal: '#C9CED2', glass: '#A9D3DC',
};
const PI = Math.PI;

/* ───────── 共用小零件（畫在 Toy 上，x/z 為位置） ───────── */
const tree = (t, x, z, s = 1, y = 0, c = '#6FA057') => { t.cyl(0.03 * s, 0.022 * s, 0.16 * s, { c: C.trunk, p: [x, y, z], n: 7 }).ball(0.13 * s, { c, p: [x, y + 0.25 * s, z], tint: '#4E7F45', n: 10 }).ball(0.09 * s, { c, p: [x + 0.07 * s, y + 0.2 * s, z + 0.04 * s], tint: '#4E7F45', n: 8 }); };
function palm(t, x, z, s = 1, y = 0, lean = 0.12) {
  t.tube([[x, y, z], [x + lean * s * 0.4, y + 0.28 * s, z], [x + lean * s, y + 0.56 * s, z]], 0.018 * s, { c: C.trunk, k: 5, n: 6 });
  for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2 + x * 3; t.add(leafGeo(), { c: i % 2 ? C.palm : '#74AE62', p: [x + lean * s, y + 0.55 * s, z], r: [0, a, 0], s: s * 0.32 }); }
}
let LEAF = null;
function leafGeo() {
  if (!LEAF) { const p = [], n = [], ix = [], N = 5; for (let i = 0; i <= N; i++) { const u = i / N, w = 0.17 * Math.sin(PI * Math.min(1, u * 0.92 + 0.08)) + 0.01, y = 0.28 * u - 0.62 * u * u; for (const s of [-1, 0, 1]) { p.push(u, y - Math.abs(s) * 0.06, s * w); n.push(0.2, 1, s * 0.3); } if (i) { const a = (i - 1) * 3, b = i * 3; for (const k of [0, 1]) ix.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k, a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1); } } LEAF = new THREE.BufferGeometry(); LEAF.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); LEAF.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); LEAF.setIndex(ix); }
  return LEAF.clone();
}
function house(t, x, z, w, h, d, ry, o = {}) {        // 一間有斜屋頂和窗的小屋
  const m = t.base; t.at(x, o.y || 0, z, ry);
  t.box(w, h, d, { c: o.c || C.wall, b: 0.06 });
  if (o.flat) t.box(w * 1.04, h * 0.08, d * 1.04, { c: o.roof || C.cream, p: [0, h, 0] }); else t.gable(d * 1.16, h * (o.rh || 0.55), w * 1.1, { c: o.roof || C.tile, tint: o.roofD || C.tileD, p: [0, h, 0], r: [0, PI / 2, 0] });
  const fl = Math.max(1, Math.round(h / (o.fh || 0.16)));
  t.windows(w * 0.92, h * 0.94, d / 2 + 0.004, Math.max(1, Math.round(w / 0.13)), fl, { c: o.win || C.dark });
  t.base = m;
}
/* 底座：平台往外緩緩落下的小土丘，放在斜坡上也不會像一個桶子 */
const plinth = (t, r, c, h = 0.05, o = {}) => t.lathe([[r + 1.05, -0.9], [r + 0.6, -0.48], [r + 0.27, -0.17], [r + 0.07, -0.02], [r * 0.99, h * 0.8], [r * 0.93, h], [0, h]], { c, tint: o.tint || '#A79A62', n: o.n || 30, ...o });
function steps(t, x, z, n, r0, r1, h, o = {}) {         // 一層層的橢圓梯田：石牆＋草頂
  for (let i = 0; i < n; i++) { const r = lerp(r0, r1, i / Math.max(1, n - 1)), sx = o.sx || 1, sz = o.sz || 1; t.cyl(r, r * 0.985, h, { c: o.wall || C.inca, p: [x, (o.y || 0) + i * h, z], s: [sx, 1, sz], n: o.n || 30 }).cyl(r * 0.97, r * 0.955, h * 0.16, { c: i % 2 ? C.grass : '#9DBD68', p: [x, (o.y || 0) + (i + 1) * h, z], s: [sx, 1, sz], n: o.n || 30 }); }
}
function church(t, o = {}) {                           // 兩座鐘塔的教堂量體（外觀細節未查證 → 簡化）
  const c = o.c || C.stone, r = o.roof || C.tile, w = o.w || 0.62, d = o.d || 0.95, h = o.h || 0.42;
  t.box(w, h, d, { c, p: [0, 0, -d * 0.08], b: 0.05 }).gable(w * 1.05, h * 0.36, d * 0.96, { c: r, tint: C.tileD, p: [0, h, -d * 0.08] });
  t.box(w * 0.62, h * 1.32, 0.12, { c, p: [0, 0, d * 0.42], b: 0.05 }).gable(w * 0.62, h * 0.22, 0.13, { c, p: [0, h * 1.32, d * 0.42] });
  for (const s of [-1, 1]) { t.box(w * 0.34, h * 1.62, w * 0.34, { c, p: [s * w * 0.46, 0, d * 0.38], b: 0.07 }).box(w * 0.38, h * 0.08, w * 0.38, { c: o.trim || C.cream, p: [s * w * 0.46, h * 1.6, d * 0.38] }).box(w * 0.25, h * 0.34, w * 0.25, { c, p: [s * w * 0.46, h * 1.68, d * 0.38] }).dome(w * 0.15, { c: o.dome || r, p: [s * w * 0.46, h * 2.0, d * 0.38], n: 12 }); t.add(new THREE.PlaneGeometry(w * 0.11, h * 0.2), { c: C.dark, g: 1, p: [s * w * 0.46, h * 1.86, d * 0.38 + w * 0.127] }); }
  t.box(w * 0.17, h * 0.55, 0.02, { c: C.wood, p: [0, 0, d * 0.42 + 0.065] }).add(new THREE.CircleGeometry(w * 0.08, 14), { c: '#6D7FA0', g: 1, p: [0, h * 1.0, d * 0.42 + 0.064] });
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) t.add(new THREE.PlaneGeometry(0.05, h * 0.36), { c: C.dark, g: 0.9, p: [s * (w / 2 + 0.003), h * 0.55, d * 0.22 - i * d * 0.19], r: [0, s * PI / 2, 0] });
  return h * 2.15;
}
function stall(t, x, z, ry, c1, c2, s = 1) {            // 市集攤位：條紋棚子＋桌面貨品
  const m = t.base; t.at(x, 0, z, ry, s);
  for (const a of [-1, 1]) for (const b of [-1, 1]) t.cyl(0.008, 0.008, 0.2, { c: C.wood, p: [a * 0.11, 0, b * 0.07], n: 5 });
  for (let i = 0; i < 5; i++) t.box(0.052, 0.014, 0.19, { c: i % 2 ? c2 : c1, p: [-0.104 + i * 0.052, 0.2, 0], r: [0.16, 0, 0], b: 0.3 });
  t.box(0.24, 0.07, 0.09, { c: C.wood, p: [0, 0, 0.02] });
  ['#D9572E', '#E9B44C', '#1F8A8F', '#B65C93', '#6F9750'].forEach((c, i) => t.ball(0.018, { c, p: [-0.09 + i * 0.045, 0.08, 0.02], n: 7 }));
  t.base = m;
}
function umbrella(t, x, z, y, c1, c2, s = 1) { t.cyl(0.007 * s, 0.007 * s, 0.2 * s, { c: C.white, p: [x, y, z], n: 5 }); for (let i = 0; i < 8; i++) t.add(new THREE.ConeGeometry(0.13 * s, 0.06 * s, 3, 1, false, i * PI / 4, PI / 4).translate(0, 0.03 * s, 0), { c: i % 2 ? c1 : c2, p: [x, y + 0.18 * s, z] }); }
/* 沒有任何塗裝的小飛機，機頭朝 +z */
export function planeToy(t, c = '#FDFBF6', s = 1) {
  const m = t.base; t.base = (m ? m.clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().makeScale(s, s, s));
  t.cap(0.07, 0.62, { c, g: 0.25, r: [PI / 2, 0, 0], n: 12 }).ball(0.069, { c: '#5C7C93', p: [0, 0.018, 0.34], s: [0.8, 0.5, 0.6], n: 10 });
  for (const k of [-1, 1]) t.box(0.5, 0.018, 0.15, { c: '#E9EEF0', p: [k * 0.27, -0.03, -0.02], r: [0, k * 0.42, k * 0.05], b: 0.4 }).box(0.2, 0.014, 0.08, { c: '#E9EEF0', p: [k * 0.1, 0.02, -0.35], r: [0, k * 0.4, 0], b: 0.4 }).cap(0.026, 0.07, { c: '#C7CFD4', p: [k * 0.2, -0.055, 0.08], r: [PI / 2, 0, 0], n: 8 });
  t.box(0.018, 0.17, 0.12, { c: '#F2C27B', p: [0, 0.04, -0.36], r: [-0.35, 0, 0], b: 0.4 }); t.base = m;
}
function airport(t, len = 2.4, ry = 0.5) {              // 跑道＋航廈＋塔台
  t.at(0, 0, 0, ry).box(0.34, 0.05, len, { c: '#8D8F92', p: [0, 0.0, 0], b: 0.1 });
  for (let i = 0; i < 9; i++) t.box(0.02, 0.004, len * 0.055, { c: C.white, p: [0, 0.05, (i / 8 - 0.5) * len * 0.86], b: 0, g: 0.5 });
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) t.ball(0.012, { c: '#F9E2A8', g: 1, p: [s * 0.18, 0.055, (i / 9 - 0.5) * len * 0.95], n: 5 });
  t.box(0.24, 0.16, 0.9, { c: C.white, p: [0.52, 0, 0.1], b: 0.12 }).box(0.02, 0.07, 0.82, { c: '#8FC1CC', g: 0.9, p: [0.4, 0.05, 0.1] }).box(0.26, 0.03, 0.96, { c: '#C9D8DA', p: [0.52, 0.16, 0.1] });
  t.cyl(0.04, 0.03, 0.36, { c: C.white, p: [0.55, 0, -0.55], n: 10 }).cyl(0.05, 0.075, 0.08, { c: '#7FB4C2', g: 0.9, p: [0.55, 0.36, -0.55], n: 10 }).cyl(0.08, 0.05, 0.03, { c: C.white, p: [0.55, 0.44, -0.55], n: 10 });
  t.at(0.25 * Math.cos(ry) + 0.32 * Math.sin(ry), 0.12, -0.25 * Math.sin(ry) + 0.32 * Math.cos(ry), ry - 1.1, 0.55); planeToy(t); t.home();
  return 0.55;
}
function stadium(t, r, h, roof) {                       // 橢圓球場：看台、草皮、屋頂環
  const sx = 1.22;
  t.cyl(r * 1.0, r * 1.04, h, { c: C.white, s: [sx, 1, 1], n: 40, open: true }).cyl(r * 0.99, r * 1.03, h, { c: '#E9E2D6', s: [sx, 1, 1], n: 40, open: true });
  for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2; t.box(0.02, h, 0.03, { c: '#D9CDBB', p: [Math.cos(a) * r * 1.04 * sx, 0, Math.sin(a) * r * 1.04], r: [0, -a, 0] }); }
  for (let i = 0; i < 6; i++) { const k = i / 6, R0 = lerp(0.6, 0.98, k) * r, y = lerp(0.07, h * 0.86, k); t.add(new THREE.RingGeometry(R0, R0 + r * 0.075, 40).rotateX(-PI / 2), { c: ['#F2C14E', '#5FA867', '#F6E9C9', '#F2C14E', '#4F8FB0', '#F6E9C9'][i], p: [0, y, 0], s: [sx, 1, 1] }).cyl(R0 + r * 0.004, R0, h * 0.15, { c: '#CFC4B2', p: [0, y - h * 0.15, 0], s: [sx, 1, 1], n: 40, open: true }); }
  t.cyl(r * 0.6, r * 0.6, 0.05, { c: '#63A84F', s: [sx, 1, 1], n: 36 });
  for (let i = 0; i < 6; i++) if (i % 2) t.box(r * 0.14, 0.004, r * 0.72, { c: '#74B95E', p: [(i - 2.5) * r * 0.16, 0.05, 0], b: 0 });
  const W = '#FDFBF2'; t.ring(r * 0.11, 0.006, { c: W, p: [0, 0.056, 0], r: [PI / 2, 0, 0], n: 20 }).box(0.008, 0.004, r * 0.72, { c: W, p: [0, 0.054, 0], b: 0 }); for (const s of [-1, 1]) t.box(r * 1.04, 0.004, 0.008, { c: W, p: [0, 0.054, s * r * 0.36], b: 0 }).box(0.008, 0.004, r * 0.72, { c: W, p: [s * r * 0.52, 0.054, 0], b: 0 }).box(0.01, 0.05, r * 0.13, { c: W, p: [s * r * 0.52, 0.055, 0], b: 0 });
  const rg = new THREE.RingGeometry(r * 0.72, r * 1.1, 44, 2); const p = rg.attributes.position; rg.rotateX(-PI / 2); for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, (d - r * 0.72) * 0.16); } const up = rg.clone(); rg.computeVertexNormals(); up.computeVertexNormals(); const ix = [...up.index.array]; for (let i = 0; i < ix.length; i += 3) { const a = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = a; } up.setIndex(ix);
  t.add(rg, { c: roof, p: [0, h * 1.06, 0], s: [sx, 1, 1] }).add(up, { c: '#D9DEDF', p: [0, h * 1.055, 0], s: [sx, 1, 1] });
  for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; t.ball(0.018, { c: '#FFF3C8', g: 1.4, p: [Math.cos(a) * r * 0.75 * sx, h * 1.08, Math.sin(a) * r * 0.75], n: 6 }); }
  return h * 1.35;
}
/* 陡峰：帶雜訊的錐體，下半有樹、上半露岩 */
function peak(t, r, h, o = {}) {
  const g = new THREE.CylinderGeometry(r * (o.top || 0.06), r, h, 34, 16, true).translate(0, h / 2, 0), p = g.attributes.position, sd = o.seed || 1;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h, a = Math.atan2(p.getZ(i), p.getX(i)), q = Math.pow(Math.max(0, 1 - y), o.pow || 0.62), R = r * Math.max(o.top || 0.05, q) * (0.86 + 0.32 * fbm(Math.cos(a) * 2.2 + sd, Math.sin(a) * 2.2 + y * 3.2 + sd, 3) + 0.10 * Math.sin(a * 3 + sd)); p.setX(i, Math.cos(a) * R * (o.sx || 1)); p.setZ(i, Math.sin(a) * R); }
  g.computeVertexNormals(); const n = g.attributes.normal, w = 35;                // 接縫兩側的法線取平均
  for (let j = 0; j <= 16; j++) { const a = j * w, b = a + 34, v = V3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  const m = t.parts.length; t.add(g, { c: '#fff', p: o.p || [0, 0, 0] }); const G = t.parts[m], c = G.attributes.color, q = G.attributes.position, N = G.attributes.normal, A = new THREE.Color(o.c0 || '#4F8450'), B = new THREE.Color(o.c1 || '#9A9389'), D = new THREE.Color(o.c2 || '#7FA45A'), k = new THREE.Color(), y0 = (o.p || [0, 0, 0])[1];
  for (let i = 0; i < c.count; i++) { const y = (q.getY(i) - y0) / h, f = fbm(q.getX(i) * 5 + 2, q.getZ(i) * 5 + q.getY(i) * 4, 3); k.copy(A).lerp(D, clamp(y * 0.9 + (f - 0.5))); k.lerp(B, clamp(smooth(0.42, 0.62, f + (o.rock || 0) + y * 0.12 - N.getY(i) * 0.25))); c.setXYZ(i, k.r, k.g, k.b); }
}
const ruin = (t, x, y, z, ry, w = 0.1, d = 0.075, h = 0.05) => {   // 沒有屋頂的印加石屋：四面牆＋兩片山牆
  const m = t.base; t.base = (m || new THREE.Matrix4()).clone().multiply(new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(1, 1, 1)));
  t.box(w, h, d, { c: '#B5ADA1', tint: '#948C81', b: 0.05 }).box(w * 0.72, 0.004, d * 0.66, { c: '#6E6A5C', p: [0, h, 0], b: 0 });
  for (const s of [-1, 1]) t.gable(d, h * 0.72, w * 0.13, { c: '#BDB5A9', p: [s * w * 0.43, h, 0], r: [0, PI / 2, 0] });
  t.box(w * 0.14, h * 0.62, 0.004, { c: '#5C564C', p: [0, 0, d / 2 + 0.001], b: 0 }); t.base = m;
};

/* ───────── 地標表：回傳 {top 標籤高度, r 佔地半徑} ───────── */
const LM = {
  /* ── S1 利馬 ── */
  LIM(t) { return { top: airport(t, 3.2, 0.42) + 0.1, r: 2 }; },
  LIM_PLAZA(t) {
    t.box(2.1, 0.66, 2.1, { c: '#E8DCC6', p: [0, -0.6, 0], b: 0.03 }).box(1.5, 0.03, 1.5, { c: '#9FBE73', p: [0, 0.05, 0] });
    t.box(1.5, 0.036, 0.16, { c: '#E8DCC6', p: [0, 0.05, 0] }).box(0.16, 0.036, 1.5, { c: '#E8DCC6', p: [0, 0.05, 0] });
    t.cyl(0.17, 0.15, 0.08, { c: C.stone, p: [0, 0.06, 0], n: 18 }).cyl(0.13, 0.13, 0.02, { c: C.water, p: [0, 0.13, 0], n: 18 }).cyl(0.03, 0.02, 0.16, { c: C.stone, p: [0, 0.1, 0], n: 8 }).cyl(0.03, 0.08, 0.03, { c: C.stone, p: [0, 0.24, 0], n: 12 });
    for (const [x, z] of [[0.45, 0.45], [-0.45, 0.45], [0.45, -0.45], [-0.45, -0.45]]) palm(t, x, z, 0.62, 0.07);
    const W = (x, z, ry, w, h, c, n) => { const m = t.base; t.at(x, 0.05, z, ry); t.box(w, h, 0.36, { c, b: 0.05 }).box(w * 1.02, 0.03, 0.4, { c: C.cream, p: [0, h, 0] }); t.windows(w * 0.94, h * 0.92, 0.184, n, 2, { c: '#7A5B42' }); for (let i = 0; i < n; i += 2) t.box(w / n * 0.62, 0.09, 0.06, { c: C.wood, p: [(i + 0.5) / n * w - w / 2, h * 0.52, 0.2] }); t.base = m; };
    W(0, -1.02, 0, 1.7, 0.36, '#EED7AE', 9); W(-1.02, 0.1, PI / 2, 1.5, 0.38, '#F0C987', 9); W(0, 1.02, PI, 1.7, 0.33, '#E6CDA6', 9);
    const m = t.at(1.02, 0.05, -0.25, -PI / 2, 0.92); const h = church(t, { c: '#E9DFCB', roof: '#D8C6A6', dome: '#CBB48E' }); t.home(); W(1.04, 0.62, -PI / 2, 0.62, 0.34, '#F3DDB6', 4);
    return { top: 0.95, r: 1.6 };
  },
  LIM_PUCL(t) {                                        // 七層階梯平台、土黃色
    t.box(2.7, 0.64, 1.15, { c: '#DCC394', p: [0, -0.6, 0], b: 0.04 });
    for (let i = 0; i < 7; i++) { const k = i / 7, w = lerp(1.9, 0.72, k), d = lerp(0.92, 0.4, k), y = 0.04 + i * 0.085, x = -0.1 - k * 0.16; t.box(w, 0.085, d, { c: i % 2 ? '#D8AE78' : '#E0BA86', tint: '#BE9058', p: [x, y, 0], b: 0.05 }); const n = Math.round(w / 0.05); for (let j = 0; j < n; j++) t.box(0.012, 0.06, 0.006, { c: '#B98A55', p: [x - w / 2 + (j + 0.5) * w / n, y + 0.012, d / 2], b: 0 }); }
    t.box(0.5, 0.1, 0.3, { c: '#E0BA86', p: [1.02, 0.04, 0.2] }).box(0.34, 0.08, 0.24, { c: '#D8AE78', p: [1.05, 0.04, -0.26] }).box(0.36, 0.13, 0.2, { c: C.white, p: [1.12, 0.04, 0.46] }).windows(0.32, 0.11, 0.565, 3, 1, { x: 1.12, y: 0.05 });
    return { top: 0.78, r: 1.5 };
  },
  LIM_MIRA(t) {                                        // 平頂、多彩的住宅，圍著一塊綠地
    plinth(t, 0.95, '#E6DCC8'); t.cyl(0.62, 0.62, 0.03, { c: '#97BB66', p: [0, 0.05, 0], n: 30 }).cyl(0.2, 0.2, 0.034, { c: '#E9DFC9', p: [0, 0.05, 0], n: 20 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; palm(t, Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.6 + (i % 3) * 0.08, 0.07); }
    ['#E9836A', '#F3C35F', '#7DB7B5', '#F2E3C6', '#E7A9A0', '#8FB6D6', '#F0B978'].forEach((c, i) => { const a = i / 7 * PI * 2 + 0.35; house(t, Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.32, 0.2 + (i % 3) * 0.09, 0.26, -a - PI / 2, { flat: 1, c, y: 0.03 }); });
    return { top: 0.62, r: 1.2 };
  },
  LIM_BARR(t) {                                        // 海邊的低矮彩色房屋、陽傘、衝浪板架
    plinth(t, 0.8, '#EBDCB9');
    ['#F0A58B', '#F3CF7A', '#93C2B4', '#EFE3CB', '#D98B8B'].forEach((c, i) => house(t, -0.56 + i * 0.28, -0.34 + Math.abs(i - 2) * 0.05, 0.25, 0.17 + (i % 2) * 0.05, 0.24, 0, { flat: 1, c, y: 0.04 }));
    umbrella(t, -0.35, 0.3, 0.05, '#E9836A', C.white, 1.1); umbrella(t, 0.05, 0.42, 0.05, '#4FA3AF', C.white, 1.1); umbrella(t, 0.42, 0.26, 0.05, '#F2C14E', C.white, 1.1);
    ['#F2C14E', '#4FA3AF', '#E9836A', '#FDFBF6'].forEach((c, i) => t.cap(0.03, 0.22, { c, p: [0.5 + i * 0.075, 0.18, 0.02], r: [0.12, 0, 0.05], s: [1, 1, 0.3], n: 8 })); t.box(0.36, 0.02, 0.03, { c: C.wood, p: [0.61, 0.14, 0.03] });
    return { top: 0.5, r: 1.05 };
  },
  /* ── S2 庫斯科・聖谷・古道 ── */
  CUZ(t) { t.at(); return { top: airport(t, 1.5, 1.25) * 0.8, r: 0.9, max: 1.6 }; },
  CUS_CATH(t) {
    t.box(1.0, 0.64, 0.95, { c: '#CDBBA0', p: [0, -0.6, 0.12], b: 0.03 }).box(0.62, 0.02, 0.36, { c: '#93B264', p: [0, 0.04, 0.38] }).cyl(0.07, 0.06, 0.05, { c: C.stone, p: [0, 0.05, 0.38], n: 14 }).cyl(0.02, 0.015, 0.1, { c: C.stone, p: [0, 0.05, 0.38], n: 7 }).cyl(0.02, 0.05, 0.02, { c: C.water, p: [0, 0.14, 0.38], n: 10 });
    t.at(0, 0.04, -0.2, 0, 0.72); const h = church(t, { c: '#C39A7B', roof: '#B9684A', trim: '#D9BC9F', dome: '#B0826A', w: 0.8, d: 0.9 }); t.home();
    for (const [x, z, r] of [[-0.43, 0.4, PI / 2], [0.43, 0.4, -PI / 2]]) { house(t, x, z, 0.34, 0.13, 0.13, r, { y: 0.04, c: C.cream }); }
    return { top: h * 0.76, r: 0.56, max: 2.5, k: 0.88 };
  },
  CUS_QORI(t) {                                        // 石牆建築群量體
    plinth(t, 0.42, '#B7B08C'); t.box(0.52, 0.09, 0.4, { c: C.inca, tint: C.incaD, p: [0, 0.04, 0], b: 0.05 }).cyl(0.15, 0.145, 0.12, { c: C.inca, tint: C.incaD, p: [-0.27, 0.04, 0.1], n: 20 });
    t.box(0.42, 0.13, 0.13, { c: '#D9C3A2', p: [0.03, 0.13, -0.12], b: 0.05 }).gable(0.15, 0.06, 0.44, { c: C.tile, p: [0.03, 0.26, -0.12], r: [0, PI / 2, 0] }).box(0.13, 0.2, 0.13, { c: '#D9C3A2', p: [0.2, 0.13, 0.08], b: 0.06 }).dome(0.06, { c: C.tile, p: [0.2, 0.33, 0.08], n: 10 });
    for (let i = 0; i < 3; i++) t.box(0.5 - i * 0.05, 0.03, 0.05, { c: i % 2 ? C.grass : '#9DBD68', p: [0, 0.05 - i * 0.012, 0.24 + i * 0.05] }); t.windows(0.4, 0.1, -0.05, 4, 1, { y: 0.14, x: 0.03 });
    return { top: 0.44, r: 0.34, max: 1.5, k: 0.85 };
  },
  CUS_SACS(t) {                                        // 巨石乾砌：三道石牆（形狀未查證，簡化）
    plinth(t, 0.78, '#A5B56C'); const r = rng('sacs');
    for (let k = 0; k < 3; k++) for (let i = 0; i < 13; i++) { const x = -0.62 + i * 0.103, z = 0.22 - k * 0.17 + Math.sin(i * 0.5) * 0.03, s = 0.055 + r() * 0.02; t.box(0.112, s + 0.035 + k * 0.006, 0.09, { c: r() > 0.5 ? '#B3AA9E' : '#A59C90', tint: '#878075', p: [x, 0.045 + k * 0.045, z], r: [0, (r() - 0.5) * 0.2, 0], b: 0.32 }); }
    t.box(1.2, 0.05, 0.26, { c: '#9DB568', p: [0, 0.04, -0.3], b: 0.3 }).box(1.26, 0.09, 0.15, { c: '#9DB568', p: [0, 0.03, 0.02], b: 0.2 });
    return { top: 0.36, r: 0.62, max: 1.5, k: 0.78 };
  },
  CHIN(t) {
    plinth(t, 0.55, '#C9B07F'); house(t, -0.18, -0.2, 0.42, 0.18, 0.22, 0.1, { c: C.white, y: 0.04 }); t.box(0.12, 0.3, 0.12, { c: C.white, p: [0.12, 0.04, -0.2] }).gable(0.14, 0.08, 0.14, { c: C.tile, p: [0.12, 0.34, -0.2] });
    house(t, 0.34, 0.02, 0.24, 0.13, 0.17, -0.7, { c: C.adobe, y: 0.04 }); house(t, -0.42, 0.08, 0.22, 0.12, 0.16, 0.8, { c: C.adobeD, y: 0.04 });
    stall(t, 0.02, 0.24, 0.15, '#33457E', '#D9572E', 1.05); for (let i = 0; i < 4; i++) t.box(0.008, 0.13, 0.008, { c: C.wood, p: [0.26 + (i % 2) * 0.13, 0.04, 0.3 + (i >> 1) * 0.03] }); t.box(0.13, 0.09, 0.008, { c: '#33457E', p: [0.325, 0.07, 0.315] }).box(0.13, 0.02, 0.012, { c: C.coral, p: [0.325, 0.1, 0.315] }).box(0.13, 0.01, 0.012, { c: C.gold, p: [0.325, 0.135, 0.315] });
    return { top: 0.48, r: 0.62, max: 2.2 };
  },
  MORAY(t) {                                           // 一層層往下縮小的同心圓梯田
    const bowl = (x, z, R, n, H) => {
      const P = [[0, 0.03]]; let y = 0.03; for (let i = 0; i < n; i++) { const r = R * lerp(0.2, 0.92, i / (n - 1)); P.push([r, y], [r + 0.008, y + H / n]); y += H / n; } P.push([R, y], [R * 1.16, y * 0.55], [R * 1.42, 0.0], [R * 1.9, -0.8]);
      const g = new THREE.LatheGeometry(P.map((p) => new THREE.Vector2(...p)).reverse(), 46), m = t.parts.length; const ng = g.toNonIndexed(); ng.computeVertexNormals(); t.add(ng, { c: '#fff', p: [x, 0, z] });
      const q = t.parts[m], c = q.attributes.color, N = q.attributes.normal, p = q.attributes.position, A = new THREE.Color('#A3BE6B'), B = new THREE.Color('#A79473'), D = new THREE.Color('#8CAB58'), E = new THREE.Color('#B4B472');
      for (let i = 0; i < c.count; i++) { const d = Math.hypot(p.getX(i) - x, p.getZ(i) - z), k = d > R * 1.02 ? E : N.getY(i) < 0.55 ? B : (Math.round(d / R * n) % 2 ? A : D); c.setXYZ(i, k.r, k.g, k.b); }
    };
    bowl(0, 0, 0.62, 9, 0.3); bowl(0.98, -0.42, 0.34, 6, 0.17); bowl(-0.86, -0.56, 0.3, 5, 0.15);
    return { top: 0.5, r: 1.35, max: 2.6 };
  },
  MARAS(t) { plinth(t, 0.4, '#C8AE80'); t.at(0, 0.04, -0.06, 0.2, 0.5); church(t, { c: '#D8B892', roof: C.tile }); t.home(); house(t, 0.27, 0.12, 0.2, 0.11, 0.14, 0.4, { c: C.adobe, y: 0.04 }); house(t, -0.27, 0.12, 0.18, 0.1, 0.13, -0.3, { c: C.adobeD, y: 0.04 }); return { top: 0.5, r: 0.5, max: 1.8 }; },
  SALT(t) {                                            // 山坡上的白色、米色小鹽池
    const r = rng('salt'); t.box(1.25, 0.6, 1.0, { c: '#C9AC84', p: [0, -0.56, 0], r: [0.0, 0, 0], b: 0.08 });
    for (let j = 0; j < 8; j++) { const y = 0.05 + (7 - j) * 0.05, z = -0.42 + j * 0.115; t.box(1.16 - Math.abs(j - 4) * 0.05, y + 0.02, 0.125, { c: '#C7A67C', tint: '#A98760', p: [Math.sin(j) * 0.03, 0, z], b: 0.06 }); let x = -0.54 + (j % 2) * 0.03; while (x < 0.5) { const w = 0.075 + r() * 0.06, c = ['#FBF8F0', '#F4EADA', '#EBDCC4', '#FFFFFF', '#E6CFB4'][(r() * 5) | 0]; t.box(w * 0.9, 0.014, 0.095, { c, p: [x + w / 2 + Math.sin(j) * 0.03, y + 0.016, z], r: [0, (r() - 0.5) * 0.12, 0], b: 0.4 }); x += w; } }
    return { top: 0.62, r: 0.85, max: 2.2 };
  },
  URUB(t) { plinth(t, 0.42, '#CDB98F'); t.box(0.4, 0.02, 0.3, { c: C.grass, p: [0, 0.05, 0.1] }); tree(t, -0.12, 0.12, 0.7, 0.06); tree(t, 0.13, 0.08, 0.6, 0.06); house(t, 0, -0.2, 0.42, 0.15, 0.18, 0, { c: C.cream, y: 0.04 }); return { top: 0.4, r: 0.45, max: 1.8 }; },
  OLLA(t) {                                            // 小鎮＋山坡上的石造遺址
    plinth(t, 0.62, '#B9A67C'); for (let i = 0; i < 7; i++) t.box(0.95 - i * 0.045, 0.075 + i * 0.075, 0.085, { c: C.inca, tint: C.incaD, p: [0.02 * i, 0.03, 0.12 - i * 0.085], b: 0.05 }).box(0.93 - i * 0.045, 0.012, 0.075, { c: i % 2 ? C.grass : '#9DBD68', p: [0.02 * i, 0.105 + i * 0.075, 0.12 - i * 0.085], b: 0 });
    for (let i = 0; i < 6; i++) t.box(0.05, 0.13, 0.03, { c: '#C2A79A', tint: '#9C867B', p: [-0.06 + i * 0.053, 0.55, -0.42], b: 0.12 }); ruin(t, 0.36, 0.55, -0.42, 0.1, 0.13, 0.08, 0.06); t.box(0.07, 0.56, 0.02, { c: '#CFC5B5', p: [-0.44, 0.03, -0.12], r: [-0.72, 0, 0], b: 0 });
    house(t, -0.32, 0.36, 0.2, 0.11, 0.14, 0.2, { c: C.adobe, y: 0.04 }); house(t, 0.02, 0.4, 0.22, 0.12, 0.14, -0.1, { c: C.cream, y: 0.04 }); house(t, 0.34, 0.34, 0.19, 0.11, 0.14, -0.4, { c: C.adobeD, y: 0.04 });
    return { top: 0.82, r: 0.72, max: 2.2 };
  },
  PISAC(t) {                                           // 河谷小鎮、山坡遺址、市集攤位
    plinth(t, 0.68, '#C6B085'); for (let i = 0; i < 6; i++) t.cyl(0.42 - i * 0.045, 0.41 - i * 0.045, 0.07, { c: C.inca, tint: C.incaD, p: [0.05, 0.04 + i * 0.07, -0.3], s: [1.25, 1, 0.8], n: 26 }).cyl(0.405 - i * 0.045, 0.4 - i * 0.045, 0.012, { c: i % 2 ? C.grass : '#9DBD68', p: [0.05, 0.11 + i * 0.07, -0.3], s: [1.25, 1, 0.8], n: 26 });
    ruin(t, 0.0, 0.46, -0.32, 0.2, 0.11, 0.075); ruin(t, 0.15, 0.46, -0.28, -0.3, 0.09, 0.07);
    [['#D9572E', '#F8EFDD'], ['#1F8A8F', '#F8EFDD'], ['#E9B44C', '#F8EFDD'], ['#B65C93', '#F8EFDD'], ['#33457E', '#F8EFDD']].forEach((c, i) => stall(t, -0.44 + i * 0.23, 0.3 + (i % 2) * 0.14, (i - 2) * -0.1, ...c, 0.86));
    house(t, -0.5, 0.02, 0.2, 0.12, 0.15, 0.9, { c: C.adobe, y: 0.04 }); house(t, 0.56, 0.06, 0.2, 0.12, 0.15, -0.9, { c: C.cream, y: 0.04 });
    return { top: 0.7, r: 0.8, max: 2.2 };
  },
  PATA(t) { plinth(t, 0.46, '#9CB062'); steps(t, 0, -0.1, 4, 0.42, 0.24, 0.045, { y: 0.03, sx: 1.05, sz: 0.7 }); ruin(t, -0.1, 0.22, -0.12, 0.1); ruin(t, 0.06, 0.22, -0.14, -0.1); ruin(t, 0.0, 0.22, -0.03, 0); t.cyl(0.012, 0.012, 0.2, { c: C.wood, p: [0.3, 0.04, 0.25], n: 6 }).box(0.13, 0.05, 0.012, { c: '#E8C98B', p: [0.32, 0.17, 0.25], r: [0, 0, 0.05] }); return { top: 0.42, r: 0.5, max: 2 }; },
  WARMI(t) { const r = rng('w'); plinth(t, 0.36, '#C3AE78', 0.04); let y = 0.04; for (let i = 0; i < 6; i++) { const w = 0.17 - i * 0.026; t.ball(w * 0.72, { c: i % 2 ? '#B9B0A4' : '#A39A8E', p: [(r() - 0.5) * 0.02, y + w * 0.3, 0], s: [1.1, 0.62, 1], n: 10 }); y += w * 0.68; } for (let i = 0; i < 7; i++) { const a = i * 0.9; t.ball(0.035 + r() * 0.03, { c: '#A79E92', p: [Math.cos(a) * 0.24, 0.05, Math.sin(a) * 0.24], s: [1, 0.7, 1], n: 7 }); } return { top: 0.52, r: 0.3, max: 2.4 }; },
  RUNKU(t) { plinth(t, 0.3, '#A9B56E'); t.add(new THREE.TorusGeometry(0.17, 0.028, 6, 22).rotateX(PI / 2), { c: C.inca, p: [0, 0.07, 0], s: [1, 1.9, 1] }); ruin(t, 0, 0.04, 0, 0.3, 0.1, 0.07); return { top: 0.2, r: 0.3, max: 1.4 }; },
  SAYAC(t) { plinth(t, 0.27, '#8FA763'); steps(t, 0, 0, 3, 0.24, 0.17, 0.05, { y: 0.03, sx: 0.8, sz: 1.2 }); ruin(t, -0.04, 0.19, -0.1, 0.1, 0.09, 0.06); ruin(t, 0.04, 0.19, 0.02, -0.2, 0.09, 0.06); ruin(t, -0.03, 0.19, 0.12, 0.2, 0.08, 0.06); return { top: 0.34, r: 0.3, max: 1.4 }; },
  PUYU(t) { plinth(t, 0.32, '#8CAA5E'); steps(t, 0, -0.06, 5, 0.3, 0.14, 0.04, { y: 0.03, sx: 1.1, sz: 0.8 }); for (let i = 0; i < 5; i++) t.box(0.055, 0.035, 0.05, { c: C.inca, p: [-0.14 + i * 0.07, 0.04, 0.24] }).box(0.036, 0.004, 0.032, { c: C.water, p: [-0.14 + i * 0.07, 0.075, 0.24], b: 0 }); ruin(t, 0, 0.24, -0.06, 0.1, 0.1, 0.07); return { top: 0.38, r: 0.34, max: 1.4 }; },
  WINAY(t) {                                           // 陡坡梯田＋上下兩組房舍＋中間階梯
    plinth(t, 0.36, '#7FA45A'); for (let i = 0; i < 9; i++) t.box(0.56 - i * 0.022, 0.05 + i * 0.05, 0.05, { c: C.inca, tint: C.incaD, p: [0, 0.02, 0.2 - i * 0.05], b: 0.05 }).box(0.55 - i * 0.022, 0.009, 0.044, { c: i % 2 ? C.grass : '#9DBD68', p: [0, 0.07 + i * 0.05, 0.2 - i * 0.05], b: 0 });
    ruin(t, 0.1, 0.47, -0.24, 0, 0.09, 0.06); ruin(t, -0.02, 0.47, -0.24, 0, 0.09, 0.06); ruin(t, -0.17, 0.08, 0.27, 0.1, 0.09, 0.06); ruin(t, -0.05, 0.05, 0.3, 0, 0.09, 0.06); t.box(0.04, 0.5, 0.012, { c: '#D3CABB', p: [0.2, 0.03, 0.17], r: [-0.8, 0, 0], b: 0 });
    return { top: 0.66, r: 0.4, max: 1.4 };
  },
  INTI(t) {                                            // 山脊上的石門與階梯
    plinth(t, 0.26, '#8FAE5C', 0.06); for (let i = 0; i < 5; i++) t.box(0.16, 0.022 * (i + 1), 0.04, { c: '#C4BAAB', p: [0, 0.06, 0.2 - i * 0.04], b: 0.1 });
    for (const s of [-1, 1]) t.box(0.055, 0.22, 0.09, { c: C.inca, tint: C.incaD, p: [s * 0.065, 0.12, -0.02], b: 0.1 }).box(0.12, 0.13, 0.08, { c: '#B3AA9E', tint: C.incaD, p: [s * 0.15, 0.08, -0.03], b: 0.12 });
    t.box(0.2, 0.045, 0.1, { c: '#B9B0A4', p: [0, 0.34, -0.02], b: 0.15 }); return { top: 0.44, r: 0.26, max: 1.5 };
  },
  MAPI(t) {                                            // 山脊上的梯田與石屋群；北北西方是 Huayna Picchu
    const r = rng('mapi'); t.lathe([[1.35, -0.95], [0.95, -0.5], [0.7, -0.16], [0.585, -0.02], [0.55, 0.04], [0, 0.04]], { c: '#5C8F55', tint: '#3E7046', s: [0.92, 1, 1.12], n: 34 });
    steps(t, 0, 0, 7, 0.55, 0.36, 0.038, { y: 0.03, sx: 0.86, sz: 1.14, n: 38 }); const Y = 0.3;
    t.box(0.12, 0.012, 0.42, { c: '#A9C871', p: [0.01, Y, -0.02], b: 0.3 });
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { if (r() < 0.12) continue; ruin(t, s * (0.13 + r() * 0.01), Y, -0.3 + i * 0.078, (r() - 0.5) * 0.12 + (s > 0 ? PI / 2 : PI / 2), 0.062, 0.062, 0.042); if (i > 0 && i < 7) ruin(t, s * 0.21, Y - 0.005, -0.28 + i * 0.076, PI / 2, 0.056, 0.056, 0.04); }
    t.add(new THREE.CylinderGeometry(0.045, 0.05, 0.075, 16, 1, false, -PI / 2, PI), { c: '#C1B8AB', p: [0.12, Y + 0.05, 0.33] }).box(0.1, 0.07, 0.03, { c: '#BDB4A7', p: [0.12, Y, 0.32] });                           // 太陽神殿
    steps(t, -0.17, -0.34, 3, 0.085, 0.045, 0.03, { y: Y - 0.01, wall: '#B7AEA2', n: 16 }); t.box(0.03, 0.055, 0.03, { c: '#CFC6B8', p: [-0.17, Y + 0.085, -0.34], b: 0.2 });                                                 // Intihuatana
    t.box(0.13, 0.05, 0.02, { c: '#BDB4A7', p: [-0.07, Y, -0.4] }); for (let i = 0; i < 3; i++) t.box(0.022, 0.024, 0.003, { c: '#5C564C', p: [-0.11 + i * 0.04, Y + 0.016, -0.389], b: 0 });                                     // 三窗神殿
    for (let i = 0; i < 6; i++) t.box(0.3 - i * 0.02, 0.05 + i * 0.045, 0.05, { c: C.inca, tint: C.incaD, p: [0.0, Y - 0.1, 0.5 - i * 0.03 + 0.12], b: 0.05 });
    peak(t, 0.62, 1.4, { p: [-0.22, -0.34, -0.84], seed: 4.2, pow: 0.72, top: 0.07, rock: 0.07, sx: 0.95, c0: '#3F7A47', c1: '#A29A90', c2: '#6FA057' }); steps(t, -0.22, -0.83, 2, 0.05, 0.035, 0.02, { y: 1.04, n: 12 });
    peak(t, 0.27, 0.62, { p: [-0.42, -0.24, -0.46], seed: 9, pow: 0.7, top: 0.1, rock: 0.05, c0: '#3F7A47', c2: '#6FA057' });
    return { top: 0.52, r: 1.15, max: 2.4, k: 1.3 };
  },
  HUAY() { return { top: 1.5, r: 0.1, fix: 1 }; },
  AGUAS(t) { plinth(t, 0.34, '#A9A184'); ['#F2D9B0', '#E9B79A', '#BFD3C8', '#F4E9D8'].forEach((c, i) => house(t, -0.24 + i * 0.16, -0.14 + (i % 2) * 0.05, 0.14, 0.17 + (i % 3) * 0.05, 0.13, 0, { c, y: 0.04, rh: 0.4 })); t.box(0.56, 0.02, 0.05, { c: C.rail, p: [0, 0.045, 0.16] }).box(0.3, 0.02, 0.1, { c: '#D8CBB4', p: [0, 0.045, 0.07] }); for (const x of [-0.12, 0.12]) t.cyl(0.008, 0.008, 0.11, { c: C.wood, p: [x, 0.05, 0.07], n: 5 }); t.gable(0.14, 0.05, 0.34, { c: C.teal, p: [0, 0.16, 0.07], r: [0, PI / 2, 0] }); return { top: 0.45, r: 0.36, max: 1.8 }; },
  /* ── S3 普諾 ── */
  PUNO(t) {
    plinth(t, 0.95, '#CDB893'); t.at(-0.25, 0.04, -0.25, 0.25, 0.8); church(t, { c: '#D3A98A', roof: C.tile, trim: '#E3C4A9' }); t.home(); t.box(0.7, 0.02, 0.4, { c: '#9FBA6B', p: [0.28, 0.05, 0.02], r: [0, 0.25, 0] }); tree(t, 0.1, 0.05, 0.8, 0.06); tree(t, 0.45, -0.02, 0.9, 0.06);
    t.box(1.5, 0.05, 0.12, { c: C.wood, p: [1.35, -0.02, 0.35] }); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) t.cyl(0.014, 0.014, 0.3, { c: '#7B5638', p: [0.75 + i * 0.26, -0.22, 0.35 + s * 0.05], n: 5 });
    ['#E9836A', '#F2C14E', '#7DB7B5'].forEach((c, i) => { const m = t.base; t.at(1.0 + i * 0.36, -0.02, 0.52, PI / 2 + 0.1); boat(t, c, 0.55); t.base = m; });
    return { top: 0.95, r: 1.15 };
  },
  UROS(t, ctx) {                                       // 一群浮島：淺黃色、圓或橢圓，上面有蘆葦屋與蘆葦船
    const r = rng('uros'), I = [[0, 0, 0.62], [1.25, -0.35, 0.44], [-1.2, 0.3, 0.46], [0.5, 1.12, 0.42], [-0.62, -1.08, 0.4], [1.62, 0.72, 0.34], [-1.62, -0.75, 0.34], [-0.7, 1.25, 0.34], [0.85, -1.3, 0.33]];
    ctx.isles = I; for (const [x, z, R] of I) {
      const sx = 1.05 + r() * 0.25; t.cyl(R * 0.96, R, 0.09, { c: C.reedD, p: [x, -0.03, z], s: [sx, 1, 1], n: 28 }).cyl(R * 0.98, R * 0.94, 0.035, { c: C.reed, p: [x, 0.055, z], s: [sx, 1, 1], n: 28 });
      const n = R > 0.5 ? 6 : 3; for (let i = 0; i < n; i++) { const a = PI + i / Math.max(1, n - 1) * PI, d = R * 0.62; reedHut(t, x + Math.cos(a) * d * sx, 0.085, z + Math.sin(a) * d, a + PI / 2, 0.8 + r() * 0.2); }
      for (let i = 0; i < 5; i++) { const a = r() * 6.3; t.cone(0.028, 0.14, { c: '#A9B45C', p: [x + Math.cos(a) * R * 1.02 * sx, -0.01, z + Math.sin(a) * R * 1.02], n: 6 }); }
    }
    const m = t.base; t.at(0.3, 0.085, 0.3, 0); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) t.tube([[a * 0.05, 0, b * 0.05], [a * 0.025, 0.3, b * 0.025]], 0.008, { c: C.wood, k: 2, n: 5 }); t.box(0.11, 0.015, 0.11, { c: C.reed, p: [0, 0.29, 0] }).cone(0.09, 0.08, { c: C.reed, p: [0, 0.38, 0], n: 10 }); for (const [a, b] of [[-1, -1], [1, 1]]) t.cyl(0.005, 0.005, 0.1, { c: C.wood, p: [a * 0.045, 0.3, b * 0.045], n: 4 }); t.base = m;
    return { top: 0.62, r: 2, water: 1, max: 1.7 };
  },
  TAQU(t) { plinth(t, 0.42, '#B9A56A'); steps(t, 0, 0, 5, 0.42, 0.24, 0.045, { y: 0.03, sx: 0.85, sz: 1.1, wall: '#B39A76' }); house(t, -0.08, -0.1, 0.17, 0.1, 0.12, 0.2, { c: C.adobe, y: 0.27, roof: '#B98A5A' }); house(t, 0.1, -0.02, 0.16, 0.1, 0.12, -0.3, { c: C.stone, y: 0.27, roof: '#B98A5A' }); house(t, -0.06, 0.12, 0.17, 0.1, 0.12, 0.1, { c: C.adobeD, y: 0.27, roof: C.tile }); return { top: 0.55, r: 0.5, max: 2.2 }; },
  SILL(t) {                                            // 湖岸丘陵上的圓柱形石塔
    plinth(t, 0.95, '#C7B073'); const ch = (x, z, r, h, b) => { t.cyl(r * 0.86, r, h, { c: '#C2AF96', tint: '#9D8B75', p: [x, 0.04, z], n: 24 }); for (let i = 1; i < 6; i++) t.ring(r * lerp(0.865, 1, i / 6) + 0.001, 0.005, { c: '#94836E', p: [x, 0.04 + h * i / 6, z], r: [PI / 2, 0, 0], n: 24 }); t.cyl(r * 1.05, r * 1.05, h * 0.07, { c: '#CDBBA3', p: [x, 0.04 + h, z], n: 24 }).dome(r * 0.96, { c: b ? '#BBA88D' : '#C9B79E', p: [x, 0.04 + h * 1.07, z], s: [1, 0.24, 1] }).box(r * 0.3, r * 0.42, 0.02, { c: C.dark, p: [x, 0.04, z + r * 0.86] }); };
    ch(0, 0, 0.23, 0.68); ch(-0.55, 0.12, 0.17, 0.44, 1); ch(0.52, -0.2, 0.18, 0.5); ch(0.36, 0.42, 0.12, 0.3, 1); ch(-0.3, -0.5, 0.13, 0.34); return { top: 0.95, r: 1.3, max: 2, k: 1.25 };
  },
  JUL(t) { return { top: airport(t, 2.2, 0.7), r: 1.4 }; },
  /* ── S4 薩爾瓦多 ── */
  SSA(t) { return { top: airport(t, 2.6, 1.0) + 0.05, r: 1.9 }; },
  SSA_PELO(t) {                                        // 上城的殖民建築圍出的廣場（立面顏色未查證，用柔和色示意）
    t.box(1.5, 0.66, 1.25, { c: '#CDBFA9', p: [0, -0.6, 0], b: 0.03 }); const P = ['#F2C9A8', '#EFD98F', '#A9CFC4', '#F3E6CF', '#E5AFA3', '#B4C7DE', '#F0DDB6', '#D7C2DD'];
    for (let i = 0; i < 7; i++) { house(t, -0.62 + i * 0.205, -0.5, 0.19, 0.3 + (i * 7 % 3) * 0.05, 0.24, 0, { c: P[i], y: 0.05, rh: 0.3, fh: 0.13 }); }
    for (let i = 0; i < 4; i++) { house(t, -0.66, -0.2 + i * 0.205, 0.19, 0.28 + (i % 2) * 0.05, 0.22, PI / 2, { c: P[(i + 3) % 8], y: 0.05, rh: 0.3, fh: 0.13 }); }
    t.at(0.52, 0.05, 0.08, -PI / 2, 0.62); church(t, { c: '#A9C4DA', roof: C.tile, trim: C.white, dome: C.white }); t.home();
    for (let i = 0; i < 10; i++) t.box(0.5, 0.004, 0.03, { c: i % 2 ? '#BDAE97' : '#D8CBB5', p: [-0.1, 0.06, -0.24 + i * 0.075], b: 0 }); palm(t, -0.35, 0.46, 0.55, 0.05); palm(t, 0.1, 0.5, 0.6, 0.05, -0.1);
    return { top: 1.0, r: 1.05, max: 2.2 };
  },
  SSA_CATH(t) {                                        // 淺色石造立面、面向廣場
    plinth(t, 0.55, '#CFC3AE'); const c = '#EDE4D2'; t.box(0.6, 0.38, 0.72, { c, p: [0, 0.04, -0.12], b: 0.04 }).gable(0.62, 0.12, 0.72, { c: C.tile, p: [0, 0.42, -0.12] }).box(0.66, 0.5, 0.1, { c, p: [0, 0.04, 0.28], b: 0.04 }).gable(0.36, 0.14, 0.1, { c, p: [0, 0.54, 0.28] });
    for (const s of [-1, 1]) t.box(0.12, 0.62, 0.12, { c, p: [s * 0.27, 0.04, 0.28], b: 0.06 }).cone(0.075, 0.1, { c: '#E0D4BD', p: [s * 0.27, 0.66, 0.28], n: 10 }); for (const x of [-0.17, 0, 0.17]) t.box(0.08, 0.15, 0.01, { c: C.wood, p: [x, 0.05, 0.335], b: 0 }); t.windows(0.5, 0.2, 0.334, 3, 1, { y: 0.27, c: '#6D7FA0' });
    return { top: 0.85, r: 0.55, max: 1.6 };
  },
  SSA_LACE(t, ctx) {                                   // 72 m 高塔：連接下城與上城；兩座塔
    const f = ctx.f, h = f.Y(72) - f.Y(4), low = f.Y(4) - f.y(ctx.at('SSA_LACE').x, ctx.at('SSA_LACE').z), L = ctx.at('SSA_LACE'), B = ctx.at('SSA_BARRA'), a = Math.atan2(B.z - L.z, L.x - B.x), H = Math.max(1.0, h * 1.02);   // 天橋朝內陸：和「電梯→Barra」的海岸方向垂直
    t.at(0, low, 0, a); const c = '#F6EFE0'; t.box(0.5, 0.5, 0.4, { c: '#DCD0BA', p: [0, -0.46, 0] }).box(0.26, H + 0.16, 0.2, { c, p: [0, 0, 0], b: 0.05 }).box(0.3, 0.05, 0.24, { c: '#E4D8C0', p: [0, H + 0.16, 0] }).box(0.2, H * 0.98, 0.16, { c: '#EFE5D1', p: [0, 0, 0.62], b: 0.05 });
    t.box(0.17, 0.13, 0.72, { c, p: [0, H - 0.05, 0.36], b: 0.05 }).box(0.19, 0.02, 0.74, { c: '#D9CCB2', p: [0, H + 0.08, 0.36] }); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) t.add(new THREE.PlaneGeometry(0.06, 0.06), { c: '#7F98A5', g: 1, p: [s * 0.087, H + 0.02, 0.12 + i * 0.1], r: [0, s * PI / 2, 0] });
    for (let i = 0; i < 2; i++) for (const s of [-1, 1]) t.box(0.05, H * 0.96, 0.008, { c: '#8FA9B4', g: 0.35, p: [s * 0.065, 0.06, -0.1], b: 0 }); for (let i = 0; i < 5; i++) t.box(0.262, 0.012, 0.204, { c: '#D9CCB2', p: [0, (i + 1) * H / 6, 0] });
    t.home(); ctx.lift = { a, low, H }; return { top: H + low + 0.35, r: 0.75, fix: 1, y0: low };
  },
  SSA_MERC(t) {                                        // 下城海邊的兩層新古典建築
    t.box(1.0, 0.6, 0.72, { c: '#D9CDB6', p: [0, -0.56, 0], b: 0.04 }).box(0.8, 0.26, 0.5, { c: '#F2DFAE', p: [0, 0.04, 0], b: 0.04 }).box(0.84, 0.03, 0.54, { c: C.white, p: [0, 0.3, 0] }).gable(0.3, 0.08, 0.54, { c: C.white, p: [0, 0.33, 0] }); for (const s of [1, -1]) { const m = t.base; t.at(0, 0, 0, s > 0 ? 0 : PI); t.windows(0.76, 0.24, 0.253, 9, 2, { y: 0.05, c: '#7B8E77' }); for (let i = 0; i < 5; i++) t.cyl(0.012, 0.011, 0.25, { c: C.white, p: [-0.12 + i * 0.06, 0.05, 0.275], n: 8 }); t.base = m; } return { top: 0.52, r: 0.62, max: 1.5 };
  },
  SSA_BARRA(t, ctx) {                                  // 不規則星形堡壘＋22 m 燈塔（夜間發光）
    const s = new THREE.Shape(), n = 6, k = [1, 0.92, 1.08, 0.95, 1.05, 0.98]; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * PI * 2, r = i % 2 ? 0.44 : 0.68 * k[i >> 1]; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath();
    t.cyl(0.95, 0.85, 0.7, { c: '#9A8A72', tint: '#7C6F5E', p: [0, -0.62, 0], n: 22 }).cyl(0.84, 0.8, 0.03, { c: '#A7BE73', p: [0, 0.08, 0], n: 24 }); t.plate(s, 0.17, { c: '#F1E7D4', p: [0, 0.1, 0], bv: 0.015 }); const s2 = new THREE.Shape(); for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2, r = (i % 2 ? 0.38 : 0.6 * k[i >> 1]); s2[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s2.closePath(); t.plate(s2, 0.012, { c: '#CDBFA6', p: [0, 0.285, 0] });
    house(t, -0.12, 0.12, 0.34, 0.1, 0.14, 0.3, { c: C.white, y: 0.29, roof: C.tile }); t.cyl(0.085, 0.06, 0.56, { c: '#FDFBF4', p: [0.1, 0.29, -0.1], n: 18 }).cyl(0.075, 0.08, 0.03, { c: '#5F6870', p: [0.1, 0.85, -0.1], n: 16 }).cyl(0.045, 0.045, 0.08, { c: '#FFE9A8', g: 2.2, p: [0.1, 0.88, -0.1], n: 12 }).dome(0.055, { c: '#5F6870', p: [0.1, 0.96, -0.1], n: 12 });
    ctx.beam = [0.1, 0.92, -0.1]; return { top: 1.12, r: 1, max: 1.8 };
  },
  SSA_FONT(t) { plinth(t, 1.0, '#D2C8B4', 0.04, { s: [1.2, 1, 1] }); t.at(0, 0.04, 0, 0.4); const h = stadium(t, 0.68, 0.34, '#FBFAF4'); t.home(); return { top: h + 0.15, r: 1.15, max: 1.7 }; },
  /* ── S5 里約 ── */
  SDU(t) { return { top: airport(t, 2.1, 0.2), r: 1.5 }; },
  GIG(t) { return { top: airport(t, 3.4, 0.9) + 0.1, r: 2.3 }; },
  RIO_CHRI(t, ctx) {                                   // 像高 30、底座 8、雙臂展開 28（比例照實），面向東
    const f = ctx.f, y0 = f.y(ctx.at('RIO_CHRI').x, ctx.at('RIO_CHRI').z), dy = Math.max(0, f.Y(700) - y0), u = 1.7 / 38, c = '#EFE9DC', d = '#D9D0BF';
    t.at(0, 0, 0, PI / 2); t.cyl(0.34, 0.3, 0.06, { c: '#CBBFA9', p: [0, -0.03, 0], n: 20 }).box(9 * u, 8 * u, 9 * u, { c: '#8F8579', tint: '#756C62', b: 0.08 });
    const y = 8 * u; t.lathe([[0, 0], [4.3 * u, 0], [3.7 * u, 4 * u], [3.2 * u, 12 * u], [3.1 * u, 18 * u], [3.4 * u, 22 * u], [2.6 * u, 24.6 * u], [1.1 * u, 25.6 * u], [0, 25.7 * u]], { c, tint: d, p: [0, y, 0], s: [1, 1, 0.78], n: 20 });
    for (const s of [-1, 1]) { t.box(11.6 * u, 3.1 * u, 2.7 * u, { c, tint: d, p: [s * 7.2 * u, y + 20.6 * u, 0], b: 0.3 }).box(6.5 * u, 3.6 * u, 1.8 * u, { c, tint: d, p: [s * 6.4 * u, y + 17.6 * u, 0], r: [0, 0, s * 0.12], b: 0.3 }).box(2.0 * u, 1.3 * u, 0.7 * u, { c, p: [s * 13.0 * u, y + 21.4 * u, 0], b: 0.4 }); }
    t.ball(1.75 * u, { c, p: [0, y + 27.6 * u, 0.2 * u], s: [0.92, 1.18, 1], n: 14 }).ball(1.9 * u, { c: d, p: [0, y + 27.7 * u, -0.45 * u], s: [1.02, 1.2, 0.9], n: 12 }); for (let i = 0; i < 4; i++) t.cyl(0.35 * u, 0.25 * u, 16 * u, { c: d, p: [(-1.5 + i) * 1.3 * u, y + 1.5 * u, 2.75 * u], n: 6 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; t.ball(0.02, { c: '#FFF2C4', g: 1.6, p: [Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3], n: 6 }); }
    t.home(); return { top: 1.95, r: 0.4, dy, max: 2.4 };
  },
  RIO_CORC(t, ctx) {                                   // 地形太粗、撐不出尖峰時補一座陡峰
    const f = ctx.f, c = ctx.at('RIO_CHRI'), p = ctx.at('RIO_CORC'), dy = f.Y(700) - f.y(c.x, c.z); if (dy > 0.3) peak(t, dy * 0.7 + 0.8, dy + 0.5, { p: [c.x - p.x, f.y(c.x, c.z) - p.y - 0.5, c.z - p.z], seed: 2, pow: 0.46, top: 0.13, rock: 0.02, c0: '#3E7D4C', c2: '#5F9C55' }); return { top: Math.max(0.3, dy) + 2.6, r: 1.3, fix: 1 };
  },
  RIO_SUGA(t, ctx) {                                   // 圓頂陡峰 396 m＋纜車
    const f = ctx.f, y0 = f.y(ctx.at('RIO_SUGA').x, ctx.at('RIO_SUGA').z), H = f.Y(396) - Math.min(y0, f.Y(12)), R = 0.98, P = []; for (let i = 0; i <= 14; i++) { const k = i / 14; P.push([R * Math.pow(Math.max(0, 1 - Math.pow(k, 2.7)), 0.62) * (1 + 0.1 * (1 - k)), k * H]); } P.unshift([R * 1.5, -0.5]);
    const g = new THREE.LatheGeometry(P.map((p) => new THREE.Vector2(...p)), 34), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), y = q.getY(i) / H, s = 1 + (fbm(Math.cos(a) * 2 + 3, Math.sin(a) * 2 + y * 1.4, 3) - 0.5) * 0.3 * (1 - y * 0.4); q.setX(i, q.getX(i) * s * 0.92); q.setZ(i, q.getZ(i) * s * 1.12); }
    g.computeVertexNormals(); const n = g.attributes.normal, m = P.length; for (let j = 0; j < m; j++) { const a = j, b = 34 * m + j, v = V3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
    const k = t.parts.length; t.add(g, {}); const G = t.parts[k], c = G.attributes.color, A = new THREE.Color('#A59C93'), B = new THREE.Color('#8A817A'), D = new THREE.Color('#4F8A4E'), e = new THREE.Color(); for (let i = 0; i < c.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), w = fbm(x * 2.2 + 5, z * 2.2 + y * 0.5, 3), st = noise(Math.atan2(z, x) * 7, y * 0.7); e.copy(A).lerp(B, clamp((st - 0.35) * 1.6)); e.lerp(D, clamp(smooth(0.3, 0.02, y / H) * 1.1 + smooth(0.9, 0.99, y / H) * 0.8 + smooth(0.62, 0.72, w))); c.setXYZ(i, e.r, e.g, e.b); }
    t.box(0.26, 0.1, 0.2, { c: C.white, p: [-0.05, H - 0.02, 0], b: 0.1 }).box(0.2, 0.05, 0.02, { c: '#8FC1CC', g: 1, p: [-0.05, H + 0.02, 0.1] }); ctx.cable = { H, y0 }; return { top: H + 0.3, r: 1.2, fix: 1 };
  },
  RIO_COPA(t) { t.box(0.01, 0.01, 0.01, { c: C.white }); return { top: 0.6, r: 0.1 }; },
  RIO_IPAN(t) { t.box(0.01, 0.01, 0.01, { c: C.white }); return { top: 0.6, r: 0.1 }; },
  RIO_LAGO() { return { top: 0.25, r: 0.1, fix: 1 }; },
  RIO_MARA(t) { plinth(t, 1.25, '#D2C8B4', 0.04, { s: [1.2, 1, 1] }); t.at(0, 0.04, 0, -0.25); const h = stadium(t, 0.9, 0.34, '#FDFCF6'); t.home(); return { top: h + 0.15, r: 1.5, max: 1.7 }; },
  RIO_LAPA(t, ctx) {                                   // 白色連拱橋＋電車
    t.at(0, 0, 0, -0.5); t.box(2.7, 0.6, 0.5, { c: '#CFC5B0', p: [0, -0.56, 0], b: 0.06 }); const N = 11, w = 2.5 / N, wall = (y, h, r) => { const s = new THREE.Shape(); s.moveTo(-1.25, 0); s.lineTo(1.25, 0); s.lineTo(1.25, h); s.lineTo(-1.25, h); s.closePath(); for (let i = 0; i < N; i++) { const x = -1.25 + (i + 0.5) * w, q = new THREE.Path(); q.moveTo(x - r, 0.001); q.lineTo(x - r, h * 0.52); q.absarc(x, h * 0.52, r, PI, 0, true); q.lineTo(x + r, 0.001); q.closePath(); s.holes.push(q); } t.add(new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.065), { c: '#FBF8F0', p: [0, y, 0] }); };
    wall(0.04, 0.27, 0.078); wall(0.31, 0.23, 0.074); t.box(2.56, 0.035, 0.17, { c: '#F3EDE0', p: [0, 0.54, 0] }).box(2.56, 0.02, 0.15, { c: '#F3EDE0', p: [0, 0.3, 0] }); for (const s of [-1, 1]) t.box(2.5, 0.006, 0.01, { c: C.rail, p: [0, 0.575, s * 0.03], b: 0 }); t.home(); palm(t, -0.7, 0.55, 0.6, 0.02); palm(t, 0.9, 0.3, 0.7, 0.02);
    ctx.tram = { a: -0.5, y: 0.585, L: 1.2 }; return { top: 0.85, r: 1.35, max: 1.8 };
  },
};
function reedHut(t, x, y, z, ry, s) { const m = t.base; t.base = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(s, s, s)); t.box(0.17, 0.1, 0.12, { c: '#E8D28C', tint: C.reedD, b: 0.12 }).gable(0.16, 0.09, 0.2, { c: '#D9BC6A', tint: '#B9984C', p: [0, 0.1, 0], r: [0, PI / 2, 0] }).box(0.045, 0.075, 0.005, { c: '#7A5E33', g: 0.9, p: [0, 0, 0.061], b: 0 }); t.base = m; }
export function boat(t, c = '#E9836A', s = 1) {          // 小船，船頭朝 +z
  const m = t.base; t.base = (m ? m.clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().makeScale(s, s, s));
  t.cap(0.1, 0.42, { c, r: [PI / 2, 0, 0], s: [1, 1, 0.55], p: [0, 0.03, 0], n: 12 }).cone(0.085, 0.16, { c, p: [0, 0.035, 0.28], r: [PI / 2 - 0.25, 0, 0], s: [1, 1, 0.6], n: 10 }).box(0.155, 0.02, 0.5, { c: C.white, p: [0, 0.07, -0.01], b: 0.4 }).box(0.13, 0.1, 0.28, { c: C.white, p: [0, 0.08, -0.04], b: 0.2 }).box(0.15, 0.018, 0.34, { c, p: [0, 0.18, -0.04], b: 0.3 }).box(0.134, 0.045, 0.23, { c: '#8FC1CC', g: 0.9, p: [0, 0.115, -0.04], b: 0.1 }); t.base = m;
}

/* 底座埋在地面下的部分換成當地的地表顏色，陡坡上露出來也像同一座山 */
function skirt(ctx, g, p) {
  const q = g.attributes.position, c = g.attributes.color, k = new THREE.Color(); for (let i = 0; i < q.count; i++) { const y = q.getY(i); if (y > -0.012) continue; k.copy(ctx.ground(p.x + q.getX(i), p.z + q.getZ(i))); const s = 0.94 + 0.05 * Math.max(-1, y); c.setXYZ(i, k.r * s, k.g * s, k.b * s); }
}
export function buildLandmarks(ctx) {
  const P = window.TRIP.map.places, out = {}, V = { ...P };
  for (const [id, fn] of Object.entries(LM)) {
    const pl = V[id]; if (!pl || !pl.scenes.includes(ctx.id)) continue;
    const p = ctx.at(id), t = new Toy(), r = fn(t, ctx), g = new THREE.Group(); const y = r.water ? ctx.f.Y(ctx.f.level) : p.y;
    g.position.set(p.x, y + (r.dy || 0), p.z); if (t.parts.length) { const m = t.mesh(); if (!r.water && !r.dy && ctx.ground) skirt(ctx, m.geometry, p); g.add(m); } ctx.group.add(g);
    out[id] = { id, obj: g, top: r.top + (r.dy || 0), fix: r.fix, max: r.max, k: r.k || 1, r: r.r, x: p.x, y, z: p.z }; if (r.r > 0.15) ctx.block.push({ x: p.x, z: p.z, r: r.r });
  }
  /* 會動的部分 */
  if (ctx.beam && out.SSA_BARRA) {                     // 燈塔光束（只在夜間）
    const g = new THREE.ConeGeometry(0.55, 4.2, 18, 1, true).translate(0, -2.1, 0).rotateZ(PI / 2), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { n: ctx.night }, vertexShader: 'varying float d; void main(){ d=length(position)/4.2; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float n; varying float d; void main(){ gl_FragColor=vec4(1.,.93,.7,pow(1.-d,1.6)*.42*smoothstep(.3,.9,n)); }' }));
    m.material.userData.own = true; const h = new THREE.Group(); h.position.set(...ctx.beam); h.add(m, m.clone()); h.children[1].rotation.y = PI; out.SSA_BARRA.obj.add(h); ctx.tick.push((T) => { h.rotation.y = T * 0.7; h.visible = ctx.night.value > 0.3; });
  }
  if (ctx.lift && out.SSA_LACE) {                      // 4 部電梯上下
    const L = ctx.lift, cars = []; for (let i = 0; i < 4; i++) { const t = new Toy(); t.box(0.044, 0.07, 0.02, { c: ['#D9572E', '#1F8A8F', '#E9B44C', '#D9572E'][i], g: 0.6, b: 0.2 }); const m = t.mesh(undefined, false), g = new THREE.Group(); g.add(m); g.rotation.y = L.a; m.position.set((i % 2 ? 1 : -1) * 0.065 + (i > 1 ? 0.012 : -0.012) * 0, 0, -0.112 - (i > 1 ? 0.012 : 0)); out.SSA_LACE.obj.add(g); cars.push(m); }
    ctx.tick.push((T) => cars.forEach((c, i) => { const u = (T / 15 + i * 0.27) % 2, k = smooth(0.06, 0.94, u < 1 ? u : 2 - u); c.position.y = L.low + 0.07 + k * (L.H - 0.12); }));
  }
  if (ctx.cable && out.RIO_SUGA) {                     // 糖麵包山纜車：從西側山腳上到山頂（路線示意）
    const o = out.RIO_SUGA, H = ctx.cable.H, f = ctx.f, bx = -2.6, bz = 0.75, by = Math.max(f.y(o.x + bx, o.z + bz), f.level > -1e8 ? f.Y(f.level) : 0) - o.y + 0.16, t = new Toy(); t.box(0.34, 0.6, 0.3, { c: '#D9CDB6', p: [bx, by - 0.62, bz] }).box(0.26, 0.14, 0.22, { c: C.white, p: [bx, by - 0.04, bz] }).box(0.28, 0.02, 0.24, { c: C.coral, p: [bx, by + 0.1, bz] });
    const A = V3(bx, by + 0.14, bz), B = V3(-0.1, H + 0.12, 0), at = (k) => V3(lerp(A.x, B.x, k), lerp(A.y, B.y, k) - Math.sin(PI * k) * 0.22, lerp(A.z, B.z, k)), pts = []; for (let i = 0; i <= 12; i++) { const v = at(i / 12); pts.push([v.x, v.y, v.z]); } t.tube(pts, 0.008, { c: '#6E7276', n: 5, k: 26 }); o.obj.add(t.mesh());
    const c = new Toy(); c.box(0.15, 0.12, 0.11, { c: C.coral, p: [0, -0.2, 0], b: 0.35 }).box(0.153, 0.05, 0.113, { c: '#BFE0E6', g: 1, p: [0, -0.155, 0], b: 0.3 }).cyl(0.006, 0.006, 0.1, { c: '#6E7276', p: [0, -0.09, 0], n: 5 }); const m = c.mesh(); o.obj.add(m); ctx.tick.push((T) => { const u = (T / 16) % 2, k = smooth(0.05, 0.95, u < 1 ? u : 2 - u); m.position.copy(at(k)); });
  }
  if (ctx.tram && out.RIO_LAPA) { const q = ctx.tram, t = new Toy(); t.box(0.34, 0.03, 0.1, { c: C.wood, b: 0.2 }).box(0.32, 0.05, 0.1, { c: '#F1C76A', p: [0, 0.03, 0], b: 0.2 }).box(0.36, 0.02, 0.12, { c: C.cream, p: [0, 0.16, 0], b: 0.3 }).box(0.3, 0.05, 0.08, { c: '#7A5B42', g: 0.8, p: [0, 0.08, 0] }); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) t.cyl(0.005, 0.005, 0.09, { c: C.cream, p: [-0.15 + i * 0.075, 0.07, s * 0.045], n: 4 }); const m = t.mesh(), g = new THREE.Group(); g.rotation.y = q.a; g.add(m); out.RIO_LAPA.obj.add(g); ctx.tick.push((T) => { const u = (T / 14) % 2; m.position.set(lerp(-1.05, 1.05, smooth(0.04, 0.96, u < 1 ? u : 2 - u)), q.y, 0); }); }
  if (ctx.id === 'S5') beaches(ctx);
  return out;
}

/* Copacabana 弧形沙灘＋濱海大道、Ipanema：陽傘與棕櫚沿著海岸線排 */
function beaches(ctx) {
  const { f } = ctx, r = rng('beach'), t = new Toy(); let n = 0;
  for (const [id, R] of [['RIO_COPA', 7.5], ['RIO_IPAN', 7]]) { const p = ctx.at(id);
    for (let i = 0; i < 4000 && n < 70 * (id === 'RIO_COPA' ? 1 : 2) * ctx.dens; i++) { const a = r() * PI * 2, d = Math.sqrt(r()) * R, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, e = f.elev(x, z) - f.level; if (e < 3 || e > 9 || !(f.wet(x + 0.9, z + 0.6) || f.wet(x + 0.3, z + 1.1) || f.wet(x + 1.1, z))) continue; const y = f.y(x, z); n++; if (r() < 0.62) umbrella(t, x, z, y, ['#E9836A', '#F2C14E', '#4FA3AF', '#6FB36A'][(r() * 4) | 0], C.white, 1.5); else palm(t, x, z, 1.05 + r() * 0.3, y, 0.15); } }
  if (t.parts.length) ctx.group.add(t.mesh());
}

/* ───────── 城鎮 ───────── */
const STYLE = {
  andes: { sp: 0.27, w: [0.17, 0.23], h: [0.1, 0.16], d: [0.13, 0.17], roof: 'gable', walls: ['#F4E8D4', '#E8CFA8', '#DDB98A', '#F8F1E2', '#D9C2A2'], jit: 0.12 },
  puno: { sp: 0.42, w: [0.24, 0.34], h: [0.14, 0.4], d: [0.22, 0.3], roof: 'flat', walls: ['#D9A98A', '#E6CBB0', '#C99B7E', '#EBDCC6', '#B9C4C6', '#E3B98F'], jit: 0.08, gab: 0.3 },
  flat: { sp: 0.62, w: [0.34, 0.5], h: [0.22, 0.95], d: [0.32, 0.46], roof: 'flat', walls: ['#F3D9B1', '#EFA98F', '#F6EAD2', '#B7D2CC', '#E8C3B5', '#F2CC7C', '#BFD0E2', '#FBF5E9'], jit: 0.05, tall: 0.1 },
  low: { sp: 0.52, w: [0.3, 0.42], h: [0.17, 0.3], d: [0.28, 0.38], roof: 'flat', walls: ['#F2B59C', '#F4D48A', '#A9CFC2', '#F3E7D0', '#DFA3A0', '#B9CBE0'], jit: 0.06, gab: 0.25 },
  colonial: { sp: 0.6, w: [0.38, 0.52], h: [0.22, 0.42], d: [0.34, 0.46], roof: 'flat', walls: ['#F0D7A6', '#E9C59A', '#F6EAD2', '#E5B596', '#D9CDB4', '#C9D6CF'], jit: 0.03 },
  salvador: { sp: 0.33, w: [0.18, 0.25], h: [0.2, 0.36], d: [0.2, 0.26], roof: 'gable', walls: ['#F2CBB0', '#EFDB9B', '#B1D3C8', '#F5EAD6', '#E6B5AA', '#BCCBE0', '#DCCBE0'], jit: 0.06 },
  mid: { sp: 0.55, w: [0.3, 0.42], h: [0.3, 0.95], d: [0.28, 0.4], roof: 'flat', walls: ['#FBF6EC', '#F0E6D4', '#E9DCC8', '#DDE4E4', '#F4E3C4', '#E8D2C2'], jit: 0.05, tall: 0.12 },
  lowbr: { sp: 0.52, w: [0.28, 0.4], h: [0.16, 0.34], d: [0.26, 0.36], roof: 'flat', walls: ['#F4EAD8', '#EBCFAE', '#E2B99A', '#F2DDA9', '#C9D8D0'], jit: 0.08, gab: 0.5 },
};
function houseGeo(kind, fl) {                          // 1×1×1 的標準屋；牆是白的，用實例顏色上色
  const t = new Toy(); t.box(1, 1.35, 1, { c: '#FFFFFF', tint: '#EADFCF', p: [0, -0.35, 0], b: 0.05 });
  if (kind === 'gable') t.gable(1.16, 0.62, 1.12, { c: '#D58F6C', tint: '#B06C4E', p: [0, 1, 0] }); else t.box(1.05, 0.06, 1.05, { c: '#F6EFE2', p: [0, 1, 0], b: 0 }).box(0.4, 0.14, 0.34, { c: '#EFE6D6', p: [0.16, 1.05, -0.14], b: 0.05 });
  for (let k = 0; k < 4; k++) { const m = t.base; t.at(0, 0, 0, k * PI / 2); t.windows(0.86, 0.94, 0.503, 3, fl, { c: '#6E6259', y: 0.03, g: 1 }); t.base = m; }
  return t.geo();
}
export function buildTowns(ctx) {
  const { f } = ctx, sets = {}, r = rng(ctx.id + 'town');
  for (const w of ctx.towns) {
    const S = STYLE[w.style], a = (r() - 0.5) * 0.9, ca = Math.cos(a), sa = Math.sin(a), max = Math.round(w.n * ctx.dens), cand = [], sp = S.sp * Math.max(1, Math.sqrt(PI * w.rx * w.rz / (w.n * S.sp * S.sp)) * 0.86), n = Math.ceil(Math.max(w.rx, w.rz) / sp) + 1;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const st = 0.12 * sp, u = i * sp + (Math.floor(i / 3) * st), v = j * sp + (Math.floor(j / 3) * st), x = w.x + u * ca - v * sa + (r() - 0.5) * S.jit * sp, z = w.z + u * sa + v * ca + (r() - 0.5) * S.jit * sp, q = Math.hypot((x - w.x) / w.rx, (z - w.z) / w.rz); if (q < 1.0) cand.push([q + r() * 0.35, x, z]); }
    cand.sort((p, q) => p[0] - q[0]); let c = 0;
    for (const [q, x, z] of cand) {
      if (c >= max) break; if (ctx.block.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 0.12)) continue; if (f.wet(x, z, 2.2) || f.wet(x + 0.3, z) || f.wet(x - 0.3, z) || f.wet(x, z + 0.3) || f.wet(x, z - 0.3)) continue; if (f.slope(x, z, 0.3) > 0.62) continue;
      if (ctx.near && ctx.near(x, z)) continue; c++;
      const W = lerp(...S.w, r()), D = lerp(...S.d, r()); let H = lerp(S.h[0], S.h[1], Math.pow(r(), 2.1) * (1.15 - q * 0.6)); if (S.tall && r() < S.tall && q < 0.8) H *= 1.35;
      const kind = S.roof === 'gable' || (S.gab && r() < S.gab) ? 'gable' : 'flat', fl = clamp(Math.round(H / (w.style === 'andes' ? 0.12 : 0.15)), 1, 8), key = kind + (fl > 5 ? 8 : fl > 3 ? 5 : fl > 2 ? 3 : fl); const y = Math.min(f.y(x - W / 2, z - D / 2), f.y(x + W / 2, z - D / 2), f.y(x - W / 2, z + D / 2), f.y(x + W / 2, z + D / 2));
      (sets[key] = sets[key] || { kind, fl: +key.replace(/\D/g, ''), it: [] }).it.push({ x, y, z, ry: -a + (r() < 0.5 ? 0 : PI / 2), s: [W, H, D], c: S.walls[(r() * S.walls.length) | 0] });
    }
  }
  for (const s of Object.values(sets)) ctx.group.add(instances(houseGeo(s.kind, s.fl), s.it));
  /* 市區外圍：低細節的街屋，讓整片市區看得出是城市 */
  const N = { S1: 1500, S4: 900, S5: 1100 }[ctx.id]; if (!N) return;
  const it = [], pal = STYLE[{ S1: 'flat', S4: 'lowbr', S5: 'lowbr' }[ctx.id]].walls, W = f.pr.hw * 1.12, D = f.pr.hd * 1.12, sp = 1.15;
  for (let k = 0; k < N * 5 && it.length < N * ctx.dens; k++) { const u = Math.round((r() * 2 - 1) * W / sp) * sp, v = Math.round((r() * 2 - 1) * D / sp) * sp, a = 0.347, x = u * Math.cos(a) - v * Math.sin(a) + (r() - 0.5) * 0.3, z = u * Math.sin(a) + v * Math.cos(a) + (r() - 0.5) * 0.3; if (Math.abs(x) > W || Math.abs(z) > D || f.wet(x, z, 5) || f.wet(x + 0.6, z) || f.wet(x - 0.6, z) || f.wet(x, z + 0.6) || f.wet(x, z - 0.6) || f.slope(x, z, 0.4) > 0.3) continue; if (ctx.city && ctx.city(x, z) < 0.45) continue; if (ctx.block.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 0.5) || ctx.towns.some((t) => Math.hypot((x - t.x) / t.rx, (z - t.z) / t.rz) < 1.02)) continue; const h = 0.16 + Math.pow(r(), 3) * 0.55; it.push({ x, y: f.y(x, z) - 0.02, z, ry: -a + (r() < 0.5 ? 0 : PI / 2), s: [0.34 + r() * 0.42, h, 0.34 + r() * 0.3], c: pal[(r() * pal.length) | 0] }); }
  const t = new Toy(); t.box(1, 1, 1, { c: '#FFFFFF', tint: '#E4D8C8', b: 0.05 }).box(1.04, 0.05, 1.04, { c: '#F4ECDF', p: [0, 1, 0], b: 0 }); for (let k = 0; k < 4; k++) { t.at(0, 0, 0, k * PI / 2); t.windows(0.86, 0.9, 0.503, 3, 2, { c: '#8A7F75', y: 0.04, g: 0.8 }); } t.home(); const m = instances(t.geo(), it, { cast: false }); ctx.group.add(m);
}

/* ───────── 樹與草 ───────── */
const TREES = {
  round: () => { const t = new Toy(); t.cyl(0.035, 0.025, 0.2, { c: C.trunk, n: 6 }).ball(0.17, { c: '#7BAA5E', tint: '#4B7C45', p: [0, 0.31, 0], n: 8 }).ball(0.12, { c: '#86B466', tint: '#54864A', p: [0.1, 0.25, 0.05], n: 7 }).ball(0.11, { c: '#76A659', tint: '#4B7C45', p: [-0.09, 0.27, -0.05], n: 7 }); return t.geo(); },
  tall: () => { const t = new Toy(); t.cyl(0.02, 0.014, 0.3, { c: '#C9B79E', n: 6 }).ball(0.09, { c: '#84A878', tint: '#5B8259', p: [0, 0.38, 0], s: [1, 2.0, 1], n: 7 }).ball(0.06, { c: '#93B684', tint: '#5B8259', p: [0.045, 0.3, 0.02], s: [1, 1.5, 1], n: 7 }); return t.geo(); },
  jungle: () => { const t = new Toy(); t.cyl(0.03, 0.02, 0.18, { c: '#8B6B4C', n: 6 }).ball(0.17, { c: '#66A05A', tint: '#386C40', p: [0, 0.28, 0], s: [1.15, 0.8, 1.05], n: 8 }).ball(0.12, { c: '#77AE62', tint: '#437849', p: [0.09, 0.35, -0.04], n: 7 }).ball(0.1, { c: '#5B9653', tint: '#386C40', p: [-0.1, 0.24, 0.07], n: 8 }); return t.geo(); },
  palm: () => { const t = new Toy(); palm(t, 0, 0, 1); return t.geo(); },
  ichu: () => { const t = new Toy(); for (let i = 0; i < 6; i++) { const a = i * 1.05; t.cone(0.014, 0.13, { c: i % 2 ? '#DCC177' : '#C9AC62', p: [Math.cos(a) * 0.022, 0, Math.sin(a) * 0.022], r: [Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42], n: 5 }); } return t.geo(); },
  rock: () => { const t = new Toy(); t.ball(0.09, { c: '#A79D92', tint: '#857C72', p: [0, 0.03, 0], s: [1.2, 0.75, 1], n: 8 }).ball(0.05, { c: '#B3A99E', p: [0.09, 0.015, 0.04], s: [1, 0.8, 1], n: 7 }); return t.geo(); },
  reed: () => { const t = new Toy(); for (let i = 0; i < 7; i++) { const a = i * 0.9, d = 0.02 + (i % 3) * 0.018; t.cone(0.011, 0.2 + (i % 3) * 0.05, { c: i % 2 ? '#A9B45C' : '#8FA04A', p: [Math.cos(a) * d, 0, Math.sin(a) * d], r: [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12], n: 5 }); } return t.geo(); },
};
export function buildTrees(ctx) {
  const { f, id, pr } = ctx, r = rng(id + 'tree'), d = ctx.dens, free = (x, z, p = 0.1) => !ctx.block.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + p) && !f.wet(x, z, 1.5), sets = {};
  const put = (k, x, z, s, c) => (sets[k] = sets[k] || []).push({ x, y: f.y(x, z) - 0.015, z, ry: r() * 6.3, s, c });
  const scatter = (n, cx, cz, rx, rz, fn) => { for (let i = 0; i < n * d; i++) { const a = r() * PI * 2, q = Math.sqrt(r()), x = cx + Math.cos(a) * q * rx, z = cz + Math.sin(a) * q * rz; if (free(x, z)) fn(x, z); } };
  if (id === 'S2') {
    const rv = ctx.rt.river, w = pr.xz(-72.42, -13.2)[0];
    for (let i = 0; i < 620 * d; i++) { const q = rv.at(r() * rv.len), o = (r() < 0.5 ? -1 : 1) * (0.28 + r() * 1.3), x = q.x + Math.cos(q.a) * o, z = q.z - Math.sin(q.a) * o; if (!free(x, z)) continue; if (x < w) { if (r() < 0.6) put('jungle', x, z, 0.4 + r() * 0.36); } else put(r() < 0.62 ? 'tall' : 'round', x, z, 0.6 + r() * 0.5); }
    for (const p of ['MAPI', 'WINAY', 'AGUAS', 'PUYU', 'PATA', 'INTI']) { const c = ctx.at(p); scatter(p === 'PATA' ? 40 : 60, c.x, c.z, 2.4, 2.4, (x, z) => { const e = f.elev(x, z); if (e < 3500) put('jungle', x, z, 0.34 + r() * 0.34); }); }
    for (const p of ['CUS_CATH', 'CHIN', 'MORAY', 'MARAS', 'OLLA', 'PISAC', 'URUB', 'SALT']) { const c = ctx.at(p); scatter(46, c.x, c.z, 4, 4, (x, z) => { if (f.slope(x, z) < 0.6) put(r() < 0.6 ? 'tall' : 'round', x, z, 0.5 + r() * 0.45); }); scatter(60, c.x, c.z, 4.5, 4.5, (x, z) => put(r() < 0.8 ? 'ichu' : 'rock', x, z, 0.8 + r() * 0.8)); }
    { const c = ctx.at('WARMI'); scatter(110, c.x, c.z, 2.6, 2.6, (x, z) => put(r() < 0.72 ? 'ichu' : 'rock', x, z, 0.8 + r())); }
  } else if (id === 'S3') {
    for (const [p, n] of [['SILL', 150], ['PUNO', 60], ['TAQU', 40], ['JUL', 60]]) { const c = ctx.at(p); scatter(n, c.x, c.z, 6, 6, (x, z) => put(r() < 0.82 ? 'ichu' : 'rock', x, z, 1.1 + r())); }
    { const c = ctx.at('PUNO'); scatter(30, c.x, c.z, 3.4, 3.4, (x, z) => put('tall', x, z, 0.8 + r() * 0.5)); const u = ctx.at('UROS'); for (let i = 0; i < 260 * d; i++) { const a = r() * 6.3, q = 2.6 + r() * 4.6, x = u.x + Math.cos(a) * q, z = u.z + Math.sin(a) * q * 0.8; if (f.wet(x, z) && r() < 0.8) (sets.reed = sets.reed || []).push({ x, y: f.Y(f.level) - 0.03, z, ry: r() * 6, s: 0.8 + r() * 0.7 }); } }
  } else {
    const lim = id === 'S1', kinds = lim ? ['palm', 'round'] : ['palm', 'jungle', 'round'];
    for (const w of ctx.towns) scatter(id === 'S4' ? 34 : 60, w.x, w.z, w.rx * 1.25, w.rz * 1.25, (x, z) => { const e = f.elev(x, z) - f.level; if (e < 5 || f.slope(x, z) > 0.8) return; const k = kinds[(r() * kinds.length) | 0], sz = id === 'S4' ? 0.62 : 1; put(k, x, z, (k === 'palm' ? 0.75 + r() * 0.4 : 0.8 + r() * 0.5) * sz); });
    if (id === 'S4' || id === 'S5') for (let i = 0; i < 520 * d; i++) { const x = (r() * 2 - 1) * pr.hw * 1.05, z = (r() * 2 - 1) * pr.hd * 1.05; if (!free(x, z)) continue; const e = f.elev(x, z) - f.level; if (e < 9) continue; if (fbm(x * 0.55 + 40, z * 0.55 + 40, 3) > 0.52 || e > 60) put('jungle', x, z, 1.1 + r() * 0.9); }
  }
  for (const [k, it] of Object.entries(sets)) { const m = instances(TREES[k](), it, { mat: mats().leaf, cast: k !== 'ichu' && k !== 'reed' }); ctx.group.add(m); const far = { ichu: 34, rock: 40, reed: 46 }[k], sh = m.castShadow; ctx.tick.push((T, dt, dist) => { if (far) m.visible = dist < far; m.castShadow = sh && dist < 55; }); }
}

/* ───────── 路線：貼著地面的虛線（全部是示意） ───────── */
export function buildRoutes(ctx) {
  const { f, rt } = ctx, g = new Toy().cap(0.026, 0.13, { c: '#FFFFFF', r: [PI / 2, 0, 0], n: 6 }).geo(); ctx.lines = {};
  const dash = (path, c, gap = 0.3, lift = 0.045, s = 1) => { const it = [], n = Math.floor(path.len / gap), q = {}, a = {}, b = {}; for (let i = 0; i < n; i++) { const d = (i + 0.5) * gap; path.at(d, q); path.at(d - 0.1, a); path.at(d + 0.1, b); const wl = f.level > -1e8 ? f.Y(f.level) + 0.02 : -1e9, ya = Math.max(f.y(a.x, a.z), wl), yb = Math.max(f.y(b.x, b.z), wl), y = Math.max(f.y(q.x, q.z), wl); if (ctx.block.some((k) => k.r > 0.3 && Math.hypot(k.x - q.x, k.z - q.z) < k.r * 0.94)) continue; it.push({ x: q.x, y: y + lift, z: q.z, ry: q.a, rx: -Math.atan2(yb - ya, 0.2), s }); } const m = instances(g, it, { cast: false, receive: false }); m.material = mats().toy; const cl = new THREE.Color(c); for (let i = 0; i < it.length; i++) m.setColorAt(i, cl); if (m.instanceColor) m.instanceColor.needsUpdate = true; ctx.group.add(m); return m; };
  const col = { trail: '#F26B3A', D4: '#FFF6E4', D5: '#FFF6E4', D6: '#FFF6E4', D8: '#FFF6E4', D14: '#FFF6E4', D15: '#FFF6E4' };
  for (const [k, p] of Object.entries(rt)) { if (k === 'river' || k === 'rail') continue; ctx.lines[k] = dash(p, col[k] || '#FFF6E4', k === 'trail' ? 0.24 : 0.32, k === 'trail' ? 0.05 : 0.045, k === 'trail' ? 1.05 : ctx.id === 'S2' ? 0.95 : 1.5); }
  if (rt.rail) {                                       // 鐵路：枕木＋雙軌
    const it = [], tie = new Toy().box(0.13, 0.018, 0.03, { c: '#8A6C50', b: 0.2 }).geo(), q = {}, n = Math.floor(rt.rail.len / 0.1); for (let i = 0; i < n; i++) { rt.rail.at(i * 0.1, q); it.push({ x: q.x, y: f.y(q.x, q.z) + 0.02, z: q.z, ry: q.a }); } const m = instances(tie, it, { cast: false }); ctx.group.add(m); ctx.lines.rail = m;
    const t = new Toy(); for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= n; i += 3) { rt.rail.at(i * 0.1, q); pts.push([q.x + Math.cos(q.a) * 0.038 * s, f.y(q.x, q.z) + 0.045, q.z - Math.sin(q.a) * 0.038 * s]); } t.tube(pts, 0.007, { c: '#6D675F', n: 4, k: pts.length * 2 }); } ctx.group.add(t.mesh(undefined, false));
  }
}
