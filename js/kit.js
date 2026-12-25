/* 玩具零件：所有模型都用這裡的圓角零件拼成，再合併成一個幾何體。
 * 每個頂點帶顏色和「夜間發光」量（窗燈、路燈），所以整座城鎮可以共用一個材質。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/* 可重現的亂數：同一個種子每次都長出同一座城鎮 */
export function rng(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (Math.imul(s, 31) + ch.charCodeAt(0)) | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ───────── 全場共用的 uniform：換光線、時間、霧都只改這裡 ───────── */
export const U = {
  uTime: { value: 0 },
  uNight: { value: 0 },                                // 0 白天 … 1 夜晚
  uMistA: { value: new THREE.Color() },                // 畫面下緣的霧色（直接用螢幕色，不經色調映射）
  uMistB: { value: new THREE.Color() },                // 畫面上緣的霧色
  uRes: { value: new THREE.Vector2(1, 1) },
  uEdge: { value: new THREE.Vector4(0, 0, 50, 50) },   // 場景中心 x,z 與半寬、半深
  uFade: { value: new THREE.Vector2(1.05, 1.34) },     // 從哪裡開始淡出到哪裡完全消失（以半寬為 1）
  uHaze: { value: 0.0016 },
  uGlowCol: { value: new THREE.Color('#FFC46B') },
};

export const GLSL_NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vno(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
`;
export const GLSL_MIST = /* glsl */`
uniform vec3 uMistA, uMistB; uniform vec2 uRes, uFade; uniform vec4 uEdge; uniform float uHaze;
vec3 mistCol(){ return mix(uMistA, uMistB, smoothstep(0.1, 0.95, gl_FragCoord.y/uRes.y)); }
float mistAmt(vec3 w, float d){
  vec2 q = abs(w.xz-uEdge.xy)/uEdge.zw; q*=q; q*=q;
  float e = sqrt(sqrt(q.x+q.y));
  return max(smoothstep(uFade.x, uFade.y, e), 1.-exp(-d*d*uHaze*uHaze));
}
/* 雲海：地形邊緣與背景用同一個圖樣，所以看不出接縫 */
vec3 mistAt(vec3 w){
  vec2 p = w.xz*.045; float n = vno(p+uTime*.012)*.6 + vno(p*2.3-uTime*.017)*.4;
  return mistCol()*(1.+(n-.5)*.13*(1.-.55*uNight));
}
`;

/* 把「晨霧淡出＋夜間發光＋（可選）隨風搖」裝進 three.js 的內建材質 */
export function patch(mat, { glow = true, wind = 0, extra = null, key = '' } = {}) {
  mat.fog = false;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, extra && extra.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; varying float vDist; uniform float uTime;
        ${glow ? 'attribute float aGlow; varying float vGlow;' : ''}
        ${extra && extra.vHead || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${extra && extra.vBody || ''}
        ${wind ? `#ifdef USE_INSTANCING
          float wph = instanceMatrix[3][0]*.7 + instanceMatrix[3][2]*.9;
          transformed.x += sin(uTime*1.3 + wph)*${wind.toFixed(3)}*position.y;
          transformed.z += cos(uTime*1.1 + wph)*${(wind * 0.7).toFixed(3)}*position.y;
        #endif` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wP = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wP = instanceMatrix * wP;
        #endif
        wP = modelMatrix * wP; vW = wP.xyz; vDist = length(mvPosition.xyz);
        ${glow ? 'vGlow = aGlow;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; varying float vDist; uniform float uTime, uNight; uniform vec3 uGlowCol;
        ${glow ? 'varying float vGlow;' : ''}
        ${GLSL_NOISE}${GLSL_MIST}
        ${extra && extra.fHead || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${extra && extra.fColor || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${extra && extra.fNormal || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${glow ? 'totalEmissiveRadiance += uGlowCol * vGlow * (uNight*1.7);' : ''}
        ${extra && extra.fEmissive || ''}`)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb = mix(gl_FragColor.rgb, mistAt(vW), mistAmt(vW, vDist));`);
  };
  mat.customProgramCacheKey = () => 'toy' + (glow ? 1 : 0) + wind + key;
  return mat;
}

let MAT = null;
export function mats() {
  if (!MAT) {
    MAT = {
      toy: patch(new THREE.MeshLambertMaterial({ vertexColors: true })),
      leaf: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { wind: 0.05, key: 'leaf' }),
      ghost: patch(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }), { key: 'ghost' }),
    };
  }
  return MAT;
}

/* ───────── 基本形 ───────── */
export const K = { seg: 1, bevel: true };              // 畫質：seg 影響圓形的分段數
const S = (n) => Math.max(5, Math.round(n * K.seg));

/* 圓角方塊：六個面往內縮，稜線與角用一片帶狀面接起來；頂點只有 24 個，
 * 法線在兩個面之間內插，所以看起來是圓邊而不是切角。底面在 y=0。 */
export function roundBox(w, h, d, r = 0.12) {
  const H = [w / 2, h / 2, d / 2], m = Math.min(w, h, d) / 2;
  r = K.bevel ? Math.min(r * Math.min(w, d, h * 1.6), m * 0.9) : 0;
  const pos = [], nor = [], idx = [];
  const id = (ax, s, a, b) => ax * 8 + (s > 0 ? 4 : 0) + (a > 0 ? 2 : 0) + (b > 0 ? 1 : 0);
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, p = [0, 0, 0], n = [0, 0, 0];
    p[ax] = s * H[ax]; p[u] = a * (H[u] - r); p[v] = b * (H[v] - r); n[ax] = s;
    pos.push(p[0], p[1] + H[1], p[2]); nor.push(...n);
  }
  const tri = (a, b, c) => {                           // 依「朝外」決定繞向
    const P = (i) => [pos[i * 3], pos[i * 3 + 1] - H[1], pos[i * 3 + 2]], A = P(a), B = P(b), C = P(c);
    const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const o = n[0] * (A[0] + B[0] + C[0]) + n[1] * (A[1] + B[1] + C[1]) + n[2] * (A[2] + B[2] + C[2]);
    if (o >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) quad(id(ax, s, -1, -1), id(ax, s, 1, -1), id(ax, s, 1, 1), id(ax, s, -1, 1));
  if (r > 0) {
    for (let ax = 0; ax < 3; ax++) {                   // 沿著 ax 的四條稜
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      for (const su of [-1, 1]) for (const sv of [-1, 1]) {
        // 面 u 的兩軸是 (v, ax)；面 v 的兩軸是 (ax, u)
        quad(id(u, su, sv, -1), id(u, su, sv, 1), id(v, sv, 1, su), id(v, sv, -1, su));
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(id(0, x, y, z), id(1, y, z, x), id(2, z, x, y));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/* 斜屋頂（屋脊沿 z），邊緣稍微外挑；底面在 y=0 */
export function gable(w, h, d) {
  const x = w / 2, z = d / 2, t = h * 0.16, L = Math.hypot(x, h), nx = h / L, ny = x / L;
  const pos = [], nor = [], idx = [];
  const q = (P, N) => { const o = pos.length / 3; P.forEach((p, i) => { pos.push(...p); nor.push(...(N[i] || N[0])); }); idx.push(o, o + 1, o + 2); if (P.length > 3) idx.push(o, o + 2, o + 3); };
  const up = [0, 1, 0], R = [nx, ny, 0], Lf = [-nx, ny, 0], sR = [nx * 0.8, ny, 0], sL = [-nx * 0.8, ny, 0];
  q([[x, 0, z], [x, 0, -z], [0, h, -z], [0, h, z]], [R, R, up, up]);
  q([[-x, 0, -z], [-x, 0, z], [0, h, z], [0, h, -z]], [Lf, Lf, up, up]);
  q([[-x, 0, z], [x, 0, z], [0, h, z]], [[0, 0, 1]]);
  q([[x, 0, -z], [-x, 0, -z], [0, h, -z]], [[0, 0, -1]]);
  q([[x, 0, -z], [x, 0, z], [x * 0.94, -t, z], [x * 0.94, -t, -z]], [sR]);
  q([[-x, 0, z], [-x, 0, -z], [-x * 0.94, -t, -z], [-x * 0.94, -t, z]], [sL]);
  q([[-x, -t * 0.4, z], [-x, -t * 0.4, -z], [x, -t * 0.4, -z], [x, -t * 0.4, z]], [[0, -1, 0]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), EU = new THREE.Euler();
/* 零件組合器：t.box(寬,高,深,{c:顏色,p:位置,r:旋轉,g:發光}) … t.geo() */
export class Toy {
  constructor(limbs = false) { this.parts = []; this.base = null; this.limbs = limbs; }
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) { this.base = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V3(s, s, s)); return this; }
  home() { this.base = null; return this; }
  add(g, { c = '#fff', p = [0, 0, 0], r = [0, 0, 0], s = 1, g: gl = 0, limb = 0, tint = null } = {}) {
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const sc = Array.isArray(s) ? V3(...s) : V3(s, s, s);
    g.applyMatrix4(M4.compose(V3(...p), QT.setFromEuler(EU.set(r[0], r[1], r[2])), sc));
    if (this.base) g.applyMatrix4(this.base);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), glow = new Float32Array(n).fill(gl);
    const C = new THREE.Color(c), D = tint ? new THREE.Color(tint) : null;
    if (D) g.computeBoundingBox();
    for (let i = 0; i < n; i++) {
      let R = C.r, G = C.g, B = C.b;
      if (D) { const y0 = g.boundingBox.min.y, k = clamp((g.attributes.position.getY(i) - y0) / (g.boundingBox.max.y - y0 || 1)); R = lerp(D.r, R, k); G = lerp(D.g, G, k); B = lerp(D.b, B, k); }
      col[i * 3] = R; col[i * 3 + 1] = G; col[i * 3 + 2] = B;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    if (this.limbs) g.setAttribute('aLimb', new THREE.BufferAttribute(new Float32Array(n).fill(limb), 1));
    this.parts.push(g);
    return this;
  }
  box(w, h, d, o = {}) { return this.add(roundBox(w, h, d, o.b ?? 0.12), o); }
  gable(w, h, d, o = {}) { return this.add(gable(w, h, d), o); }
  cyl(r0, r1, h, o = {}) { return this.add(new THREE.CylinderGeometry(r1, r0, h, S(o.n ?? 16), 1, !!o.open).translate(0, h / 2, 0), o); }   // r0 底、r1 頂
  cone(r, h, o = {}) { return this.add(new THREE.ConeGeometry(r, h, S(o.n ?? 16), 3).translate(0, h / 2, 0), o); }
  ball(r, o = {}) { return this.add(new THREE.SphereGeometry(r, S(o.n ?? 14), S((o.n ?? 14) * 0.7)), o); }
  dome(r, o = {}) { return this.add(new THREE.SphereGeometry(r, S(o.n ?? 16), S(7), 0, Math.PI * 2, 0, Math.PI / 2), o); }
  cap(r, l, o = {}) { return this.add(new THREE.CapsuleGeometry(r, l, 4, S(o.n ?? 9)), o); }                                            // 膠囊，中心在原點
  ring(r, t, o = {}) { return this.add(new THREE.TorusGeometry(r, t, S(7), S(o.n ?? 20), o.arc ?? Math.PI * 2), o); }
  lathe(pts, o = {}) { const q = pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts; return this.add(new THREE.LatheGeometry(q.map((p) => new THREE.Vector2(p[0], p[1])), S(o.n ?? 24)), o); }   // 一律由下往上，正面才會朝外
  tube(pts, r, o = {}) { const c = new THREE.CatmullRomCurve3(pts.map((p) => V3(...p)), !!o.closed); return this.add(new THREE.TubeGeometry(c, o.k ?? pts.length * 5, r, S(o.n ?? 7), !!o.closed), o); }
  plate(shape, h, o = {}) { return this.add(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: !!o.bv, bevelSize: o.bv || 0, bevelThickness: o.bv || 0, bevelSegments: 2, curveSegments: S(18) }).rotateX(-Math.PI / 2), o); }
  /* 一排發光小窗：在面向 +z 的牆上 */
  windows(w, h, z, nx, ny, o = {}) {
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) this.add(new THREE.PlaneGeometry(w / nx * 0.46, h / ny * 0.5), { c: o.c || '#5E5148', g: o.g ?? 1, p: [(i + 0.5) / nx * w - w / 2 + (o.x || 0), (o.y || 0) + (j + 0.55) / ny * h, z], r: [0, 0, 0] });
    return this;
  }
  geo() {
    const g = this.parts.length > 1 ? mergeGeometries(this.parts, false) : this.parts[0];
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
  mesh(mat = mats().toy, shadow = true) { const m = new THREE.Mesh(this.geo(), mat); m.castShadow = shadow; m.receiveShadow = shadow; return m; }
}

/* 大量重複的東西（房屋、樹、虛線） */
export function instances(geo, items, { mat = mats().toy, cast = true, receive = true } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  const o = new THREE.Object3D(), c = new THREE.Color();
  items.forEach((it, i) => {
    o.position.set(it.x, it.y, it.z);
    o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ');
    const s = it.s ?? 1; if (Array.isArray(s)) o.scale.set(...s); else o.scale.setScalar(s);
    o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    if (it.c) m.setColorAt(i, c.set(it.c));
  });
  m.count = items.length;
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.castShadow = cast; m.receiveShadow = receive; m.frustumCulled = false;
  return m;
}

/* 平滑曲線上的等距取樣：路線、河、車船都用它 */
export class Path {
  constructor(pts, closed = false, step = 0.25) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => V3(p[0], 0, p[1])), closed, 'centripetal');
    this.len = c.getLength();
    this.n = Math.max(2, Math.round(this.len / step));
    this.p = c.getSpacedPoints(this.n);
    this.closed = closed;
  }
  /* d：沿路距離 → 位置與方向 */
  at(d, out = {}) {
    let t = d / this.len;
    t = this.closed ? ((t % 1) + 1) % 1 : clamp(t);
    const f = t * this.n, i = Math.min(this.n - 1, Math.floor(f)), k = f - i, a = this.p[i], b = this.p[i + 1];
    out.x = lerp(a.x, b.x, k); out.z = lerp(a.z, b.z, k);
    const p = this.p[Math.max(0, i - 1)], q = this.p[Math.min(this.n, i + 2)];
    out.a = Math.atan2(q.x - p.x, q.z - p.z);          // 朝向：模型以 +z 為前方
    return out;
  }
}

export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) if (m.userData.own) { if (m.map) m.map.dispose(); m.dispose(); }
  });
  root.clear();
}
