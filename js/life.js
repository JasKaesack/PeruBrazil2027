/* 人物、動物、交通工具。全部是示意動畫，不代表真實的個人或位置。
 * 服裝依內容檔第 17 節；臉部一律留白，不畫五官。 */
import * as THREE from 'three';
import { Toy, V3, U, clamp, lerp, smooth, rng, mats, patch } from './kit.js';
import { boat } from './landmarks.js';

const PI = Math.PI;
const SKIN = ['#EBC3A0', '#D4A47E', '#BE8C68', '#946A50', '#F0CDAE'];
const HAIR = ['#2B211D', '#3A2A22', '#4B382C'];

/* ───────── 會擺手抬腿的材質：aLimb 1/2 左右手、3/4 左右腳、5 忙著做事的手 ───────── */
let WALK = null;
const walkMat = () => WALK || (WALK = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), {
  key: 'walk', extra: {
    vHead: 'attribute float aLimb; attribute vec3 aAct;',
    vBody: /* glsl */`{ float w = sin(uTime*7.2*aAct.z + aAct.x)*aAct.y, an = 0., py = 0.;
      if (aLimb > 4.5) { an = -.95 + sin(uTime*4.6 + aAct.x)*.16; py = .64; }
      else if (aLimb > 2.5) { an = (aLimb < 3.5 ? w : -w)*.62; py = .38; }
      else if (aLimb > .5) { an = (aLimb < 1.5 ? -w : w)*.55; py = .64; }
      if (an != 0.) { float c = cos(an), s = sin(an), y = transformed.y - py, z = transformed.z; transformed.y = py + y*c - z*s; transformed.z = y*s + z*c; }
      transformed.y += abs(w)*.022; }`,
  },
}));

/* ───────── 參數化玩具人，身高 1，面向 +z ───────── */
export function person(o = {}) {
  const t = new Toy(true), sk = o.skin || SKIN[1], top = o.top || '#D9572E', b = o.bottom || {}, sl = o.sleeve === 0 ? sk : o.sleeve || top;
  const shoe = o.shoe || '#4A3B33';
  for (const s of [-1, 1]) {
    const L = s < 0 ? 3 : 4, A = o.busy ? 5 : s < 0 ? 1 : 2, x = s * 0.058;
    const pc = b.t === 'pants' ? b.c : sk;
    t.cap(0.045, 0.26, { c: pc, p: [x, 0.2, 0], limb: L, n: 8 }).cap(0.042, 0.05, { c: shoe, p: [x, 0.03, 0.022], r: [PI / 2, 0, 0], s: [1, 1, 0.75], limb: L, n: 8 });
    if (b.t === 'shorts' || b.t === 'breeches') t.cyl(0.066, 0.06, b.t === 'shorts' ? 0.13 : 0.19, { c: b.c, p: [x, b.t === 'shorts' ? 0.27 : 0.21, 0], limb: L, n: 9 });
    t.cap(0.036, 0.2, { c: o.sleeve === 0 ? sk : sl, p: [s * 0.142, 0.53, 0], r: [0, 0, s * 0.13], limb: A, n: 8 }); if (o.sleeve === 0) t.cap(0.044, 0.05, { c: top, p: [s * 0.134, 0.605, 0], r: [0, 0, s * 0.13], limb: A, n: 8 });
    t.ball(0.036, { c: sk, p: [s * 0.158, 0.405, 0.004], limb: A, n: 8 });
  }
  t.lathe([[0, 0.34], [0.1, 0.35], [0.112, 0.42], [0.118, 0.54], [0.112, 0.63], [0.07, 0.69], [0.03, 0.71], [0, 0.71]], { c: top, s: [1.1, 1, 0.78], n: 14 }).cyl(0.034, 0.032, 0.06, { c: sk, p: [0, 0.69, 0], n: 8 });
  if (b.t === 'skirt') {                               // 羊毛裙／圓裙
    const w = b.w || 0.21, y0 = b.y ?? 0.1; t.lathe([[0.03, 0.5], [0.1, 0.49], [0.13, 0.44], [w * 0.86, lerp(y0, 0.44, 0.32)], [w, y0], [w * 0.94, y0 - 0.012], [0.05, y0 + 0.05]], { c: b.c, n: 18, s: [1, 1, 0.92] });
    if (b.hem) t.lathe([[w * 0.955, y0 + 0.055], [w * 1.008, y0 + 0.01]], { c: b.hem, n: 18, s: [1, 1, 0.92] }); if (b.hem2) t.lathe([[w * 0.895, y0 + 0.105], [w * 0.95, y0 + 0.07]], { c: b.hem2, n: 18, s: [1.01, 1, 0.93] });
  }
  t.ball(0.105, { c: sk, p: [0, 0.83, 0.004], s: [0.94, 1.05, 0.97], n: 14 });
  const h = o.hair || HAIR[0]; t.add(new THREE.SphereGeometry(0.112, 14, 8, 0, PI * 2, 0, PI * 0.56), { c: h, p: [0, 0.838, -0.008], r: [-0.34, 0, 0], s: [0.98, 1.04, 1.02] });
  if (o.braids) for (const s of [-1, 1]) { t.cap(0.018, 0.2, { c: h, p: [s * 0.075, 0.68, -0.07], r: [0.1, 0, s * 0.1], n: 6 }); t.ball(0.028, { c: o.braids, p: [s * 0.088, 0.56, -0.075], n: 7 }); }
  if (o.long) t.ball(0.1, { c: h, p: [0, 0.77, -0.045], s: [1, 1.25, 0.7], n: 10 });
  if (o.extra) for (const e of o.extra) e(t);
  return t.geo();
}
/* 帽子與配件 */
const X = {
  bowler: (c = '#4B3A30') => (t) => t.cyl(0.125, 0.125, 0.012, { c, p: [0, 0.905, -0.005], n: 16 }).ball(0.08, { c, p: [0, 0.935, -0.005], s: [1, 0.95, 1], n: 12 }).cyl(0.082, 0.082, 0.018, { c: '#2C2320', p: [0, 0.912, -0.005], n: 14 }),
  montera: (c = '#8E2F33', e = '#E9B44C') => (t) => t.cyl(0.15, 0.165, 0.022, { c, p: [0, 0.918, 0], n: 18 }).cyl(0.166, 0.166, 0.01, { c: e, p: [0, 0.93, 0], n: 18 }).cyl(0.07, 0.06, 0.035, { c, p: [0, 0.94, 0], n: 14 }),
  velvet: () => (t) => { t.cyl(0.155, 0.165, 0.02, { c: '#25202A', p: [0, 0.918, 0], n: 18 }).cyl(0.075, 0.07, 0.04, { c: '#25202A', p: [0, 0.935, 0], n: 14 }); for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; t.ball(0.012, { c: '#E9B44C', p: [Math.cos(a) * 0.14, 0.942, Math.sin(a) * 0.14], n: 5 }).cap(0.006, 0.05, { c: i % 2 ? '#D9572E' : '#E9B44C', p: [Math.cos(a) * 0.163, 0.89, Math.sin(a) * 0.163], n: 4 }); } },
  chullo: (a = '#C8433A', b = '#F1D36B', c = '#2F6E8C') => (t) => { t.add(new THREE.SphereGeometry(0.118, 14, 8, 0, PI * 2, 0, PI * 0.5), { c: a, p: [0, 0.85, 0], s: [1, 1.12, 1.02] }).cyl(0.12, 0.119, 0.03, { c: b, p: [0, 0.852, 0], n: 14 }).cone(0.05, 0.09, { c, p: [0, 0.955, 0], n: 10 }).ball(0.02, { c: b, p: [0, 1.05, 0], n: 7 }); for (const s of [-1, 1]) t.ball(0.045, { c: a, p: [s * 0.1, 0.82, 0.005], s: [0.45, 1.25, 0.95], n: 8 }).cap(0.007, 0.08, { c: b, p: [s * 0.107, 0.74, 0.01], n: 5 }).ball(0.016, { c, p: [s * 0.107, 0.69, 0.01], n: 6 }); },
  taq: (single) => (t) => { t.add(new THREE.SphereGeometry(0.117, 14, 8, 0, PI * 2, 0, PI * 0.5), { c: '#B9302F', p: [0, 0.85, 0], s: [1, 1.1, 1.02] }).cyl(0.12, 0.118, 0.022, { c: '#F4EEE0', p: [0, 0.852, 0], n: 14 }).tube([[0, 0.96, 0], [0.03, 1.02, -0.05], [0.07, 0.98, -0.12]], 0.035, { c: single ? '#F8F3E8' : '#B9302F', k: 6, n: 8 }).ball(0.022, { c: '#33457E', p: [0.075, 0.965, -0.13], n: 7 }); for (const s of [-1, 1]) t.ball(0.04, { c: '#B9302F', p: [s * 0.1, 0.825, 0.005], s: [0.45, 1.1, 0.9], n: 8 }); },
  turban: (c = '#FDFBF4') => (t) => t.ball(0.12, { c, p: [0, 0.885, -0.012], s: [1.02, 0.8, 1.05], n: 13 }).ring(0.1, 0.03, { c: '#F4EEDF', p: [0, 0.875, -0.005], r: [PI / 2 - 0.18, 0, 0], n: 16 }).ball(0.04, { c, p: [0, 0.975, 0.03], n: 9 }),
  sun: (c = '#E9D3A0') => (t) => t.cyl(0.165, 0.16, 0.012, { c, p: [0, 0.895, 0], n: 18 }).ball(0.085, { c, p: [0, 0.915, 0], s: [1, 0.8, 1], n: 12 }),
  cap: (c = '#33457E') => (t) => t.add(new THREE.SphereGeometry(0.113, 12, 7, 0, PI * 2, 0, PI * 0.5), { c, p: [0, 0.86, 0] }).box(0.13, 0.012, 0.09, { c, p: [0, 0.87, 0.12], b: 0.4 }),
  shawl: (c, e, bundle) => (t) => { t.lathe([[0.06, 0.7], [0.12, 0.66], [0.165, 0.56], [0.18, 0.47]], { c, n: 16, s: [1.04, 1, 0.86] }).lathe([[0.172, 0.505], [0.183, 0.468]], { c: e, n: 16, s: [1.045, 1, 0.865] }).ball(0.018, { c: '#E9B44C', p: [0, 0.62, 0.118], n: 7 }); if (bundle) t.ball(0.105, { c, p: [0, 0.6, -0.14], s: [1.15, 0.9, 0.85], n: 11 }).ball(0.09, { c: e, p: [0, 0.6, -0.175], s: [1.05, 0.34, 0.7], n: 10 }); },
  vest: (c, e) => (t) => { t.lathe([[0.114, 0.42], [0.122, 0.54], [0.116, 0.635]], { c, n: 14, s: [1.12, 1, 0.82] }); for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.3; t.ball(0.011, { c: e[i % e.length], p: [Math.sin(a) * 0.137, 0.46 + (i % 3) * 0.055, Math.cos(a) * 0.1], n: 5 }); } },
  poncho: (c, e) => (t) => { t.lathe([[0.045, 0.71], [0.12, 0.655], [0.19, 0.5], [0.205, 0.4]], { c, n: 14, s: [1.05, 1, 0.8] }); for (const y of [0.45, 0.53]) t.lathe([[lerp(0.205, 0.19, (y - 0.4) / 0.1), y], [lerp(0.205, 0.188, (y - 0.38) / 0.1), y + 0.02]], { c: e, n: 14, s: [1.055, 1, 0.81] }); },
  bag: (c = '#C8433A') => (t) => t.box(0.07, 0.08, 0.03, { c, p: [0.13, 0.37, 0.05], b: 0.3 }).box(0.072, 0.014, 0.032, { c: '#F1D36B', p: [0.13, 0.4, 0.05] }),
  belt: () => (t) => t.lathe([[0.114, 0.36], [0.121, 0.45]], { c: '#B9302F', n: 14, s: [1.12, 1, 0.8] }).lathe([[0.1165, 0.385], [0.1205, 0.42]], { c: '#33457E', n: 14, s: [1.13, 1, 0.81] }),
  pack: (c, big) => (t) => t.box(big ? 0.21 : 0.16, big ? 0.32 : 0.23, big ? 0.13 : 0.1, { c, p: [0, big ? 0.42 : 0.44, big ? -0.155 : -0.135], b: 0.32 }).cap(0.032, 0.13, { c: '#EFE3CC', p: [0, big ? 0.77 : 0.69, big ? -0.15 : -0.135], r: [0, 0, PI / 2], n: 8 }),
  board: (c) => (t) => t.cap(0.05, 0.62, { c, p: [0.2, 0.5, 0.02], r: [0.1, 0, 0], s: [0.34, 1, 1], n: 10 }).cap(0.012, 0.6, { c: '#FDFBF6', p: [0.219, 0.5, 0.02], r: [0.1, 0, 0], n: 6 }),
  umb: (c) => (t) => { t.cyl(0.007, 0.007, 0.62, { c: '#6B625B', p: [0.16, 0.42, 0.05], n: 5 }); for (let i = 0; i < 8; i++) t.add(new THREE.ConeGeometry(0.3, 0.13, 3, 1, false, i * PI / 4, PI / 4).translate(0, 0.065, 0), { c: i % 2 ? c : '#FDFBF6', p: [0.14, 1.0, 0.05] }); },
  beads: () => (t) => { for (let i = 0; i < 9; i++) { const a = -1.2 + i * 0.3; t.ball(0.013, { c: ['#D9572E', '#E9B44C', '#1F8A8F', '#33457E'][i % 4], p: [Math.sin(a) * 0.08, 0.665 - Math.cos(a) * 0.075, 0.05 + Math.cos(a) * 0.05], n: 6 }); } },
  knit: () => (t) => t.ball(0.045, { c: '#B9302F', p: [0, 0.47, 0.2], s: [1.1, 0.9, 0.8], n: 8 }).cap(0.005, 0.12, { c: '#E8D9B8', p: [0.03, 0.51, 0.21], r: [0, 0, 0.9], n: 4 }).cap(0.005, 0.12, { c: '#E8D9B8', p: [-0.03, 0.51, 0.21], r: [0, 0, -0.9], n: 4 }),
  crown: (c) => (t) => { t.cyl(0.115, 0.118, 0.035, { c: '#E9B44C', p: [0, 0.87, 0], n: 16 }); for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.42; t.cap(0.014, 0.09, { c: i % 2 ? '#FDFBF4' : c, p: [Math.sin(a) * 0.11, 0.96, Math.cos(a) * 0.075], r: [0.1, 0, -a * 0.5], n: 6 }); } },
  scarf: (c) => (t) => t.box(0.09, 0.3, 0.02, { c, p: [0.1, 0.38, 0.1], r: [0, 0.2, 0.05], b: 0.3 }).ring(0.085, 0.02, { c, p: [0, 0.68, 0.0], r: [PI / 2, 0, 0], n: 14 }),
  flag: (c) => (t) => t.cyl(0.006, 0.006, 0.4, { c: '#8B6B4C', p: [-0.17, 0.4, 0.05], n: 4 }).box(0.17, 0.1, 0.006, { c, p: [-0.255, 0.7, 0.05], b: 0.1 }),
};
const pants = (c) => ({ t: 'pants', c }), shorts = (c) => ({ t: 'shorts', c }), skirt = (c, hem, hem2, w, y) => ({ t: 'skirt', c, hem, hem2, w, y });

/* 每個角色 1–3 種變化；key 對應「地圖上的人物」表的 ID */
export const CAST = {
  A: [() => person({ top: '#F07F3C', bottom: pants('#5B6470'), skin: SKIN[4], extra: [X.pack('#8A5A3A'), X.sun('#EBD8AE')] })],
  B: [() => person({ top: '#3F78B5', bottom: pants('#6B5F52'), skin: SKIN[4], extra: [X.pack('#2F4F6E'), X.cap('#F4EAD5')] })],
  C: [() => person({ top: '#4E9C5C', bottom: pants('#4F5662'), skin: SKIN[4], extra: [X.pack('#C98A3C'), X.sun('#D9C49A')] })],
  L1: [() => person({ top: '#7C8FA6', bottom: pants('#4B4F5C'), skin: SKIN[1], extra: [X.scarf('#D9A13F')] }), () => person({ top: '#B98468', bottom: pants('#3F4A5C'), skin: SKIN[2], long: 1 }), () => person({ top: '#5F7F6C', bottom: pants('#6B6259'), skin: SKIN[0] })],
  L2: [() => person({ top: '#2E4A5E', sleeve: 0, bottom: shorts('#2E4A5E'), skin: SKIN[1], shoe: SKIN[1], extra: [X.board('#F2C14E')] }), () => person({ top: '#35586B', bottom: shorts('#35586B'), skin: SKIN[2], shoe: SKIN[2], extra: [X.board('#E9836A')] })],
  C1: [() => person({ top: '#B23A3A', bottom: skirt('#2B2733', '#C8433A', '#E9B44C', 0.24, 0.07), skin: SKIN[2], braids: '#2B211D', busy: 1, extra: [X.shawl('#2F3F7A', '#C8433A'), X.montera()] }), () => person({ top: '#8E2F33', bottom: skirt('#3A3148', '#D9572E', '#F1D36B', 0.24, 0.07), skin: SKIN[1], braids: '#2B211D', busy: 1, extra: [X.shawl('#33457E', '#B65C93'), X.montera('#A63A35')] })],
  C2: [() => person({ top: '#B9302F', bottom: skirt('#26222C', '#E9B44C', '#D9572E', 0.245, 0.09), skin: SKIN[2], braids: '#2B211D', extra: [X.vest('#C03A38', ['#F1D36B', '#4E9C5C', '#F8EFDD', '#E58BB0']), X.velvet()] }), () => person({ top: '#A02C4A', bottom: skirt('#2C2733', '#E58BB0', '#F1D36B', 0.245, 0.09), skin: SKIN[1], braids: '#2B211D', extra: [X.vest('#A9324E', ['#F1D36B', '#7DB7B5', '#F8EFDD']), X.velvet()] })],
  C3: [() => person({ top: '#6E8FA8', bottom: skirt('#6B3F57', '#D9A13F', null, 0.215, 0.12), skin: SKIN[2], braids: '#2B211D', extra: [X.shawl('#C8433A', '#F1D36B', 1), X.sun('#F4EBD8')] }), () => person({ top: '#A98BB5', bottom: skirt('#3D5A5C', '#E9836A', null, 0.215, 0.12), skin: SKIN[1], braids: '#2B211D', extra: [X.shawl('#D06A9A', '#7DB7B5', 1), X.sun('#6B4A35')] })],
  C4: [() => person({ top: '#F1E6D2', bottom: { t: 'breeches', c: '#3B332F' }, skin: SKIN[2], extra: [X.poncho('#B23A3A', '#F1D36B'), X.chullo(), X.bag()] }), () => person({ top: '#F1E6D2', bottom: { t: 'breeches', c: '#4A3B33' }, skin: SKIN[1], extra: [X.poncho('#8C5A34', '#E9D3A0'), X.chullo('#2F6E8C', '#F1E6D2', '#C8433A'), X.bag('#2F6E8C')] })],
  C5: [() => person({ top: '#5FA3A8', bottom: pants('#46628A'), skin: SKIN[1] }), () => person({ top: '#E9C46A', bottom: pants('#3E4A5E'), skin: SKIN[2], long: 1 }), () => person({ top: '#8D86B8', bottom: pants('#5A5148'), skin: SKIN[2], extra: [X.cap('#C8553D')] })],
  C6: [() => person({ top: '#D9A13F', bottom: skirt('#D9A13F', '#B9302F', null, 0.17, 0.16), skin: SKIN[2], extra: [X.shawl('#B9302F', '#F1D36B'), X.crown('#B9302F')] }), () => person({ top: '#F4EAD5', bottom: skirt('#F4EAD5', '#1F8A8F', null, 0.17, 0.12), skin: SKIN[1], long: 1, extra: [X.crown('#1F8A8F')] })],
  C7: [() => person({ top: '#D66A4E', bottom: pants('#5C5A4E'), skin: SKIN[2], extra: [X.pack('#4C6B8A', 1), X.sun('#C9B48A')] }), () => person({ top: '#6C8F5A', bottom: pants('#4F4A44'), skin: SKIN[1], extra: [X.pack('#C77F3A', 1), X.cap('#6C8F5A')] }), () => person({ top: '#7FA7C9', bottom: shorts('#6B6259'), skin: SKIN[0], extra: [X.pack('#A6534B')] })],
  T1: [() => person({ top: '#F6E9D6', bottom: skirt('#E0457B', '#F1D36B', null, 0.27, 0.09), skin: SKIN[2], braids: '#F1D36B', extra: [X.vest('#2E9C6A', ['#F1D36B', '#E9836A', '#F8EFDD', '#E58BB0']), X.bowler()] }), () => person({ top: '#FBE3C8', bottom: skirt('#EE8A2E', '#C8433A', null, 0.27, 0.09), skin: SKIN[1], braids: '#E0457B', extra: [X.vest('#3E6FB5', ['#F1D36B', '#E58BB0', '#F8EFDD']), X.bowler('#6B4A35')] }), () => person({ top: '#F6E9D6', bottom: skirt('#7E57A8', '#F2A0B8', null, 0.27, 0.09), skin: SKIN[2], braids: '#EE8A2E', extra: [X.vest('#C8433A', ['#F1D36B', '#7DB7B5', '#F8EFDD']), X.sun('#F4EBD8')] })],
  T2: [() => person({ top: '#F1E6D2', bottom: pants('#3B3F4A'), skin: SKIN[2], extra: [X.vest('#8E2F33', ['#F1D36B']), X.chullo('#E0457B', '#F1D36B', '#2E9C6A')] })],
  T3: [() => person({ top: '#FBF6EA', bottom: pants('#2A2A33'), skin: SKIN[2], busy: 1, extra: [X.belt(), X.knit(), X.taq(0)] }), () => person({ top: '#FBF6EA', bottom: pants('#2A2A33'), skin: SKIN[1], busy: 1, extra: [X.belt(), X.vest('#33333D', ['#F4EEE0']), X.knit(), X.taq(1)] })],
  T4: [() => person({ top: '#D06A9A', bottom: skirt('#2F7F87', '#F1D36B', null, 0.25, 0.1), skin: SKIN[2], braids: '#2B211D', extra: [X.shawl('#E9B44C', '#C8433A'), X.bowler('#3A2E28')] }), () => person({ top: '#5E8F6E', bottom: skirt('#A33B4E', '#F2A0B8', null, 0.25, 0.1), skin: SKIN[1], braids: '#2B211D', extra: [X.shawl('#D97FA6', '#F8EFDD', 1), X.bowler('#5A4334')] })],
  B1: [() => person({ top: '#FFFDF7', bottom: skirt('#FFFDF7', '#EFE6D2', '#F6EFDF', 0.31, 0.05), skin: SKIN[3], extra: [X.turban(), X.beads(), X.scarf('#E9B44C')] }), () => person({ top: '#FFFDF7', bottom: skirt('#FFFDF7', '#EFE6D2', '#F6EFDF', 0.31, 0.05), skin: SKIN[2], extra: [X.turban('#FFF6E2'), X.beads(), X.scarf('#7DB7B5')] })],
  B2: [() => person({ top: '#7DB7B5', sleeve: 0, bottom: shorts('#4B5A6E'), skin: SKIN[3], extra: [X.umb('#D9572E')] }), () => person({ top: '#F2C14E', sleeve: 0, bottom: pants('#5C6F8A'), skin: SKIN[2] }), () => person({ top: '#E58BB0', sleeve: 0, bottom: shorts('#F4EBD8'), skin: SKIN[3], long: 1 })],
  B3: [() => person({ top: '#F6CF3F', sleeve: 0, bottom: shorts('#2F8F5B'), skin: SKIN[2], extra: [X.flag('#2F8F5B')] }), () => person({ top: '#3BA06A', sleeve: 0, bottom: shorts('#F4EAD5'), skin: SKIN[3], extra: [X.cap('#F6CF3F')] })],
  R1: [() => person({ top: '#F4EAD5', sleeve: 0, bottom: shorts('#E9836A'), skin: SKIN[1], shoe: SKIN[1], extra: [X.sun()] }), () => person({ top: '#4FA3AF', sleeve: 0, bottom: shorts('#33457E'), skin: SKIN[3], shoe: SKIN[3] }), () => person({ top: '#E9836A', sleeve: 0, bottom: skirt('#F2C14E', null, null, 0.15, 0.24), skin: SKIN[2], shoe: SKIN[2], long: 1 })],
};
CAST.R2 = CAST.B3;

function llama(c, d) {                                 // 羊駝／駱馬，身長約 0.6，面向 +z
  const t = new Toy(true); for (const [x, z, L] of [[-0.07, 0.15, 3], [0.07, 0.15, 4], [-0.07, -0.15, 4], [0.07, -0.15, 3]]) t.cap(0.026, 0.2, { c: d, p: [x, 0.13, z], limb: L, n: 7 });
  t.ball(0.17, { c, p: [0, 0.36, 0], s: [0.86, 0.82, 1.35], n: 13 }).ball(0.08, { c, p: [0, 0.4, -0.22], n: 9 }).cap(0.055, 0.24, { c, p: [0, 0.56, 0.2], r: [0.18, 0, 0], n: 10 }).ball(0.075, { c, p: [0, 0.74, 0.24], s: [0.85, 0.85, 1.1], n: 11 }).ball(0.04, { c: d, p: [0, 0.725, 0.32], s: [0.9, 0.8, 1], n: 8 });
  for (const s of [-1, 1]) t.cap(0.014, 0.05, { c, p: [s * 0.04, 0.83, 0.21], r: [0, 0, -s * 0.2], n: 6 }).cap(0.007, 0.03, { c: ['#D9572E', '#1F8A8F'][s > 0 ? 1 : 0], p: [s * 0.055, 0.8, 0.2], n: 4 });
  return t.geo();
}

/* ───────── 交通工具（全部沒有任何標誌或塗裝） ───────── */
const bus = (c, r) => { const t = new Toy(); t.box(0.17, 0.15, 0.38, { c, p: [0, 0.04, 0], b: 0.22 }).box(0.174, 0.055, 0.33, { c: '#5F7D8C', g: 0.8, p: [0, 0.11, 0.0], b: 0.14 }).box(0.14, 0.02, 0.28, { c: r, p: [0, 0.19, -0.01], b: 0.3 }).box(0.12, 0.05, 0.01, { c: '#9CC6D2', g: 0.6, p: [0, 0.11, 0.187], b: 0.1 }); for (const s of [-1, 1]) { for (const z of [-0.115, 0.115]) t.cyl(0.036, 0.036, 0.03, { c: '#3A3532', p: [s * 0.09 - 0.015 * s, 0.04, z], r: [0, 0, s * PI / 2], n: 12 }); t.ball(0.014, { c: '#FFF1C0', g: 2, p: [s * 0.058, 0.075, 0.19], n: 6 }); } return t; };
const loco = () => { const t = new Toy(); t.box(0.14, 0.14, 0.4, { c: '#3F6E86', p: [0, 0.05, 0], b: 0.2 }).box(0.142, 0.05, 0.28, { c: '#CFE3E6', g: 0.9, p: [0, 0.115, 0.01], b: 0.1 }).box(0.12, 0.02, 0.36, { c: '#F2C27B', p: [0, 0.19, 0], b: 0.3 }).ball(0.017, { c: '#FFF1C0', g: 2.4, p: [0, 0.1, 0.2], n: 7 }); return t; };
const wagon = () => { const t = new Toy(); t.box(0.135, 0.13, 0.38, { c: '#4F8199', p: [0, 0.05, 0], b: 0.16 }).box(0.138, 0.055, 0.33, { c: '#CFE3E6', g: 1, p: [0, 0.105, 0], b: 0.1 }).box(0.12, 0.018, 0.36, { c: '#E9DFC9', p: [0, 0.18, 0], b: 0.3 }); return t; };
const balsa = () => { const t = new Toy(), c = '#E0C26E', d = '#B9984C'; for (const s of [-1, 1]) t.tube([[s * 0.045, 0.2, -0.46], [s * 0.075, 0.07, -0.3], [s * 0.085, 0.035, 0], [s * 0.075, 0.07, 0.3], [s * 0.03, 0.25, 0.5]], 0.062, { c, n: 9, k: 18 }); t.tube([[0, 0.12, -0.36], [0, 0.03, 0], [0, 0.13, 0.4]], 0.06, { c, n: 8, k: 12 }); for (const z of [-0.26, -0.1, 0.08, 0.26]) t.ring(0.115, 0.012, { c: d, p: [0, 0.06 + z * z * 0.7, z], s: [1.15, 0.62, 1], n: 16 }); t.tube([[0, 0.24, 0.48], [0, 0.4, 0.55], [0, 0.42, 0.44]], 0.03, { c: d, n: 7, k: 8 }); return t; };
function whale() { const t = new Toy(), c = '#5B7488', d = '#E6EAEA'; t.ball(0.3, { c, tint: '#48606F', s: [0.78, 0.66, 2.3], n: 18 }).ball(0.27, { c: d, p: [0, -0.07, 0.2], s: [0.74, 0.56, 1.75], n: 14 }).cone(0.16, 0.75, { c, p: [0, 0.0, -0.5], r: [-PI / 2, 0, 0], s: [1, 1, 0.75], n: 12 }).ball(0.05, { c, p: [0, 0.2, -0.22], s: [0.6, 1, 1.5], n: 8 }); for (const s of [-1, 1]) t.ball(0.2, { c, p: [s * 0.16, 0.02, -1.2], r: [0, s * 0.65, 0], s: [1, 0.12, 0.45], n: 10 }).ball(0.26, { c: d, p: [s * 0.33, -0.1, 0.28], r: [0, -s * 0.75, s * 0.35], s: [1.25, 0.12, 0.34], n: 10 }); return t; }

/* ───────── 場景裡誰站在哪：[角色, 地點, 人數, 做什麼, 只在哪些日子] ───────── */
const WHO = {
  S1: [['L1', 'LIM_MIRA', 9], ['L1', 'LIM_PLAZA', 8], ['L2', 'LIM_BARR', 4], ['L1', 'LIM_BARR', 3], ['L1', 'LIM_PUCL', 3]],
  S2: [['C1', 'CHIN', 4, 'sit'], ['C5', 'CHIN', 2], ['C2', 'PISAC', 5, 'stall'], ['C5', 'PISAC', 3], ['C3', 'CUS_CATH', 4], ['C5', 'CUS_CATH', 6], ['C4', 'OLLA', 3], ['C5', 'OLLA', 3], ['C6', 'CUS_SACS', 14, 'dance', ['D7']], ['C5', 'CUS_SACS', 5], ['C5', 'CUS_QORI', 3], ['C5', 'MORAY', 3], ['C5', 'SALT', 2], ['C7', 'MAPI', 5], ['C5', 'AGUAS', 3], ['C7', '#trail', 16]],
  S3: [['T1', 'UROS', 9, 'isle'], ['T3', 'TAQU', 6], ['C5', 'TAQU', 2], ['T4', 'PUNO', 6], ['C5', 'PUNO', 7], ['C5', 'SILL', 4]],
  S4: [['B1', 'SSA_PELO', 3, 'stand'], ['B2', 'SSA_PELO', 8], ['B2', 'SSA_MERC', 4], ['B2', 'SSA_BARRA', 6], ['B2', 'SSA_CATH', 3], ['B3', 'SSA_FONT', 18, 0, ['D17']]],
  S5: [['R1', 'RIO_COPA', 16, 'beach'], ['R1', 'RIO_IPAN', 10, 'beach'], ['R1', 'RIO_LAPA', 4], ['R2', 'RIO_MARA', 20, 0, ['D20']]],
};
const TALL = { S1: 0.5, S2: 0.3, S3: 0.42, S4: 0.36, S5: 0.44 };

export function buildLife(ctx) {
  const { f, id, group } = ctx, r = rng(id + 'life'), size = TALL[id], sets = {}, all = [], root = new THREE.Group(), LMK = {}; group.add(root);
  for (const b of ctx.block) LMK[Math.round(b.x * 1e3) + ',' + Math.round(b.z * 1e3)] = b.r;
  const radius = (c) => LMK[Math.round(c.x * 1e3) + ',' + Math.round(c.z * 1e3)] || 0.5;
  const isWet = (x, z) => f.wet(x, z, 1.2);
  /* 找出地標四周可以走的弧線（不碰水、不爬陡坡） */
  const arcs = {};
  const ring = (p) => {
    if (arcs[p]) return arcs[p]; const c = ctx.at(p), R = radius(c), N = 48, ok = []; for (let i = 0; i < N; i++) { const a = i / N * PI * 2; let g = 1; for (const q of [R + 0.06, R + 0.34]) { const x = c.x + Math.cos(a) * q, z = c.z + Math.sin(a) * q; if (isWet(x, z) || f.slope(x, z, 0.2) > 1.5) g = 0; } ok.push(g); }
    let best = [0, 0]; if (ok.every(Boolean)) best = [0, N * 4]; else for (let i = 0; i < N; i++) { let n = 0; while (n < N && ok[(i + n) % N]) n++; if (n > best[1]) best = [i, n]; } if (best[1] < 3) best = [30, 10];
    return (arcs[p] = { c, R, a0: best[0] / N * PI * 2, a1: (best[0] + best[1]) / N * PI * 2 });
  };
  const cast = (k, n) => { const C = CAST[k]; return `${k}|${n % C.length}`; };
  const add = (key, a) => { (sets[key] = sets[key] || []).push(a); all.push(a); return a; };
  for (const [k, p, n0, act, days] of WHO[id] || []) {
    const n = Math.max(1, Math.round(n0 * (act === 'stand' || act === 'sit' || act === 'stall' ? 1 : lerp(0.6, 1, ctx.dens)))), S = size * (0.94 + r() * 0.1);
    for (let i = 0; i < n; i++) {
      const o = { s: S * (0.94 + r() * 0.12), ph: r() * 6.3, days, v: 0.05 + r() * 0.035, p };
      if (p === '#trail') { const T = ctx.rt.trail; o.path = T; o.d = (i + r() * 0.7) / n * T.len; o.off = (r() - 0.5) * 0.09; o.v = 0.06 + r() * 0.03; }
      else if (act === 'isle') { const I = ctx.isles[i % ctx.isles.length], a = i ? r() * 6.3 : PI * 1.05, c = ctx.at(p); o.fix = { x: c.x, z: c.z, y: f.Y(f.level), dx: I[0] + Math.cos(a) * I[2] * 0.28, dz: I[1] + Math.sin(a) * I[2] * 0.28, dy: 0.09, a: r() * 6.3, wob: I[2] * 0.3 }; o.s *= 0.92; }
      else if (act === 'stall') { const c = ctx.at(p); o.fix = { x: c.x, z: c.z, dx: -0.44 + i * 0.23, dz: 0.17 + (i % 2) * 0.14, a: 0, lm: p }; o.s *= 0.86; }
      else if (act === 'beach') { const c = ctx.at(p); let x, z, t = 0; do { const a = r() * 6.3, d = Math.sqrt(r()) * 7; x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d; } while (t++ < 240 && !(f.elev(x, z) - f.level > 3 && f.elev(x, z) - f.level < 8.5 && (f.wet(x + 1, z + 0.7) || f.wet(x + 0.8, z - 0.6) || f.wet(x, z + 1)))); if (t > 239) continue; o.fix = { x, z, a: r() * 6.3, line: 0.5 }; }
      else { const g = ring(p), k2 = (i + 0.5) / n; o.ring = g; o.rho = g.R + 0.07 + r() * 0.27; o.th = act === 'stand' || act === 'sit' ? lerp(PI * 0.24, PI * 0.76, k2) : lerp(g.a0, g.a1, act === 'dance' ? k2 : r()); o.dir = r() < 0.5 ? -1 : 1; o.still = act === 'stand' || act === 'sit'; if (o.still) o.rho = g.R * 0.98 + 0.05; if (act === 'sit') o.sit = 1; if (act === 'dance') { o.dance = 1; o.rho = g.R + 0.12; o.dir = 1; o.v = 0.05; } if (act !== 'dance') o.wait = r() * 4; }
      add(cast(k, i), o);
    }
  }
  /* 旅伴：跟著選到的那一天走 */
  const trio = ['A', 'B', 'C'].map((k, i) => add(k + '|0', { s: size * 1.1, ph: i * 2.1, trio: i, v: 0.05 }));
  /* 羊駝、駱馬 */
  const herd = { S2: [['CHIN', 5], ['MORAY', 4], ['WARMI', 4], ['CUS_SACS', 3]], S3: [['SILL', 6], ['TAQU', 2]] }[id] || [];
  CASTX.llama = [() => llama('#F3E6D0', '#D9C4A4'), () => llama('#B98A62', '#8C6343')];
  for (const [p, n] of herd) for (let i = 0; i < n; i++) { const g = ring(p); add('llama|' + (i % 2), { s: size * 0.95, ph: r() * 6, ring: g, rho: g.R + 0.32 + r() * 0.6, th: lerp(g.a0, g.a1, r()), dir: r() < 0.5 ? -1 : 1, v: 0.02 + r() * 0.015, wait: r() * 9, graze: 1, p }); }

  /* 把同一種外形放進同一個 InstancedMesh */
  const meshes = []; for (const [key, L] of Object.entries(sets)) {
    const [k, v] = key.split('|'), g = (CAST[k] || CASTX[k])[+v](), n = L.length, m = new THREE.InstancedMesh(g, walkMat(), n), A = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('aAct', A);
    L.forEach((o, i) => { A.setXYZ(i, o.ph, 0, 1); }); m.castShadow = true; m.frustumCulled = false; root.add(m); meshes.push({ m, L, A });
  }

  /* ── 交通工具 ── */
  const movers = [], w = (p, o) => movers.push({ path: p, ...o });
  const single = (t) => { const m = t.mesh(); root.add(m); return m; };
  if (id === 'S2') {
    if (ctx.rt.rail) { const cars = [single(loco()), single(wagon()), single(wagon()), single(wagon())]; w(ctx.rt.rail, { cars, gap: 0.42, v: 0.5, stop: 5, lift: 0.045, sz: 0.8 }); }
    for (const [k, c, q] of [['D4', '#F8F2E6', '#D9572E'], ['D5', '#F2C98A', '#FDFBF6'], ['D6', '#A9CDC8', '#FDFBF6'], ['D8', '#F8F2E6', '#1F8A8F']]) if (ctx.rt[k]) w(ctx.rt[k], { cars: [single(bus(c, q))], v: 0.62, stop: 2, lift: 0.03, day: k, sz: 0.78 });
  }
  if (id === 'S3') {
    const t = new Toy(); boat(t, '#D9572E', 1); w(ctx.rt.D14, { cars: [single(t)], v: 0.75, stop: 3, water: 1, day: 'D14', sz: 1.5, loop: 1 }); w(ctx.rt.D15, { cars: [single(bus('#F8F2E6', '#1F8A8F'))], v: 0.8, stop: 2, lift: 0.03, day: 'D15', sz: 1.25 });
    const u = ctx.at('UROS'), n = 4; for (let i = 0; i < n; i++) { const g = new THREE.Group(), b = balsa().mesh(), p = new THREE.InstancedMesh(CAST.T2[0](), walkMat(), 1); p.geometry.setAttribute('aAct', new THREE.InstancedBufferAttribute(new Float32Array([i * 2, 0.75, 0.32]), 3)); p.setMatrixAt(0, new THREE.Matrix4().makeScale(0.62, 0.62, 0.62).setPosition(0, 0.1, -0.12)); const oar = new Toy().cyl(0.01, 0.01, 0.6, { c: '#9A7B4F', p: [0.13, 0.06, 0.02], r: [0.35, 0, 0.2], n: 5 }).mesh(); p.castShadow = true; g.add(b, p, oar); g.scale.setScalar(0.72); root.add(g); movers.push({ orbit: { x: u.x, z: u.z, r: 2.75 + (i % 2) * 0.75, a: i / n * PI * 2, v: (i % 2 ? 1 : -1) * 0.028 }, g, ph: i * 1.7 }); }
  }
  if (id === 'S1') { const c = ctx.at('LIM_BARR'); for (let i = 0; i < 3; i++) { let x = c.x, z = c.z, k = 0; while (!f.wet(x, z) && k++ < 60) { x -= 0.14; z += 0.12; } if (k > 58) break; const g = new THREE.Group(), t = new Toy(); t.cap(0.075, 0.6, { c: ['#F2C14E', '#E9836A', '#FDFBF6'][i], p: [0, 0.02, 0], r: [PI / 2, 0, 0], s: [1, 1, 0.3], n: 10 }); const p = new THREE.InstancedMesh(person({ top: '#2E4A5E', bottom: shorts('#2E4A5E'), skin: SKIN[1 + i % 2], shoe: SKIN[1 + i % 2] }), walkMat(), 1); p.geometry.setAttribute('aAct', new THREE.InstancedBufferAttribute(new Float32Array([i * 2, 0.25, 0.3]), 3)); p.setMatrixAt(0, new THREE.Matrix4().makeRotationY(1.2).scale(V3(size, size * 0.92, size)).setPosition(0, 0.04, 0)); g.add(t.mesh(), p); root.add(g); movers.push({ surf: { x: x - 0.9 - i * 0.6, z: z + 0.7 + i * 0.75 }, g, ph: i * 2.3 }); } }
  if (id === 'S4') { const b = ctx.at('SSA_BARRA'); for (let i = 0; i < 2; i++) { const m = whale().mesh(undefined, false), g = new THREE.Group(), sp = new Toy(); g.add(m); for (let k = 0; k < 7; k++) { const a = k * 0.9; sp.ball(0.035 + (k % 3) * 0.012, { c: '#F4FBFC', p: [Math.cos(a) * 0.05 * (k / 3), 0.2 + k * 0.07, 0.35 + Math.sin(a) * 0.05], n: 7 }); } const s = sp.mesh(mats().ghost, false); g.add(s); g.scale.setScalar(1.25 - i * 0.3); root.add(g); movers.push({ whale: { x: b.x - 5.5 - i * 4.2, z: b.z + 3.5 + i * 2.6 }, g, m, s, ph: i * 6.5 }); } }
  /* 足球賽：只有比賽日看得到 */
  let match = null; const pitch = { S4: ['SSA_FONT', 0.68, 0.4, 'D17'], S5: ['RIO_MARA', 0.9, -0.25, 'D20'] }[id];
  if (pitch) { const c = ctx.at(pitch[0]), a = person({ top: '#F4F1E8', sleeve: 0, bottom: shorts('#3E6FB5'), skin: SKIN[1] }), b = person({ top: '#D9704F', sleeve: 0, bottom: shorts('#F4F1E8'), skin: SKIN[2] }); match = { c, R: pitch[1], ry: pitch[2], day: pitch[3], m: [a, b].map((g) => { const m = new THREE.InstancedMesh(g, walkMat(), 11); g.setAttribute('aAct', new THREE.InstancedBufferAttribute(new Float32Array(33).map((_, i) => (i % 3 === 0 ? i : i % 3 === 1 ? 0.9 : 1.2)), 3)); m.frustumCulled = false; root.add(m); return m; }), ball: new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mats().toy) }; const bg = new Toy().ball(0.02, { c: '#FFFFFF', n: 10 }).geo(); match.ball.geometry = bg; root.add(match.ball); }
  /* 6/24 太陽祭：臨時看台 */
  let stand = null; if (id === 'S2') { const t = new Toy(), c = ctx.at('CUS_SACS'); for (let k = 0; k < 4; k++) t.box(0.8, 0.06 + k * 0.055, 0.07, { c: k % 2 ? '#C9B08A' : '#B99D76', p: [0, 0.02, -k * 0.07] }); const q = rng('seat'); for (let k = 0; k < 4; k++) for (let i = 0; i < 13; i++) if (q() < 0.85) t.ball(0.02, { c: ['#D9572E', '#3F78B5', '#E9B44C', '#4E9C5C', '#F4EAD5', '#B65C93'][(q() * 6) | 0], p: [-0.37 + i * 0.062, 0.105 + k * 0.055, -k * 0.07], n: 6 }); stand = t.mesh(); const R = radius(c); stand.position.set(c.x, f.y(c.x, c.z + R + 0.45) + 0.02, c.z + R + 0.45); stand.rotation.y = PI; root.add(stand); stand.visible = false; }

  /* ── 每一格 ── */
  const M = new THREE.Matrix4(), Qn = new THREE.Quaternion(), E = new THREE.Euler(), P = V3(), Sc = V3(), q = {}, qa = {}, qb = {}; let day = null, SC = 1;
  const home = window.TRIP.days.find((d) => d.scene === id);
  const lmS = (p) => { const m = ctx.marksRef && ctx.marksRef[p]; return m && !m.fix ? m.k * (m.max ? Math.min(SC, m.max) : SC) : 1; };
  function place(o, i, dt, T) {
    const s = o.s * clamp(Math.pow(SC, 0.8), 1, 2.4); let x, z, y, a = 0, go = 0;
    if (o.trio !== undefined) {                        // 甲、乙、丙
      const d = day || home, on = o.trio < 2 || d.date <= '2027-07-02' ? 1 : 0; if (!on) return 0;
      if (['D8', 'D9', 'D10'].includes(d.id)) { const t = ctx.rt.trail, k = { D8: 0.03, D9: 0.34, D10: 0.72 }[d.id]; const u = (k * t.len + ((T * 0.05) % (t.len * 0.12)) + (1 - o.trio) * 0.16 * Math.sqrt(SC)); t.at(u, q); x = q.x; z = q.z; a = q.a; go = 1; y = f.y(x, z) + 0.03; }
      else { const p = d.focus && ctx.has(d.focus) ? d.focus : home.focus, g = ring(p), k = lmS(p), th = clamp(PI * 0.5 + (o.trio - 1) * 0.2 / Math.max(0.6, g.R), g.a0 - 6.3, g.a1 + 6.3), rr = (g.R * 1.0 + 0.2) * k; x = g.c.x + Math.cos(th) * rr; z = g.c.z + Math.sin(th) * rr; if (isWet(x, z)) { const t2 = lerp(g.a0, g.a1, 0.4 + o.trio * 0.1); x = g.c.x + Math.cos(t2) * rr; z = g.c.z + Math.sin(t2) * rr; } if (p === 'UROS') y = f.Y(f.level) + 0.09; else y = f.y(x, z); a = (o.trio - 1) * 0.5 + Math.sin(T * 0.4 + o.trio) * 0.3; go = 0.12; }
    } else if (o.path) { o.d = (o.d + o.v * dt) % o.path.len; o.path.at(o.d, q); x = q.x + Math.cos(q.a) * o.off; z = q.z - Math.sin(q.a) * o.off; y = f.y(x, z) + 0.02; a = q.a; go = 1; }
    else if (o.fix) { const u = o.fix, k = u.dx !== undefined ? lmS(u.lm || 'UROS') : 1; const t = T * 0.12 + o.ph, l = u.line || 0; x = u.x + (u.dx || 0) * k + Math.sin(t) * l * 0.6 + Math.sin(t * 1.3) * (u.wob || 0) * k; z = u.z + (u.dz || 0) * k + Math.cos(t) * l * 0.4 + Math.cos(t * 1.1) * (u.wob || 0) * k * 0.6; y = u.y !== undefined ? u.y + u.dy * k : f.y(x, z); const vx = Math.cos(t) * (l + (u.wob || 0)), vz = -Math.sin(t) * (l + (u.wob || 0)); a = l || u.wob ? Math.atan2(vx, vz) : u.a; go = l || u.wob ? 0.55 : 0; }
    else {
      const g = o.ring, k = lmS(o.p); if (!o.still) { if (o.wait > 0) { o.wait -= dt; } else { o.th += o.dir * o.v * dt / Math.max(0.4, o.rho); go = 1; if (o.th > g.a1) { o.th = g.a1; o.dir = -1; } if (o.th < g.a0) { o.th = g.a0; o.dir = 1; } if (r() < dt * (o.graze ? 0.35 : 0.12)) o.wait = (o.graze ? 5 : 1.5) + r() * 4; if (r() < dt * 0.04) o.dir *= -1; } }
      const rr = o.rho * k; x = g.c.x + Math.cos(o.th) * rr; z = g.c.z + Math.sin(o.th) * rr; y = f.y(x, z) + 0.01; a = o.still ? PI / 2 - o.th : go || o.la === undefined ? -o.th + (o.dir > 0 ? PI : 0) : o.la; o.la = a; if (o.sit) y -= s * 0.17; if (o.dance) { a += Math.sin(T * 2 + o.ph) * 0.4; y += Math.abs(Math.sin(T * 3.2 + o.ph)) * 0.03; go = 0.8; }
    }
    P.set(x, y, z); Qn.setFromEuler(E.set(0, a, 0)); Sc.set(s, s, s); M.compose(P, Qn, Sc); o.go = lerp(o.go || 0, go, clamp(dt * 6 + 0.02)); return 1;
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), up = V3(0, 1, 0);
  function drive(o, T, dt) {
    const L = o.path.len; o.s = o.s === undefined ? 0 : o.s; o.dir = o.dir || 1; o.hold = o.hold || 0; if (o.hold > 0) o.hold -= dt; else { o.s += o.dir * o.v * dt; if (o.s > L) { if (o.loop) o.s = 0; else { o.s = L; o.dir = -1; } o.hold = o.stop; } if (o.s < 0) { o.s = 0; o.dir = 1; o.hold = o.stop; } }
    const k = clamp(Math.pow(SC, 0.8), 1, 2.2) * (o.sz || 1); o.cars.forEach((c, i) => {
      const d = clamp(o.s - (i - (o.cars.length - 1) / 2) * (o.gap || 0) * k * (o.cars.length > 1 ? 1 : 0), 0, L); o.path.at(d, q); o.path.at(d - 0.18, qa); o.path.at(d + 0.18, qb); const wl = f.level > -1e8 ? f.Y(f.level) : -1e9, ya = Math.max(f.y(qa.x, qa.z), wl), yb = Math.max(f.y(qb.x, qb.z), wl), y = o.water ? wl + 0.02 + Math.sin(T * 1.6) * 0.012 : (ya + yb) / 2 + (o.lift || 0);
      const off = o.water || o.cars.length > 1 ? 0 : 0.05 * k * o.dir; c.position.set(q.x + Math.cos(q.a) * off * -1, y, q.z + Math.sin(q.a) * off); c.rotation.set(o.water ? Math.sin(T * 1.3) * 0.03 : -Math.atan2(yb - ya, 0.36) * (o.dir > 0 ? 1 : -1), q.a + (o.dir < 0 ? PI : 0), o.water ? Math.sin(T * 1.1) * 0.05 : 0, 'YXZ'); c.scale.setScalar(k);
    });
  }
  function tick(T, dt, dist, S) {
    SC = S; const show = dist < 72; root.visible = show; if (!show) return;
    for (const { m, L, A } of meshes) { L.forEach((o, i) => { const vis = !o.days || (day && o.days.includes(day.id)); if (vis && place(o, i, dt, T)) { m.setMatrixAt(i, M); A.setY(i, o.go); } else m.setMatrixAt(i, ZERO); }); m.instanceMatrix.needsUpdate = true; A.needsUpdate = true; }
    for (const o of movers) {
      if (o.path) { const v = !o.day || !day || day.id === o.day; o.cars.forEach((c) => { c.visible = v; }); if (v) drive(o, T, dt); }
      else if (o.orbit) { const u = o.orbit, k = Math.min(S, 1.7), a = u.a + T * u.v; o.g.position.set(u.x + Math.cos(a) * u.r * k, f.Y(f.level) + 0.0 + Math.sin(T * 1.2 + o.ph) * 0.012, u.z + Math.sin(a) * u.r * 0.82 * k); o.g.rotation.set(Math.sin(T + o.ph) * 0.03, -a + (u.v > 0 ? PI : 0) , Math.sin(T * 1.3 + o.ph) * 0.04); o.g.scale.setScalar(0.72 * k); }
      else if (o.surf) { const u = o.surf, t = (T * 0.09 + o.ph) % 1; o.g.position.set(u.x + t * 0.9, f.Y(f.level) + 0.05 + Math.sin(t * PI) * 0.05, u.z - t * 0.55); o.g.rotation.set(0, 2.1 + Math.sin(T * 0.9 + o.ph) * 0.35, Math.sin(T * 1.4 + o.ph) * 0.14); o.g.scale.setScalar(clamp(Math.sqrt(S), 1, 1.8)); }
      else if (o.whale) { const u = o.whale, C = 13, t = ((T + o.ph) % C) / C, k = clamp(Math.sqrt(S), 1, 2), e = t < 0.34 ? Math.sin(t / 0.34 * PI) : 0; o.g.position.set(u.x + t * 1.6, f.Y(f.level) - 0.62 * k + e * 0.62 * k, u.z - t * 0.5); o.m.rotation.set(t < 0.34 ? lerp(-0.7, 0.75, t / 0.34) : 0.75, 1.87, 0); o.m.visible = t < 0.36; o.s.visible = t > 0.1 && t < 0.27; o.s.position.y = 0.05; o.s.scale.set(1, clamp((t - 0.1) / 0.08), 1); o.g.scale.setScalar((1.25) * k); }
    }
    if (stand) stand.visible = !!day && day.id === 'D7';
    if (match) { const on = !!day && day.id === match.day, k = lmS(pitch[0]); match.ball.visible = on; match.m.forEach((m, j) => { m.visible = on; if (!on) return; for (let i = 0; i < 11; i++) { const h = i * 1.7 + j * 2.9, bx = (((i % 4) - 1.5) * 0.24 + (j ? 0.1 : -0.1)) * match.R, bz = ((i % 3) - 1) * 0.22 * match.R, x0 = bx + Math.sin(T * 0.7 + h) * 0.09 * match.R, z0 = bz + Math.cos(T * 0.55 + h * 1.3) * 0.08 * match.R, c = Math.cos(match.ry), s = Math.sin(match.ry); P.set(match.c.x + (x0 * c + z0 * s) * k, f.y(match.c.x, match.c.z) + 0.095 * k, match.c.z + (-x0 * s + z0 * c) * k); Qn.setFromAxisAngle(up, T * 0.5 + h); Sc.setScalar(0.115 * k); m.setMatrixAt(i, M.compose(P, Qn, Sc)); } m.instanceMatrix.needsUpdate = true; }); if (on) { const x0 = Math.sin(T * 0.83) * 0.4 * match.R, z0 = Math.sin(T * 1.13 + 1) * 0.26 * match.R, c = Math.cos(match.ry), s = Math.sin(match.ry); match.ball.position.set(match.c.x + (x0 * c + z0 * s) * k, f.y(match.c.x, match.c.z) + (0.11 + Math.abs(Math.sin(T * 2.4)) * 0.06) * k, match.c.z + (-x0 * s + z0 * c) * k); match.ball.scale.setScalar(k * 0.8); } }
  }
  return { tick, setDay: (d) => { day = d && d.scene === id ? d : null; }, root };
}
const CASTX = {};
