/* 背景音樂：用 Web Audio 當場合成的原創小品，沒有任何錄音檔或既有旋律。
 * 秘魯段：撥弦分解和弦＋帶氣音的笛聲（五聲音階隨機漫步）；巴西段：切分節奏的和弦＋沙鈴；總覽：柔和的墊音。 */
(function () {
  'use strict';
  var C = null, out, rev, on = false, timer = 0, next = 0, bar = 0, mood = 'andes', seed = 7, last = 4;
  var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, hz = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
  var SONG = {
    andes: { bpm: 76, sc: [57, 60, 62, 64, 67, 69, 72, 74, 76], ch: [[45, 52, 57, 60, 64], [48, 55, 60, 64, 67], [43, 50, 55, 59, 62], [40, 47, 52, 55, 59], [45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [43, 50, 55, 59, 62], [45, 52, 57, 60, 64]] },
    brasil: { bpm: 104, sc: [60, 62, 64, 67, 69, 71, 72, 74, 76], ch: [[48, 55, 59, 64, 67], [45, 52, 55, 60, 64], [50, 57, 60, 65, 69], [43, 53, 57, 59, 64], [48, 55, 59, 64, 67], [52, 55, 59, 62, 67], [50, 57, 60, 65, 69], [43, 53, 57, 59, 62]] },
    sky: { bpm: 62, sc: [62, 64, 66, 69, 71, 74, 76, 78, 81], ch: [[50, 57, 62, 66, 69], [47, 54, 59, 62, 66], [43, 50, 55, 59, 66], [45, 52, 57, 61, 64]] }
  };
  function boot() {
    if (C) return true; var A = window.AudioContext || window.webkitAudioContext; if (!A) return false; C = new A(); out = C.createGain(); out.gain.value = 0; var cp = C.createDynamicsCompressor(); cp.threshold.value = -20; cp.ratio.value = 3; out.connect(cp).connect(C.destination);
    var n = C.sampleRate * 2.4 | 0, b = C.createBuffer(2, n, C.sampleRate); for (var c = 0; c < 2; c++) { var d = b.getChannelData(c); for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); } rev = C.createConvolver(); rev.buffer = b; var w = C.createGain(); w.gain.value = 0.34; rev.connect(w).connect(out); return true;
  }
  function pluck(t, m, v, len) {                       // 撥弦：三角波＋泛音，快起慢收
    var g = C.createGain(), f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(hz(m) * 9, t); f.frequency.exponentialRampToValueAtTime(hz(m) * 2.2, t + len * 0.7); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    [['triangle', 1, 1], ['sine', 2, 0.32], ['sine', 3.01, 0.12]].forEach(function (p) { var o = C.createOscillator(), a = C.createGain(); o.type = p[0]; o.frequency.value = hz(m) * p[1]; a.gain.value = p[2]; o.connect(a).connect(f); o.start(t); o.stop(t + len + 0.05); }); f.connect(g); g.connect(out); g.connect(rev);
  }
  var NB = null; function noise() { if (!NB) { NB = C.createBuffer(1, C.sampleRate, C.sampleRate); var d = NB.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } var s = C.createBufferSource(); s.buffer = NB; s.loop = true; return s; }
  function flute(t, m, v, len) {                       // 笛聲：正弦＋氣音＋慢慢出現的顫音
    var o = C.createOscillator(), o2 = C.createOscillator(), g = C.createGain(), l = C.createOscillator(), lg = C.createGain(), s = noise(), bp = C.createBiquadFilter(), ng = C.createGain(), h = C.createGain(); o.frequency.value = hz(m); o2.frequency.value = hz(m) * 2; h.gain.value = 0.16; l.frequency.value = 5.1; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(hz(m) * 0.008, t + len * 0.8); l.connect(lg); lg.connect(o.frequency); bp.type = 'bandpass'; bp.frequency.value = hz(m) * 2; bp.Q.value = 3; ng.gain.value = 0.1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.09); g.gain.setValueAtTime(v, t + len * 0.65); g.gain.linearRampToValueAtTime(0.0001, t + len); o.connect(g); o2.connect(h).connect(g); s.connect(bp).connect(ng).connect(g); g.connect(out); g.connect(rev); [o, o2, l, s].forEach(function (x) { x.start(t); x.stop(t + len + 0.05); });
  }
  function shake(t, v) { var s = noise(), f = C.createBiquadFilter(), g = C.createGain(); f.type = 'highpass'; f.frequency.value = 6200; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 0.09); }
  function pad(t, ch, len, v) { ch.slice(1).forEach(function (m, i) { var o = C.createOscillator(), g = C.createGain(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = hz(m); o.detune.value = i * 3 - 4; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + len * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + len * 1.15); o.connect(g); g.connect(rev); g.connect(out); o.start(t); o.stop(t + len * 1.2); }); }
  function line(S, t, b, v) {                          // 旋律：在音階上小步走，樂句之間留白
    if (bar % 8 > 5 || rnd() < 0.12) return; var u = 0; while (u < 3.4) { var len = [0.5, 1, 1, 1.5, 2][rnd() * 5 | 0]; last = Math.max(0, Math.min(S.sc.length - 1, last + ((rnd() * 5 | 0) - 2))); if (rnd() < 0.78) flute(t + u * b, S.sc[last] + (mood === 'brasil' ? 0 : 0), v, len * b * 0.94); u += len; }
  }
  function schedule() {
    if (!on) return; while (next < C.currentTime + 0.9) {
      var S = SONG[mood], b = 60 / S.bpm, ch = S.ch[bar % S.ch.length], t = next, i;
      if (mood === 'andes') { [0, 2, 3, 4, 2, 3, 4, 3].forEach(function (k, j) { pluck(t + j * b * 0.5, ch[k] + (j > 3 && rnd() < 0.2 ? 12 : 0), j === 0 ? 0.17 : 0.075 + rnd() * 0.025, 1.5); }); line(S, t, b, 0.062); }
      else if (mood === 'brasil') { [0, 1.5, 2, 3.5].forEach(function (u, j) { if (j % 2 === 0) pluck(t + u * b, ch[0] + (j ? 7 : 0), 0.15, 0.9); }); [0.5, 1, 2, 2.75, 3.5].forEach(function (u) { [2, 3, 4].forEach(function (k, j) { pluck(t + u * b + j * 0.008, ch[k], 0.055, 0.5); }); }); for (i = 0; i < 16; i++) shake(t + i * b * 0.25, i % 4 === 2 ? 0.02 : 0.008); if (bar % 2 === 0) line(S, t, b, 0.05); }
      else { pad(t, ch, 4 * b, 0.022); [1, 2, 4, 3].forEach(function (k, j) { pluck(t + j * b, ch[k] + 12, 0.045, 2); }); if (bar % 2) line(S, t, b, 0.035); }
      next += 4 * b; bar++;
    } timer = setTimeout(schedule, 220);
  }
  window.MUSIC = {
    get on() { return on; }, ok: function () { return !!(window.AudioContext || window.webkitAudioContext); },
    mood: function (s) { mood = s === 'S4' || s === 'S5' ? 'brasil' : s === 'S0' ? 'sky' : 'andes'; },
    start: function () { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 舊版瀏覽器沒有 */ } if (!boot()) return Promise.reject(new Error('no audio')); return C.resume().then(function () { on = true; next = C.currentTime + 0.12; out.gain.cancelScheduledValues(C.currentTime); out.gain.setTargetAtTime(0.85, C.currentTime, 0.5); schedule(); }); },
    stop: function () { on = false; clearTimeout(timer); if (C) { out.gain.cancelScheduledValues(C.currentTime); out.gain.setTargetAtTime(0, C.currentTime, 0.25); setTimeout(function () { if (!on && C) C.suspend(); }, 1300); } },
    hush: function (h) { if (C && on) { if (h) C.suspend(); else C.resume(); } }
  };
})();
