/* 平面示意圖：3D 不能用時的備援，也用在列印。投影和 3D 版相同（北方朝上、水平不拉伸）。 */
(function () {
  'use strict';
  var T = window.TRIP.map, G = window.GEO, P = T.places, DAYS = window.TRIP.days;
  var LOOK = {
    S0: { sea: '#9FD0D6', shelf: '#C6E4E2', land: '#C9D59A' }, S1: { sea: '#8CC7D2', shelf: '#F4E7C8', land: '#E3D2AF' }, S2: { land: '#D8C48F', sea: '#D8C48F' }, S3: { land: '#D9C28C', sea: '#D9C28C', lake: '#6FA9CC', shelf: '#F0E2B8' },
    S4: { sea: '#83CBCB', shelf: '#F6E8C6', land: '#A9CB8E' }, S5: { sea: '#83CBCB', shelf: '#F6E8C6', land: '#A9CB8E' }
  };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function proj(id) {
    if (id === 'S0') return { xz: function (lon, lat) { return [((((lon + 105) + 540) % 360) - 180) * 0.5, -lat * 0.55]; }, hw: 60, hd: 40, k: 0, world: true };
    var s = T.scenes.find(function (x) { return x.id === id; }), a = (s.lat[0] + s.lat[1]) / 2, b = (s.lon[0] + s.lon[1]) / 2, kx = Math.cos(a * Math.PI / 180) * 111320, kz = 110574, w = (s.lon[1] - s.lon[0]) * kx, d = (s.lat[1] - s.lat[0]) * kz, k = 100 / Math.max(w, d);
    return { xz: function (lon, lat) { return [(lon - b) * kx * k, -(lat - a) * kz * k]; }, hw: w * k / 2, hd: d * k / 2, k: k };
  }
  var R = function (v) { return Math.round(v * 100) / 100; };
  function ringPath(pr, r, q, world) {
    var o = '', px = null, add = 0;
    for (var i = 0; i < r.length; i += 2) { var p = pr.xz(r[i] / q, r[i + 1] / q); if (world && px !== null) { while (p[0] + add - px > 90) add -= 180; while (p[0] + add - px < -90) add += 180; } px = p[0] + add; o += (i ? 'L' : 'M') + R(px) + ' ' + R(p[1]); } return o + 'Z';
  }
  function gc(a, b) {                                  // 大圓弧
    var D = Math.PI / 180, v = function (p) { var la = p.lat * D, lo = p.lon * D; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; }, A = v(P[a]), B = v(P[b]), w = Math.acos(A[0] * B[0] + A[1] * B[1] + A[2] * B[2]), o = [];
    for (var i = 0; i <= 40; i++) { var t = i / 40, x = Math.sin((1 - t) * w) / Math.sin(w), y = Math.sin(t * w) / Math.sin(w), c = [0, 1, 2].map(function (j) { return x * A[j] + y * B[j]; }); o.push([Math.atan2(c[1], c[0]) / D, Math.asin(c[2]) / D]); } return o;
  }
  function base(id, pr) {
    var c = LOOK[id], h = '', big = pr.world ? 400 : 260, i;
    h += '<rect x="' + (-big) + '" y="' + (-big) + '" width="' + 2 * big + '" height="' + 2 * big + '" fill="' + c.sea + '"/>';
    if (pr.world) { var d = G.world.filter(function (r) { return Math.max(r[1], r[3], r[5]) > -620; }).map(function (r) { return ringPath(pr, r, 10, true); }).join(''); for (i = -1; i <= 1; i++) h += '<g transform="translate(' + i * 180 + ')"><path d="' + d + '" fill="' + c.land + '" stroke="' + c.shelf + '" stroke-width=".9" paint-order="stroke" stroke-linejoin="round"/></g>'; }
    else if (G[id]) h += '<path d="' + G[id].map(function (r) { return ringPath(pr, r, 1); }).join('') + '" fill="' + c.land + '" stroke="' + c.shelf + '" stroke-width="2.2" paint-order="stroke" stroke-linejoin="round" fill-rule="evenodd"/>';
    /* 海岸線很粗略，有些已知地點會落在水裡：補一小塊陸地墊 */
    ({ S5: [['GIG', 3.4]] }[id] || []).forEach(function (a) { var q = pr.xz(P[a[0]].lon, P[a[0]].lat); h += '<circle cx="' + R(q[0]) + '" cy="' + R(q[1]) + '" r="' + a[1] + '" fill="' + c.land + '" stroke="' + c.shelf + '" stroke-width="1.1"/>'; });
    if (id === 'S3') { h += '<path d="' + G.titicaca.map(function (r) { return ringPath(pr, r.ring, 1); }).join('') + '" fill="' + c.lake + '" stroke="' + c.shelf + '" stroke-width="1.6" stroke-linejoin="round" fill-rule="evenodd"/>'; var u = pr.xz(P.UMAYO.lon, P.UMAYO.lat), k = pr.k * 1000, t = pr.xz(P.TAQU.lon, P.TAQU.lat); h += '<ellipse cx="' + R(u[0]) + '" cy="' + R(u[1]) + '" rx="' + R(4 * k) + '" ry="' + R(1.5 * k) + '" transform="rotate(-34 ' + R(u[0]) + ' ' + R(u[1]) + ')" fill="' + c.lake + '"/><ellipse cx="' + R(t[0]) + '" cy="' + R(t[1]) + '" rx="' + R(0.8 * k) + '" ry="' + R(2.75 * k) + '" transform="rotate(18 ' + R(t[0]) + ' ' + R(t[1]) + ')" fill="' + c.land + '" stroke="' + c.shelf + '" stroke-width=".6"/>'; }
    return h;
  }
  function lines(id, pr, day) {
    var r = T.routes, h = '', L = function (ids, col, w, dash, cls) { var p = ids.map(function (x) { return pr.xz(P[x].lon, P[x].lat); }); return '<path class="' + (cls || '') + '" d="M' + p.map(function (q) { return R(q[0]) + ' ' + R(q[1]); }).join('L') + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>'; };
    if (id === 'S0') { r.air.forEach(function (a) { var on = !day || a[2] === day, x = null, add = 0, d = gc(a[0], a[1]).map(function (q, i) { var p = pr.xz(q[0], q[1]); if (x !== null) { while (p[0] + add - x > 90) add -= 180; while (p[0] + add - x < -90) add += 180; } x = p[0] + add; return (i ? 'L' : 'M') + R(x) + ' ' + R(p[1]); }).join(''); h += '<path d="' + d + '" fill="none" stroke="#C94F27" stroke-opacity="' + (on ? 1 : 0.3) + '" stroke-width="2" stroke-dasharray="6 5" vector-effect="non-scaling-stroke" stroke-linecap="round"/>'; }); r.land.forEach(function (a) { h += L([a[0], a[1]], '#FFF9F4', 2, '2 4'); }); return h; }
    if (id === 'S2') { h += L(r.river, '#5FA7BC', 4) + L(r.rail, '#7A6C5D', 2, '1 5'); ['D4', 'D5', 'D6'].forEach(function (k) { h += L(r[k], '#FFF9F4', day === k ? 3.4 : 2, '5 5'); }); h += L(r.trail, '#C94F27', 3, '1 6'); }
    if (id === 'S3') h += L(r.D14, '#FFF9F4', day === 'D14' ? 3.4 : 2, '5 5') + L(r.D15, '#8A5A3A', day === 'D15' ? 3.4 : 2, '5 5'); return h;
  }
  var wide = function (s, f) { var n = 0; for (var i = 0; i < s.length; i++) n += s.charCodeAt(i) > 0x2E7F ? 1 : 0.56; return n * f; };
  function items(id) {
    var o = T.marks.filter(function (m) { return m.scene === id; }).map(function (m) { return { type: 'day', at: m.at, text: m.text, id: m.days[0], days: m.days }; });
    var names = id === 'S0' ? { LIM: '利馬', CUZ: '庫斯科', JUL: 'Juliaca', BSB: '巴西利亞', SSA: '薩爾瓦多', GIG: '里約' } : null;
    Object.keys(P).forEach(function (k) { var p = P[k]; if (id === 'S0' ? names[k] : p.scenes.indexOf(id) >= 0 && !p.outside && p.lat !== undefined) o.push({ type: 'place', at: k, id: k, text: names ? names[k] : p.short[0], peak: /^PK_|HUAY|CORC|SUGA/.test(k) }); }); return o;
  }
  function draw(id, o) {                               // o: {w,h 像素, cx,cy,span 視野, day, labels, inset}
    var pr = proj(id), upp = o.span / o.w, h = '', X = function (x) { return (x - o.cx) / upp + o.w / 2; }, Y = function (y) { return (y - o.cy) / upp + o.h / 2; }, box = [], In = o.inset || [0, 0, 0, 0], L = items(id), dots = '', lab = '';
    L.forEach(function (l) { var p = P[l.at], q = pr.xz(p.lon, p.lat); l.x = X(q[0]); l.y = Y(q[1]); l.act = o.day && l.days && l.days.indexOf(o.day) >= 0; });
    L.sort(function (a, b) { return (a.act ? 0 : a.type === 'day' ? 1 : 2) - (b.act ? 0 : b.type === 'day' ? 1 : 2); });
    L.forEach(function (l) {
      if (l.type === 'place') dots += l.peak ? '<path d="M' + R(l.x) + ' ' + R(l.y - 8) + 'l7 12h-14z" fill="#8A7E74" stroke="#FFF9F4" stroke-width="1.4"/>' : '<circle cx="' + R(l.x) + '" cy="' + R(l.y) + '" r="3.6" fill="#1F8A8F" stroke="#FFF9F4" stroke-width="1.6"/>';
      if (l.type === 'place' && o.labels === false) return; var f = l.type === 'day' ? 12.5 : 11.5, w = wide(l.text, f) + 16, hh = 23, x = l.x - w / 2, y = l.y - hh - 10, n = 0, hit; if (l.x < In[3] || l.x > o.w - In[1] || l.y < In[0] + 6 || l.y > o.h - In[2] + 4) return; x = Math.max(In[3] + 4, Math.min(o.w - In[1] - w - 4, x));
      while (n++ < 14) { hit = null; for (var i = 0; i < box.length; i++) { var b = box[i]; if (x < b[2] + 3 && x + w > b[0] - 3 && y < b[3] + 3 && y + hh > b[1] - 3) { hit = b; break; } } if (!hit) break; y = hit[1] - hh - 4; } if (hit || y < In[0] || l.y - y > (l.type === 'day' ? 190 : 110)) return; box.push([x, y, x + w, y + hh]);
      var c = l.type === 'day' ? (l.act ? '#2B2520' : '#C94F27') : '#FFFDF8'; lab = '<path d="M' + R(l.x) + ' ' + R(y + hh - 2) + 'V' + R(l.y - 1) + '" stroke="' + c + '" stroke-width="1.8"/>' + lab;
      lab += '<g class="pin" data-t="' + l.type + '" data-id="' + l.id + '" tabindex="0" role="button" aria-label="' + esc(l.text + (l.type === 'day' ? ' 的行程' : '')) + '"><rect x="' + R(x) + '" y="' + R(y) + '" width="' + R(w) + '" height="' + hh + '" rx="11.5" fill="' + c + '"/><text x="' + R(x + w / 2) + '" y="' + R(y + 16) + '" text-anchor="middle" font-size="' + f + '"' + (l.type === 'day' ? ' font-weight="700" fill="#fff"' : ' fill="#2B2520"') + '>' + esc(l.text) + '</text></g>';
    });
    var vb = [o.cx - o.span / 2, o.cy - upp * o.h / 2, o.span, upp * o.h].map(R).join(' '), nm = T.scenes.find(function (s) { return s.id === id; }).name;
    return '<svg class="fm" viewBox="0 0 ' + o.w + ' ' + o.h + '" role="' + (o.print ? 'img' : 'group') + '" aria-label="' + esc(nm) + ' 平面示意圖，北方朝上"><svg x="0" y="0" width="' + o.w + '" height="' + o.h + '" viewBox="' + vb + '" preserveAspectRatio="none">' + base(id, pr) + lines(id, pr, o.day) + '</svg>' + dots + lab + '</svg>';
  }
  function home(id, w, h, inset) {
    var pr = proj(id), I = inset || [0, 0, 0, 0], L = items(id), xs = [], ys = []; L.forEach(function (l) { var q = pr.xz(P[l.at].lon, P[l.at].lat); xs.push(q[0]); ys.push(q[1]); });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys), W = Math.max(60, w - I[1] - I[3] - 76), H = Math.max(60, h - I[0] - I[2] - 96), upp = Math.max((x1 - x0) / W, (y1 - y0) / H, 0.02);
    return { cx: (x0 + x1) / 2 + (I[1] - I[3]) / 2 * upp, cy: (y0 + y1) / 2 + (I[2] - I[0]) / 2 * upp - 14 * upp, span: upp * w };
  }
  function mount(host, o) {
    var id = 'S0', day = null, v = null, ins = { top: 0, right: 0, bottom: 0, left: 0 }, showL = true, size = function () { var r = host.getBoundingClientRect(); return [Math.max(200, r.width), Math.max(200, r.height)]; }, box = document.createElement('div'), pts = {}, why = document.createElement('p'), moved = 0;
    box.style.cssText = 'position:absolute;inset:0'; why.className = 'why'; why.textContent = o.reason || '平面示意圖'; host.append(box, why);
    var I = function () { return [ins.top, ins.right, ins.bottom, ins.left]; };
    function paint() { var s = size(); if (!v) v = home(id, s[0], s[1], I()); box.innerHTML = draw(id, { w: s[0], h: s[1], cx: v.cx, cy: v.cy, span: v.span, day: day && day.id, labels: showL, inset: I() }); if (o.onView) o.onView({ az: 0, globe: id === 'S0', mpp: id === 'S0' ? 0 : v.span / s[0] / proj(id).k, flat: true, lat: null }); }
    function center(at, z) { var pr = proj(id), q = pr.xz(P[at].lon, P[at].lat), s = size(), h = home(id, s[0], s[1], I()), sp = h.span * (z || 0.5), u = sp / s[0]; v = { cx: q[0] + (ins.right - ins.left) / 2 * u, cy: q[1] + (ins.bottom - ins.top) / 2 * u, span: sp }; }
    function zoom(k, x, y) { var s = size(), u = v.span / s[0], a = v.cx + (x - s[0] / 2) * u, b = v.cy + (y - s[1] / 2) * u, h = home(id, s[0], s[1], I()).span, n = Math.max(h * 0.12, Math.min(h * 1.6, v.span * k)), f = n / v.span; v = { cx: a + (v.cx - a) * f, cy: b + (v.cy - b) * f, span: n }; paint(); }
    host.addEventListener('pointerdown', function (e) { pts[e.pointerId] = [e.clientX, e.clientY]; moved = 0; });
    host.addEventListener('pointermove', function (e) { var p = pts[e.pointerId]; if (!p) return; var ks = Object.keys(pts), s = size(), u = v.span / s[0]; if (ks.length === 1) { v.cx -= (e.clientX - p[0]) * u; v.cy -= (e.clientY - p[1]) * u; moved += Math.abs(e.clientX - p[0]) + Math.abs(e.clientY - p[1]); pts[e.pointerId] = [e.clientX, e.clientY]; if (moved > 4) paint(); } else { var q = pts[ks.find(function (k) { return +k !== e.pointerId; })], d0 = Math.hypot(p[0] - q[0], p[1] - q[1]), d1 = Math.hypot(e.clientX - q[0], e.clientY - q[1]); pts[e.pointerId] = [e.clientX, e.clientY]; moved = 99; if (d1 > 10) zoom(d0 / d1, (e.clientX + q[0]) / 2, (e.clientY + q[1]) / 2); } });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { host.addEventListener(n, function (e) { delete pts[e.pointerId]; }); });
    host.addEventListener('wheel', function (e) { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012), e.clientX, e.clientY); }, { passive: false });
    var hit = function (e) { var g = e.target.closest && e.target.closest('.pin'); if (!g || moved > 6) return; o.onPin(g.dataset.t, g.dataset.id); }; host.addEventListener('click', hit);
    host.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { moved = 0; hit(e); e.preventDefault(); } });
    window.addEventListener('resize', function () { v = null; if (day && day.scene === id) center(day.focus); paint(); });
    var api = {
      flat: true, show: function (s, f) { id = s; v = null; if (f && P[f] && s !== 'S0') center(f); paint(); if (o.onScene) o.onScene(s, { id: s, globe: s === 'S0', exag: null, flat: true }); return Promise.resolve(); }, setDay: function (d) { day = d; paint(); }, day: function (d) { day = d; return api.show(d.scene, d.focus); },
      home: function () { v = null; paint(); return Promise.resolve(); }, focus: function (f) { center(f); paint(); return Promise.resolve(); }, phase: function () { return 'day'; }, clock: function () { return 'day'; }, phaseName: function () { return '白天'; }, pause: function () {}, labels: function (x) { showL = x; paint(); }, cover: function () {}, hide: function () {}, insets: function (i) { Object.assign(ins, i); v = null; if (day && day.scene === id) center(day.focus); paint(); }, resize: function () {}, quality: function () { return Promise.resolve(); }, relabel: function () {}, north: function () {}, zoom: function (k) { var s = size(); zoom(k, s[0] / 2, s[1] / 2); }, info: function () { return { id: id, flat: true }; }, get scene() { return id; }
    }; return api;
  }
  function figure(id) { var w = 680, h = id === 'S0' ? 400 : id === 'S5' ? 760 : 430, v = home(id, w, h); return '<figure>' + draw(id, { w: w, h: h, cx: v.cx, cy: v.cy, span: v.span, print: true }) + '<figcaption>' + esc(T.scenes.find(function (s) { return s.id === id; }).name) + '（平面示意圖，北方朝上；海岸線：Natural Earth）</figcaption></figure>'; }
  window.FLAT = { mount: mount, figure: figure, proj: proj, scenes: T.scenes.map(function (s) { return s.id; }), days: DAYS };
})();
