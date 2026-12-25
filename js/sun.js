/* 太陽位置（NOAA 簡化公式）：用經緯度與時間算日出、日落、方位。畫面上一律標「計算值」。 */
(function () {
  'use strict';
  var R = Math.PI / 180;
  function base(ms) {                                  // 赤緯（度）與均時差（分）
    var d = ms / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / R, dec = Math.asin(Math.sin(e) * Math.sin(L)) / R;
    var eot = (((q - ra) % 360) + 540) % 360 - 180;    // 度
    return { dec: dec, eot: eot * 4 };
  }
  function pos(ms, lat, lon) {                          // 高度角、方位角（自北順時針）
    var b = base(ms), utc = (ms % 86400000) / 60000, ha = ((utc + b.eot + 4 * lon) / 4 - 180) * R;
    var la = lat * R, de = b.dec * R, sa = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha);
    var alt = Math.asin(sa), az = Math.atan2(-Math.sin(ha), Math.tan(de) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
    return { alt: alt / R, az: (az / R + 360) % 360, dec: b.dec };
  }
  function riseSet(y, m, d, lat, lon, h0) {             // 當地日期 → 日出、日落（UTC 毫秒）與方位
    h0 = h0 == null ? -0.833 : h0;
    var noon = Date.UTC(y, m - 1, d, 12) - lon * 4 * 60000, t = noon, out = {};
    for (var i = 0; i < 3; i++) t = noon - base(t).eot * 60000;
    out.noon = t;
    ['rise', 'set'].forEach(function (k) {
      var s = k === 'rise' ? -1 : 1, u = t;
      for (var j = 0; j < 4; j++) {
        var b = base(u), c = (Math.sin(h0 * R) - Math.sin(lat * R) * Math.sin(b.dec * R)) / (Math.cos(lat * R) * Math.cos(b.dec * R));
        if (c < -1 || c > 1) { u = NaN; break; }
        u = noon - b.eot * 60000 + s * Math.acos(c) / R * 4 * 60000;
      }
      out[k] = u; out[k + 'Az'] = isNaN(u) ? NaN : pos(u, lat, lon).az;
    });
    return out;
  }
  function phase(ms, lat, lon) {                        // 黎明／白天／黃昏／夜晚
    var p = pos(ms, lat, lon); if (p.alt > 9) return 'day'; if (p.alt < -7) return 'night'; return p.az < 180 ? 'dawn' : 'dusk';
  }
  window.SUN = { base: base, pos: pos, riseSet: riseSet, phase: phase };
})();
