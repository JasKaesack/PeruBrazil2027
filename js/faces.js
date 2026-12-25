/* 「地圖上的人物」的小頭像：用地圖上同一個模型即時畫出來，畫完就釋放。 */
import * as THREE from 'three';
import { U, K } from './kit.js';
import { CAST } from './life.js';

export function portraits(ids, put) {
  const W = 168, H = 212, gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.setSize(W, H, false); gl.setPixelRatio(1); gl.toneMapping = THREE.NeutralToneMapping;
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, W / H, 0.1, 20), mat = new THREE.MeshLambertMaterial({ vertexColors: true }), old = K.seg; K.seg = 1.35;
  const s = new THREE.DirectionalLight('#FFF4E4', 3.0), f = new THREE.DirectionalLight('#EAF3FF', 1.5); s.position.set(-1.6, 2.6, 2.4); f.position.set(2.4, 1, 2); sc.add(s, f, new THREE.HemisphereLight('#F2F6FF', '#E4D2BA', 2.1)); let i = 0;
  const next = () => {
    if (i >= ids.length) { K.seg = old; mat.dispose(); gl.dispose(); gl.forceContextLoss(); return; } const id = ids[i], keys = id === 'ABC' ? ['A', 'B', 'C'] : [id], G = [];
    keys.forEach((k, j) => { const L = CAST[k]; if (!L) return; const g = L[0](), m = new THREE.Mesh(g, mat); m.position.x = (j - (keys.length - 1) / 2) * 0.4; m.rotation.y = 0.42 - j * 0.1; sc.add(m); G.push(m); });
    if (G.length) { const d = keys.length > 1 ? 4.1 : 2.95; cam.position.set(0, 0.86, d); cam.lookAt(0, 0.54, 0); gl.render(sc, cam); put(i, gl.domElement.toDataURL('image/png')); G.forEach((m) => { sc.remove(m); m.geometry.dispose(); }); }
    i++; setTimeout(next, 0);
  }; next(); return U;
}
