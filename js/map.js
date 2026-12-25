/* 3D 地圖入口：init() 建立畫布、鏡頭、光線、標籤，並負責切換場景。
 * 畫面上的按鈕、面板都在 app.js；這裡只管「地圖」。 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { U, K, V3, clamp, lerp, smooth, rng, mats, disposeTree, instances, Toy, GLSL_NOISE, GLSL_MIST } from './kit.js';
import { WU, buildTerrain, buildWater, pond, ribbon, loadTiles, setFine, fbm } from './terrain.js';
import { VIEW, TIER, TIER_DIST, TOWNS, UMAYO_RY, makeField, fallback, applyReal, routes, painter } from './scenes.js';
import { buildLandmarks, buildTowns, buildTrees, buildRoutes } from './landmarks.js';
import { buildLife } from './life.js';
import { buildGlobe } from './globe.js';

const raw = (h) => new THREE.Color().setHex(parseInt(h.slice(1), 16), THREE.LinearSRGBColorSpace);   // 不換算色彩空間（給直接輸出的 shader 用）
const lin = (h) => new THREE.Color(h);

/* ───────── 四種光線 ───────── */
const LIGHT = {
  day:   { a: '#DDEBEC', b: '#86BCE0', sun: '#FFEFD6', si: 3.15, az: 292, el: 44, sky: '#CFE6FF', gnd: '#BFA585', hi: 1.05, fi: 0.62, fc: '#FFF6E8', n: 0,    w: [1, 1, 1] },
  dawn:  { a: '#F8DCC8', b: '#8EA4D6', sun: '#FFC08C', si: 2.9,  az: 66,  el: 17, sky: '#C9D2F4', gnd: '#C99F8C', hi: 1.05, fi: 0.5,  fc: '#FFDCC8', n: 0.22, w: [1.02, 0.9, 0.95] },
  dusk:  { a: '#F1A98C', b: '#5B5C9E', sun: '#FFA670', si: 2.7,  az: 292, el: 14, sky: '#A7A6DC', gnd: '#B4806E', hi: 0.98, fi: 0.46, fc: '#FFC2A0', n: 0.6,  w: [0.98, 0.74, 0.86] },
  night: { a: '#2C4270', b: '#0C1738', sun: '#B2CAFF', si: 1.55, az: 318, el: 50, sky: '#7E97DC', gnd: '#3A4777', hi: 1.08, fi: 0.4,  fc: '#8FA8EA', n: 1,    w: [0.26, 0.36, 0.6] },
};
const WATER = {
  S1: ['#2C7C9C', '#86C9C4', 1], S2: ['#5F9A92', '#A9CDB6', 0.8], S3: ['#1D4C90', '#5AA6C4', 0.7], S4: ['#17849F', '#7FDCC9', 1], S5: ['#1A789B', '#7BD6C6', 1],
};
const BLOCK = { S1: 1.5, S2: 3.6, S3: 2.6, S4: 1.9, S5: 1.5 };   // 街廓密度（每單位幾個街廓）
const FIT = {                                         // 每個場景「全景」要看得到的點
  S1: ['LIM', 'LIM_MIRA', 'LIM_BARR', 'LIM_PLAZA'], S2: ['MAPI', 'PISAC', 'CUS_CATH', 'WARMI', 'PK_CHIC', 'MORAY'], S3: ['PUNO', 'TAQU', 'SILL', 'JUL'],
  S4: ['SSA', 'SSA_PELO', 'SSA_BARRA'], S5: ['GIG', 'RIO_IPAN', 'RIO_SUGA', 'RIO_COPA', 'RIO_CHRI'],
};
const PHN = { dawn: '黎明', day: '白天', dusk: '黃昏', night: '夜晚' };

function lightState(p, id) {
  const L = LIGHT[p], w = WATER[id] || WATER.S1, m = (h) => { const c = raw(h); c.r *= L.w[0]; c.g *= L.w[1]; c.b *= L.w[2]; return c; };
  const az = L.az * Math.PI / 180, el = L.el * Math.PI / 180, s = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  const c = (k) => [k.r, k.g, k.b];
  return [...c(raw(L.a)), ...c(raw(L.b)), ...c(lin(L.sun)), L.si, ...s, ...c(lin(L.sky)), ...c(lin(L.gnd)), L.hi, L.fi, ...c(lin(L.fc)), L.n, ...c(m(w[0])), ...c(m(w[1])), ...c(raw(L.sun)), w[2]];
}

/* ───────── 背景：漸層天空＋雲海＋夜空星星 ───────── */
function backdrop() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { ...U, uInv: { value: new THREE.Matrix4() }, uEye: { value: V3() }, uStars: { value: 1 } },
    vertexShader: 'varying vec2 vP; uniform mat4 uInv; varying vec3 vDir; uniform vec3 uEye; void main(){ vP=position.xy; vec4 f=uInv*vec4(position.xy,1.,1.); vDir=f.xyz/f.w-uEye; gl_Position=vec4(position.xy,1.,1.); }',
    fragmentShader: `uniform float uTime,uNight,uStars; varying vec3 vDir; varying vec2 vP; uniform vec3 uEye;
      ${GLSL_NOISE}${GLSL_MIST}
      void main(){ vec3 d=normalize(vDir); vec3 c=mistCol();
        if(d.y<-.01){ float t=-(uEye.y+1.5)/d.y; vec3 w=uEye+d*t; c=mix(c,mistAt(w),smoothstep(-.01,-.12,d.y)); }
        float st=0.; if(uNight>.05){ float el=asin(clamp(d.y,-1.,1.))*30., row=floor(el); vec2 s=vec2(atan(d.x,d.z)*30.*cos((row+.5)/30.),el); vec2 i=floor(s),f=fract(s)-.5; float r=h21(i); vec2 o=vec2(h21(i+3.1),h21(i+9.7))-.5;
          st=smoothstep(.055+.05*r,.0,length(f-o*.7))*step(.62,r)*(.55+.45*sin(uTime*(1.+2.*r)+r*40.)); st*=smoothstep(-.75,.05,d.y)*uNight*uStars; }
        gl_FragColor=vec4(c+st*vec3(.85,.9,1.),1.); }`,
  }));
  m.frustumCulled = false; m.renderOrder = -100; m.material.userData.own = true; return m;
}

const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const Q = { low: { dpr: 1, grid: 0, shadow: 0, fine: false, dens: 0.42, seg: 0.62 }, mid: { dpr: 1.6, grid: 1, shadow: 1024, fine: true, dens: 0.75, seg: 0.82 }, high: { dpr: 2, grid: 2, shadow: 2048, fine: true, dens: 1, seg: 1 } };

export async function init(o) {
  const T = window.TRIP.map, D = window.TRIP.days, host = o.host, labels = o.labels, reduced = () => o.reduced && o.reduced();
  let q = Q[o.quality] ? o.quality : 'mid', phase = null, manual = o.phase && o.phase !== 'auto' ? o.phase : null;
  const gl = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: 'high-performance', preserveDrawingBuffer: !!o.debug });
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.04; gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  const leads = document.createElement('div'); leads.className = 'leads'; labels.before(leads); const cv = gl.domElement; cv.className = 'map-canvas'; cv.tabIndex = 0; cv.setAttribute('role', 'application'); cv.setAttribute('aria-label', o.aria || '3D 地圖'); host.append(cv);
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); o.onLost && o.onLost(); });

  const world = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 0.4, 900), bg = backdrop();
  const sun = new THREE.DirectionalLight('#fff', 3), hemi = new THREE.HemisphereLight('#fff', '#fff', 1), fill = new THREE.DirectionalLight('#fff', 0.5);
  fill.position.set(34, 46, 78); world.add(bg, sun, sun.target, hemi, fill, fill.target);
  const ctl = new OrbitControls(cam, cv);
  Object.assign(ctl, { enableDamping: true, dampingFactor: 0.085, rotateSpeed: 0.55, zoomSpeed: 0.9, panSpeed: 0.95, screenSpacePanning: false, keyPanSpeed: 24, zoomToCursor: false });
  ctl.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  ctl.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  ctl.listenToKeyEvents(cv);

  let W = 1, H = 1, ins = { top: 0, right: 0, bottom: 0, left: 0 }, off = [0, 0], offTo = [0, 0];
  let cur = null, token = 0, tween = null, paused = false, hidden = false, covered = false, showLabels = true, dirty = 3, raf = 0, last = 0, day = null, L0 = null, L1 = null, lt = 1, tapped = 0;

  /* ── 尺寸與可視範圍 ── */
  function resize() {
    const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    const c = Q[q]; gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, c.dpr)); gl.setSize(W, H, false);
    U.uRes.value.set(W * gl.getPixelRatio(), H * gl.getPixelRatio());
    cam.aspect = W / H; cam.fov = clamp(lerp(47, 34, (W / H - 0.5) / 0.9), 34, 47); cam.updateProjectionMatrix(); setOff(); dirty = 3;
  }
  function setOff() { offTo = [(ins.left - ins.right) / 2, (ins.top - ins.bottom) / 2]; }
  function applyOff(dt) {
    const k = dt === undefined || reduced() ? 1 : 1 - Math.exp(-dt * 5); let ch = false;
    for (let i = 0; i < 2; i++) { const d = offTo[i] - off[i]; if (Math.abs(d) > 0.3) { off[i] += d * k; ch = true; } else off[i] = offTo[i]; }
    cam.setViewOffset(W, H, -off[0], -off[1], W, H); return ch;
  }

  /* ── 光線 ── */
  function phaseNow() { if (manual) return manual; const s = cur ? cur.sun : { lat: -13.5, lon: -72 }; return window.SUN.phase(o.now ? o.now() : Date.now(), s.lat, s.lon); }
  function setLight(p, instant) {
    if (p === phase && !instant) return; phase = p;
    const to = lightState(p, cur ? cur.id : 'S2'); if (instant || reduced() || !L1) { L0 = L1 = to; lt = 1; put(to); } else { L0 = mix(L0, L1, lt); L1 = to; lt = 0; }
    dirty = 3; o.onPhase && o.onPhase(p, PHN[p], !manual);
  }
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  function put(s) {
    U.uMistA.value.setRGB(s[0], s[1], s[2], THREE.LinearSRGBColorSpace); U.uMistB.value.setRGB(s[3], s[4], s[5], THREE.LinearSRGBColorSpace);
    sun.color.setRGB(s[6], s[7], s[8], THREE.LinearSRGBColorSpace); sun.intensity = s[9]; sunDir.set(s[10], s[11], s[12]).normalize();
    hemi.color.setRGB(s[13], s[14], s[15], THREE.LinearSRGBColorSpace); hemi.groundColor.setRGB(s[16], s[17], s[18], THREE.LinearSRGBColorSpace); hemi.intensity = s[19];
    fill.intensity = s[20]; fill.color.setRGB(s[21], s[22], s[23], THREE.LinearSRGBColorSpace); U.uNight.value = s[24];
    WU.uDeep.value.setRGB(s[25], s[26], s[27], THREE.LinearSRGBColorSpace); WU.uShallow.value.setRGB(s[28], s[29], s[30], THREE.LinearSRGBColorSpace);
    WU.uGlint.value.setRGB(s[31], s[32], s[33], THREE.LinearSRGBColorSpace); WU.uCalm.value = s[34]; WU.uSunDir.value.copy(sunDir);
  }
  const sunDir = V3(0, 1, 0), UP = V3(0, 1, 0), UP20 = V3(0, 20, 0);

  /* ── 鏡頭 ── */
  const sph = (d, pitch, az) => { const p = pitch * Math.PI / 180, a = az * Math.PI / 180; return V3(Math.sin(a) * Math.cos(p) * d, Math.sin(p) * d, Math.cos(a) * Math.cos(p) * d); };
  const pose = () => { const v = cam.position.clone().sub(ctl.target), d = v.length(); return { x: ctl.target.x, y: ctl.target.y, z: ctl.target.z, d, p: Math.asin(clamp(v.y / d, -1, 1)) * 180 / Math.PI, a: Math.atan2(v.x, v.z) * 180 / Math.PI }; };
  function setPose(s) { ctl.target.set(s.x, s.y, s.z); cam.position.copy(ctl.target).add(sph(s.d, s.p, s.a)); }
  function fly(to, ms = 1500) {
    const from = pose(); if (to.y === undefined) to.y = cur.f ? cur.f.y(to.x, to.z) + 0.2 : 0;
    let da = ((to.a - from.a + 540) % 360) - 180; const gap = Math.hypot(to.x - from.x, to.z - from.z);
    if (reduced() || ms <= 0) { setPose(to); ctl.update(); tween = null; dirty = 3; return Promise.resolve(); }
    return new Promise((ok) => { tween = { from, to, da, t: 0, ms: clamp(ms + gap * 12, 700, 2600), hump: Math.max(0, gap * 0.55 - Math.max(from.d, to.d) * 0.35), ok }; dirty = 3; });
  }
  function step(dt) {
    if (!tween) return false; tween.t = Math.min(1, tween.t + dt * 1000 / tween.ms); const k = easeIO(tween.t), a = tween.from, b = tween.to;
    setPose({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), d: Math.exp(lerp(Math.log(a.d), Math.log(b.d), k)) + tween.hump * Math.sin(Math.PI * k), p: lerp(a.p, b.p, k), a: a.a + tween.da * k });
    if (tween.t >= 1) { const f = tween.ok; tween = null; f(); } return true;
  }
  ctl.addEventListener('start', () => { if (tween) { const f = tween.ok; tween = null; f(); } o.onTouch && o.onTouch(); });
  ctl.addEventListener('change', () => { dirty = Math.max(dirty, 2); });
  /* 找出剛好讓所有點都落在可視範圍內的距離 */
  function fitDist(pts, pitch, az, cx, cz, m = 34) {
    const w = W - ins.left - ins.right - m * 2, h = H - ins.top - ins.bottom - m * 2, t = Math.tan(cam.fov * Math.PI / 360); let lo = 14, hi = 420;
    const e = new THREE.PerspectiveCamera(cam.fov, cam.aspect, 0.1, 2000), v = V3();
    for (let i = 0; i < 22; i++) {
      const d = (lo + hi) / 2; e.position.copy(sph(d, pitch, az)).add(V3(cx, 0, cz)); e.lookAt(cx, 0, cz); e.updateMatrixWorld(); e.updateProjectionMatrix(); let ok = true;
      for (const p of pts) { v.set(p[0], p[2] || 0, p[1]).project(e); if (Math.abs(v.x) * W / 2 > w / 2 || Math.abs(v.y) * H / 2 > h / 2) { ok = false; break; } }
      if (ok) hi = d; else lo = d;
    }
    return hi;
  }
  const view4 = () => [cam.fov, (W - ins.left - ins.right) / W, W / H, (H - ins.top - ins.bottom) / H];   // 地球儀用：視角、可用寬、長寬比、可用高
  function homePose() {
    if (cur.globe) return cur.globe.home(...view4());
    const v = VIEW[cur.id].home, pts = FIT[cur.id].map((p) => cur.at(p)), xs = pts.map((p) => p.x), zs = pts.map((p) => p.z), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const narrow = W / H < 0.8, pitch = narrow ? Math.min(60, v[1] + 9) : v[1];
    const d = clamp(fitDist(pts.map((p) => [p.x, p.z, p.y]), pitch, v[2], cx, cz, narrow ? 30 : 64), 40, 300);
    return { x: cx, z: cz, y: 0, d: Math.max(d, narrow ? 0 : v[0] * 0.72), p: pitch, a: v[2] };
  }
  function viewOf(id) { const v = (VIEW[cur.id] || {})[id] || [16, 36, 0], p = cur.at(id), k = (W / H < 0.8 ? 1.12 : 1) * clamp(430 / Math.max(120, H - ins.top - ins.bottom), 1, 1.45); return { x: p.x, z: p.z, d: v[0] * k, p: v[1], a: v[2] }; }

  /* ── 場景 ── */
  const TILES = new Map();
  async function show(id, focus, { instant } = {}) {
    const me = ++token; if (cur && cur.id === id) { await go(focus); return; }
    o.onLoading && o.onLoading(true, id); leads.classList.add('fade'); labels.classList.add('fade'); cv.classList.add('fade');
    if (cur) await new Promise((r) => setTimeout(r, reduced() || instant ? 0 : 260)); if (me !== token) return;
    drop(); await tick();
    const sc = T.scenes.find((s) => s.id === id);
    if (id === 'S0') { cur = globeScene(sc); }
    else {
      let real = TILES.get(id + q) || null;
      if (!real && !o.noTiles) { const job = tiles(sc); real = await Promise.race([job, new Promise((r) => setTimeout(() => r(null), 900))]); if (me !== token) return; if (!real) job.then((h) => { if (h && cur && cur.id === id && token === me) swap(sc, h); }); }
      cur = mapScene(sc, real); if (me !== token) return;
    }
    enter(focus, true); cv.classList.remove('fade'); labels.classList.remove('fade'); leads.classList.remove('fade'); reveal = 0; o.onLoading && o.onLoading(false, id); o.onScene && o.onScene(id, info());
  }
  const tick = () => new Promise((r) => setTimeout(r, 0));
  async function tiles(sc) {
    const k = sc.id + q; if (TILES.has(k)) return TILES.get(k);
    try { const f = makeField(sc, Q[q].grid), h = await loadTiles(f, sc.zoom, {}); if (h) { TILES.set(k, h); o.onTiles && o.onTiles(true); } else o.onTiles && o.onTiles(false); return h; } catch (e) { o.onTiles && o.onTiles(false); return null; }
  }
  function swap(sc, h) {                               // 真實地形讀到了：原地換上，鏡頭不動
    const s = pose(), y0 = cur.f.y(s.x, s.z); drop(); cur = mapScene(sc, h); enter(null, false); s.y += cur.f.y(s.x, s.z) - y0; if (!tween) setPose(s); setDay(day); dirty = 3; o.onScene && o.onScene(sc.id, info());
  }
  function drop() { if (!cur) return; for (const l of cur.labels) { l.el.remove(); l.ln.remove(); } world.remove(cur.group); disposeTree(cur.group); if (cur.dispose) cur.dispose(); cur = null; }

  function mapScene(sc, real) {
    const c = Q[q]; K.seg = c.seg; setFine(c.fine);
    const f = makeField(sc, c.grid); if (real) applyReal(f, real); else fallback(f);
    const { pr } = f, group = new THREE.Group(), P = T.places;
    const at = (id) => { const p = id === 'SSA_MERC' ? merc(pr) : P[id], [x, z] = pr.xz(p.lon, p.lat); return { x, z, y: f.y(x, z) }; };
    const merc = (r) => { const a = P.SSA_LACE; return { lat: a.lat + 0.0006, lon: a.lon - 0.0024 }; };   // 條目沒有座標：放在電梯旁、靠海灣一側
    const rt = routes(f), towns = (TOWNS[sc.id] || []).map(([id, rx, rz, n, style]) => ({ id, ...at(id), rx, rz, n, style }));
    const paint = painter(f, rt, towns), terr = buildTerrain(f, paint, BLOCK[sc.id]); group.add(terr);
    if (f.level > -1e8) { const w = buildWater(f, f.level); if (w) group.add(w); }
    if (rt.river) group.add(ribbon(f, rt.river, 0.2, 0.34));
    if (sc.id === 'S3') { const u = at('UMAYO'), k = pr.k * 1000; group.add(pond(f, u.x, u.z, 4 * k, 1.5 * k, UMAYO_RY, 3844)); }
    const ctx = { sc, id: sc.id, f, pr, group, at, rt, towns, dens: c.dens, rnd: rng(sc.id), tick: [], block: [], night: U.uNight, ground: (x, z) => paint(f.elev(x, z), f.slope(x, z, 0.4) / f.pr.exag, x, z, fbm(x * 0.55 + 40, z * 0.55 + 40, 3)).c, city: (x, z) => paint(f.elev(x, z), f.slope(x, z, 0.4) / f.pr.exag, x, z, fbm(x * 0.55 + 40, z * 0.55 + 40, 3)).u, has: (k) => !!P[k] && P[k].scenes.includes(sc.id) && !P[k].outside };
    const marks = ctx.marksRef = buildLandmarks(ctx); buildRoutes(ctx); buildTowns(ctx); buildTrees(ctx); const life = buildLife(ctx);
    world.add(group);
    U.uEdge.value.set(0, 0, pr.hw, pr.hd); U.uFade.value.set(1.04, 1.33);
    const s = { id: sc.id, sc, group, f, at, marks, life, tick: ctx.tick, routes: ctx.lines || {}, labels: [], sun: { lat: pr.lat0, lon: pr.lon0 }, real: !!real };
    for (const m of T.marks) if (m.scene === sc.id) addLabel(s, 'day', m.at, m);
    for (const [id, p] of Object.entries(P)) if (p.scenes.includes(sc.id) && !p.outside && TIER[id]) addLabel(s, 'place', id, p);
    if (sc.id === 'S2') { const [x, z] = pr.xz(P.PK_AUSA.lon, P.PK_AUSA.lat), l = Math.max(Math.abs(x) / (pr.hw * 1.0), Math.abs(z) / (pr.hd * 1.0)); s.aus = { x: x / l, z: z / l }; }
    return s;
  }
  function globeScene(sc) {
    U.uFade.value.set(5, 6); const g = buildGlobe({ places: T.places, routes: T.routes, dens: Q[q].dens, hi: q === 'high', low: q === 'low' }); world.add(g.group);
    const s = { id: 'S0', sc, group: g.group, globe: g, at: g.at, marks: {}, tick: [g.tick], labels: [], sun: { lat: 25.08, lon: 121.22 }, routes: {}, dispose: g.dispose };
    for (const m of T.marks) if (m.scene === 'S0') addLabel(s, 'day', m.at, m);
    for (const [id, name] of g.names) addLabel(s, 'place', id, T.places[id], name);
    return s;
  }
  function enter(focus, reset) {
    const h = homePose(); ctl.enabled = true;
    if (cur.globe) Object.assign(ctl, { enablePan: false, minPolarAngle: 0.35, maxPolarAngle: 2.6, minDistance: cur.globe.R * 1.5, maxDistance: cur.globe.far(...view4()) });
    else Object.assign(ctl, { enablePan: true, minPolarAngle: 26 * Math.PI / 180, maxPolarAngle: 72 * Math.PI / 180, minDistance: 5.5, maxDistance: Math.max(130, h.d * 1.15) });
    ctl.touches.ONE = cur.globe ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN; ctl.mouseButtons.LEFT = cur.globe ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    U.uHaze.value = cur.globe ? 0.00001 : 0.34 / Math.max(150, h.d * 1.25);
    setLight(phaseNow(), true); if (reset) { applyOff(); setPose(cur.globe && focus ? cur.globe.view(focus, h.d) : { ...h, d: h.d * (focus ? 0.8 : 1.12) }); go(focus, focus ? 1900 : 1700); } dirty = 4;
  }
  function go(focus, ms) {
    if (!cur) return Promise.resolve(); if (!focus) return fly(homePose(), ms);
    if (cur.globe) return cur.globe.has(focus) ? fly(cur.globe.view(focus, homePose().d), ms || 1600) : fly(homePose(), ms); return fly(viewOf(focus), ms);
  }

  /* ── 標籤 ── */
  function addLabel(s, type, id, data, text) {
    const p = s.at(id); if (!p) return; const el = o.makeLabel(type, id, data, text), ln = document.createElement('i'); ln.className = type; labels.append(el); leads.append(ln); const m = s.marks[id];
    s.labels.push({ el, ln, type, id, mk: m, days: data.days, p: V3(p.x, p.y, p.z), n: p.n || null, top: (m ? m.top : 0.5), tier: type === 'day' ? 0 : s.globe ? 1 : TIER[id] || 2, w: 0, h: 0, lift: 0, on: false, x: 0, y: 0 });
  }
  const pv = V3(), qv = V3();
  function layout() {
    if (!cur) return; const L = cur.labels, dist = cam.position.distanceTo(ctl.target), box = [], S = cur.globe ? 1 : grow(dist);
    for (const l of L) if (!l.w) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
    const X0 = ins.left + 6, X1 = W - ins.right - 6, Y0 = ins.top + 6, Y1 = H - ins.bottom - 8;
    for (const l of L) {
      l.vis = false; if (!showLabels && l.type !== 'day') continue; if (l.tier > 1 && dist > TIER_DIST[l.tier]) continue;
      pv.copy(l.p); if (!cur.globe) { const m = l.mk; pv.y += (m ? l.top * (m.fix ? 1 : m.k * (m.max ? Math.min(S, m.max) : S)) : l.top) + 0.1; }
      if (l.n && qv.copy(cam.position).sub(pv).dot(l.n) < cur.globe.R * 0.25) continue;
      if (!cur.globe) { const ex = Math.pow(Math.pow(Math.abs(pv.x) / U.uEdge.value.z, 4) + Math.pow(Math.abs(pv.z) / U.uEdge.value.w, 4), 0.25); if (ex > 1.2) continue; }
      const d = cam.position.distanceTo(pv); pv.project(cam); if (pv.z > 1) continue;
      l.sx = (pv.x + 1) / 2 * W; l.sy = (1 - pv.y) / 2 * H; l.d = d;
      if (l.sx < X0 || l.sx > X1 || l.sy > Y1 + 4 || l.sy - l.h < Y0) continue; l.vis = true;
      l.act = l.type === 'day' && day && l.days && l.days.includes(day.id); l.pr = (l.act ? 0 : l.type === 'day' ? 1 : 1 + l.tier) * 1000 + d;
    }
    const list = L.filter((l) => l.vis).sort((a, b) => a.pr - b.pr), cap = cur.globe ? 90 : dist > 100 ? 150 : 84;
    for (const l of list) {
      const x = clamp(l.sx - l.w / 2, X0, Math.max(X0, X1 - l.w)); let y = l.sy - l.h - 9, ok = false, n = 0;
      while (n++ < 14) { let hit = null; for (const b of box) if (x < b[2] + 3 && x + l.w > b[0] - 3 && y < b[3] + 3 && y + l.h > b[1] - 3) { hit = b; break; } if (!hit) { ok = true; break; } y = hit[1] - l.h - 4; }
      const lift = l.sy - l.h - 9 - y; if (!ok || y < Y0 || lift > (l.type === 'day' ? cap : cap * 0.6)) { l.vis = false; continue; }
      box.push([x, y, x + l.w, y + l.h]); l.tx = x; l.tlift = lift;
    }
    for (const l of L) {
      if (l.vis !== l.on) { l.on = l.vis; l.el.classList.toggle('on', l.on); l.ln.classList.toggle('on', l.on); if (l.on) { l.lift = l.tlift; } l.el.tabIndex = l.on ? 0 : -1; }
      if (!l.on) continue; l.lift += (l.tlift - l.lift) * 0.28; if (Math.abs(l.tlift - l.lift) < 0.4) l.lift = l.tlift; else dirty = Math.max(dirty, 1);
      l.el.classList.toggle('act', !!l.act); l.ln.classList.toggle('act', !!l.act);
      l.el.style.transform = `translate3d(${l.tx.toFixed(1)}px,${(l.sy - l.h - 9 - l.lift).toFixed(1)}px,0)`; l.ln.style.transform = `translate3d(${clamp(l.sx, l.tx + 9, l.tx + l.w - 9).toFixed(1)}px,${(l.sy - 11 - l.lift).toFixed(1)}px,0) scaleY(${((l.lift + 11) / 100).toFixed(3)})`;
    }
  }
  const grow = (d) => clamp(d / 15, 1, 3.3);           // 拉遠時地標適度放大，才看得到

  /* ── 每一格 ── */
  let time = 0, reveal = 1, slow = 0, frames = 0, infoT = 0;
  function frame(dt) {
    const mv = step(dt), of = applyOff(dt); if (lt < 1) { lt = Math.min(1, lt + dt / 3); put(mix(L0, L1, smooth(0, 1, lt))); dirty = Math.max(dirty, 1); }
    if (!cur) return;
    if (!cur.globe) {                                  // 不要拖出地圖、不要鑽進山裡
      const t = ctl.target, a = cur.f.pr.hw * 1.02, b = cur.f.pr.hd * 1.05, x = clamp(t.x, -a, a), z = clamp(t.z, -b, b); cam.position.x += x - t.x; cam.position.z += z - t.z; t.x = x; t.z = z;
      if (!tween) { const y = cur.f.y(x, z) + 0.2, k = (y - t.y) * (1 - Math.exp(-dt * 4)); if (Math.abs(y - t.y) > 0.02) { t.y += k; cam.position.y += k; dirty = Math.max(dirty, 1); } }
    }
    ctl.update();
    if (!cur.globe) { const g = cur.f.y(cam.position.x, cam.position.z) + 1.1; if (cam.position.y < g) { cam.position.y = g; cam.lookAt(ctl.target); } }
    if (reveal < 1) { reveal = Math.min(1, reveal + dt / (reduced() ? 0.01 : 1.5)); const k = smooth(0, 1, reveal); if (!cur.globe) U.uFade.value.set(lerp(-0.35, 1.04, k), lerp(0.05, 1.33, k)); dirty = Math.max(dirty, 1); }
    const run = !paused && !reduced(); if (run) time += dt; U.uTime.value = time;
    const dist = cam.position.distanceTo(ctl.target), S = grow(dist);
    if (!cur.globe) for (const m of Object.values(cur.marks)) { m.obj.scale.setScalar(m.fix ? 1 : m.k * (m.max ? Math.min(S, m.max) : S)); m.obj.visible = !m.far || dist < m.far; }
    if (run || mv || dirty) { for (const f of cur.tick) f(time, run ? dt : 0, dist); if (cur.life) cur.life.tick(time, run ? dt : 0, dist, S); }
    if (!cur.globe) fill.position.copy(cam.position).sub(ctl.target).normalize().multiplyScalar(80).applyAxisAngle(UP, 0.5).add(UP20);   // 補光跟著鏡頭走，正面不會一片黑
    shadowBox(dist); cam.updateMatrixWorld();
    bg.material.uniforms.uInv.value.copy(cam.projectionMatrixInverse).premultiply(cam.matrixWorld); bg.material.uniforms.uEye.value.copy(cam.position);
    gl.render(world, cam); layout();
    if (performance.now() - infoT > 120) { infoT = performance.now(); o.onView && o.onView(viewInfo(dist)); }
    if (mv || of) dirty = Math.max(dirty, 1);
  }
  function shadowBox(dist) {
    const s = Q[q].shadow, on = !!s && !cur.globe; if (gl.shadowMap.enabled !== on) { gl.shadowMap.enabled = on; } sun.castShadow = on;
    const R = cur.globe ? 60 : clamp(dist * 0.62, 7, 74), t = ctl.target, st = R * 2 / (s || 1024), x = Math.round(t.x / st) * st, z = Math.round((t.z - R * 0.12) / st) * st;
    sun.target.position.set(x, 0, z); sun.position.set(x, 0, z).addScaledVector(sunDir, 160); if (cur.globe) { sun.position.copy(cam.position).applyAxisAngle(V3(0, 1, 0), -0.75).add(V3(0, 40, 0)); sun.target.position.set(0, 0, 0); }
    if (!on) return; const c = sun.shadow.camera; if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    if (Math.abs(c.right - R) > R * 0.02) { c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 20; c.far = 330; c.updateProjectionMatrix(); }
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.012 + R * 0.0016; sun.shadow.radius = 3.5;
  }
  function viewInfo(dist) {
    const a = Math.atan2(cam.position.x - ctl.target.x, cam.position.z - ctl.target.z) * 180 / Math.PI, out = { az: cur.globe ? 0 : a, dist, globe: !!cur.globe };
    if (!cur.globe) { const upp = 2 * dist * Math.tan(cam.fov * Math.PI / 360) / H; out.mpp = upp / cur.f.pr.k; const [lon, lat] = cur.f.pr.ll(ctl.target.x, ctl.target.z); out.lat = lat; out.lon = lon; }
    else { const v = cam.position.clone().normalize(); out.lat = Math.asin(v.y) * 180 / Math.PI; out.lon = cur.globe.lonOf(v); }
    return out;
  }
  function loop(t) {
    raf = requestAnimationFrame(loop); if (hidden || covered || document.hidden) { last = t; return; }
    const dt = Math.min(0.1, (t - last) / 1000 || 0.016); if (q === 'low' && dt < 0.03) return; last = t;
    if (paused || reduced()) { if (!dirty && !tween && lt >= 1 && reveal >= 1) return; }
    if (dirty > 0) dirty--; frame(dt);
    if (o.auto && frames < 150) { frames++; if (frames > 30) slow += dt; if (frames === 150 && slow / 120 > 0.05 && q !== 'low') { o.onSlow && o.onSlow(q === 'high' ? 'mid' : 'low'); } }
  }

  /* ── 對外 ── */
  function setDay(d) { day = d || null; if (cur && cur.life) cur.life.setDay(day); if (cur && cur.globe) cur.globe.setDay(day); if (cur) for (const [k, m] of Object.entries(cur.routes)) m.visible = k === 'trail' || k === 'rail' || !day || k === day.id; dirty = 3; }
  const info = () => ({ id: cur.id, real: !!cur.real, globe: !!cur.globe, exag: cur.sc.exag, q });
  const api = {
    show: (id, focus, opt) => show(id, focus, opt), day: (d) => { setDay(d); return d ? show(d.scene, d.focus) : home(); }, setDay, home, focus: (id) => go(id),
    phase: (p) => { manual = p === 'auto' ? null : p; setLight(phaseNow()); return phase; }, clock: () => { if (!manual) setLight(phaseNow()); return phase; }, phaseName: () => PHN[phase],
    pause: (v) => { paused = v; dirty = 3; }, labels: (v) => { showLabels = v; dirty = 3; }, cover: (v) => { covered = v; dirty = 3; }, hide: (v) => { hidden = v; },
    insets: (i) => { ins = { ...ins, ...i }; setOff(); dirty = 3; }, resize: () => { resize(); if (cur && !tween) { const h = homePose(); ctl.maxDistance = cur.globe ? cur.globe.far(...view4()) : Math.max(130, h.d * 1.3); } },
    quality: async (n) => { if (!Q[n] || n === q) return; q = n; const id = cur.id, s = pose(); resize(); token++; drop(); const sc = T.scenes.find((x) => x.id === id); cur = id === 'S0' ? globeScene(sc) : mapScene(sc, TILES.get(id + q) || (o.noTiles ? null : await tiles(sc))); enter(null, false); setPose(s); setDay(day); o.onScene && o.onScene(id, info()); },
    relabel: () => { if (cur) for (const l of cur.labels) l.w = 0; dirty = 3; }, zoom: (k) => { const s = pose(); fly({ ...s, d: clamp(s.d * k, ctl.minDistance, ctl.maxDistance) }, 350); }, north: () => fly({ ...pose(), a: 0 }, 500),
    get scene() { return cur && cur.id; }, info, dispose: () => { cancelAnimationFrame(raf); drop(); gl.dispose(); cv.remove(); leads.remove(); },
  };
  function home() { return cur ? go(null) : Promise.resolve(); }
  if (o.debug) Object.assign(api, { gl, world, cam, ctl, frame, pose, setPose, cur: () => cur, project: (id) => { const p = cur.at(id), v = V3(p.x, p.y, p.z).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }, stop: () => { cancelAnimationFrame(raf); raf = 0; }, applyTiles: (h) => swap(cur.sc, h), viewOf, homePose, time: (t) => { time = t; }, reveal: () => { reveal = 1; U.uFade.value.set(cur.globe ? 5 : 1.04, cur.globe ? 6 : 1.33); lt = 1; put(L1); if (tween) { setPose(tween.to); const f = tween.ok; tween = null; f(); } } });

  resize(); applyOff(); new ResizeObserver(() => api.resize()).observe(host);
  await show(o.scene || 'S0', o.focus || null, { instant: true }); if (o.day) setDay(o.day);
  gl.compile(world, cam); last = performance.now(); raf = requestAnimationFrame(loop);
  return api;
}
