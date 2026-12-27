// 시간을 재며 악보 위의 자리를 옮기고, 메트로놈 소리를 낸다. 화면은 모른다.
'use strict';
class Engine {
  // tl : SCORE.timeline 결과, M : 마디들, mark : { unit, bpm }
  constructor(tl, M, mark, on) { this.tl = tl; this.M = M; this.mark = { ...mark }; this.on = on; this.end = tl.length ? tl.at(-1).t + tl.at(-1).len : 0; this.pos = 0; this.playing = false; this.metro = true; this.count = 1; this.loop = false; this.beats = this.makeBeats(); }

  static grid(T) { const comp = T.den >= 8 && T.num % 3 == 0 && T.num > 3; return { main: (comp ? 3 : 1) / T.den, sub: comp ? 1 / T.den : 0, n: comp ? T.num / 3 : T.num }; }
  makeBeats() {
    const out = []; this.tl.forEach((o, n) => {
      const q = this.M[o.i], T = q.T, g = Engine.grid(T), full = T.num / T.den, off = Math.max(0, full - o.len), step = g.sub || g.main; // 여린내기는 뒤쪽 박에 맞춘다
      for (let u = off, k = 0; u < full - 1e-6 && k < 64; k++, u = off + k * step) { const b = u / g.main, whole = Math.abs(b - Math.round(b)) < 1e-6; out.push({ t: o.t + u - off, n, b: Math.floor(b + 1e-6), of: g.n, kind: whole ? Math.round(b) == 0 ? 2 : 1 : 0 }); }
    }); return out;
  }
  rate(n) { const o = this.tl[Math.max(0, Math.min(this.tl.length - 1, n))]; return this.mark.unit * this.mark.bpm * o.rate / 60; } // 1초에 온음표 몇 개
  index(t = this.pos) { let a = 0, b = this.tl.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.tl[m].t <= t + 1e-9) a = m; else b = m - 1; } return a; }

  // 소리 장치는 하나만 두고 내내 쓴다. 아이폰은 손가락이 닿은 바로 그 순간에 켜야 소리가 난다
  static wake() { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { } try { Engine.ac ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); if (Engine.ac.state != 'running') Engine.ac.resume(); } catch { Engine.ac = null; } }
  get ctx() { return Engine.ac || null; }
  audio() { Engine.wake(); }
  click(when, kind) {
    const c = this.ctx; if (!c || c.state != 'running') return; const o = c.createOscillator(), g = c.createGain(), t = Math.max(c.currentTime, when), v = [.12, .32, .5][kind];
    o.type = 'triangle'; o.frequency.setValueAtTime([1100, 1400, 2100][kind], t); o.frequency.exponentialRampToValueAtTime([700, 900, 1300][kind], t + .03); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + .07); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .08);
  }

  // n번째 칸부터 시작. count만큼의 마디를 먼저 세어 준다
  start(n = this.index(), count = this.count) {
    if (!this.tl.length) return; this.audio(); n = Math.max(0, Math.min(this.tl.length - 1, n)); const o = this.tl[n], T = this.M[o.i].T, g = Engine.grid(T), full = T.num / T.den, lead = count ? count * full + (o.len < full - 1e-6 && n == 0 ? full - o.len : 0) : 0;
    this.pos = o.t; this.pre = lead; this.preAt = []; for (let u = 0, k = 0; u < lead - 1e-6; k++, u = k * g.main) this.preAt.push({ t: lead - u, kind: k % g.n ? 1 : 2, left: Math.ceil((lead - u) / g.main - 1e-6), num: k % g.n + 1 });
    this.next = this.beats.findIndex(b => b.t >= o.t - 1e-9); if (this.next < 0) this.next = this.beats.length; this.playing = true; this.last = performance.now(); this.shown = -1; this.beat = null; clearTimeout(this.timer); cancelAnimationFrame(this.raf); this.on.state?.(true); this.on.measure?.(n); this.tick();
  }
  pause() { if (!this.playing) return; this.playing = false; this.pre = 0; cancelAnimationFrame(this.raf); this.on.count?.(null); this.on.state?.(false); }
  // 멈춰 있을 때나 연주 중에 다른 칸으로 옮긴다
  go(n) { n = Math.max(0, Math.min(this.tl.length - 1, n)); this.pos = this.tl[n].t; this.pre = 0; this.on.count?.(null); this.next = this.beats.findIndex(b => b.t >= this.pos - 1e-9); if (this.next < 0) this.next = this.beats.length; this.shown = n; this.last = performance.now(); this.on.measure?.(n); }
  tick() {
    if (!this.playing) return; const now = performance.now(), dt = Math.min(.25, (now - this.last) / 1000); this.last = now; const ahead = .12; let n = this.index(), r = this.rate(n);
    if (this.pre > 0) { // 예비박
      while (this.preAt.length && this.preAt[0].t > this.pre - r * ahead) { const p = this.preAt.shift(), w = (this.pre - p.t) / r; if (this.metro !== 'mute') this.click((this.ctx?.currentTime || 0) + w, p.kind); setTimeout(() => this.playing && this.pre > 0 && this.on.count?.(p), Math.max(0, w * 1000)); }
      this.pre -= dt * r; if (this.pre <= 0) { this.pos -= this.pre; this.pre = 0; this.on.count?.(null); }
    } else this.pos += dt * r;
    const base = this.pre > 0 ? -this.pre : 0;
    while (this.next < this.beats.length && this.beats[this.next].t < this.pos + base + r * ahead) { const b = this.beats[this.next++]; if (this.metro === true && (b.kind || 1 / b.of && this.subGap(b) > .2)) this.click((this.ctx?.currentTime || 0) + (b.t - this.pos - base) / r, b.kind); }
    if (this.pos >= this.end - 1e-9) { if (this.loop) { this.pos = this.pos - this.end; this.next = 0; this.shown = -1; } else { this.pos = this.end; this.playing = false; this.on.state?.(false); this.on.done?.(); return; } }
    if (!(this.pre > 0)) { n = this.index(); if (n != this.shown) { this.shown = n; this.on.measure?.(n); } const o = this.tl[n], T = this.M[o.i].T, g = Engine.grid(T), off = Math.max(0, T.num / T.den - o.len), b = Math.floor((this.pos - o.t + off) / g.main + 1e-6); if (this.beat !== n * 100 + b) { this.beat = n * 100 + b; this.on.beat?.(b, g.n); } }
    this.on.time?.(this.pos); this.raf = requestAnimationFrame(() => this.tick());
  }
  subGap(b) { return 1 / this.M[this.tl[b.n].i].T.den / this.rate(b.n); }
  left(t = this.pos) { let s = 0; for (let n = this.index(t); n < this.tl.length; n++) { const o = this.tl[n]; s += (o.t + o.len - Math.max(t, o.t)) / this.rate(n); } return s; }
}
