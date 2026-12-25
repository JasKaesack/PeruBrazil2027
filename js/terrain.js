/* 地形：先用內容檔的海拔錨點做「示意地形」，再換成 AWS Terrain Tiles 的真實高度。
 * 兩種地形共用同一個格網、同一套上色，所以地點的水平位置永遠一樣。 */
import * as THREE from 'three';
import { U, patch, Path, GLSL_MIST, GLSL_NOISE, clamp, lerp, smooth, rng, V3 } from './kit.js';

export const TILE_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

/* ───────── 投影：以場景中心為原點，x 向東、z 向南；水平方向不拉伸 ───────── */
export class Proj {
  constructor(sc) {
    this.lat0 = (sc.lat[0] + sc.lat[1]) / 2; this.lon0 = (sc.lon[0] + sc.lon[1]) / 2;
    this.kx = Math.cos(this.lat0 * Math.PI / 180) * 111320; this.kz = 110574;
    const w = (sc.lon[1] - sc.lon[0]) * this.kx, d = (sc.lat[1] - sc.lat[0]) * this.kz;
    this.k = 100 / Math.max(w, d);                     // 1 公尺 = k 單位；長邊固定 100 單位
    this.hw = w * this.k / 2; this.hd = d * this.k / 2;
    this.exag = sc.exag;
    this.yk = this.k * sc.exag;
  }
  xz(lon, lat) { return [(lon - this.lon0) * this.kx * this.k, -(lat - this.lat0) * this.kz * this.k]; }
  ll(x, z) { return [this.lon0 + x / this.k / this.kx, this.lat0 - z / this.k / this.kz]; }
}

/* ───────── 雜訊 ───────── */
const hsh = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j;
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return lerp(lerp(hsh(i, j), hsh(i + 1, j), f), lerp(hsh(i, j + 1), hsh(i + 1, j + 1), f), g);
}
export const fbm = (x, y, o = 4) => { let a = 0.5, s = 0, t = 0; for (let k = 0; k < o; k++) { s += a * noise(x, y); t += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= 0.5; } return s / t; };
/* 山稜雜訊：陡的地方少疊細節，稜線清楚、谷地乾淨，看起來像被水切過的山 */
export function alps(x, y, oct = 6) {
  let v = 0, a = 1, sx = 0, sy = 0, t = 0, w = 1; const q = 0.35 * fbm(x * 0.7 + 3, y * 0.7 + 8, 2); x += q; y -= q;
  for (let k = 0; k < oct; k++) {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), z = g * g * (3 - 2 * g), du = 6 * f * (1 - f), dz = 6 * g * (1 - g);
    const A = hsh(i, j), B = hsh(i + 1, j), C = hsh(i, j + 1), D = hsh(i + 1, j + 1), e = A - B - C + D;
    const n = (A + (B - A) * u + (C - A) * z + e * u * z) * 2 - 1, gx = 2 * du * (B - A + e * z), gy = 2 * dz * (C - A + e * u), s = n < 0 ? 1 : -1;
    const r = 1 - Math.abs(n); sx += s * gx * a * 0.55; sy += s * gy * a * 0.55;
    v += a * r * r * w / (1 + 0.55 * (sx * sx + sy * sy)); t += a; w = clamp(r * 1.5, 0.25, 1);
    a *= 0.52; const nx = 1.62 * x - 1.21 * y + 4.7, ny = 1.21 * x + 1.62 * y + 1.9; x = nx; y = ny;
  }
  return v / t;
}
const ridge = (x, y, o = 4) => { let a = 0.5, s = 0, t = 0; for (let k = 0; k < o; k++) { const n = 1 - Math.abs(noise(x, y) * 2 - 1); s += a * n * n; t += a; x = x * 2.07 + 5.3; y = y * 2.07 + 31.7; a *= 0.5; } return s / t; };

/* ───────── 高度場 ───────── */
export class Field {
  constructor(sc, n, focus = []) {
    this.sc = sc; this.pr = new Proj(sc);
    this.E = 1.36;                                     // 比場景範圍多做 36%，邊緣用來淡出
    const W = this.pr.hw * this.E, D = this.pr.hd * this.E, L = Math.max(W, D);
    this.nx = Math.max(48, Math.round(n * W / L)); this.nz = Math.max(48, Math.round(n * D / L));
    this.xs = Field.axis(-W, W, this.nx, focus.map((f) => [f.x, f.rx, f.k]));
    this.zs = Field.axis(-D, D, this.nz, focus.map((f) => [f.z, f.rz, f.k]));
    this.W = W; this.D = D;
    this.h = new Float32Array(this.nx * this.nz);      // 公尺
    this.base = 0;                                     // 對應到 y=0 的海拔
    this.level = -1e9;                                 // 主要水面的海拔（沒有就是 -1e9）
    this.lx = Field.lut(this.xs); this.lz = Field.lut(this.zs);
    this.real = false;
  }
  /* 疏密不等的座標軸：重點區域切得比較細，仍是同一張網，沒有接縫 */
  static axis(a, b, n, foc) {
    const M = 600, c = [0];
    for (let i = 0; i < M; i++) { const x = lerp(a, b, (i + 0.5) / M); let w = 1; for (const [m, r, k] of foc) w += k * Math.exp(-(((x - m) / r) ** 4)); c.push(c[i] + w); }
    const out = new Float32Array(n); let j = 0;
    for (let i = 0; i < n; i++) { const t = i / (n - 1) * c[M]; while (j < M - 1 && c[j + 1] < t) j++; out[i] = lerp(a, b, (j + (t - c[j]) / (c[j + 1] - c[j])) / M); }
    out[0] = a; out[n - 1] = b;
    return out;
  }
  static lut(ax) { const N = 1024, a = ax[0], b = ax[ax.length - 1], t = new Uint16Array(N); let j = 0; for (let i = 0; i < N; i++) { const v = lerp(a, b, i / N); while (j < ax.length - 2 && ax[j + 1] <= v) j++; t[i] = j; } return t; }
  cell(ax, lut, v) { const n = ax.length, a = ax[0], b = ax[n - 1]; v = clamp(v, a, b); let i = lut[Math.min(1023, Math.floor((v - a) / (b - a) * 1024))]; while (i < n - 2 && ax[i + 1] < v) i++; while (i > 0 && ax[i] > v) i--; return [i, (v - ax[i]) / (ax[i + 1] - ax[i])]; }
  elev(x, z) {
    const [i, f] = this.cell(this.xs, this.lx, x), [j, g] = this.cell(this.zs, this.lz, z), n = this.nx, h = this.h, o = j * n + i;
    return lerp(lerp(h[o], h[o + 1], f), lerp(h[o + n], h[o + n + 1], f), g);
  }
  Y(m) { return (m - this.base) * this.pr.yk; }
  y(x, z) { return this.Y(this.elev(x, z)); }
  wet(x, z, pad = 0) { return this.elev(x, z) < this.level + pad || (!!this.pondAt && this.pondAt(x, z) < 1.06); }
  slope(x, z, e = 0.35) { return Math.hypot(this.y(x + e, z) - this.y(x - e, z), this.y(x, z + e) - this.y(x, z - e)) / (2 * e); }
  each(fn) { for (let j = 0, o = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++, o++) this.h[o] = fn(this.xs[i], this.zs[j], this.h[o], o); }
  /* 把一塊地方整平或調到指定高度 */
  pad(x, z, r, m, soft = 0.6) { this.each((a, b, h) => { const d = Math.hypot(a - x, b - z); return d > r * (1 + soft) ? h : lerp(m, h, smooth(r, r * (1 + soft), d)); }); }
}

/* ───────── 多邊形的簽距離（先在粗格算，再內插；順便把海岸的折角抹圓） ───────── */
export function shoreField(pr, W, D, rings, N = 120) {
  const R = rings.map((r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(pr.xz(r[i], r[i + 1])); return o; });
  const nx = N, nz = Math.max(24, Math.round(N * D / W)), g = new Float32Array(nx * nz);
  for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) {
    const x = lerp(-W, W, i / (nx - 1)), z = lerp(-D, D, j / (nz - 1)); let d = 1e9, ins = false;
    for (const r of R) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const px = r[b][0] - x, pz = r[b][1] - z, qx = r[a][0] - x, qz = r[a][1] - z, dx = qx - px, dz = qz - pz;
      const t = clamp(-(px * dx + pz * dz) / (dx * dx + dz * dz || 1)), ex = px + t * dx, ez = pz + t * dz;
      d = Math.min(d, ex * ex + ez * ez);
      if ((qz > 0) !== (pz > 0) && 0 < (px - qx) * (0 - qz) / (pz - qz) + qx) ins = !ins;
    }
    g[o] = (ins ? 1 : -1) * Math.sqrt(d);
  }
  blur(g, nx, nz, 1, 2);
  return (x, z) => {
    const u = clamp((x + W) / (2 * W)) * (nx - 1), v = clamp((z + D) / (2 * D)) * (nz - 1), i = Math.min(nx - 2, u | 0), j = Math.min(nz - 2, v | 0), f = u - i, k = v - j, o = j * nx + i;
    return lerp(lerp(g[o], g[o + 1], f), lerp(g[o + nx], g[o + nx + 1], f), k);
  };
}
export function blur(a, nx, nz, r, pass = 1) {
  const t = new Float32Array(a.length);
  for (let p = 0; p < pass; p++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const q = i + k; if (q >= 0 && q < nx) { s += a[j * nx + q]; n++; } } t[j * nx + i] = s / n; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const q = j + k; if (q >= 0 && q < nz) { s += t[q * nx + i]; n++; } } a[j * nx + i] = s / n; }
  }
  return a;
}
const segd = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)); return [Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz), t]; };
/* 到折線的距離，以及沿線的值（用來內插河床海拔） */
export function lineField(pts, val) {
  return (x, z) => { let d = 1e9, v = 0; for (let i = 0; i < pts.length - 1; i++) { const [e, t] = segd(x, z, pts[i], pts[i + 1]); if (e < d) { d = e; v = val ? lerp(val[i], val[i + 1], t) : i + t; } } return [d, v]; };
}

/* ───────── 真實地形圖磚 ───────── */
export async function loadTiles(field, zoom, { signal, budget = 14000, max = 42 } = {}) {
  const { pr, W, D } = field;
  const n0 = pr.ll(-W, -D), n1 = pr.ll(W, D);          // 西北、東南
  let z = zoom, a, b;
  const px = (lon, lat, zz) => { const n = 256 * 2 ** zz, s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
  for (;; z--) {
    a = px(n0[0], n0[1], z); b = px(n1[0], n1[1], z);
    if ((Math.floor(b[0] / 256) - Math.floor(a[0] / 256) + 1) * (Math.floor(b[1] / 256) - Math.floor(a[1] / 256) + 1) <= max || z < 6) break;
  }
  const x0 = Math.floor(a[0] / 256), x1 = Math.floor(b[0] / 256), y0 = Math.floor(a[1] / 256), y1 = Math.floor(b[1] / 256);
  const w = (x1 - x0 + 1) * 256, h = (y1 - y0 + 1) * 256, H = new Float32Array(w * h).fill(NaN);
  const jobs = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
  const total = jobs.length; let bad = 0;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const one = ([x, y]) => new Promise((ok) => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
    const to = setTimeout(() => { im.src = ''; bad++; ok(); }, budget);
    im.onload = () => {
      clearTimeout(to);
      try {
        cx.clearRect(0, 0, 256, 256); cx.drawImage(im, 0, 0); const d = cx.getImageData(0, 0, 256, 256).data;
        const ox = (x - x0) * 256, oy = (y - y0) * 256;
        for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const q = (j * 256 + i) * 4; H[(oy + j) * w + ox + i] = d[q] * 256 + d[q + 1] + d[q + 2] / 256 - 32768; }
      } catch (e) { bad = 1e6; }                        // 跨網域不能讀像素
      ok();
    };
    im.onerror = () => { clearTimeout(to); bad++; ok(); };
    im.src = TILE_URL(z, x, y);
  });
  const lane = async () => { while (jobs.length && !(signal && signal.aborted) && bad < Math.max(3, total * 0.2)) await one(jobs.shift()); };
  await Promise.all(Array.from({ length: 6 }, lane));
  if ((signal && signal.aborted) || bad >= Math.max(3, total * 0.2)) return null;
  /* 每個格點取它那一小塊的平均；稜線往最高值靠、谷底往最低值靠，山頭和河谷才不會被抹平 */
  const out = new Float32Array(field.h.length), hi = new Float32Array(field.h.length), lo = new Float32Array(field.h.length);
  const half = (ax, i) => (ax[Math.min(ax.length - 1, i + 1)] - ax[Math.max(0, i - 1)]) / 4;
  for (let j = 0, o = 0; j < field.nz; j++) for (let i = 0; i < field.nx; i++, o++) {
    const x = field.xs[i], zz = field.zs[j], rx = half(field.xs, i), rz = half(field.zs, j);
    const p = px(...pr.ll(x - rx, zz - rz), z), q = px(...pr.ll(x + rx, zz + rz), z);
    const u0 = clamp(Math.round(p[0] - x0 * 256), 0, w - 1), u1 = clamp(Math.round(q[0] - x0 * 256), u0, w - 1), v0 = clamp(Math.round(p[1] - y0 * 256), 0, h - 1), v1 = clamp(Math.round(q[1] - y0 * 256), v0, h - 1);
    let s = 0, n = 0, mx = -1e9, mn = 1e9;
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) { const e = H[v * w + u]; if (e === e) { s += e; n++; if (e > mx) mx = e; if (e < mn) mn = e; } }
    out[o] = n ? s / n : NaN; hi[o] = mx; lo[o] = mn;
  }
  const nb = blur(Float32Array.from(out, (v) => (v === v ? v : 0)), field.nx, field.nz, 2, 1);
  for (let o = 0; o < out.length; o++) if (out[o] > 200) { const w = clamp((out[o] - nb[o]) / 70, -1, 1); out[o] = w > 0 ? lerp(out[o], hi[o], 0.6 * w) : lerp(out[o], lo[o], -0.6 * w); }
  return out;
}

/* 在真實地形上，讓「河流示意折線」貼著谷底走：兩點之間找最省力的路 */
export function valleyPath(field, A, B, { up = 1, N = 150 } = {}) {
  const pad = 6, x0 = Math.min(A[0], B[0]) - pad, x1 = Math.max(A[0], B[0]) + pad, z0 = Math.min(A[1], B[1]) - pad, z1 = Math.max(A[1], B[1]) + pad;
  const st = Math.max(x1 - x0, z1 - z0) / N, nx = Math.ceil((x1 - x0) / st) + 1, nz = Math.ceil((z1 - z0) / st) + 1, E = new Float32Array(nx * nz);
  let lo = 1e9; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const e = field.elev(x0 + i * st, z0 + j * st); E[j * nx + i] = e; if (e < lo) lo = e; }
  const G = new Float64Array(nx * nz).fill(1e12), F = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz), heap = [];
  const push = (c, i) => { let k = heap.push([c, i]) - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return r; };
  const id = (p) => clamp(Math.round((p[1] - z0) / st), 0, nz - 1) * nx + clamp(Math.round((p[0] - x0) / st), 0, nx - 1);
  const s = id(A), t = id(B); G[s] = 0; push(0, s);
  while (heap.length) {
    const [c, i] = pop(); if (i === t) break; if (done[i]) continue; done[i] = 1;
    const X = i % nx, Z = (i / nx) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue; const a = X + dx, b = Z + dz; if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const j = b * nx + a, L = Math.hypot(dx, dz), cost = c + L * (1 + up * ((E[j] - lo) / 60) + Math.abs(E[j] - E[i]) / 12);
      if (cost < G[j]) { G[j] = cost; F[j] = i; push(cost, j); }
    }
  }
  const out = []; for (let i = t; i !== -1; i = F[i]) out.push([x0 + (i % nx) * st, z0 + ((i / nx) | 0) * st]);
  out.reverse(); if (out.length < 2) return [A, B];
  const thin = [A]; for (let i = 3; i < out.length - 3; i += 4) thin.push([(out[i - 2][0] + out[i][0] + out[i + 2][0]) / 3, (out[i - 2][1] + out[i][1] + out[i + 2][1]) / 3]);
  thin.push(B); return thin;
}

/* ───────── 地表網格 ───────── */
const TERRAIN_EXTRA = {
  uniforms: { uBlock: { value: 2.2 }, uStreet: { value: new THREE.Color('#EFE7DA') }, uFine: { value: 1 } },
  vHead: 'attribute vec4 aMix; varying vec4 vMix;',
  vBody: 'vMix = aMix;',
  /* vMix：x 城市、y 農地、z 岩石、w 正＝積雪／負＝森林 */
  fHead: /* glsl */`varying vec4 vMix; uniform float uBlock, uFine; uniform vec3 uStreet; vec2 gBump;
    vec2 grd(vec2 p){ float a=vno(p); return vec2(vno(p+vec2(.35,0.))-a, vno(p+vec2(0.,.35))-a)*2.86; }
    /* 樹冠：每格一棵，回傳 (離樹心的向量, 距離) */
    vec4 crown(vec2 p){ vec2 i=floor(p-.5), b=vec2(0.); float m=9., id=0.;
      for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec2 c=i+vec2(float(x),float(y)); float r=h21(c); vec2 q=c+.5+vec2(r-.5,h21(c+7.3)-.5)*.62-p; float d=dot(q,q); if(d<m){m=d;b=q;id=r;} } return vec4(b,sqrt(m),id); }`,
  fColor: /* glsl */`
    { float near = smoothstep(60., 14., vDist), mid = smoothstep(150., 60., vDist);
      float n1 = vno(vW.xz*3.1), n2 = vno(vW.xz*11.0+vW.y*3.);
      gBump = vec2(0.);
      if (uFine > .5) gBump = (grd(vW.xz*1.9+vW.y*1.7)*.55*mid + grd(vW.xz*6.1+vW.y*4.)*.55*near)*(.35+vMix.z*1.1)*(1.-vMix.x)*(1.-.7*vMix.y);
      diffuseColor.rgb *= 1. + (n1-.5)*.16 + (n2-.5)*.14*near;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*(.74+.5*vno(vec2(vW.x*2.3+vW.y*4., vW.z*2.3+vW.y*9.))), vMix.z*.8);
      if (vMix.w > .02) {                       // 積雪：雪線用雜訊咬出邊
        float sn = smoothstep(.42,.58, vMix.w + (n1-.5)*.35 + (n2-.5)*.3);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93,.96,1.)*(.93+.1*n2), sn); gBump *= mix(1.,.45,sn);
      }
      if (vMix.w < -.02) {                      // 森林：一球一球的樹冠
        float k = smoothstep(.30,.60,-vMix.w+(n1-.5)*.5); vec4 c = crown(vW.xz*4.6); if (vDist < 26.) diffuseColor.rgb *= 1.+(vno(vW.xz*34.+vW.y*21.)-.5)*.42*k*smoothstep(26.,9.,vDist); float a = k*smoothstep(1.4,.35,fwidth(vW.x*4.6)+fwidth(vW.z*4.6));
        diffuseColor.rgb *= mix(1., (1.16-.62*c.z*c.z*1.6)*(.86+.3*c.w), a); gBump = mix(gBump, c.xy*1.5, a);
      }
      if (vMix.y > .02) {                       // 農地：一塊塊顏色不同的田
        vec2 g = mat2(.82,-.57,.57,.82)*vW.xz*1.55 + vec2(vno(vW.xz*.45),vno(vW.xz*.45+7.))*1.9; g.x += h21(vec2(floor(g.y),3.))*.8; vec2 id = floor(g), f = fract(g);
        float r = h21(id), a = (1.-smoothstep(.25,.9,max(fwidth(vW.x),fwidth(vW.z))*1.55))*smoothstep(.12,.6,vMix.y+(n1-.5)*.5);
        vec3 crop = r<.34 ? vec3(.33,.43,.15) : r<.62 ? vec3(.62,.50,.22) : r<.84 ? vec3(.22,.34,.12) : vec3(.47,.34,.18);
        float edge = smoothstep(0.,.07,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb, crop*(.82+.3*step(.5,fract(f.x*(4.+3.*r))))*mix(.72,1.,edge), a*.72);
      }
      if (vMix.x > .02) {                       // 城市：街廓
        vec2 g = mat2(.94,-.34,.34,.94)*vW.xz*uBlock; vec2 id = floor(g), f = fract(g);
        float r = h21(id), a = (1.-smoothstep(.3,1.,max(fwidth(g.x),fwidth(g.y))))*vMix.x;
        float st = 1.-smoothstep(.05,.13,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*(.84+.30*r), a);
        diffuseColor.rgb = mix(diffuseColor.rgb, uStreet, st*a*.4);
      }
    }`,
  fNormal: 'normal = normalize(normal - (viewMatrix*vec4(gBump.x,0.,gBump.y,0.)).xyz);',
  fEmissive: /* glsl */`
    if (vMix.x > .02 && uNight > .01) {
      vec2 g = mat2(.94,-.34,.34,.94)*vW.xz*uBlock; vec2 id = floor(g), f = fract(g)-.5;
      float w = max(fwidth(g.x),fwidth(g.y)), r = h21(id+3.7), a = 1.-smoothstep(.5,1.6,w);
      float dots = 0.; for (int k=0;k<3;k++){ float q=float(k); vec2 o = vec2(h21(id+q*7.1),h21(id+q*3.3+11.))-.5; dots += exp(-dot(f-o*.8,f-o*.8)*90.)*step(.25,h21(id+q)); }
      float st = 1.-smoothstep(.02,.10,min(.5-abs(f.x),.5-abs(f.y)));
      totalEmissiveRadiance += uGlowCol*uNight*vMix.x*mix((.16+.5*r*r)*(.55+.9*vno(vW.xz*1.3)), dots*(1.1+.026*max(0.,vDist-20.)) + st*.16 + .02, a);
    }`,
};
export const setFine = (v) => { TERRAIN_EXTRA.uniforms.uFine.value = v ? 1 : 0; };
let TMAT = null;
export function terrainMaterial() {
  if (!TMAT) TMAT = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { glow: false, extra: TERRAIN_EXTRA, key: 'terrain' });
  return TMAT;
}

/* paint(e 海拔, s 坡度, x, z, n 雜訊, o 索引) → {c 線性色, u 城市, f 農地, r 岩石, w 雪(+)／森林(−)} */
export function buildTerrain(field, paint, block = 2.2) {
  const { nx, nz, xs, zs, h, pr } = field, N = nx * nz;
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), mix = new Float32Array(N * 4);
  const soft = blur(Float32Array.from(h), nx, nz, 3, 2);
  TERRAIN_EXTRA.uniforms.uBlock.value = block;
  for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) {
    const x = xs[i], z = zs[j], i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
    const dx = (h[j * nx + i1] - h[j * nx + i0]) / (xs[i1] - xs[i0]), dz = (h[j1 * nx + i] - h[j0 * nx + i]) / (zs[j1] - zs[j0]);
    const gx = dx * pr.yk, gz = dz * pr.yk, L = 1 / Math.hypot(gx, 1, gz);
    pos[o * 3] = x; pos[o * 3 + 1] = field.Y(h[o]); pos[o * 3 + 2] = z;
    nor[o * 3] = -gx * L; nor[o * 3 + 1] = L; nor[o * 3 + 2] = -gz * L;
    const slope = Math.hypot(dx, dz) * pr.k;           // 真實坡度（不含誇大）
    const p = paint(h[o], slope, x, z, fbm(x * 0.55 + 40, z * 0.55 + 40, 3), o);
    const ao = clamp(1 - (soft[o] - h[o]) * pr.yk * 0.9, 0.58, 1.2);
    col[o * 3] = p.c.r * ao; col[o * 3 + 1] = p.c.g * ao; col[o * 3 + 2] = p.c.b * ao;
    mix[o * 4] = p.u || 0; mix[o * 4 + 1] = p.f || 0; mix[o * 4 + 2] = p.r || 0; mix[o * 4 + 3] = p.w || 0;
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let q = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if (Math.abs(h[a] - h[d]) < Math.abs(h[b] - h[c])) { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; }
    else { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(mix, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.Mesh(g, terrainMaterial());
  m.receiveShadow = true; m.castShadow = field.sc.id === 'S2' || field.sc.id === 'S5'; m.frustumCulled = false; m.name = 'terrain';
  return m;
}

/* ───────── 水面 ───────── */
export const WU = {
  uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() }, uGlint: { value: new THREE.Color() },
  uSunDir: { value: V3(0, 1, 0) }, uCalm: { value: 1 },
};
const waterMat = () => {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, ...WU, uTint: { value: 1 } },
    vertexShader: /* glsl */`attribute float aShore; varying vec3 vW; varying float vS, vDist;
      void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; vS=aShore; vec4 v=viewMatrix*w; vDist=length(v.xyz); gl_Position=projectionMatrix*v; }`,
    fragmentShader: /* glsl */`uniform vec3 uDeep,uShallow,uGlint,uSunDir; uniform float uTime,uNight,uCalm,uTint; varying vec3 vW; varying float vS, vDist;
      ${GLSL_NOISE}${GLSL_MIST}
      void main(){
        float far = 1.-smoothstep(25.,90.,vDist);
        vec2 p = vW.xz; float t = uTime;
        vec2 g = vec2(0.); float a = .55;
        for(int i=0;i<4;i++){ float fi=float(i); float an = fi*1.9+.6; vec2 d=vec2(cos(an),sin(an)); float k = 1.1*pow(1.75,fi); float ph=dot(p,d)*k + t*(.55+.28*fi) + vno(p*.35+fi*3.)*4.; g += d*cos(ph)*a*k*.05; a*=.62; }
        g += (vec2(vno(p*5.+t*.35),vno(p*5.+9.-t*.3))-.5)*.16*far;
        vec3 n = normalize(vec3(-g.x*uCalm,1.,-g.y*uCalm));
        vec3 v = normalize(cameraPosition-vW), h = normalize(v+uSunDir);
        float fr = pow(1.-max(dot(n,v),0.),3.5);
        float dp = smoothstep(.05,3.4,vS);
        vec3 c = mix(uShallow,uDeep,dp);
        c = mix(c, mistCol(), fr*.55*uTint);
        c += (n.x*.10+n.z*.06)*mix(vec3(1.),uDeep*1.6,.4);
        c += uGlint*min(pow(max(dot(n,h),0.),150.)*(.12+1.5*smoothstep(.62,.95,vno(p*7.5+vec2(t*.6,-t*.45)))*far),.45);
        float lap = .10*sin(t*.8+p.x*.7+p.y*.5)+.12*(vno(p*1.7+t*.12)-.5);
        float foam = (1.-smoothstep(.0,.17,abs(vS-.20-lap)))*.75 + (1.-smoothstep(0.,.13,vS))*.9;
        foam *= .65+.5*vno(p*6.+t*.2);
        c = mix(c, mix(vec3(1.), mistCol()*1.25, uNight*.75), clamp(foam,0.,1.)*.8);
        float al = mix(.62,.97,smoothstep(0.,1.6,vS));
        al = max(al, clamp(foam,0.,1.)*.85);
        float m = mistAmt(vW,vDist);
        gl_FragColor = vec4(mix(c,mistAt(vW),m), mix(al,1.,m));
      }`,
  });
  m.userData.own = true;
  return m;
};
/* 主水面：跟地形共用格點，浪花線才會剛好貼著海岸 */
export function buildWater(field, level) {
  const { nx, nz, xs, zs, h, pr } = field, N = nx * nz, sh = new Float32Array(N);
  let any = false;
  for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
    const g = Math.hypot((h[j * nx + i1] - h[j * nx + i0]) / (xs[i1] - xs[i0]), (h[j1 * nx + i] - h[j0 * nx + i]) / (zs[j1] - zs[j0]));
    sh[o] = clamp((level - h[o]) / Math.max(g, 6), -2, 12); if (sh[o] > 0) any = true;
  }
  if (!any) return null;
  const idx = []; for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; if (sh[a] > 0 || sh[b] > 0 || sh[c] > 0 || sh[d] > 0) idx.push(a, c, b, b, c, d); }
  const pos = new Float32Array(N * 3), Y = field.Y(level); for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) { pos[o * 3] = xs[i]; pos[o * 3 + 1] = Y; pos[o * 3 + 2] = zs[j]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aShore', new THREE.BufferAttribute(sh, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, waterMat()); m.renderOrder = 2; m.frustumCulled = false; m.name = 'water'; return m;
}
/* 小湖：橢圓水面 */
export function pond(field, x, z, rx, rz, ry, level) {
  const n = 40, R = 6, pos = [0, 0, 0], sh = [3], idx = [];
  for (let k = 1; k <= R; k++) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, f = k / R; pos.push(Math.cos(a) * rx * f, 0, Math.sin(a) * rz * f); sh.push((1 - f) * Math.min(rx, rz)); }
  for (let i = 0; i < n; i++) idx.push(0, 1 + (i + 1) % n, 1 + i);
  for (let k = 0; k < R - 1; k++) for (let i = 0; i < n; i++) { const a = 1 + k * n + i, b = 1 + k * n + (i + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aShore', new THREE.Float32BufferAttribute(sh, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, waterMat()); m.position.set(x, field.Y(level), z); m.rotation.y = ry; m.renderOrder = 2; m.name = 'pond'; return m;
}
/* 河：貼著地面的帶狀水面 */
export function ribbon(field, path, w0, w1, lift = 0.03) {
  const n = path.n + 1, pos = [], sh = [], idx = [], C = 5;
  let py = null;
  for (let i = 0; i < n; i++) {
    const p = path.p[i], q = path.at(i / path.n * path.len), w = lerp(w0, w1, i / n) / 2, nx = Math.cos(q.a), nz = -Math.sin(q.a);
    let y = Math.min(field.y(p.x, p.z), field.y(p.x + nx * w * 0.6, p.z + nz * w * 0.6), field.y(p.x - nx * w * 0.6, p.z - nz * w * 0.6)) + lift;
    y = py === null ? y : lerp(py, y, 0.5); py = y;
    for (let k = 0; k < C; k++) { const s = (k / (C - 1) * 2 - 1); const X = p.x + nx * w * s, Z = p.z + nz * w * s; pos.push(X, Math.max(y, field.y(X, Z) + lift * (1 - Math.abs(s)) - lift * 0.6 * Math.abs(s)), Z); sh.push((1 - Math.abs(s)) * 1.1 + 0.02); }
    if (i) for (let k = 0; k < C - 1; k++) { const a = (i - 1) * C + k, b = a + C; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aShore', new THREE.Float32BufferAttribute(sh, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, waterMat()); m.material.side = THREE.DoubleSide; m.material.uniforms.uTint = { value: 0.5 }; m.renderOrder = 2; m.frustumCulled = false; m.name = 'river'; return m;
}
export { ridge };
