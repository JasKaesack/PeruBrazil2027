/* S0 總覽：地球儀，鏡頭對著南美洲。陸地用 Natural Earth 50m；航線是大圓弧（示意）。 */
import * as THREE from 'three';
import { U, V3, Toy, mats, clamp, lerp, smooth, rng, instances, GLSL_NOISE } from './kit.js';
import { planeToy } from './landmarks.js';

const R = 30, RAD = Math.PI / 180;
export const onSphere = (lon, lat, r = R) => { const a = lat * RAD, b = lon * RAD; return V3(Math.cos(a) * Math.sin(b) * r, Math.sin(a) * r, Math.cos(a) * Math.cos(b) * r); };

/* 海岸線：每個轉角用二次曲線帶過，近看也是圓的（貼著 180 度經線與南極底邊的點照原樣連） */
function coast(y, X, Y) {
  for (const r of window.GEO.world) {
    let n = r.length / 2; if (r[0] === r[2 * n - 2] && r[1] === r[2 * n - 1]) n--; const p = (i) => [X(r[(i % n) * 2] / 10), Y(r[(i % n) * 2 + 1] / 10)], hard = (i) => Math.abs(r[(i % n) * 2]) > 1795 || r[(i % n) * 2 + 1] < -895;
    let a = p(0), b = p(1); y.beginPath(); y.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    for (let i = 1; i <= n; i++) { a = p(i); b = p(i + 1); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (hard(i)) { y.lineTo(a[0], a[1]); y.lineTo(m[0], m[1]); } else y.quadraticCurveTo(a[0], a[1], m[0], m[1]); }
    y.closePath(); y.fill();
  }
}
/* 南美洲另外畫一張細的陸地圖（單色），全景拉近時海岸才平滑 */
const BOX = [-98, -62, 72, 84];                        // 西界、南界、寬、高（度）
function closeTex(W) {
  const H = Math.round(W * BOX[3] / BOX[2]), k = W / BOX[2], c = document.createElement('canvas'), h = document.createElement('canvas'); c.width = W; c.height = H; h.width = W / 2; h.height = Math.round(H / 2); const x = c.getContext('2d', { willReadFrequently: true }), q = h.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; coast(x, (lon) => (lon - BOX[0]) * k, (lat) => (BOX[1] + BOX[3] - lat) * k); q.imageSmoothingQuality = x.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, h.width, h.height); x.drawImage(h, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, o = new Uint8Array(W * H); for (let j = 0; j < H; j++) for (let i = 0, a = (H - 1 - j) * W, b = j * W * 4; i < W; i++) o[a + i] = d[b + i * 4];
  const t = new THREE.DataTexture(o, W, H, THREE.RedFormat, THREE.UnsignedByteType); t.unpackAlignment = 1; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
/* 把陸地畫成一張經緯圖：R 陸地、G 離岸淺海帶（模糊後的陸地） */
function landTex(W) {
  const H = W / 2, c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = b.width = W; c.height = b.height = H; const x = c.getContext('2d', { willReadFrequently: true }), y = b.getContext('2d');
  y.fillStyle = '#000'; y.fillRect(0, 0, W, H); y.fillStyle = '#fff';
  coast(y, (lon) => (lon + 180) / 360 * W, (lat) => (90 - lat) / 180 * H);
  x.drawImage(b, 0, 0); const soft = document.createElement('canvas'); soft.width = 384; soft.height = 192; const s = soft.getContext('2d'); s.imageSmoothingQuality = 'high'; s.drawImage(b, 0, 0, soft.width, soft.height); const tiny = document.createElement('canvas'); tiny.width = 154; tiny.height = 77; const t = tiny.getContext('2d'); t.imageSmoothingQuality = 'high'; t.drawImage(soft, 0, 0, tiny.width, tiny.height);
  const d = x.getImageData(0, 0, W, H); x.imageSmoothingQuality = 'high'; x.drawImage(tiny, 0, 0, W, H); const e = x.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) d.data[i + 1] = e.data[i]; x.putImageData(d, 0, 0);
  const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.NoColorSpace; m.anisotropy = 8; m.wrapS = THREE.RepeatWrapping; m.generateMipmaps = true; m.minFilter = THREE.LinearMipmapLinearFilter; return m;
}

export function buildGlobe({ places, routes, hi, low }) {
  const group = new THREE.Group(), TW = hi ? 3072 : 2048, tex = landTex(TW), fine = closeTex(low ? 1280 : 2048), rnd = rng('globe');
  const sunDir = { value: V3(1, 0.4, 0.6) };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), new THREE.ShaderMaterial({
    uniforms: { ...U, tLand: { value: tex }, tFine: { value: fine }, uSun: sunDir, uPx: { value: 1 / 3072 } },
    vertexShader: 'varying vec3 vN, vV; void main(){ vN=normalize(position); vec4 v=modelViewMatrix*vec4(position,1.); vV=v.xyz; gl_Position=projectionMatrix*v; }',
    fragmentShader: `uniform sampler2D tLand,tFine; uniform float uTime,uNight,uPx; uniform vec3 uSun,uMistA,uMistB,uGlowCol; varying vec3 vN,vV; ${GLSL_NOISE}
      vec2 uvOf(vec3 n){ return vec2(atan(n.x,n.z)/6.2831853+.5, asin(clamp(n.y,-1.,1.))/3.1415927+.5); }
      float n3(vec3 p){ return (vno(p.xy*1.1+p.z)+vno(p.yz*1.1-p.x)+vno(p.zx*1.1+p.y))/3.; }
      void main(){ vec3 n=normalize(vN); vec2 uv=uvOf(n); vec4 t=textureGrad(tLand,uv,dFdx(vN.xy)*.16,dFdy(vN.xy)*.16);
        vec2 fv=(vec2(uv.x*360.-180.,uv.y*180.-90.)-vec2(${BOX[0]}.,${BOX[1]}.))/vec2(${BOX[2]}.,${BOX[3]}.), fe=smoothstep(vec2(0.),vec2(.03),fv)*smoothstep(vec2(1.),vec2(.97),fv);
        t.r=mix(t.r,texture2D(tFine,fv).r,fe.x*fe.y); float land=smoothstep(.42,.58,t.r), sh=t.g, la=abs(n.y);
        float a=n3(n*7.), b=n3(n*19.), c=n3(n*46.);
        /* 海 */ vec3 deep=vec3(.13,.45,.62), mid=vec3(.22,.60,.70), shal=vec3(.50,.80,.80); float s=smoothstep(.0,.42,sh);
        vec3 sea=mix(deep,mid,smoothstep(.0,.16,sh+(a-.5)*.12)); sea=mix(sea,shal,smoothstep(.16,.5,sh)); sea*=.94+.12*c;
        /* 陸：依緯度的示意配色，沒有任何測量意義 */ vec3 trop=vec3(.36,.58,.32), temp=vec3(.55,.68,.38), dry=vec3(.87,.75,.50), cold=vec3(.62,.68,.56), ice=vec3(.96,.98,1.);
        float dz=exp(-pow((la-.42)/.13,2.))*smoothstep(.38,.62,a+.12); vec3 l=mix(trop,temp,smoothstep(.12,.5,la+(b-.5)*.2)); l=mix(l,dry,dz*.85); l=mix(l,cold,smoothstep(.68,.86,la+(b-.5)*.1)); l=mix(l,ice,smoothstep(.88,.95,la+(b-.5)*.08));
        l*=.84+.32*b; l=mix(l,l*vec3(.80,.74,.66),smoothstep(.55,.75,b*.6+c*.5)*.6);
        /* 海岸浮雕：用淺海帶的梯度當坡面 */ vec2 e=vec2(uPx*5.,0.); float gx=texture2D(tLand,uv+e.xy).g-texture2D(tLand,uv-e.xy).g, gy=texture2D(tLand,uv+e.yx).g-texture2D(tLand,uv-e.yx).g;
        vec3 ex=normalize(vec3(n.z,0.,-n.x)), ey=cross(n,ex); vec3 m=normalize(n-(ex*gx+ey*gy)*1.5*land + (ex*(b-.5)+ey*(c-.5))*.34*land);
        vec3 col=mix(sea,l,land); float beach=smoothstep(.30,.5,t.r)*(1.-smoothstep(.55,.95,t.r)); col=mix(col,vec3(.98,.93,.80),beach*.55);
        /* 薄雲（裝飾，不是真實雲圖） */ vec3 q=n*5.2+vec3(uTime*.012,0.,uTime*.008); float cl=n3(q+n3(q*1.7)*1.3)*.62+n3(n*17.+uTime*.01)*.38; cl=smoothstep(.56,.74,cl)*.62; col*=1.-.16*smoothstep(.52,.70,cl); col=mix(col,vec3(1.),cl);
        float d=max(dot(normalize(mix(m,n,cl)),normalize(uSun)),0.); vec3 v=normalize(-vV); vec3 nv=normalize((viewMatrix*vec4(n,0.)).xyz); float fr=pow(1.-max(dot(nv,v),0.),2.6);
        vec3 lit=col*(.50+.72*d); vec3 h=normalize(normalize(uSun)+normalize(cameraPosition-n*30.)); lit+=(1.-land)*pow(max(dot(n,h),0.),70.)*.30;
        vec3 ng=col*vec3(.17,.23,.42)*(.72+.6*d); vec2 cg=uv*vec2(720.,360.), ci=floor(cg), f=fract(cg)-.5-(vec2(h21(ci+1.7),h21(ci+8.3))-.5)*.46; float cr=h21(ci), ct=step(.80,cr)*land*(1.-smoothstep(.72,.8,la)); ng+=uGlowCol*ct*exp(-dot(f,f)*mix(26.,80.,fract(cr*37.)))*mix(.5,1.1,fract(cr*91.))*smoothstep(.45,.62,a);
        lit=mix(lit,ng,uNight*.92); lit=mix(lit,mix(uMistA,uMistB,.35)*1.03,fr*(.62-.1*uNight)); gl_FragColor=vec4(lit,1.); }`,
  })); ball.material.userData.own = true; ball.material.map = tex; group.add(ball);
  /* 大氣光暈 */
  const halo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.16, 64, 40), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: U, vertexShader: 'varying vec3 n,v; void main(){ n=normalize(normalMatrix*normal); vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform float uNight; varying vec3 n,v; void main(){ float k=pow(max(0.,dot(-n,v)),2.4); gl_FragColor=vec4(mix(vec3(1.),vec3(.45,.62,1.),uNight),clamp(k*1.7,0.,1.)*mix(.75,.5,uNight)); }' })); halo.material.userData.own = true; halo.renderOrder = -5; group.add(halo);

  /* 航線：大圓弧，離地高度依距離 */
  const arcs = [], P = (id) => onSphere(places[id].lon, places[id].lat, 1), M4 = new THREE.Matrix4();
  const dashG = new Toy().cap(0.07, 0.24, { c: '#FFFFFF', g: 0.75, r: [Math.PI / 2, 0, 0], n: 7 }).geo(), slerp = (a, b, k) => { const w = Math.acos(clamp(a.dot(b), -1, 1)), s = Math.sin(w) || 1; return a.clone().multiplyScalar(Math.sin((1 - k) * w) / s).addScaledVector(b, Math.sin(k * w) / s); };
  for (const [a, b, d] of routes.air) {
    const A = P(a), B = P(b), w = Math.acos(clamp(A.dot(B), -1, 1)), H = 0.35 + w * R * 0.115, at = (k) => slerp(A, B, k).multiplyScalar(R + 0.16 + H * 4 * k * (1 - k)), n = Math.max(4, Math.round(w * R / 0.54)), it = [];
    const m = new THREE.InstancedMesh(dashG, mats().toy, n), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, p = at(k); o.position.copy(p); o.up.copy(p).normalize(); o.lookAt(at(Math.min(1, k + 0.01))); o.scale.setScalar(1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color('#E8623A')); } m.frustumCulled = false; group.add(m);
    const t = new Toy(); planeToy(t, '#FFFDF8', 1.6); const pl = t.mesh(undefined, false); group.add(pl); arcs.push({ a, b, d, m, at, w, pl, ph: rnd() });
  }
  const land = routes.land.map(([a, b, d]) => { const A = P(a), B = P(b), n = 6, m = new THREE.InstancedMesh(dashG, mats().toy, n), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, p = slerp(A, B, k).multiplyScalar(R + 0.12); o.position.copy(p); o.up.copy(p).normalize(); o.lookAt(slerp(A, B, k + 0.05).multiplyScalar(R + 0.12)); o.scale.setScalar(0.55); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color('#FFF3D6')); } group.add(m); return { a, b, d, m }; });
  /* 城市圓點 */
  const names = [['LIM', '利馬'], ['CUZ', '庫斯科'], ['JUL', 'Juliaca'], ['BSB', '巴西利亞'], ['SSA', '薩爾瓦多'], ['GIG', '里約']], pins = new Toy();
  for (const [id] of names) { const p = P(id), g = new THREE.CylinderGeometry(0.27, 0.33, 0.18, 24), q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), p), k = new THREE.Matrix4().compose(p.clone().multiplyScalar(R + 0.08), q, V3(1, 1, 1)); pins.base = k; pins.add(g, { c: '#FFF8EC' }).add(new THREE.SphereGeometry(0.2, 16, 12), { c: '#D9572E', g: 0.9, p: [0, 0.16, 0], s: [1, 0.8, 1] }); }
  group.add(pins.mesh(undefined, false));
  let day = null; const Xx = V3(), Yy = V3(), Zz = V3();
  function tick(T, dt) {
    for (const a of arcs) { const on = !day || a.d === day.id; const u = ((T / (5 + a.w * 9) + a.ph) % 1.25) / 1.0, k = clamp(u); a.pl.visible = u <= 1 && on; if (!a.pl.visible) continue; const p = a.at(k), q = a.at(Math.min(1, k + 0.004)); if (k >= 0.996) a.at(k - 0.004); Zz.copy(q).sub(p); if (Zz.lengthSq() < 1e-9) Zz.copy(p).sub(a.at(k - 0.004)); Zz.normalize(); Yy.copy(p).normalize(); Xx.crossVectors(Yy, Zz).normalize(); Yy.crossVectors(Zz, Xx); M4.makeBasis(Xx, Yy, Zz); a.pl.quaternion.setFromRotationMatrix(M4); a.pl.position.copy(p).addScaledVector(Yy, 0.18); const s = smooth(0, 0.06, k) * smooth(1, 0.94, k); a.pl.scale.setScalar(0.35 + 0.65 * s); }
  }
  ball.onBeforeRender = (g, s, cam) => { sunDir.value.set(-0.55, 0.62, 0.62).applyQuaternion(cam.quaternion).normalize(); };
  const dir = (lon, lat, d) => ({ x: 0, y: 0, z: 0, d, p: lat, a: lon });
  /* 剛好看得到整顆地球的距離（依畫面可用的寬高） */
  const fit = (fov, wx, asp, hy) => { const t = Math.tan(fov * RAD / 2), a = Math.min(Math.atan(t * asp * wx), Math.atan(t * hy)); return R * 1.07 / Math.sin(a); };
  /* 全景：正對秘魯與巴西的中間；距離剛好放得下有標籤的城市，上下多留一些，看得出南美洲 */
  const C0 = [-57.5, -14], c0 = onSphere(C0[0], C0[1], 1), ex = V3(Math.cos(C0[0] * RAD), 0, -Math.sin(C0[0] * RAD)), ey = c0.clone().cross(ex);
  const SPAN = [...names.map(([id]) => [places[id].lon, places[id].lat]), [C0[0], 9], [C0[0], -37]].map(([lo, la]) => { const v = onSphere(lo, la); return [Math.abs(v.dot(ex)), Math.abs(v.dot(ey)), v.dot(c0)]; });
  const near = (fov, wx, asp, hy) => { const t = Math.tan(fov * RAD / 2); return Math.min(fit(fov, wx, asp, hy), Math.max(...SPAN.map(([x, y, z]) => z + Math.max(x / (t * asp * wx * 0.78), y / (t * hy * 0.92))))); };
  return {
    group, R, names, tick, at: (id) => { const p = places[id]; if (!p) return null; const v = onSphere(p.lon, p.lat, R + 0.5); return { x: v.x, y: v.y, z: v.z, n: v.clone().normalize() }; }, has: (id) => names.some((n) => n[0] === id),
    home: (...v) => dir(C0[0], C0[1], near(...v)), far: (...v) => fit(...v) * 1.08, view: (id, d) => dir(places[id].lon, places[id].lat, d * 0.8),
    lonOf: (v) => Math.atan2(v.x, v.z) / RAD, setDay: (d) => { day = d; for (const a of arcs) a.m.visible = !d || a.d === d.id || d.scene === 'S0' && a.d === d.id; if (d && !arcs.some((a) => a.d === d.id)) for (const a of arcs) a.m.visible = true; }, dispose: () => { tex.dispose(); fine.dispose(); },
  };
}
