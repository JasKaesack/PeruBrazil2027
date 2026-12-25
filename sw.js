/* 離線快取。同一個網域可能還有別的網站，所以快取名稱都加上 sa2027- 前綴，也只清自己的舊快取。 */
const VERSION = '236f99eae4';
const FILES = [
  './',
  'apple-touch-icon.png',
  'css/fonts.css',
  'css/site.css',
  'fonts/cormorant-garamond-latin-600-italic.woff2',
  'fonts/montserrat-latin-600.woff2',
  'fonts/montserrat-latin-700.woff2',
  'fonts/montserrat-latin-800.woff2',
  'fonts/noto-sans-tc-latin-400.woff2',
  'fonts/noto-sans-tc-latin-700.woff2',
  'fonts/noto-sans-tc-tc-400.woff2',
  'fonts/noto-sans-tc-tc-700.woff2',
  'fonts/noto-serif-tc-latin-700.woff2',
  'fonts/noto-serif-tc-tc-700.woff2',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'index.html',
  'js/app.js',
  'js/faces.js',
  'js/flat.js',
  'js/flights.js',
  'js/geo-data.js',
  'js/globe.js',
  'js/kit.js',
  'js/landmarks.js',
  'js/life.js',
  'js/map.js',
  'js/music.js',
  'js/scenes.js',
  'js/sun.js',
  'js/terrain.js',
  'js/trip-data.js',
  'manifest.webmanifest',
  'vendor/addons/controls/OrbitControls.js',
  'vendor/addons/utils/BufferGeometryUtils.js',
  'vendor/three.module.min.js'
];
const SHELL = 'sa2027-shell-' + VERSION, TILES = 'sa2027-tiles', API = 'sa2027-api', KEEP = [SHELL, TILES, API];

async function fill() {                                 // 缺哪個檔就補哪個（第一次安裝，或快取被別人清掉時）
  const c = await caches.open(SHELL), have = new Set((await c.keys()).map((r) => r.url));
  await Promise.all(FILES.map(async (f) => { const u = new URL(f, self.registration.scope).href; if (have.has(u)) return; const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) await c.put(u, r); else throw new Error(f); }));
}
self.addEventListener('install', (e) => { e.waitUntil(fill().then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('sa2027-') && !KEEP.includes(k)) await caches.delete(k); await self.clients.claim(); })()); });

const keep = async (name, req, res) => { if (res && res.ok) { const c = await caches.open(name); await c.put(req, res.clone()); } return res; };
const soon = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return;
  if (u.pathname.startsWith('/elevation-tiles-prod/')) {  // 地形圖磚：內容不會變，讀過就留著
    e.respondWith(caches.open(TILES).then(async (c) => (await c.match(q)) || keep(TILES, q, await fetch(q)))); return;
  }
  if (u.hostname === 'api.open-meteo.com' || u.hostname === 'latest.currency-api.pages.dev') {   // 天氣、匯率：先問網路，沒網路用上次的
    e.respondWith(soon(fetch(q).then((r) => keep(API, q, r)), 8000).catch(async () => (await (await caches.open(API)).match(q)) || Response.error())); return;
  }
  if (u.origin !== self.location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (q.mode === 'navigate') {                          // 頁面：先問網路（3 秒），沒網路就開快取
    const home = new URL('./', self.registration.scope).href; e.waitUntil(fill().catch(() => {}));
    e.respondWith(soon(fetch(q).then((r) => (u.pathname === new URL(home).pathname ? keep(SHELL, home, r) : r)), 3000).catch(async () => (await caches.match(home, { cacheName: SHELL })) || fetch(q))); return;
  }
  if (u.pathname.endsWith('/js/flights.js')) {          // 已買的機票：先問網路（1.5 秒），加了航班馬上看得到；沒網路用快取
    const net = fetch(q, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return keep(SHELL, q, r); }); e.waitUntil(net.catch(() => {}));
    e.respondWith(soon(net, 1500).catch(async () => (await (await caches.open(SHELL)).match(q, { ignoreSearch: true })) || net)); return;
  }
  e.respondWith((async () => {                          // 其他檔案：先給快取，同時在背景換新
    const c = await caches.open(SHELL), hit = await c.match(q, { ignoreSearch: true }), net = fetch(q, { cache: 'no-cache' }).then((r) => keep(SHELL, q, r)); if (!hit) return net; e.waitUntil(net.catch(() => {})); return hit;
  })());
});
